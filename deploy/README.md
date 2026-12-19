# Deploy runbook

Production = one Linux host. Caddy on the host; API in Docker; web as static files. **CI** runs on every merge to `main`; **Deploy** runs only after CI succeeds.

## Mental model

Two views — **what happens on merge** and **what runs in prod**.

### Deploy pipeline

```mermaid
flowchart LR
  push[push to main] --> ci[CI]
  ci -->|fail| stop((stop))
  ci -->|pass| deploy[Deploy]
  ci --> art[(web-dist)]
  art --> deploy
  deploy --> ghcr[(GHCR)]
  deploy -->|SCP web + compose| host[VPS]
  deploy -->|SSH compose up| host
  ghcr -->|pull api image| host
```

1. **CI** — typecheck, lint, build, test; uploads `web-dist`.
2. **Deploy** — builds API Docker image, pushes to GHCR, SCPs static files + compose, restarts API on VPS.
3. Deploy runs **only if CI passed** (including the Windows agent job).

### Production runtime

```mermaid
flowchart TB
  subgraph clients [Clients]
    browser[Browser]
    agent[Windows agent]
  end

  caddy[Caddy :443]

  subgraph host [Linux host]
    spa[Static SPA<br/>~/pryladova/web]
    api[API container<br/>127.0.0.1:3000]
  end

  browser -->|HTTPS session cookie| caddy
  browser -->|WSS /api/ws/panel| caddy
  agent -->|WSS /api/ws/agent + Bearer| caddy

  caddy --> spa
  caddy --> api

  agent -.->|ingest| api
  api -.->|stream| browser
```

Caddy, `.env`, and Caddyfile are configured **once on the host** — not touched by CI.

| Location                   | Path                             | Deployed by CI?       |
| -------------------------- | -------------------------------- | --------------------- |
| API secrets                | `~/pryladova/.env`               | No — edit on host     |
| SPA static files           | `~/pryladova/web/`               | Yes — SCP each deploy |
| Docker Compose             | `~/pryladova/docker-compose.yml` | Yes — SCP each deploy |
| Caddy domain / web root    | `/etc/caddy/pryladova.env`       | No — edit on host     |
| Caddy routing / panel auth | `/etc/caddy/Caddyfile`           | No — edit on host     |
| Agent config               | `apps/agent/.env` on your PC     | No — local dev only   |

**Not auto-deployed:** `~/pryladova/.env`, Caddy config, agent env. Change those on the host/PC yourself.

## Files in this folder

| File                                                               | Used by                | Purpose                                   |
| ------------------------------------------------------------------ | ---------------------- | ----------------------------------------- |
| [`bootstrap.sh`](bootstrap.sh)                                     | Host (once)            | Create `~/pryladova/web`, seed API `.env` |
| [`env.example`](env.example)                                       | API container          | Template for `~/pryladova/.env`           |
| [`host.env.example`](host.env.example)                             | Caddy                  | Template for `/etc/caddy/pryladova.env`   |
| [`Caddyfile`](Caddyfile)                                           | Caddy                  | TLS, routing                              |
| [`../docker-compose.yml`](../docker-compose.yml)                   | Host Docker            | Runs API image on `127.0.0.1:3000`        |
| [`uptime-kuma/docker-compose.yml`](uptime-kuma/docker-compose.yml) | Host Docker (optional) | Self-hosted uptime UI on `127.0.0.1:3002` |

## Two env files (easy to mix up)

| File on host               | Template                                                                              | Consumed by                    |
| -------------------------- | ------------------------------------------------------------------------------------- | ------------------------------ |
| `~/pryladova/.env`         | [`env.example`](env.example)                                                          | API Docker container + compose |
| `/etc/caddy/pryladova.env` | [`host.env.example`](host.env.example)                                              | Caddy process                  |

**Panel password on prod:** Docker Compose mangles `$` in bcrypt hashes. Set `PANEL_PASSWORD_HASH_B64` (not plain `PANEL_PASSWORD_HASH`):

```bash
caddy hash-password | base64 -w0
# paste into PANEL_PASSWORD_HASH_B64=...
```

Local dev keeps plain `PANEL_PASSWORD_HASH` in `apps/api/.env` — Node loads it directly.

Same `.env` name pattern on the host, different jobs. API secrets never go in the Caddy env file.

## First-time host setup

On the Linux host (Ubuntu assumed; adjust paths if user is not `ubuntu`).

### 1. Prerequisites

- Docker Engine + Compose plugin
- [Caddy](https://caddyserver.com/docs/install)
- DNS A record for your domain → host IP (e.g. DuckDNS)

### 2. Bootstrap API layout

```bash
git clone https://github.com/heigee/pryladova.git   # or your fork
cd pryladova
chmod +x deploy/bootstrap.sh
./deploy/bootstrap.sh
```

Edit API env:

```bash
nano ~/pryladova/.env   # keys and comments: deploy/env.example
```

Sign in with the **plaintext password** you typed into `caddy hash-password`, not the hash or base64 string. Production panel hash: `PANEL_PASSWORD_HASH_B64` (see comments in `deploy/env.example`).

### Google OAuth (Calendar + Tasks, optional)

Requires a Google Cloud OAuth **Web** client with **Google Calendar API** and **Google Tasks API** enabled. Scopes: `calendar.events.readonly`, `tasks.readonly`. Prod redirect URI: `https://<PRYLADOVA_DOMAIN>/api/integrations/google/callback` — must match `GOOGLE_REDIRECT_URI` byte-for-byte.

**Testing mode (typical for homelab):** GCP OAuth apps start in **Testing**. Only Google accounts added as **test users** on the consent screen can connect; everyone else gets access denied. Refresh tokens expire after **7 days** — use **Reconnect with consent** when tiles go stale. Staying in Testing avoids Google OAuth app verification (required for production use of sensitive scopes).

**Production:** Publishing the consent screen allows any Google user and long-lived refresh tokens, but these scopes trigger verification (privacy policy, app homepage, review). Only pursue if others will connect — not needed for a solo panel.

1. Set Google OAuth vars in `~/pryladova/.env` per [`env.example`](env.example). Run `supabase db push` so `hub_settings.google_refresh_token_encrypted` exists.
2. Open the panel → Calendar or Tasks tile → **Connect Google**. Requires Supabase configured; tokens persist encrypted in `hub_settings`.
3. After adding Tasks scope to an existing connect, use **Reconnect with consent** so the refresh token includes both APIs.
4. Optional: set `GOOGLE_REFRESH_TOKEN` in env to override DB storage (invalid value → tile shows misconfigured; DB token preserved).
5. Rotating `INTEGRATION_ENCRYPTION_KEY` orphans stored DB tokens — reconnect or paste a new env refresh token.
6. Two Connect tabs race on one OAuth state cookie — last write wins; retry if callback fails.

### 3. Caddy edge config

**Env file** (domain + web root):

```bash
sudo cp deploy/host.env.example /etc/caddy/pryladova.env
sudo nano /etc/caddy/pryladova.env
```

Set `PRYLADOVA_DOMAIN` and `PRYLADOVA_WEB_ROOT` (usually `/home/<user>/pryladova/web`).

Load env into Caddy (systemd drop-in):

```bash
sudo mkdir -p /etc/systemd/system/caddy.service.d
sudo tee /etc/systemd/system/caddy.service.d/pryladova.conf <<'EOF'
[Service]
EnvironmentFile=/etc/caddy/pryladova.env
EOF
sudo systemctl daemon-reload
```

**Caddyfile** (routing):

```bash
# Option A: this app is the only site on the host
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile

# Option B: other sites already on the host — add to existing Caddyfile:
#   import /home/ubuntu/pryladova/deploy/Caddyfile
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --envfile /etc/caddy/pryladova.env
sudo systemctl restart caddy
```

`validate` needs `--envfile` — without it `{$PRYLADOVA_DOMAIN}` is empty, the opening `{` becomes a global block, and `@ingest` errors. Use `restart` (not `reload`) after changing `pryladova.env`.

Caddy is the trusted hop in front of the API (`trust proxy` = 1), so Nest rate limits see the client address from `X-Forwarded-For`.

### 4. GitHub Actions secrets and variables

Repo → **Settings** → **Secrets and variables** → **Actions**. Two tabs:

| Tab           | Used for                                            |
| ------------- | --------------------------------------------------- |
| **Secrets**   | Tokens, SSH keys, hosts                             |
| **Variables** | `VITE_SENTRY_DSN` (Sentry client DSN for web build) |

`gh secret list` shows secrets only. Run `gh variable list` to verify variables.

#### Secrets tab

| Secret                  | How to get it                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `VPS_SSH_KEY`           | Private key that can SSH as deploy user                                                                                      |
| `VPS_HOST`              | Host IP or hostname                                                                                                          |
| `VPS_USER`              | SSH user (optional; default `ubuntu`)                                                                                        |
| `VPS_SSH_KNOWN_HOST`    | `ssh-keyscan -H <VPS_HOST> 2>/dev/null`                                                                                      |
| `SENTRY_AUTH_TOKEN`     | Sentry organization **`org:ci`** token — [details](#sentry-from-scratch)                                                     |
| `SENTRY_ORG`            | Sentry organization slug                                                                                                     |
| `SENTRY_PROJECT`        | Sentry project slug                                                                                                          |
| `SUPABASE_ACCESS_TOKEN` | Personal access token (`sbp_…`) from the Supabase account tokens page. Deploy runs `supabase db push` before the VPS deploy. |

#### Variables tab

| Variable          | Value                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_SENTRY_DSN` | Sentry project **Client DSN** (baked into SPA at build). Deploy reads `vars.VITE_SENTRY_DSN`, with `secrets.VITE_SENTRY_DSN` as fallback. |

Sentry optional — deploy succeeds without it. See [Sentry (from scratch)](#sentry-from-scratch).

Ensure the deploy user can run `docker` without sudo (in `docker` group):

```bash
sudo usermod -aG docker <USER>
```

### 5. First deploy

Merge to `main`. Workflow builds image, uploads web + compose, restarts API container.

### 6. Windows agent (remote API)

Copy [`apps/agent/.env.example`](../apps/agent/.env.example) to `apps/agent/.env` on your PC (`API_URL`, `INGEST_SECRET` must match prod).

```powershell
pnpm dev:agent:remote
```

Startup logs `profile=remote api=https://...`. Local API stays `pnpm dev:agent` (`DEV_API_URL`).

## Uptime Kuma (optional, self-hosted)

Lightweight uptime UI (~50–80 MB RAM). Not auto-deployed — one-time manual setup on the host. Binds to localhost only; use SSH port-forward or Caddy in front if you want remote access.

```bash
mkdir -p ~/uptime-kuma/data
cp deploy/uptime-kuma/docker-compose.yml ~/uptime-kuma/
cd ~/uptime-kuma
docker compose up -d
```

From your PC:

```powershell
ssh -L 3002:127.0.0.1:3002 ubuntu@<VPS_HOST>
```

Open `http://localhost:3002`, create the admin user, then add monitors:

| Monitor            | URL                                     | Notes                                                          |
| ------------------ | --------------------------------------- | -------------------------------------------------------------- |
| Edge (recommended) | `https://<PRYLADOVA_DOMAIN>/api/health` | Uptime URL; process liveness; no panel login required          |
| API container      | `http://pryladova-api:3000/api/health`  | Only after joining Kuma to the API compose network (see below) |

The API binds to `127.0.0.1:3000` on the host, so `http://host.docker.internal:3000` from a default-bridge container will **not** reach it. Prefer the Caddy edge URL, or attach Kuma to the API network:

```yaml
# ~/uptime-kuma/docker-compose.yml — add under uptime-kuma service:
networks:
  - default
  - pryladova

networks:
  pryladova:
    external: true
    name: pryladova_default # docker network ls — match the API compose project
```

Add a notification (Telegram, email, etc.) under Settings → Notifications.

## UptimeRobot (optional, external)

Free SaaS uptime checks from outside the VPS. Catches whole-host outages that [Uptime Kuma](#uptime-kuma-optional-self-hosted) cannot (Kuma runs on the same VPS).

1. Sign up at [uptimerobot.com](https://uptimerobot.com)
2. Add monitor → type **HTTP(s)** → URL `https://<PRYLADOVA_DOMAIN>/api/health`
3. Interval **5 minutes**; add alert contact (email or Telegram)
4. No HTTP auth on `/api/health` — health stays public. Keep uptime monitors on `/api/health`, not `/api/health/ready`.
5. Optional keyword: `ok`

## Observability

What catches what:

| Check                           | Tool                    | Where      | Setup                                                        |
| ------------------------------- | ----------------------- | ---------- | ------------------------------------------------------------ |
| API container down (host alive) | Uptime Kuma             | VPS Docker | Manual — [above](#uptime-kuma-optional-self-hosted)          |
| Whole VPS / edge down           | UptimeRobot             | SaaS       | Manual — [above](#uptimerobot-optional-external)             |
| React JS crashes                | Sentry + Error Boundary | SaaS       | GitHub vars/secrets + VPS `.env`                             |
| Nest 5xx / unhandled            | Sentry                  | SaaS       | VPS `SENTRY_DSN` in `.env`                                   |
| Prod-only bugs before merge     | Prod E2E                | CI         | Automatic in `pnpm verify` — rejects error-boundary fallback |

Client-side crashes also log to the browser console as `[web:client-error]` and show a reload fallback via the React error boundary.

Health and API contract URLs (all public):

| URL | Role |
| --- | --- |
| `GET /api/health` | Uptime and Docker `HEALTHCHECK`. Same liveness body as live (`ok`, optional `release`). |
| `GET /api/health/live` | Process liveness. |
| `GET /api/health/ready` | 200 only when Supabase is configured and `hub_settings` ping succeeds; otherwise 503. |
| `GET /api/openapi.json` | OpenAPI 3 document generated from the shared Zod schemas. |

### Sentry (from scratch)

One Sentry project covers both the React panel and the Nest API. The repo already initializes the SDK — you only need credentials and env vars.

**Web vs API DSN:**

| Surface     | Env var           | Where you set it                               |
| ----------- | ----------------- | ---------------------------------------------- |
| React panel | `VITE_SENTRY_DSN` | GitHub Actions **variable** → CI web build     |
| Nest API    | `SENTRY_DSN`      | VPS `~/pryladova/.env` → restart API container |

Same DSN string for both. VPS `.env` alone does not enable browser reporting — you need the GitHub variable and a redeploy.

#### Where values come from (general)

| Value                   | Scope in Sentry      | How to identify it                                                                                                                                                               |
| ----------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DSN**                 | Project              | Project settings → client keys / DSN. Public ingest URL for that project.                                                                                                        |
| **`SENTRY_ORG`**        | Organization         | Organization **slug** — short name in URLs (`/organizations/<slug>/`) or org settings. Not the numeric `o…` id embedded in the DSN.                                              |
| **`SENTRY_PROJECT`**    | Project              | Project **slug** — short name in URLs (`/projects/<slug>/`) or project settings. Not the numeric id at the end of the DSN.                                                       |
| **`SENTRY_AUTH_TOKEN`** | Organization or user | **Organization auth token** with scope **`org:ci`** (Sentry’s CI token — releases + source maps). Or a personal token with release/source-map permissions. CI only; not the DSN. |
| **`SENTRY_RELEASE`**    | —                    | Set by **deploy** to the git sha (web at build time, API at `docker compose up`). Omit from VPS `.env`. Shown in panel footer (web) and `GET /api/health` (API).                 |

Use one project’s DSN and slugs consistently if you created multiple projects.

Official references (UI changes over time): [DSN](https://docs.sentry.io/product/sentry-basics/concepts/dsn-explainer/), [Auth tokens](https://docs.sentry.io/product/accounts/auth-tokens/) (organization **`org:ci`** token is the usual choice for deploy).

#### Setup steps

1. Create a Sentry project (React platform is fine).
2. Collect DSN, org slug, project slug, and auth token from the table above.
3. **GitHub** → repo → Settings → Secrets and variables → Actions:
   - **Variables:** `VITE_SENTRY_DSN`
   - **Secrets:** `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`
4. **VPS** — paste the **Client DSN** from Sentry project settings into `~/pryladova/.env`:

   ```env
   SENTRY_DSN=https://xxxxxxxx@o0.ingest.sentry.io/0
   ```

   Do **not** set `SENTRY_RELEASE` in `.env` — deploy passes the git sha at `docker compose up` time.
   Restart API: `docker compose -f ~/pryladova/docker-compose.yml up -d` (or wait for the next deploy).
5. Merge to `main` (or re-run Deploy). CI uploads source maps when the three Sentry secrets are set; EU DSNs auto-use `https://de.sentry.io` (override with `SENTRY_URL` in the deploy workflow if needed). Upload failure fails the build. Maps are not deployed to `~/pryladova/web/`.
6. Open the live panel. Issues may show a sample event until the first real error from your app.

Without Sentry configured, the app runs normally — SDK init is skipped when DSN is empty.

## What each deploy does

From [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) (triggered after [CI](../.github/workflows/ci.yml) succeeds on `main`):

1. Build + push `ghcr.io/heigee/pryladova-api:<sha>` (and `:latest`)
2. Download `web-dist` artifact from the CI run (web built there with Sentry env)
3. SSH: `mkdir -p ~/pryladova/web`
4. SCP `docker-compose.yml` → `~/pryladova/`
5. SCP `apps/web/dist/*` → `~/pryladova/web/`
6. Remote: persist `IMAGE_TAG=<sha>` in `~/pryladova/.env` → pull if missing → `docker compose up -d`

Web files update immediately. API restarts with the pinned image tag. No Caddy reload unless you changed Caddy config manually.

## GHCR login on the host

Deploy logs in to GHCR over SSH for each run, pulls if needed, then **logs out** so credentials are not left in `~/.docker/config.json`.

Optional — persist pulls without plaintext tokens (recommended if you pull manually often):

```bash
# Ubuntu: store registry creds in pass
sudo apt install pass gnupg
gpg --generate-key   # if you do not already have a key
pass init "<your gpg-id>"
echo "https://<github-user>:<read-packages-pat>@ghcr.io" | docker login ghcr.io --username <github-user> --password-stdin
# Docker writes to ~/.docker/config.json with "credsStore": "pass"
```

Use a fine-grained PAT with **read:packages** only. Deploy workflow does not rely on this — it uses ephemeral login/logout.

## Verify

On the host:

```bash
docker compose ps                              # IMAGE column = git sha from .env, not :latest
curl -s http://127.0.0.1:3000/api/health     # release should match IMAGE_TAG
curl -s http://127.0.0.1:3000/api/health/live
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/api/health/ready  # 200 when Supabase ping works
```

Manual restarts: `docker compose up -d` from `~/pryladova` only — deploy writes `IMAGE_TAG` to `.env` each run. Do not run compose from an old git checkout in another directory.

Optional external uptime: [UptimeRobot](#uptimerobot-optional-external). Self-hosted internal uptime: [Uptime Kuma](#uptime-kuma-optional-self-hosted).

From your PC:

```bash
# Panel login (browser) — sign in at https://<PRYLADOVA_DOMAIN>/
# API health (public)
curl -s https://<PRYLADOVA_DOMAIN>/api/health

```

## Routing reference

| Request                       | Edge auth | App auth                    |
| ----------------------------- | --------- | --------------------------- |
| `GET /` (SPA)                 | —         | Panel session (login form)  |
| `GET /robots.txt`             | —         | Disallow all crawlers       |
| `GET /api/health`             | —         | Public                      |
| `GET /api/health/live`        | —         | Public                      |
| `GET /api/health/ready`       | —         | Public; 503 unless Supabase ping succeeds |
| `GET /api/openapi.json`       | —         | Public                      |
| `GET/PUT /api/*` (panel REST) | —         | Nest session cookie         |
| `WSS /api/ws/panel`           | —         | Nest session cookie         |
| `WSS /api/ws/agent`           | —         | Nest `INGEST_SECRET` Bearer |

## Troubleshooting

| Symptom                                       | Check                                                                                                 |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 404 on `/api/auth/*`, logs missing AuthModule | `docker compose ps` — tag must be deploy sha (`IMAGE_TAG` in `.env`), not `:latest`                   |
| 502 on `/api/*`                               | `docker compose ps` in `~/pryladova`; `curl localhost:3000/api/health`; `docker logs pryladova-api`   |
| Compose warns `$… variable is not set`        | Plain `PANEL_PASSWORD_HASH` in `.env` — use `PANEL_PASSWORD_HASH_B64` instead                         |
| Agent 401                                     | `INGEST_SECRET` match between agent `.env` and `~/pryladova/.env`                                     |
| Panel 401                                     | Sign in at `/`; check `SESSION_SECRET` and `PANEL_PASSWORD_HASH_B64` in `~/pryladova/.env`            |
| Caddy fails to start                          | `sudo caddy validate --config /etc/caddy/Caddyfile --envfile /etc/caddy/pryladova.env`; env vars set? |
| `docker pull` 403                             | GHCR package visibility; deploy workflow logs in via `GITHUB_TOKEN`                                   |
| Google connect: access denied                 | Account not on OAuth consent screen test users (Testing mode)                                         |
| Google connect: redirect error                | `GOOGLE_REDIRECT_URI` must match the Web client redirect URI exactly                                  |
| Calendar tile stale after ~7 days             | Testing-mode refresh token expired — **Reconnect** on the tile                                        |
