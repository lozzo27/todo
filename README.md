# todo

A solo-local, full-stack task-management app — React + Node + SQLite-WAL — built end-to-end via the BMad workflow.

## Run

Requires Node LTS (≥ 20) and npm 10+.

```bash
npm install
npm run dev
```

The frontend serves at **http://localhost:5173** and the API at **http://localhost:3000**.

## Single-port production-style run

```bash
npm install
npm start
```

Builds the frontend (`vite build`) and runs the API in single-port mode at <http://localhost:3000/>. The API serves the SPA bundle and `/api/*` routes from one port. Closes the production-parity gap that `npm run dev` (Vite + API on separate ports) introduces.

## Docker (alternate run path)

```bash
docker compose up --build
```

Builds two production images and starts a two-service stack: `api` (Fastify + SQLite, internal-only) and `web` (nginx serving the Vite build, also reverse-proxying `/api/*` to `api:3000`). Browser at <http://localhost:8080/>.

- Each service uses a multi-stage `Dockerfile` ([apps/api/Dockerfile](apps/api/Dockerfile), [apps/web/Dockerfile](apps/web/Dockerfile)). Final stages run as a non-root user (`node` for api, `nginx` uid 101 for web) and have a `HEALTHCHECK`.
- The `web` service publishes `127.0.0.1:8080` (no LAN exposure). The `api` service is reachable only on the compose network.
- A named volume `todo-data` (mounted at `/data` in the api container) keeps the SQLite DB hermetic to the docker stack. `docker compose down -v` removes it; `down` alone preserves it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm install` | Install all workspace dependencies. |
| `npm run dev` | Start FE (Vite) and BE (Fastify) in parallel. |
| `npm run build` | Build all workspaces (`vite build` + `tsc`). |
| `npm test` | Run lint + type-check + unit/integration tests + Playwright E2E across all workspaces. |
| `npm run lint` | ESLint across all workspaces. |
| `npm run typecheck` | TypeScript `--noEmit` across all workspaces. |
| `npm start` | Build web + run API in single-port mode (`http://localhost:3000` serves both `/api/*` and the SPA). |

## Project layout

```text
apps/
  web/       Frontend SPA (Vite + React + TS)
  api/       Backend API (Fastify + TS)
packages/
  shared/    Shared types and schemas (@todo/shared)
e2e/         End-to-end tests (Playwright)
```

## Testing

`npm test` runs the full quality gate: ESLint, TypeScript, Vitest (web/api/shared), and the Playwright happy-path E2E.

- **First `npm test` downloads ~150 MB Chromium** for Playwright. Subsequent runs use the cached binary.
- **Stop `npm run dev` before running `npm test`.** The E2E config sets `reuseExistingServer: false` and Vite uses `--strictPort`, so a running dev instance on `:3000`/`:5173` causes Playwright to fail fast on port collision (intentional — guarantees a hermetic test run that never touches `apps/api/data.db`).
- The E2E suite uses an isolated SQLite file under `os.tmpdir()`, cleaned up by `globalTeardown` after the run.
- **Accessibility audits** (Lighthouse via Playwright, WCAG AA): `npm -w e2e run test:a11y`. Boots prod build, runs Lighthouse `accessibility` category against empty / mixed-list / error-state UIs. Threshold = 100. Excluded from `npm test`; run manually or in a dedicated CI gate.

## Crash test

```bash
bash apps/api/scripts/crash-test.sh
```

Runs 10 cycles of SIGKILL-mid-write + restart against a hermetic temp DB on port 4001. Asserts 100 % retention of confirmed (HTTP 2xx) writes and zero DB corruption — the FR14 / NFR Reliability bar.

- Expected runtime ≈ 30 s on M-series; PASS line: `PASS: 10 cycles, 200 confirmed writes retained`.
- NOT part of `npm test` — invoke manually.
- Requires `curl`, `jq`, `bash`. Macos default bash 3.2 is supported.

## Persistent data

The SQLite database file is stored at `apps/api/data.db` (created on first run; ignored by git). Override with the `DB_PATH` env variable. The Docker path uses `/data/todo.db` inside the named `todo-data` volume.

## Status

Active development tracked in [_bmad-output/implementation-artifacts/sprint-status.yaml](_bmad-output/implementation-artifacts/sprint-status.yaml).
