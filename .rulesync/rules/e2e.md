---
root: false
targets:
  - '*'
description: 'E2E and API test harness conventions (Playwright, isolation, loading states)'
globs:
  - '**/e2e/**'
  - '**/apps/api/src/test/**'
  - '**/apps/api/src/classification/e2e-*'
cursor:
  alwaysApply: false
  description: 'E2E and API test harness conventions (Playwright, isolation, loading states)'
  globs:
    - '**/e2e/**'
    - '**/apps/api/src/test/**'
    - '**/apps/api/src/classification/e2e-*'
---
# E2E & test harness

## No fixed waits

Async assertions only — `expect(…).toBeVisible()`, `toHaveAttribute()`. No `page.waitForTimeout`, no `sleep`, and no fixed `E2E_*_DELAY_MS` in the API stub. A timeout that only bounds how long a socket may take to connect is not a fixed wait. A loading state that resolves before assertions can run is a harness bug.

Hold loading states with gates instead:

- Browser-fetchable (GitHub, Steam, history) — `hangRoute` in `e2e/helpers/skeleton-layout.ts`.
- Server-internal (classification) — gate in the API, released by `settleWindowClassification` via `POST /api/test/e2e/classification/release`.

A gate must latch, so the test may release before or after `classify()` blocks.

## Shared API isolation

One API process per Playwright run (`workers: 1`), so in-memory state persists across tests. Every spec calls `resetE2eApiState(page)` in `beforeEach` (clears cache + gate + telemetry) and must pass in any order. Test cache-hit behavior within a test after a cold classify.

## Test shape

- Merge scenarios sharing one setup and UI phase: one ingest, many DOM assertions.
- Split when setup diverges or assertions contradict. Sequential acts in one lifecycle (cold skeleton, then cache-hit without skeleton) are fine.
- Prefer geometry and attribute assertions over PNG snapshots.

## Env

API runs with `NODE_ENV=test` and `E2E_CLASSIFICATION_ENABLED=1`, classification answered by `e2e-classification.stub.ts`. Test-only endpoints live in `apps/api/src/test/`, `@Public()`, and 404 unless `NODE_ENV === "test"`.

## Speed

Inside one test, don't repeat login, goto, or reset for assertions that share that setup. A spec still logs in itself so `pnpm test:e2e` can run it alone. Playwright's `webServer` is what starts the app for that command.
