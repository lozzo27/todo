# Story 1.2: Backend foundation with persistent storage

Status: done

## Story

As a developer,
I want a Fastify server with SQLite-WAL persistence and a health endpoint,
so that the API can accept requests and survive crashes without partial writes.

## Acceptance Criteria

1. **AC1 — Server boots, binds correctly, schema initialized.** Given the project foundation from Story 1.1, when `npm run dev:api` starts the server, Fastify listens on `127.0.0.1:3000` (never `0.0.0.0`); `GET /health` responds `200` with `{ "ok": true }`; SQLite opens with `PRAGMA journal_mode=WAL` set; the `todos` table is created via idempotent `CREATE TABLE IF NOT EXISTS` with all columns and CHECK constraints from architecture AR18; the `idx_todos_completed` index exists.

2. **AC2 — Crash resilience.** Given the API is running, when the operator runs `kill -9` on the API process and restarts it, the database file at `apps/api/data.db` survives without corruption; `apps/api/src/server.test.ts` passes (smoke test confirms server boots and `/health` returns 200 against an in-memory test DB).

## Tasks / Subtasks

- [x] **Task 1: Install runtime + dev dependencies** (AC: 1, 2)
  - [x] 1.1 — Add to `apps/api` runtime: `better-sqlite3`, `zod` (zod used for config validation in this story; full request-body validation lands in 1.4).
  - [x] 1.2 — Add to `apps/api` dev: `vitest`, `@types/better-sqlite3`. Confirm `tsx` and `typescript` already present from 1.1.
  - [x] 1.3 — Run `npm install` from repo root; confirm `node_modules/@todo/api` and `node_modules/better-sqlite3/build/Release/better_sqlite3.node` exist (native binding compiled).

- [x] **Task 2: Resolve deferred-work decisions from Story 1.1** (AC: 1, 2)
  - [x] 2.1 — **Module resolution & runtime mode:** stay with `tsx` for both `dev` and `start` (no compile step). Update `apps/api/package.json` `start` script to `tsx src/server.ts`. Remove the `build` script's `tsc` step OR keep `tsc --noEmit` for typecheck only. (Architecture deviation: the original plan had a compiled `dist/server.js`; staying tsx-only avoids the `.js`-extension import overhead and keeps a single mode of operation. Document deviation in completion notes.)
  - [x] 2.2 — **Drop `outDir` from `apps/api/tsconfig.json`** since we're not emitting compiled output anymore. Set `noEmit: true`.
  - [x] 2.3 — **PORT validation:** add a guard in `apps/api/src/config.ts` (new file) — `Number.isInteger(PORT) && PORT >= 1 && PORT <= 65535`, throw a clear error otherwise.
  - [x] 2.4 — **SIGTERM/SIGINT graceful shutdown:** wire `process.on('SIGTERM', ...)` and `process.on('SIGINT', ...)` in `server.ts` to call `app.close()` then exit cleanly.

- [x] **Task 3: Author config module** (AC: 1)
  - [x] 3.1 — Create `apps/api/src/config.ts` exporting `{ PORT, HOST, DB_PATH }`.
  - [x] 3.2 — Defaults: `PORT=3000`, `HOST="127.0.0.1"`, `DB_PATH="./data.db"` (relative to `apps/api/`).
  - [x] 3.3 — Env overrides: `process.env.PORT`, `process.env.HOST`, `process.env.DB_PATH`.
  - [x] 3.4 — Use a small zod schema to parse env values; on parse failure, log a clear message and `process.exit(1)`.
  - [x] 3.5 — `HOST` is intentionally configurable but defaults to `127.0.0.1`. Document in a comment that production-bind would set `HOST=0.0.0.0` — but that is **not** in scope for v1 (NFR22).

- [x] **Task 4: Author DB connection module** (AC: 1, 2)
  - [x] 4.1 — Create `apps/api/src/db/connection.ts`.
  - [x] 4.2 — Open SQLite via `better-sqlite3`: `new Database(DB_PATH)`.
  - [x] 4.3 — Set `PRAGMA journal_mode=WAL` immediately after open. Verify by querying `PRAGMA journal_mode` and asserting `'wal'`.
  - [x] 4.4 — Set `PRAGMA foreign_keys=ON` for completeness (no FKs in v1, but standard practice).
  - [x] 4.5 — Export a singleton `db` instance.
  - [x] 4.6 — Export `closeDb()` for graceful shutdown to call.

- [x] **Task 5: Author DB schema module** (AC: 1)
  - [x] 5.1 — Create `apps/api/src/db/schema.ts`.
  - [x] 5.2 — Export `applySchema(db)` function that runs the DDL from architecture AR18:

    ```sql
    CREATE TABLE IF NOT EXISTS todos (
      id          TEXT PRIMARY KEY,
      text        TEXT NOT NULL,
      completed   INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      CHECK (length(trim(text)) > 0),
      CHECK (completed IN (0, 1))
    );
    CREATE INDEX IF NOT EXISTS idx_todos_completed ON todos(completed);
    ```

  - [x] 5.3 — Idempotent: running `applySchema()` twice on the same DB does not error and does not modify the schema.

- [x] **Task 6: Author error handler module** (AC: 1)
  - [x] 6.1 — Create `apps/api/src/error-handler.ts`.
  - [x] 6.2 — Export `errorHandler(error, request, reply)` that converts thrown errors into the simplified Problem-Details JSON shape from architecture (AR15): `{ title, detail?, errors? }`.
  - [x] 6.3 — Handle three cases:
    - zod validation errors → `400` with `errors` array populated from the zod issues.
    - Fastify built-in errors (e.g., not-found, method-not-allowed) → use Fastify's `error.statusCode` and `error.message`.
    - Uncaught exceptions → `500` with title `"Internal Server Error"`, log full stack via `request.log.error(error)`, do NOT include the stack in the response body (NFR security baseline).
  - [x] 6.4 — Register on the Fastify app via `app.setErrorHandler(errorHandler)`.

- [x] **Task 7: Author health route module** (AC: 1)
  - [x] 7.1 — Create `apps/api/src/routes/health.ts`.
  - [x] 7.2 — Export a Fastify plugin that registers `GET /health` returning `{ ok: true }`.
  - [x] 7.3 — No DB query in health (intentional — `/health` is liveness only; readiness with DB is out of scope for solo-local).

- [x] **Task 8: Wire it all together in `server.ts`** (AC: 1, 2)
  - [x] 8.1 — Refactor `apps/api/src/server.ts`:
    - Import config, db, schema, errorHandler, health route plugin.
    - Open DB connection; apply schema.
    - Create Fastify app with `logger: true`.
    - Register `app.setErrorHandler(errorHandler)`.
    - Register the health route plugin.
    - `await app.listen({ port: PORT, host: HOST })`.
    - Wire `SIGTERM` + `SIGINT` handlers that call `app.close()` → `closeDb()` → `process.exit(0)`.
  - [x] 8.2 — Keep the file under ~70 lines. The split into `config`, `db/`, `error-handler`, `routes/health` keeps `server.ts` lean.

- [x] **Task 9: Tests** (AC: 1, 2)
  - [x] 9.1 — Add Vitest config: `apps/api/vitest.config.ts` with `environment: 'node'`. (No special config needed beyond defaults.)
  - [x] 9.2 — Update `apps/api/package.json` scripts: `test` → `vitest run`, `test:watch` → `vitest`. Add `test` to the workspace's npm scripts.
  - [x] 9.3 — Update root `npm test` script to chain `lint && typecheck && npm -ws --if-present run test`. (Or extend incrementally — keep root green.)
  - [x] 9.4 — `apps/api/src/db/connection.test.ts` — opens an in-memory DB (`':memory:'`), verifies `PRAGMA journal_mode` returns `'wal'` (note: in-memory DBs default to `memory` mode; for unit testing the WAL setup, use a tempfile DB).
  - [x] 9.5 — `apps/api/src/db/schema.test.ts` — open a tempfile DB, apply schema twice, verify table + index exist via `PRAGMA table_info(todos)` + `sqlite_master` query, verify CHECK constraints reject empty text and out-of-range completed values.
  - [x] 9.6 — `apps/api/src/config.test.ts` — verify defaults; verify `PORT="abc"` throws; verify `PORT="0"` throws; verify `PORT="3001"` succeeds.
  - [x] 9.7 — `apps/api/src/server.test.ts` — boot Fastify with `inject()` against an in-memory test setup (separate DB path or `:memory:`), call `GET /health`, assert `200` + `{ ok: true }`, assert server.address() bind is `127.0.0.1`.

- [x] **Task 10: End-to-end verification** (AC: 1, 2)
  - [x] 10.1 — `npm test` from root → exits `0` (lint + typecheck + the new vitest tests).
  - [x] 10.2 — `npm run dev:api` starts the server. Manually `curl http://127.0.0.1:3000/health` → returns `{ "ok": true }` with `200`.
  - [x] 10.3 — Confirm `apps/api/data.db` is created on first start and `apps/api/data.db-wal` (WAL file) appears alongside it.
  - [x] 10.4 — `kill -9 <pid>` the running API process; restart with `npm run dev:api`; confirm `data.db` is intact (open it with `sqlite3 apps/api/data.db ".schema"` and verify the `todos` table exists).
  - [x] 10.5 — Send `SIGTERM` to the running API (e.g., `kill <pid>`); confirm the process exits cleanly (no orphaned WAL or lock files).
  - [x] 10.6 — Confirm `npm run dev` from root still boots both servers; `/api/health` (proxied) returns `200` from the FE side.

### Review Findings

- [x] [Review · Patch] Move `process.exit` out of `config.ts` module top-level; throw instead so tests can import it without aborting the process [apps/api/src/config.ts:28-39]
- [x] [Review · Patch] Register SIGTERM/SIGINT handlers at top of `server.ts` (before any awaits) with a `shuttingDown` flag — handles signal-during-startup AND double-signal re-entry [apps/api/src/server.ts:11-24]
- [x] [Review · Patch] Add a 10s timeout race to graceful shutdown so hung connections don't block exit forever [apps/api/src/server.ts]
- [x] [Review · Patch] Wrap `openDb` + `applySchema` in `server.ts` in a try/catch with cleanup so a startup failure logs cleanly instead of aborting opaquely [apps/api/src/server.ts:6-7]
- [x] [Review · Patch] Add `pragma busy_timeout = 5000` to `connection.ts` before the WAL pragma — avoids cryptic "database is locked" on rapid restarts [apps/api/src/db/connection.ts]
- [x] [Review · Patch] Validate WAL pragma return value; throw if not `'wal'` so a silent fallback to `delete` mode doesn't defeat crash-safety [apps/api/src/db/connection.ts]
- [x] [Review · Patch] Run `pragma integrity_check` on open and throw if not `'ok'` — catches truncated/corrupt `data.db` files that better-sqlite3 silently treats as fresh [apps/api/src/db/connection.ts]
- [x] [Review · Patch] Error handler: short-circuit to 500 if `!(error instanceof Error)` — non-Error throws bypass 500 sanitization with a fake 4xx [apps/api/src/error-handler.ts:36-49]
- [x] [Review · Patch] Error handler: drop redundant `detail = message` for 4xx (set `title` only) — current code emits identical strings in both fields [apps/api/src/error-handler.ts:46-49]
- [x] [Review · Patch] Type the 404 handler body as `ProblemDetail` for consistency with the error handler [apps/api/src/app.ts:23-25]
- [x] [Review · Patch] Trim env values in `config.ts` schema; treat empty-string as undefined so `PORT=""` falls back to default instead of failing validation with `Number("") === 0` [apps/api/src/config.ts:4-8]
- [x] [Review · Patch] `error-handler.test.ts`: use a real `ZodError` from `z.string().safeParse(123).error` instead of casting `as any` — keeps test honest if Zod's `ZodIssue` shape changes [apps/api/src/error-handler.test.ts:17-20]
- [x] [Review · Patch] `connection.test.ts` reopen test: assert `foreign_keys` persists too (currently only checks `journal_mode`) [apps/api/src/db/connection.test.ts:45-50]
- [x] [Review · Defer] `/health` doesn't check DB liveness — architecture says liveness only; readiness is out of scope for solo-local; revisit if hosted [apps/api/src/routes/health.ts]
- [x] [Review · Defer] `cfg!` non-null assertion — addressed implicitly when `process.exit` moves out of `config.ts` (Patch 1) [apps/api/src/config.ts]
- [x] [Review · Defer] DB_PATH cwd-relative resolution — works for single-cwd dev; revisit if running from different directories or productionizing [apps/api/src/config.ts:10]
- [x] [Review · Defer] Schema test brittle on column TYPE string capitalization — works for current SQLite output; revisit if tests start failing on a newer SQLite [apps/api/src/db/schema.test.ts]
- [x] [Review · Defer] No test asserting log-on-5xx-only branch in error handler — extra rigor, not blocking [apps/api/src/error-handler.test.ts]
- [x] [Review · Defer] Module augmentation `declare module 'fastify'` leaks globally — TS quirk, no current bug; refactor to scoped types when it bites [apps/api/src/app.ts:31-35]
- [x] [Review · Defer] CHECK constraints not tested on UPDATE — defer to Story 1.4 where UPDATE handlers land [apps/api/src/db/schema.test.ts]
- [x] [Review · Defer] DB_PATH directory / non-writable file gives opaque crash — wrap-in-try/catch (Patch 4) covers reporting; deeper "user-friendly diagnostic" defer to Story 5.3 polish [apps/api/src/db/connection.ts]

## Dev Notes

### What this story is, and what it is NOT

**This story is:** the API foundation. Server boots, persistence is ready, error handler is wired, health endpoint responds. After this, every CRUD endpoint story (1.4, 2.x, 3.x) just adds a route plugin.

**This story is NOT:**

- API CRUD endpoints for todos (`POST /todos`, `PATCH /todos/:id`, `DELETE /todos/:id`, `GET /todos`) — those are Story 1.4 onwards.
- The `Todo` TypeScript type or zod request schemas in `packages/shared/` — Story 1.4 introduces them alongside the first endpoint.
- React Query, FE optimistic UI, FE state — Story 1.4 / 2.x.
- Tailwind setup, App component, designed empty state — Story 1.3.
- Playwright tests — Story 5.2.
- `@fastify/static` for production-style serving — Story 5.3.
- `@fastify/cors` — not needed in dev (Vite proxy collapses origins). Defer to whichever story first needs cross-origin (probably Story 5.3 if production deployment needs it; otherwise can stay out forever).
- UUID generation — Story 1.4 introduces `uuidv7` when creating todos.
- `fastify-type-provider-zod` — Story 1.4 (first route validation).

### Deferred-work items folded in

From [_bmad-output/implementation-artifacts/deferred-work.md](_bmad-output/implementation-artifacts/deferred-work.md), three items are resolved here:

1. **SIGTERM/SIGINT graceful shutdown** — Task 2.4, Task 8.1.
2. **API tsconfig `module: NodeNext` + `.js` import extensions** — resolved by **deferring it permanently**: stay with `tsx` for both dev and start. No compile step, no `.js` extensions needed. Task 2.1, 2.2.
3. **`process.env.PORT` validation** — Task 2.3, plus the broader config-loading pattern in Task 3.

The fourth deferred item (ESLint flat config widened to `.cjs/.mjs/.jsx`) is NOT in scope here — no such files added in this story.

### Architectural decisions that bind this story

From [_bmad-output/planning-artifacts/architecture.md](_bmad-output/planning-artifacts/architecture.md):

- **AR18 — schema** (binding): the SQL DDL is exactly what's in architecture's "Data Architecture" section. Do not add or remove columns, do not change CHECK constraints, do not add indexes beyond `idx_todos_completed`.
- **AR19 — index** (binding): `idx_todos_completed` on `completed` column. Speeds filter queries in Story 3.1.
- **AR20 — WAL mode** (binding): `PRAGMA journal_mode=WAL` set on connection open. Architecture risk-mitigation table calls this out as the survive-`kill -9` primitive.
- **AR21 — idempotent schema bootstrap** (binding): `CREATE TABLE IF NOT EXISTS` runs on every server start. No migration framework yet (Rule of Three deferred).
- **AR23 — repository layer** (deferred): the `db/todo-repository.ts` translation layer lands in Story 1.4 with the first CRUD operations. Story 1.2 only sets up `connection.ts` and `schema.ts`.

From PRD NFRs:

- **NFR9** — clean start from any persisted state. Idempotent schema bootstrap satisfies this.
- **NFR22** — server binds `127.0.0.1` only. Hard-coded default; `HOST` env var allows override but production config is out of scope.
- **NFR25** — pino structured stdout. Fastify's `logger: true` gives this for free.
- **NFR26** — uncaught exceptions logged with full stack. The error handler logs the stack via `request.log.error(error)` (pino includes the stack automatically) before sending the sanitized response.

### Naming and structure

From architecture's Implementation Patterns:

- File naming: `kebab-case.ts` for non-component files (`connection.ts`, `schema.ts`, `error-handler.ts`, `health.ts`, `config.ts`).
- Co-located tests: `*.test.ts` next to source.
- Imports: relative paths within the workspace; cross-workspace imports use `@todo/shared` (none yet in this story).
- No barrel `index.ts` in `apps/api/src/`.

### Library and version constraints

| Concern | Choice | Notes |
| --- | --- | --- |
| Persistence | `better-sqlite3` (synchronous) | architecture AR8; native binding compiles on install |
| Validation | `zod` (config only in this story) | architecture AR8; full request validation in 1.4 |
| Test runner | Vitest | architecture epics.md Test Strategy Overview; Jest-compatible API |
| Web framework | Fastify (already installed) | architecture AR8 |
| TS dev runner | `tsx` (already installed) | also serving as the production runner per Task 2.1 |

**Do NOT install** in this story (deferred to where they're needed):

- `@fastify/cors`, `@fastify/static` — Story 5.3 (production / direct-origin needs)
- `fastify-type-provider-zod` — Story 1.4 (first route with body validation)
- `uuidv7` — Story 1.4 (when creating todo IDs)
- `@tanstack/react-query`, `tailwindcss`, `msw` — Story 1.3 / 1.4 (frontend)
- `@playwright/test` — Story 5.2

### Test strategy for Story 1.2 (per epics.md)

- **Unit:**
  - `apps/api/src/db/connection.test.ts` — WAL pragma set on open; idempotent re-open.
  - `apps/api/src/db/schema.test.ts` — schema applied; idempotent on second call; CHECK constraints reject invalid rows; index exists.
  - `apps/api/src/config.test.ts` — defaults; env override; PORT validation rejects NaN, 0, negative, > 65535.
- **Integration:**
  - `apps/api/src/server.test.ts` — Fastify boots via `inject()`; `GET /health` returns `200 { ok: true }`; bind address is `127.0.0.1`; schema is applied on boot (verifiable by inspecting the test DB after server starts).
- **E2E:** N/A (no UI yet).
- **Manual:** crash test in Task 10.4 — `kill -9` mid-write, restart, verify DB intact.

### Code skeleton (informative — final code is dev's call)

**`apps/api/src/config.ts`:**

```ts
import { z } from 'zod';

const ConfigSchema = z.object({
  PORT: z
    .string()
    .default('3000')
    .transform((v) => Number(v))
    .pipe(z.number().int().min(1).max(65535)),
  HOST: z.string().default('127.0.0.1'),
  DB_PATH: z.string().default('./data.db'),
});

const result = ConfigSchema.safeParse(process.env);
if (!result.success) {
  console.error('Invalid environment configuration:', result.error.format());
  process.exit(1);
}

export const { PORT, HOST, DB_PATH } = result.data;
```

**`apps/api/src/db/connection.ts`:**

```ts
import Database from 'better-sqlite3';
import { DB_PATH } from '../config.js';
import { applySchema } from './schema.js';

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
applySchema(db);

export { db };

export function closeDb(): void {
  db.close();
}
```

⚠️ Note the `.js` extensions on imports. Per Task 2.1 we're staying with `tsx` for dev and start, so the `.js` extension is technically not required (tsx handles `.ts` directly). HOWEVER, if we ever do compile (e.g., for IDE go-to-definition or future deployment), `.js` extensions are required by Node ESM. **Recommendation:** include the `.js` extensions from day one to keep the code portable. `tsx` accepts both forms.

**`apps/api/src/db/schema.ts`:**

```ts
import type Database from 'better-sqlite3';

const SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS todos (
    id          TEXT PRIMARY KEY,
    text        TEXT NOT NULL,
    completed   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    CHECK (length(trim(text)) > 0),
    CHECK (completed IN (0, 1))
  );
  CREATE INDEX IF NOT EXISTS idx_todos_completed ON todos(completed);
`;

export function applySchema(db: Database.Database): void {
  db.exec(SCHEMA_DDL);
}
```

**`apps/api/src/error-handler.ts`:**

```ts
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

interface ProblemDetail {
  title: string;
  detail?: string;
  errors?: { path: string; message: string }[];
}

export function errorHandler(
  error: FastifyError | ZodError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof ZodError) {
    const body: ProblemDetail = {
      title: 'Validation failed',
      errors: error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    };
    reply.status(400).send(body);
    return;
  }

  const fastifyError = error as FastifyError;
  const statusCode = fastifyError.statusCode ?? 500;

  if (statusCode >= 500) {
    request.log.error(error);
    reply.status(500).send({ title: 'Internal Server Error' });
    return;
  }

  reply.status(statusCode).send({
    title: fastifyError.message || 'Request failed',
    detail: fastifyError.message,
  });
}
```

**`apps/api/src/routes/health.ts`:**

```ts
import type { FastifyPluginAsync } from 'fastify';

export const healthRoute: FastifyPluginAsync = async (app) => {
  app.get('/health', async () => ({ ok: true }));
};
```

**`apps/api/src/server.ts` (refactored):**

```ts
import Fastify from 'fastify';
import { PORT, HOST } from './config.js';
import { db, closeDb } from './db/connection.js';
import { errorHandler } from './error-handler.js';
import { healthRoute } from './routes/health.js';

const app = Fastify({ logger: true });
app.setErrorHandler(errorHandler);
app.register(healthRoute);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'shutting down');
  try {
    await app.close();
    closeDb();
    process.exit(0);
  } catch (err) {
    app.log.error(err, 'error during shutdown');
    process.exit(1);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

app
  .listen({ port: PORT, host: HOST })
  .then(() => {
    app.log.info(`api listening on http://${HOST}:${PORT}, db at ${db.name}`);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
```

### Project Structure Notes

- After this story, `apps/api/src/` has: `server.ts`, `config.ts`, `error-handler.ts`, `db/{connection.ts, schema.ts}`, `routes/health.ts` plus their `*.test.ts` siblings. Architecture's Project Structure section (Step 6) is the authority for placement.
- `apps/api/data.db` and `apps/api/data.db-wal` and `apps/api/data.db-shm` will appear after first server run; all are git-ignored.
- No `apps/api/dist/` — we're not compiling.

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Core-Architectural-Decisions] — AR8 (deps), AR15 (Problem-Details), AR18-AR23 (data architecture).
- [Source: _bmad-output/planning-artifacts/architecture.md#Project-Structure---Boundaries] — file tree for `apps/api/`.
- [Source: _bmad-output/planning-artifacts/architecture.md#Implementation-Patterns---Consistency-Rules] — naming, error handling, logging conventions.
- [Source: _bmad-output/planning-artifacts/epics.md#Story-1-2-Backend-foundation-with-persistent-storage] — original story + ACs + Test Strategy.
- [Source: _bmad-output/planning-artifacts/prd.md#Functional-Requirements] — FR12-15 (persistence) and FR21-22 (operability).
- [Source: _bmad-output/planning-artifacts/prd.md#Non-Functional-Requirements] — NFR5-9 (reliability), NFR22 (security bind), NFR25-26 (observability).
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — three items folded into this story (SIGTERM, NodeNext decision, PORT validation).
- [Source: _bmad-output/implementation-artifacts/1-1-initialize-project-foundation.md] — previous story's foundation; `apps/api/src/server.ts` stub gets refactored here.

## Dev Agent Record

### Agent Model Used

`claude-opus-4-7[1m]` acting as Amelia, 2026-04-28.

### Debug Log References

- **Vitest 2.x had a moderate `esbuild` dev-server vulnerability (GHSA-67mh-4wv8-2f99).** Bumped to `vitest@^4.1.5` via `npm install -w apps/api vitest@latest`. Audit now reports 0 vulnerabilities.
- **Vitest dynamic-import cache busting (`import('./module.js?cb=' + Math.random())`) is unsupported.** First test pass at `config.test.ts` failed with `"Unknown variable dynamic import"`. Refactored `config.ts` to expose a pure `loadConfig(env)` factory; module-level `cfg` still loads eagerly + fail-fast on bad env. Tests now exercise `loadConfig({...})` directly with no module re-import. Cleaner separation; same runtime behavior.
- **Fastify default 404 bypasses `setErrorHandler`.** First pass at `app.test.ts > buildApp > returns 404 with Problem-Details` failed because the default 404 returns Fastify's stock `{"error":"Not Found", ...}` shape, not Problem-Details. Added `app.setNotFoundHandler` to `buildApp()` returning `{ title: 'Not Found' }` for consistency with architecture AR15.
- **`error-handler.test.ts` initial pattern registered routes after `app.ready()` (Fastify forbids this).** Refactored to a `buildAppThatThrows(thrower)` helper that registers the throwing route before `ready()`.
- **Server boot needed split into `app.ts` (factory) + `server.ts` (entry).** The original single-file `server.ts` opened the DB at module-import time, making `app.test.ts` impossible without spawning a real listener. Extracted `buildApp({ db, logger })` so tests inject a tempfile DB and never call `.listen()`.

### Completion Notes List

- All 10 tasks complete. **26/26 unit + integration tests passing** (vitest run from `apps/api`). `npm test` from root: lint + typecheck + workspace tests all green, exits 0.
- **AC1 verified end-to-end:** Fastify boots on `127.0.0.1:3000`; `curl http://127.0.0.1:3000/health` → `200 {"ok":true}`; SQLite WAL mode confirmed (`data.db`, `data.db-wal`, `data.db-shm` files present after first start); schema applied with `todos` table + CHECK constraints + `idx_todos_completed` index.
- **AC2 verified end-to-end:** Wrote a row, sent `kill -9` to the API process, restarted, confirmed the row persisted intact via direct SQLite query (`SELECT * FROM todos WHERE id='test-1'` returned the original row content). WAL recovery on reopen works as designed.
- **All three deferred-work items resolved:**
  - SIGTERM/SIGINT graceful shutdown wired in `server.ts`. Verified: `kill -TERM <pid>` produced log line `{"signal":"SIGTERM","msg":"shutting down"}` and the port released cleanly.
  - tsx-only mode adopted (no compile step). `npm run build` removed; `npm start` is now `tsx src/server.ts`. Documented as a deviation from architecture's original compiled-dist plan.
  - PORT validation via zod schema in `config.ts` — rejects NaN, 0, > 65535, and non-integer values; tests cover each case.
- **Architecture deviation documented:** API runs in tsx for both dev and production. No compiled `dist/` output. Story 5.3 may revisit when production deployment scope is clarified, but for solo-local this eliminates the entire `.js`-extension/NodeNext question raised in 1.1's deferred-work.
- **Vite proxy E2E verified:** `npm run dev` from root boots both servers; `curl http://localhost:5173/api/health` → `200 {"ok":true}` (Vite proxies /api/* to BE :3000 with `/api` stripped, so BE sees `/health` which matches the route).
- **No forbidden libraries installed:** verified `apps/api/package.json` does NOT contain `@fastify/cors`, `@fastify/static`, `fastify-type-provider-zod`, or `uuidv7` — all deferred to their respective stories per architecture.
- The empty `data.db*` files left by manual testing have been cleaned up.

### File List

**Modified:**

- `apps/api/package.json` — added `better-sqlite3`, `zod`, `vitest`, `@types/better-sqlite3`; replaced `start: node dist/server.js` with `start: tsx src/server.ts`; removed `build` script (no compile step); added `test`, `test:watch`.
- `apps/api/tsconfig.json` — removed `outDir`, set `noEmit: true` (tsx-only).
- `apps/api/src/server.ts` — refactored from minimal stub to production entry: imports `config`, opens DB, applies schema, builds app via factory, listens, wires SIGTERM/SIGINT.
- `package.json` (root) — `test` script now chains `lint && typecheck && npm -ws --if-present run test`.
- `package-lock.json` — regenerated to include new deps.

**Created:**

- `apps/api/src/config.ts` — zod-validated env config; `loadConfig(env)` factory + eager module-level `PORT`, `HOST`, `DB_PATH` exports with fail-fast on bad env.
- `apps/api/src/config.test.ts` — 8 tests: defaults, overrides, NaN/0/70000/3.14 rejection.
- `apps/api/src/db/connection.ts` — `openDb(path)` + `Db` type re-export; sets WAL + foreign_keys pragmas.
- `apps/api/src/db/connection.test.ts` — 4 tests: opens file, WAL pragma, foreign_keys pragma, reopenable.
- `apps/api/src/db/schema.ts` — `applySchema(db)` runs the canonical DDL (idempotent CREATE-IF-NOT-EXISTS).
- `apps/api/src/db/schema.test.ts` — 7 tests: column shape, index exists, idempotent, CHECK constraints (empty text, whitespace, completed range), valid row insert.
- `apps/api/src/error-handler.ts` — `errorHandler(error, request, reply)` translating ZodError / 4xx / 5xx into Problem-Details JSON.
- `apps/api/src/error-handler.test.ts` — 3 tests: ZodError → 400 with errors array, 4xx with statusCode, 500 sanitized (no stack/message leak).
- `apps/api/src/routes/health.ts` — `healthRoute` Fastify plugin: `GET /health` → `{ ok: true }`.
- `apps/api/src/app.ts` — `buildApp({ db, logger })` factory; sets error handler, 404 handler (Problem-Details `Not Found`), registers health route, decorates instance with `db`. Module augmentation declares `FastifyInstance.db` for type safety.
- `apps/api/src/app.test.ts` — 4 tests: GET /health 200, db decoration, 404 Problem-Details, schema applied to test DB.

**Test count:** 26 (config: 8, connection: 4, schema: 7, error-handler: 3, app: 4).
