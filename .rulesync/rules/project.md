---
root: true
targets:
  - '*'
description: Cross-cutting conventions for the pryladova monorepo
globs:
  - '**/*'
cursor:
  alwaysApply: true
  description: Cross-cutting conventions for the pryladova monorepo
  globs: []
---
# Pryladova

## Repo

- `apps/agent` is Windows-only and has native deps. Default install: `pnpm install --filter "!agent"`. Full install only on Windows, to build the agent.
- `packages/*` never import `apps/*`. Apps never import each other. Shared code goes in `packages/shared`.
- Add dependencies with `pnpm --filter <workspace-name> add <pkg>`. The workspace that imports a package declares it in its own `package.json`. No npm or yarn.
- OS-specific native modules are not top-level imports of files that cross-platform tests load. Use a dynamic import, or split the pure logic out.
- Env templates are the per-app `.env.example` files. They hold local fixtures, including a dev ingest secret and an e2e stub hash. Never commit `.env`. Never hardcode a production secret in source. New config uses the existing env loader.
- Stay inside the requested app or package. Do not edit unrelated files in the same change.

## Docs

- Behavior, deploy, env, or CI changes update the matching doc in the same change: `deploy/*` → `deploy/README.md`, local dev → `README.md`, planned work → `ROADMAP.md`. Remove or move a `ROADMAP.md` item when it ships.
- Docs say what to run and where config lives. Commands live in `package.json` and the README scripts table; don't paste script bodies. Env names live in `.env.example`.
- No session-specific fixes, version pins, workarounds, or chat context in any repo file.

## Checks

- Don't delete or weaken a check to make a failure go green. `skipLibCheck`, the Nest Biome overrides, package entry barrels, Docker `--ignore-scripts`, and Knip ignores are config. If the real fix is out of scope, stop and report.
- During edits, `pnpm check`. Before calling work done or commit-ready, `pnpm verify` must exit 0. What it runs is in the README scripts table and `.github/workflows/ci.yml`.
- Report a failure with the command and the error excerpt.
