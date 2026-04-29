# todo

A solo-local, full-stack task-management app — React + Node + SQLite-WAL — built end-to-end via the BMad workflow.

## Run

Requires Node LTS (≥ 20) and npm 10+.

```bash
npm install
npm run dev
```

The frontend serves at **http://localhost:5173** and the API at **http://localhost:3000**.

## Scripts

| Command | What it does |
| --- | --- |
| `npm install` | Install all workspace dependencies. |
| `npm run dev` | Start FE (Vite) and BE (Fastify) in parallel. |
| `npm run build` | Build all workspaces (`vite build` + `tsc`). |
| `npm test` | Run lint + type-check across all workspaces. (Unit / integration / E2E tests are added by their respective stories.) |
| `npm run lint` | ESLint across all workspaces. |
| `npm run typecheck` | TypeScript `--noEmit` across all workspaces. |
| `npm start` | Production-style single-port run (lands in Story 5.3). |

## Project layout

```text
apps/
  web/       Frontend SPA (Vite + React + TS)
  api/       Backend API (Fastify + TS)
packages/
  shared/    Shared types and schemas (@todo/shared)
e2e/         End-to-end tests (Playwright; populated in Story 5.2)
```

## Persistent data

The SQLite database file is stored at `apps/api/data.db` (created on first run; ignored by git).

## Status

Foundation in place. Active development tracked in [_bmad-output/implementation-artifacts/sprint-status.yaml](_bmad-output/implementation-artifacts/sprint-status.yaml).
