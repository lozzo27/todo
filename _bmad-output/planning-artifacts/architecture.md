---
stepsCompleted:
  - step-01-init
  - step-02-context
  - step-03-starter
  - step-04-decisions
  - step-05-patterns
  - step-06-structure
  - step-07-validation
  - step-08-complete
lastStep: 8
status: complete
completedAt: '2026-04-28'
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
documentCounts:
  prd: 1
  ux: 0
  research: 0
  projectDocs: 0
  projectContext: 0
projectType: greenfield
workflowType: 'architecture'
project_name: 'todo'
user_name: 'Dani'
date: '2026-04-28'
---

# Architecture Decision Document — todo

**Author:** Dani
**Date:** 2026-04-28

_This document builds collaboratively through step-by-step discovery. Sections are appended as we work through each architectural decision together._

## Project Context Analysis

### Requirements Overview

**Functional Requirements:**

24 FRs across 5 capability areas (Todo Management, List Views & Filtering, Persistence & Reliability, Feedback & Error Handling, Operability). The data model is a single `Todo` entity (text, completion status, creation timestamp). All operations are CRUD on this entity plus filter and bulk-clear views.

Architecturally significant patterns:

- **Optimistic UI with reconciliation** (FR16-17): client holds per-todo sync state (synced / pending / error). Implies a client-side state machine, not pure request-response.
- **Atomic, crash-resilient writes** (FR14): storage must survive abrupt termination without partial-write corruption.
- **Server-as-source-of-truth ordering** (FR7): cross-session ordering is consistent — server returns canonical order, client renders it.
- **Designed feedback states** (FR20): empty / loading / error are explicit UX states, not browser defaults.

**Non-Functional Requirements:**

7 selective categories with explicit exclusions. The load-bearing NFRs for architecture are:

- Performance: API p95 < 100 ms, UI feedback within next paint frame, TTI < 2 s, FE bundle < 200 KB gzipped.
- Reliability: zero data loss across `kill -9`, no orphans, atomic persistence, no migration-required-to-boot.
- Maintainability: ≥ 80 % FE/BE line coverage measured separately, single `npm test` command runs full pyramid, TypeScript strict, ESLint + Prettier enforced.
- Security baseline: input validation, output encoding, parameterized queries, localhost-only bind (`127.0.0.1`), no secrets in repo.
- Portability: macOS + Linux primary, Windows best-effort, no platform-specific binaries.
- Observability: stdout-only logging, no third-party APM.

Out of scope (will not influence architecture): scalability, SLA, DR, auth, i18n, compliance, rate-limiting.

**Scale & Complexity:**

- Primary technical domain: full-stack web (React SPA + Node REST + local persistence).
- Complexity level: **low**. Single user, single device, no concurrency to design for.
- Estimated architectural components: 3 — frontend SPA, backend API, persistence layer. Plus shared types if architect chooses type sharing.

### Technical Constraints & Dependencies

Constraints carried directly from the PRD:

- React (frontend), Node.js (backend) — locked.
- REST + JSON API style — locked. No GraphQL, no tRPC for v1.
- TypeScript `strict` mode (or equivalent) — locked.
- ESLint at `recommended` minimum, Prettier — locked.
- Vite is the default expectation; architect may override with rationale.
- Persistence: SQLite-WAL or atomic-write JSON — architect chooses.
- Server binds to `127.0.0.1` by default.
- Bundle < 200 KB gzipped — constrains FE library choices.
- No third-party error reporting (Sentry, etc.), no metrics export (Prometheus, OTel).
- Dependencies > 100 KB minified or < 1k weekly npm downloads require justification.

External dependencies: **none**. No paid APIs, no cloud services, no third-party auth, no SaaS platforms.

### Cross-Cutting Concerns Identified

1. **Optimistic UI and reconciliation** — affects data fetch/mutation, error handling, UI state representation, and retry semantics. Driven by FR16-17, FR19, NFR Performance.
2. **Persistence durability** — affects storage choice, write path design, and crash-test methodology. Driven by FR12-14, NFR Reliability.
3. **Single-command setup and run** — affects project structure (monorepo vs split), orchestration (Docker vs npm scripts), and developer-experience polish. Driven by FR21-23, Project Success.
4. **Test pyramid in a single command** — affects test runner choice (Vitest / Jest / Playwright / Cypress), coverage tooling, and FE/BE coordination. Driven by NFR Maintainability.
5. **Accessibility** — affects component-library selection, focus management, semantic HTML discipline, and live-region announcements. Driven by NFR Accessibility, FR24.
6. **Type safety FE ↔ BE** — not strictly required by the PRD but strongly implied by "TypeScript strict" + REST. Choice of type-sharing strategy (shared package, generated client, or duplicate-and-discipline) is a cross-cutting decision.

## Starter Template Evaluation

### Primary Technology Domain

Full-stack web (React SPA frontend + Node.js REST backend). PRD constraints fix the language/runtime stack — React + Node.js + TypeScript strict — and explicitly rule out GraphQL, tRPC, and Next.js. The work here is choosing _minimal_ scaffolding within those locks.

### Starter Options Considered

| Option | Status | Reason |
| --- | --- | --- |
| **T3 Stack** (`create-t3-app`) | ❌ rejected | Uses tRPC; PRD locks REST + JSON. Also Next.js based, which is overweight for a solo-local SPA. |
| **Next.js** (`create-next-app`) | ❌ rejected | SSR/SSG aren't valuable for solo-local. Adds bundle weight (Next runtime ≈ React runtime + extras), pushing the < 200 KB gzipped bar. |
| **RedwoodJS / Blitz / RemixRun** | ❌ rejected | Opinionated full-stack frameworks with GraphQL, full-stack RPC, or routing concerns we don't have. |
| **create-react-app** | ❌ rejected | Officially retired; not maintained; ecosystem has moved on. |
| **Vite official `react-ts` template** | ✅ selected for **frontend** | Minimal, maintained, matches PRD's "Vite default" stance. Sets TS, ESLint, HMR, Vitest-compatible. ~3 dependencies in scaffolded `package.json`. |
| **Fastify CLI** (`fastify generate`) | ⚠️ considered | Official, maintained. Sets autoload + plugin pattern. Fine, but adds structure (plugins, autoload) that's premature for a single-resource CRUD API. |
| **Hand-rolled minimal Fastify + TS** | ✅ selected for **backend** | ~50 LOC server. Full control, zero accidental complexity. Fastify chosen over Express for first-class TypeScript generics, built-in schema validation, structured logging. |

### Selected Approach: Composite — `create vite` (FE) + hand-rolled Fastify (BE) + npm workspaces (root)

**Rationale for selection:**

1. **Minimum surface area.** Every line of starter code is one we have to understand and maintain. Composing two narrow scaffolds beats a wide one.
2. **PRD compliance is built-in.** No starter brings tRPC/GraphQL/Next/auth surprise dependencies.
3. **Matches "boring primitives" guidance** from Project Risk Mitigation. Fastify and Vite are both well-trodden, well-documented, well-maintained.
4. **Supports single-command run + < 2 min peer demo.** npm workspaces lets `npm install` install both apps and `npm run dev` (or `npm start`) launch them in parallel via `concurrently` or `npm-run-all`.
5. **Type-sharing strategy unblocked.** Workspaces makes a `packages/shared` with FR1-FR24 contract types trivial — no symlinks, no path tricks.

### Initialization Commands

The repo will be initialized in this sequence (proposed first implementation story):

```bash
# At repo root — initialize npm workspaces
npm init -y
# Configure workspaces in root package.json: ["apps/web", "apps/api", "packages/shared"]

# Frontend
mkdir -p apps && cd apps
npm create vite@latest web -- --template react-ts
cd web && rm -rf .git  # workspace handles git at repo root

# Backend (hand-rolled, no CLI)
cd ../ && mkdir -p api && cd api
npm init -y
npm install fastify @fastify/cors
npm install -D typescript tsx @types/node vitest
# Author tsconfig.json, src/server.ts (~30 LOC), package.json scripts manually

# Shared types package
cd ../../ && mkdir -p packages/shared && cd packages/shared
npm init -y
# Author types.ts with Todo type, request/response shapes
```

The exact final `package.json` files and `tsconfig` configs will be defined in the project-structure step (Step 6) and the first implementation story.

### Architectural Decisions Provided by the Starter Composition

**Language & Runtime:**

- TypeScript with `strict: true` — established by Vite's `react-ts` template and replicated in BE/shared.
- Node.js LTS (current LTS as of project init).
- ES2020+ build target across the monorepo.

**Frontend Tooling:**

- Vite as build tool and dev server (HMR, fast cold start).
- React 18+ with the modern JSX transform.
- ESLint + the Vite template's flat-config setup, extended with project rules.
- No CSS framework decided yet — that decision is deferred to Step 4 (Architectural Decisions).

**Backend Tooling:**

- Fastify (chosen over Express for TS generics, built-in schema validation, structured pino logging).
- `@fastify/cors` for the dev-mode CORS between Vite dev server (`:5173`) and API (`:3000`).
- `tsx` for dev-mode running of TS without separate compilation step (replaces `ts-node`).

**Project Structure:**

- npm workspaces (built-in to npm 7+, no extra tool like Turborepo or Nx).
- `apps/web` (frontend), `apps/api` (backend), `packages/shared` (shared types). No `packages/utils` or other premature packages.

**Testing Framework:**

- **Vitest** as the unifying test runner — same syntax FE and BE, same config style, fast.
- **Playwright** for E2E (chosen over Cypress for: better TypeScript support, built-in test-trace UI, faster CI runs, official Microsoft maintenance). Only ≥ 1 E2E test required by NFR.
- Coverage via Vitest's `--coverage` flag (uses v8 under the hood); aggregated across FE and BE separately per NFR.

**Development Experience:**

- Single root `npm install` installs all workspaces.
- Root `npm run dev` runs both apps in parallel (via `concurrently` or `npm-run-all`).
- Root `npm test` runs lint + type-check + unit + integration + E2E across both workspaces.
- Hot reload on FE (Vite HMR) and BE (`tsx --watch`).

**Note:** Project initialization using these commands should be the **first implementation story** in the sprint plan.

## Core Architectural Decisions

### Decision Priority Analysis

**Critical decisions (block implementation):**

- Storage choice (SQLite-WAL vs atomic-write JSON) — selected SQLite-WAL.
- Frontend state-management for optimistic UI — selected TanStack Query.
- API endpoint structure — six REST endpoints + health.
- Single-command run mechanism — selected `npm run dev` canonical, `docker compose up` optional.

**Important decisions (shape architecture):**

- Validation library — zod (used for both API request validation and shared types/schemas).
- CSS approach — Tailwind, no component library.
- Schema design — single `todos` table, boolean `completed` column.
- Type-sharing strategy — `packages/shared` workspace, single source of truth.

**Deferred decisions (post-MVP, not committed):**

- Migration framework (revisit when a second schema change is needed).
- Whether to add a `completed_at` timestamp (currently boolean only).
- Whether to introduce a global UI state store (Zustand) if cross-cutting UI state grows.

### Data Architecture

**Storage: SQLite via `better-sqlite3` in WAL mode.**

Rationale: PRD's risk mitigation explicitly named SQLite-WAL as the default proven primitive. `better-sqlite3` is synchronous (simpler test code, no async transaction complexity). WAL mode is the canonical crash-safety primitive — survives `kill -9` mid-write per FR14 / NFR Reliability. Future multi-user vision evolves naturally with a real DB. Native binary cost is paid once at `npm install` and is well-supported across macOS/Linux/Windows.

**Schema (single `todos` table):**

```sql
CREATE TABLE IF NOT EXISTS todos (
  id          TEXT PRIMARY KEY,                 -- UUID v7 (sortable, unique)
  text        TEXT NOT NULL,
  completed   INTEGER NOT NULL DEFAULT 0,       -- 0|1 (SQLite bool convention)
  created_at  TEXT NOT NULL,                    -- ISO 8601 string
  CHECK (length(trim(text)) > 0),               -- enforces FR6 at the DB level
  CHECK (completed IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_todos_completed ON todos(completed);
```

Resolves the **completion-status boolean-vs-timestamp** PRD ambiguity: **boolean**. `completed_at` was considered but is not required by any FR; YAGNI.

For the multi-user vision (Phase 3+), schema would gain `user_id TEXT NOT NULL` with default fallback. Not added now (Rule of Three).

**Validation: zod.**

Used for: API request validation (Fastify integration via `fastify-type-provider-zod`), shared types in `packages/shared`, single source of truth for shape + validator. ~14 KB gzipped on FE — acceptable within 200 KB budget. Alternatives considered: `valibot` (smaller but smaller ecosystem), `ajv` (less ergonomic), `joi` (not TS-first).

**Migration: none for v1.** `CREATE TABLE IF NOT EXISTS` runs on app start. Numbered-file migration pattern documented in README for future evolution but not built now.

**Caching: none.** Single user, single device — no bottleneck.

### Authentication & Security

All security decisions are inherited as constraints from the PRD's NFR Security (Baseline Only) section:

- No authentication, sessions, or cookies. No CSRF concerns (no auth surface).
- Server binds `127.0.0.1` — never `0.0.0.0`. No accidental LAN exposure.
- Input validation: zod on every endpoint that accepts a body or query parameter.
- Output encoding: React's default escaping. No `dangerouslySetInnerHTML`.
- SQL safety: `better-sqlite3`'s `.prepare()` API is parameterized by default. String concatenation into SQL is forbidden.
- Secrets: `.gitignore` covers `apps/api/data.db`, `apps/api/data.db-wal`, `apps/api/data.db-shm`, and any `.env*` files.

No active decisions in this category — all positions are constraints.

### API & Communication Patterns

**Endpoints (six + health):**

```text
GET    /todos?filter=all|active|completed   List todos. Filter is server-side; defaults to all.
POST   /todos                               Create. Body: { text: string }
PATCH  /todos/:id                           Partial update. Body: { text?: string, completed?: boolean }
DELETE /todos/:id                           Delete one.
DELETE /todos?completed=true                Bulk clear all completed todos.
GET    /health                              Liveness probe. Returns 200 with { ok: true }.
```

Decisions:

- **PATCH (not PUT)** for partial updates — both FR2 (edit text) and FR3 (toggle completion) hit this single endpoint.
- **`DELETE /todos?completed=true`** for bulk clear — REST-correct, terser than a custom action endpoint.
- **Server-side filtering** — supports the multi-user vision; trivially fast at this scale.

**Error response shape (simplified Problem Details, RFC 7807-inspired):**

```json
{
  "title": "Validation failed",
  "detail": "text must not be empty",
  "errors": [{ "path": "text", "message": "must not be empty" }]
}
```

**HTTP status codes:**

- `200 OK` for successful read / update / delete.
- `201 Created` for successful create.
- `400 Bad Request` for validation failure (with `errors` array).
- `404 Not Found` for unknown todo ID.
- `500 Internal Server Error` for uncaught exceptions. Stack logged to stdout; never returned to client.

**API documentation: none beyond JSDoc + a routes-listing comment.** OpenAPI / Swagger is overkill for six endpoints in a personal project. The TypeScript types in `packages/shared` are the contract; Fastify route handlers carry their zod schemas inline.

### Frontend Architecture

**State management:**

- **TanStack Query (React Query)** for server state. Provides optimistic updates with rollback-on-error, per-mutation pending/error state, retry with backoff, and query invalidation — all required by FR16-19 and NFR Performance. ~13 KB gzipped.
- **`useState`** for ephemeral UI state (filter selection, edit-mode flag). No global UI store. Rule of Three — revisit if cross-cutting UI state grows beyond two pieces.

**CSS: Tailwind CSS, no component library.**

Rationale: lowest-friction path to a "considered aesthetic" without UX wireframes. Tailwind's runtime cost is ~10 KB gzipped post-PurgeCSS — well within budget. The app has ~6 components total (`App`, `TodoList`, `TodoItem`, `NewTodoInput`, `FilterBar`, `ClearCompletedButton`). A component library (shadcn, Radix, MUI) would add dep weight without proportionate value. Hand-rolled components with Tailwind classes plus proper semantic HTML hit the WCAG AA bar set in NFR Accessibility.

**Routing: none.** Single-screen app. URL stays at `/`. No `react-router-dom`.

**Performance optimization:**

- Vite's defaults handle bundle splitting and minification.
- React 18 concurrent features used by default.
- No code-splitting at this scale — one bundle is correct.
- Bundle size verified at every build via Vite's output report. If we exceed 200 KB gzipped, audit imports immediately.

### Infrastructure & Deployment

**Single-command run: `npm install && npm run dev` (canonical) + optional `docker compose up`.**

Trade-off considered: Docker is more portable but adds Docker as a setup prerequisite. npm scripts assume Node LTS — more universal. For "peer demo in <2 minutes," Node-only is more universal.

Implementation:

- Root `package.json` script `"dev": "concurrently \"npm:dev:web\" \"npm:dev:api\""`.
- `apps/web` Vite dev server on `:5173`.
- `apps/api` Fastify on `:3000`.
- Vite dev-mode proxy `'/api' -> 'http://localhost:3000'` so the FE talks to `/api/todos` without CORS concerns in dev.
- Optional `docker-compose.yml` runs both apps in containers + a named volume for the SQLite file. README documents both paths.

**Environment configuration:**

- `apps/api/src/config.ts` exports defaults (`PORT=3000`, `DB_PATH=./data.db`).
- `process.env.PORT`, `process.env.DB_PATH` override.
- No `.env` file required to run. Optional `.env.example` shipped for documentation.

**Logging: stdout via pino (Fastify default).**

- Fastify uses pino under the hood — structured JSON logging by default.
- Every request logged with method, path, status, duration.
- Uncaught exceptions logged with full stack trace.
- No third-party APM, no Sentry, per NFR Observability.

**CI/CD: none.** The "≥ 80 % coverage via local `npm test`" gate is local-only. No GitHub Actions, no automated deployment. The single `npm test` command is the entire quality gate.

**Scaling: N/A** — out of scope per NFR.

### Decision Impact Analysis

**Implementation sequence (informs sprint planning):**

1. **Project init story:** repo, npm workspaces, three `package.json`s, root scripts, base configs (`tsconfig`, ESLint, Prettier), `.gitignore`, README skeleton.
2. **Shared types story:** `packages/shared` with `Todo` type, request/response shapes, zod schemas.
3. **Backend foundation story:** Fastify server, SQLite + WAL setup, schema creation on boot, error-response middleware, health endpoint, structured logging.
4. **Backend CRUD endpoints story:** all six endpoints with zod validation and integration tests covering 100 % of endpoints (NFR).
5. **Frontend foundation story:** Vite + React + Tailwind + React Query setup, App component skeleton, designed empty / loading / error scaffolding.
6. **Frontend feature stories:** create, list, filter, toggle, edit, delete, clear-completed (one or two stories — `bmad-create-epics-and-stories` will split).
7. **E2E + polish story:** Playwright happy-path test, crash-test script, README finalization.

**Cross-component dependencies:**

- `packages/shared` blocks both `apps/web` and `apps/api` foundation work.
- Backend foundation blocks backend CRUD.
- Frontend foundation blocks all frontend feature stories.
- E2E story blocks on every other story being complete.

The above ordering is approximate; the epics-and-stories step (next phase after architecture) will refine sequence and split granularity.

## Implementation Patterns & Consistency Rules

### Pattern Categories Defined

The technology choices in Step 4 implicitly fix some patterns; this section makes them explicit and adds cross-cutting conventions for naming, structure, formats, and process. The goal is that any agent or developer implementing a story makes the same low-level choices a different agent would.

### Naming Patterns

**Database (SQLite):**

- Tables: `snake_case`, plural (`todos`, future `users`).
- Columns: `snake_case` (`created_at`, future `user_id`).
- Indexes: `idx_<table>_<columns>` (e.g., `idx_todos_completed`).
- Foreign keys (when added later): `<entity>_id`.

**API endpoints (REST):**

- Resource paths: lowercase, plural (`/todos`).
- Path parameters: `:id` (Fastify convention).
- Query parameters: `camelCase` matching JSON convention (`?completed=true`, `?filter=active`).
- No custom HTTP headers planned. If added later, the `X-` prefix is avoided per modern RFC guidance.

**Code (TypeScript / React):**

- React component files: `PascalCase.tsx` (`TodoList.tsx`, `NewTodoInput.tsx`).
- Non-component TS files: `kebab-case.ts` (`api-client.ts`, `format-date.ts`).
- React components, types, interfaces: `PascalCase`.
- Functions and variables: `camelCase`.
- Module-level constants: `UPPER_SNAKE_CASE` (e.g., `DEFAULT_PORT`).
- Test files: co-located, `<source>.test.ts(x)` (e.g., `TodoList.test.tsx`).

### Structure Patterns

**Project organization:**

- Tests are **co-located** with source (`*.test.ts(x)` next to the file under test). No `__tests__/` directories.
- Components organized **by feature** within `apps/web/src/components/`. No `containers/` vs `presentational/` split. Feature folders only emerge when a feature has ≥ 3 component files (Rule of Three).
- API client code in `apps/web/src/api/` — fetch wrappers, React Query hooks.
- Backend routes in `apps/api/src/routes/`. Database access in `apps/api/src/db/`.

**File structure (top-level):**

```text
apps/
  web/
    src/
      components/        React components
      api/               API client + React Query hooks
      styles/            Tailwind directives, global CSS
      App.tsx
      main.tsx
    index.html
    tsconfig.json
    vite.config.ts
  api/
    src/
      routes/            Fastify route handlers
      db/                SQLite setup + queries
      config.ts          Defaults + env override
      server.ts          Fastify bootstrap
    tsconfig.json
packages/
  shared/
    src/
      types.ts           Todo type, request/response shapes
      schemas.ts         zod schemas
    package.json
    tsconfig.json
package.json             Root: workspaces, scripts
tsconfig.base.json       Shared TS config
.eslintrc.cjs
.prettierrc
.gitignore
README.md
docker-compose.yml       Optional alternate run path
```

The complete file inventory is finalized in Step 6 (Project Structure).

### Format Patterns

**API response format:**

- **No wrapper.** Successful responses return the resource directly (e.g., `GET /todos` → `Todo[]`, `POST /todos` → `Todo`). React Query already wraps success/error state; double-wrapping is ceremony.
- Errors return Problem-Details shape (defined in Step 4 — API & Communication).
- Empty responses: `204 No Content` for `DELETE` operations succeeding with no body.

**Data exchange:**

- JSON field names: `camelCase` (`createdAt`, `completed`).
- Boolean values at the API layer: `true` / `false`. The repository layer translates to/from SQLite's `0` / `1`.
- Dates: ISO 8601 strings (e.g., `"2026-04-28T10:15:30.000Z"`). Generated server-side; clients never set creation timestamps.
- IDs: string UUIDs (UUID v7 — sortable). Generated server-side.
- `null` is the absence-of-value signal. `undefined` does not appear in JSON responses.

**Database row → API resource translation:**

The repository layer is responsible for translating between DB and API shapes:

| DB column | API field |
| --- | --- |
| `id` | `id` |
| `text` | `text` |
| `completed` (`0` / `1`) | `completed` (`false` / `true`) |
| `created_at` (ISO string) | `createdAt` (ISO string) |

This translation lives in `apps/api/src/db/todo-repository.ts` and is the single source of truth for shape mapping.

### Communication Patterns

**State management:**

- **Server state lives in React Query.** Every API resource has a query (`useTodos(filter)`) and mutations (`useCreateTodo`, `useToggleTodo`, etc.).
- Mutations use React Query's optimistic-update pattern: `onMutate` snapshots and applies, `onError` rolls back, `onSettled` invalidates.
- **UI state lives in `useState`.** Filter selection and edit-mode flag are local to the components that own them; lifted to the App component if shared.
- No Redux, no Zustand, no event bus. If global UI state grows beyond two pieces, revisit (Rule of Three).

**Per-todo sync state (synced / pending / error):**

This is a derived UI concept, not stored separately. Computed from React Query's mutation state per todo ID:

- `synced`: no in-flight mutation for this todo.
- `pending`: a mutation is in flight (`isPending` from React Query).
- `error`: the last mutation failed (`isError` from React Query) and has not been cleared by a successful retry.

Implementation: a small `useTodoSyncState(id)` hook reads from React Query's mutation cache. Mutations MUST set `mutationKey: ['todos', id]` (or `['todos']` for keyless mutations like bulk-clear) so the hook can filter via `useMutationState({ filters: { mutationKey: ['todos', id] }})`.

**Concurrent-mutation rollback policy (resolved 2026-04-29 in Epic 3 retro — was deferred 5x across Stories 1.4 / 2.1 / 2.2 / 2.3 / 3.1 / 3.2 reviews):**

Two or more mutations may be in flight simultaneously on overlapping cache keys (rapid toggle+edit, multi-row deletes, bulk-clear during a pending toggle). The naive snapshot-and-restore pattern can corrupt cache state: mutation B's `previous` snapshot includes A's optimistic write; if B fails after A, B's rollback restores A's optimistic state instead of the true pre-A baseline.

**Decision: snapshot-with-skip-if-stale rollback.**

- `onMutate`: snapshot the affected cache keys (current behavior — `snapshotTodosCaches`). Apply optimistic write. Record the **post-optimistic cache state per key** in the mutation context as `optimisticTarget` alongside `previous`.
- `onError`: for each `[key, snapshot]` in `previous`, read the current cache state. If `current === optimisticTarget[key]` (referential equality on the cache state at the time of the rollback), restore `snapshot`. Otherwise leave the cache untouched — a newer mutation has updated it, and last-writer-wins is correct.
- `onSettled`: `invalidateQueries({ queryKey: ['todos'] })` (current behavior). Server truth resolves any remaining divergence on next refetch.

Rejected alternatives:

1. **Per-mutation context-id with patch-level rollback** — elegant but foreign to React Query's snapshot-based API; significant rework across all 5 mutation hooks.
2. **Serialized mutation queue (one in-flight per key prefix)** — adds visible latency on rapid actions; NFR16 regression vs current.
3. **No client-side rollback (rebuild from server on error)** — loses optimistic UX guarantees; user sees their failed action briefly succeed then vanish on refetch; NFR16 violation.

**Filter-aware optimistic policy (resolved 2026-04-29 in Epic 3 retro — encodes the v1 limitation accepted in Story 3.1 AC6 + Task 5.8):**

Mutations apply uniformly to all matching `['todos', *]` caches via `setQueriesData({ queryKey: ['todos'] }, updater)`. The updater does NOT inspect cache key to enforce filter-eligibility (e.g., a `completed:true` row optimistically toggled is NOT removed from `['todos','active']`; an optimistic newly-created `completed:false` row IS inserted into `['todos','completed']`). Filter-eligibility convergence happens via `onSettled` refetch.

**Decision: optimistic-then-invalidate, not optimistic-then-filter.**

Phantom-row windows (a row visible in a filter cache where it doesn't belong) are bounded by `invalidateQueries` refetch latency — typical < 100ms localhost, < 500ms WAN. Acceptable for v1 per NFR16 reading ("immediate visual feedback within next paint frame" — feedback IS immediate; eventual consistency on filter eligibility is a separate concern).

**Interaction with `useTodoSyncState(id)` (Story 4.1):**

- A phantom row in a wrong-filter cache renders the row's normal sync-state cue (pending / error / synced) — the cue reflects the row's actual mutation state, not its filter eligibility.
- After `onSettled` refetch evicts the phantom from the wrong-filter cache, the cue becomes irrelevant for that view.
- On mutation failure: snapshot-with-skip-if-stale rollback restores the row in all caches that haven't been overwritten by a newer mutation; refetch corrects filter eligibility.

Story 4.1 specs MUST reference this policy when designing the visual transition for sync-state cues — particularly the "row visibly transitions through pending → error → vanish" sequence on a failed toggle that crosses filter eligibility, which is acceptable per v1.

### Process Patterns

**Error handling:**

- Backend: route handlers throw or return errors → centralized Fastify error handler converts to Problem-Details JSON. Errors never bubble to the client unformatted. 5xx responses include the response shape but never the stack; stacks go to stdout.
- Frontend: React Query catches → component reads `error` state → renders the error UI per FR18 / FR20. `console.error` is used for uncaught exceptions; `console.log` does not survive in production code (ESLint enforced).
- **No silent failures** — binding per FR18. Every error path either retries, surfaces a UI message, or both.

**Validation:**

- Same zod schemas used FE and BE, imported from `packages/shared`.
- Frontend: optimistic-side validation for fast feedback before sending the request.
- Backend: validation **always** runs server-side via `fastify-type-provider-zod`. Client-side validation is convenience, not security.
- Validation failures on the API return `400` with the Problem-Details `errors` array.

**Loading states:**

- Use React Query's `isLoading` / `isFetching` for read queries.
- Use `isPending` for mutations.
- The list view shows three distinct visual states (FR20): empty (no data, query succeeded), loading (initial fetch), error (query failed). All three are designed UI, not browser defaults.

**Logging:**

- Backend: pino structured JSON to stdout (Fastify default). Every request: method, path, status, duration. Uncaught exceptions: full stack at `error` level.
- Frontend: `console.error` only, for uncaught exceptions. No `console.log`, `console.debug`, or `console.warn` in committed code (ESLint rule `no-console: ["error", { "allow": ["error"] }]`).
- No third-party log shipping (NFR Observability).

**Retry semantics:**

- React Query mutation retry is **disabled by default** in favor of explicit user-initiated retry (FR19). Reason: silent automatic retries of mutations can produce surprising effects (e.g., duplicate creates).
- Exception: read queries retry automatically with React Query's default exponential backoff (3 attempts). Read failures are idempotent.

### Enforcement Guidelines

**All AI agents and the human implementer MUST:**

- Use the file-naming conventions above (PascalCase for components, kebab-case for non-component TS).
- Place tests co-located with source as `*.test.ts(x)`.
- Use camelCase JSON field names at the API boundary regardless of snake_case in the database.
- Define API request/response types in `packages/shared`. Never duplicate them in `apps/web` or `apps/api`.
- Use the project's zod schemas via `packages/shared`. Never write a parallel validator.
- Never silently swallow an error. Every catch block either re-throws, logs and re-throws, surfaces a UI message, or all three.
- Never write `console.log` in committed code. Use `console.error` for genuine uncaught exceptions only.
- Use parameterized SQL via `better-sqlite3`'s `.prepare()` — never string-concatenate user input into SQL.
- Use React's default JSX escaping. `dangerouslySetInnerHTML` is forbidden.

**Pattern enforcement:**

- ESLint flat-config with project rules; runs in `npm test`.
- Prettier formatting; runs in `npm test`.
- `tsc --noEmit` runs in `npm test` (TypeScript strict mode).
- BMad code-review skill checks every story against this pattern set.

### Pattern Examples

**Good — repository translates DB and API shapes:**

```ts
// apps/api/src/db/todo-repository.ts
import type { Todo } from "@todo/shared";

type TodoRow = { id: string; text: string; completed: 0 | 1; created_at: string };

const toApi = (row: TodoRow): Todo => ({
  id: row.id,
  text: row.text,
  completed: row.completed === 1,
  createdAt: row.created_at,
});
```

**Good — co-located test:**

```text
apps/web/src/components/TodoList.tsx
apps/web/src/components/TodoList.test.tsx
```

**Anti-pattern — duplicated types:**

```ts
// apps/api/src/types.ts
export type Todo = { id: string; text: string; /* ... */ };  // defined here
// apps/web/src/types.ts
export type Todo = { id: string; text: string; /* ... */ };  // AND here — drift incoming
```

**Anti-pattern — silent error:**

```ts
try {
  await createTodo(input);
} catch (e) {
  // swallowed — violates FR18
}
```

**Anti-pattern — string-concatenated SQL:**

```ts
db.exec(`INSERT INTO todos (text) VALUES ('${input.text}')`);  // injection vector
db.prepare("INSERT INTO todos (text) VALUES (?)").run(input.text);  // parameterized
```

## Project Structure & Boundaries

### Complete Project Directory Structure

```text
todo/
├── README.md                              Run command at top, project overview
├── package.json                           Root: workspaces array, all top-level scripts
├── package-lock.json
├── tsconfig.base.json                     Shared TS config (strict, ES2020+, paths)
├── eslint.config.js                       Flat-config; rules for TS, React, a11y, no-console
├── .prettierrc
├── .gitignore                             node_modules, dist, *.db, *.db-wal, *.db-shm, .env*
├── .nvmrc                                 Node LTS version pin
├── docker-compose.yml                     Optional alternate run path (web + api + volume)
│
├── apps/
│   ├── web/                               ─── Frontend SPA (React + Vite + Tailwind) ───
│   │   ├── package.json
│   │   ├── tsconfig.json                  Extends ../../tsconfig.base.json
│   │   ├── vite.config.ts                 Build config + dev proxy /api → :3000
│   │   ├── index.html
│   │   ├── public/
│   │   │   └── favicon.svg
│   │   └── src/
│   │       ├── main.tsx                   Entry: ReactDOM.createRoot, providers
│   │       ├── App.tsx                    Root component, query client setup
│   │       ├── App.test.tsx
│   │       ├── styles/
│   │       │   └── index.css              Tailwind directives + global styles
│   │       ├── api/
│   │       │   ├── client.ts              Fetch wrapper: base URL, JSON, typed errors
│   │       │   ├── client.test.ts
│   │       │   ├── todos.ts               useTodos, useCreateTodo, useUpdateTodo, useDeleteTodo, useClearCompleted
│   │       │   ├── todos.test.ts          MSW-mocked tests for each hook
│   │       │   └── sync-state.ts          useTodoSyncState — derives synced/pending/error per id
│   │       └── components/
│   │           ├── TodoList.tsx
│   │           ├── TodoList.test.tsx
│   │           ├── TodoItem.tsx           Inline edit, toggle, delete, sync-state visual
│   │           ├── TodoItem.test.tsx
│   │           ├── NewTodoInput.tsx
│   │           ├── NewTodoInput.test.tsx
│   │           ├── FilterBar.tsx          all / active / completed
│   │           ├── FilterBar.test.tsx
│   │           ├── ClearCompletedButton.tsx
│   │           ├── EmptyState.tsx         "No todos yet — add your first one."
│   │           ├── LoadingState.tsx
│   │           └── ErrorState.tsx
│   │
│   └── api/                               ─── Backend (Fastify + better-sqlite3) ───
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/
│       │   ├── server.ts                  Fastify bootstrap, plugin registration
│       │   ├── server.test.ts             Smoke test: server starts, /health responds
│       │   ├── config.ts                  PORT, DB_PATH defaults + env override
│       │   ├── error-handler.ts           Centralized Problem-Details handler
│       │   ├── error-handler.test.ts
│       │   ├── routes/
│       │   │   ├── todos.ts               All 6 todo endpoints
│       │   │   ├── todos.test.ts          Integration tests for every endpoint (FR coverage)
│       │   │   └── health.ts              GET /health
│       │   └── db/
│       │       ├── connection.ts          better-sqlite3 open + WAL pragma
│       │       ├── schema.ts              CREATE TABLE IF NOT EXISTS statements
│       │       ├── todo-repository.ts     Prepared statements + DB↔API translation
│       │       └── todo-repository.test.ts
│       └── data.db                        Created on first run; NOT committed
│
├── packages/
│   └── shared/                            ─── Shared types & schemas (FE+BE) ───
│       ├── package.json                   Name: @todo/shared
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts                   Re-exports
│           ├── types.ts                   Todo, CreateTodoRequest, UpdateTodoRequest, FilterValue, ProblemDetails
│           ├── schemas.ts                 zod schemas for the above
│           └── schemas.test.ts            Schema correctness tests
│
└── e2e/                                   ─── End-to-end tests (Playwright) ───
    ├── package.json                       Workspace; @playwright/test as dep
    ├── playwright.config.ts               webServer config starts both apps
    ├── tsconfig.json
    └── tests/
        └── happy-path.spec.ts             create → toggle → edit → filter → clear (≥1 E2E per NFR)
```

### Architectural Boundaries

**API boundary (HTTP REST):**

The frontend talks to the backend exclusively through six endpoints + health (defined in Step 4 — API & Communication). No other communication channel exists — no WebSockets, no Server-Sent Events, no shared filesystem. In dev, Vite's proxy makes the boundary transparent (`fetch('/api/todos')` works); in any production-style deployment, the boundary becomes explicit.

**Component boundary (frontend):**

- `App.tsx` owns the global UI state (current filter) and wires the React Query provider.
- `TodoList.tsx` reads from `useTodos(filter)`, renders `TodoItem` per row, handles empty/loading/error states.
- `TodoItem.tsx` is self-contained: it knows its own todo, manages its own edit mode, and wires its own mutations via `useUpdateTodo`, `useDeleteTodo`. No prop-drilling of mutation handlers.
- `NewTodoInput.tsx`, `FilterBar.tsx`, `ClearCompletedButton.tsx` are leaf components communicating via callbacks for UI events and via React Query for mutations.

**Service boundary (backend):**

- `routes/` are thin — parse request, call repository, return response. Validation via the zod plugin happens before the handler runs.
- `db/todo-repository.ts` is the only place SQL exists. All DB↔API translation lives here.
- `error-handler.ts` is the only place that converts thrown errors to HTTP responses.
- No service layer between routes and repository — for six endpoints, that abstraction is premature (Rule of Three).

**Data boundary:**

- `apps/api/data.db` is the only persistent state. No filesystem caches, no in-memory caches.
- WAL files (`data.db-wal`, `data.db-shm`) sit beside the DB; both ignored by git.
- Schema lives in `db/schema.ts` and is applied on every server start (idempotent CREATE-IF-NOT-EXISTS).

### Requirements to Structure Mapping

**Todo Management (FR1-6):**

| FR | Lives in |
| --- | --- |
| FR1 — create | `NewTodoInput.tsx`, `routes/todos.ts` (POST), `todo-repository.ts` (insert) |
| FR2 — edit text | `TodoItem.tsx` (inline edit), `routes/todos.ts` (PATCH), `todo-repository.ts` (update) |
| FR3 — toggle completion | `TodoItem.tsx`, `routes/todos.ts` (PATCH), `todo-repository.ts` |
| FR4 — delete | `TodoItem.tsx` (delete button), `routes/todos.ts` (DELETE), `todo-repository.ts` |
| FR5 — Todo shape | `packages/shared/src/types.ts`, `apps/api/src/db/schema.ts` |
| FR6 — reject empty text | `packages/shared/src/schemas.ts` (zod), `apps/api/src/db/schema.ts` (DB `CHECK`) |

**List Views & Filtering (FR7-11):**

| FR | Lives in |
| --- | --- |
| FR7 — list ordering | `todo-repository.ts` (`ORDER BY created_at ASC`) |
| FR8 — filter all/active/completed | `FilterBar.tsx`, `routes/todos.ts` (GET with `filter` query param), `todo-repository.ts` |
| FR9 — clear all completed | `ClearCompletedButton.tsx`, `routes/todos.ts` (DELETE with `completed=true`) |
| FR10 — default to "all" on cold load | `App.tsx` (initial state) |
| FR11 — visual distinction for completed | `TodoItem.tsx` (Tailwind classes) |

**Persistence & Reliability (FR12-15):**

| FR | Lives in |
| --- | --- |
| FR12 — persist on every write | `todo-repository.ts` (synchronous prepared statements) |
| FR13 — restore on restart | Native SQLite behavior; smoke test in `server.test.ts` |
| FR14 — atomic, no partial-write corruption | `db/connection.ts` (`PRAGMA journal_mode=WAL;`) |
| FR15 — reject invalid writes | `schemas.ts` (zod) + `schema.ts` (DB CHECK) |

**Feedback & Error Handling (FR16-20):**

| FR | Lives in |
| --- | --- |
| FR16 — immediate visual feedback | `api/todos.ts` (React Query `onMutate` optimistic updates) |
| FR17 — synced/pending/error states | `api/sync-state.ts` (`useTodoSyncState`), `TodoItem.tsx` (visual rendering) |
| FR18 — surface errors, no silent failures | `error-handler.ts` (BE), `ErrorState.tsx` + per-todo error UI in `TodoItem.tsx` (FE) |
| FR19 — retry without re-entering data | React Query mutation `error` exposes retry; UI button calls `mutate()` again |
| FR20 — designed empty/loading/error states | `EmptyState.tsx`, `LoadingState.tsx`, `ErrorState.tsx` |

**Operability (FR21-24):**

| FR | Lives in |
| --- | --- |
| FR21 — single-command run | Root `package.json` scripts (`dev`, `start`), optional `docker-compose.yml` |
| FR22 — predictable data file location | `apps/api/src/config.ts` (`DB_PATH` default), README documents it |
| FR23 — prominent README run command | `README.md` (run command in first 30 lines) |
| FR24 — keyboard for all primary actions | Every component; ESLint `jsx-a11y` plugin enforces |

### Integration Points

**Internal communication:**

- Frontend ↔ Backend: HTTP REST + JSON over `localhost`. In dev, Vite proxy collapses `:5173/api/*` to `:3000/*`.
- Backend ↔ Database: synchronous prepared statements via `better-sqlite3`. No connection pool needed (single-process, single-user).
- `packages/shared` is consumed by both `apps/web` and `apps/api` via npm workspace symlinks. The published name is `@todo/shared`.

**External integrations:**

None. This is a deliberately closed system. No third-party APIs, no auth provider, no analytics, no payment, no email.

**Data flow (canonical example: "user creates a todo"):**

1. User types text in `NewTodoInput`, presses Enter.
2. Component-level zod validation (from `packages/shared`) — instant feedback if invalid.
3. `useCreateTodo()` mutation fires:
   - `onMutate`: optimistically inserts a `Todo` with a temp-ID into the React Query cache, marks state `pending`.
   - Sends `POST /api/todos` with `{ text }`.
4. Vite proxies `/api/*` verbatim to `http://localhost:3000/api/todos` (no rewrite — dev and single-port share the unconditional `/api` prefix).
5. Fastify route handler:
   - zod validates request body.
   - Calls `todoRepository.create({ text })`.
   - `todo-repository.ts` runs prepared `INSERT`, returns the new row translated to API shape.
   - Handler returns `201` with the `Todo` body.
6. Back in React Query: `onSuccess` reconciles temp-ID record with real ID; mutation state becomes `synced`.
7. On error: `onError` rolls back, mutation state becomes `error`, `TodoItem` (or a toast) renders an error with retry affordance.

### File Organization Patterns

**Configuration files:**

- Root: `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `package.json`, `docker-compose.yml`.
- Per workspace: each app has its own `tsconfig.json` (extending base) and `package.json` (declaring its scripts and deps).

**Source organization:**

- Co-located tests next to source (`*.test.ts(x)`).
- No `index.ts` re-export barrels except in `packages/shared` (which acts as a published package).
- Imports use relative paths within a workspace; cross-workspace imports use the workspace name (`@todo/shared`).

**Test organization:**

- Unit tests: co-located, run via Vitest (`apps/web`, `apps/api`, `packages/shared`).
- Integration tests: co-located in `apps/api/src/routes/*.test.ts` (uses Fastify's `inject` for in-process testing) and `apps/api/src/db/*.test.ts` (uses an in-memory SQLite for speed).
- E2E tests: separate workspace (`e2e/tests/*.spec.ts`), Playwright-orchestrated, real-process server.

**Asset organization:**

- `apps/web/public/` for static assets served at root (favicon).
- `apps/web/src/styles/` for global CSS / Tailwind directives.
- No inline `<style>` blocks; no asset imports outside `public/` or `src/styles/`.

### Development Workflow Integration

**Development server:**

- `npm run dev` from root invokes `concurrently` to run `apps/web` (Vite on `:5173`) and `apps/api` (`tsx --watch src/server.ts` on `:3000`).
- HMR works on FE (Vite); BE auto-restarts on file change (`tsx --watch`).
- Browser opens automatically to `http://localhost:5173`.

**Build process:**

- `npm run build` invokes per-workspace `build` scripts.
- `apps/web`: `vite build` produces `dist/` with hashed bundles. Bundle size verified against the < 200 KB gzipped target.
- `apps/api`: `tsc` compiles to `dist/` (typed JavaScript). No bundling — Node loads the JS directly.
- `packages/shared`: `tsc` produces `dist/` with `.js` and `.d.ts`.

**Production-style run (post-build):**

- `apps/web/dist/` is served as static files. For solo-local, `apps/api` serves them directly via `@fastify/static` plugin (single-port deployment).
- `npm start` from root builds both workspaces and runs the API server, which serves the SPA and the API from a single port.

**Deployment:**

Out of scope per PRD — solo-local. The build artifacts (`dist/` directories) are sufficient if a deployment is ever desired.

## Architecture Validation Results

### Coherence Validation ✅

**Decision compatibility:**

All technology choices compose without conflict: Vite + React 18 + TypeScript strict + Tailwind + TanStack Query + Fastify + better-sqlite3 (WAL) + zod + Vitest + Playwright. Each pair is widely deployed in production. Bundle target (< 200 KB gzipped) verified-feasible — React 18 (~45 KB) + React Query (~13 KB) + Tailwind (~10 KB post-purge) + zod (~14 KB) + app code leaves ~120 KB headroom.

**Pattern consistency:**

- Naming conventions (camelCase JSON / snake_case DB / PascalCase components / kebab-case TS files) are enforceable via ESLint + lint rules.
- Co-located tests align with Vitest defaults.
- "No barrel `index.ts` files" with the documented exception for `packages/shared` is internally coherent.

**Structure alignment:**

- npm workspaces (4 packages: `apps/web`, `apps/api`, `packages/shared`, `e2e`) supports the single-`npm install`, single-`npm test` pattern.
- Vite dev proxy `/api → :3000` aligns with the FE client's relative `/api/*` paths.
- Production single-port via `@fastify/static` is feasible because `apps/web/dist/` is purely static after `vite build`.

### Requirements Coverage Validation ✅

**Functional Requirements (24 total):**

All 24 FRs have explicit file-level mappings (see Requirements to Structure Mapping in Step 6). Every FR is implementable with the documented decisions and patterns.

**Non-Functional Requirements (7 categories + N/A list):**

| NFR Category | Architectural support |
| --- | --- |
| Performance | Vite bundle splitting, React Query efficient re-renders, Fastify high throughput, sub-100 ms achievable on local SQLite |
| Reliability & Durability | SQLite WAL mode handles `kill -9` mid-write; atomic per-statement writes; smoke test in `server.test.ts` covers restart |
| Accessibility | `eslint-plugin-jsx-a11y`, semantic HTML, manual discipline; `aria-live` for state-change announcements |
| Maintainability & Code Quality | ESLint + Prettier + `tsc --noEmit` + Vitest + Playwright in single `npm test`; coverage measured per workspace |
| Security (baseline) | `better-sqlite3` parameterized queries, React default escaping, server bind to `127.0.0.1`, `.gitignore` covers `*.db*` and `.env*` |
| Portability | npm + Node LTS portable to macOS/Linux/Windows; `better-sqlite3` ships prebuilt binaries for all three |
| Observability | pino structured stdout via Fastify default; no third-party APM per NFR |

### Implementation Readiness Validation ✅

**Decision completeness:**

Every critical and important decision documented with rationale. Versions deferred to init-story pinning (intentional — pin at init, not at architecture-write time).

**Structure completeness:**

Complete file tree documented. Every FR maps to a specific file or set of files. Component boundaries explicit. No undefined module placement.

**Pattern completeness:**

Naming, structure, format, communication, and process patterns all covered. Anti-patterns documented with correct examples.

### Gap Analysis Results

**Critical gaps:** None.

**Important gaps:**

- UUID v7 library not pinned — `crypto.randomUUID()` produces v4 (not sortable). Resolution: add `uuidv7` package to `apps/api` in the init story.
- Init-story deps not yet enumerated (`concurrently` for root, `msw` for web, `fastify-type-provider-zod` and `@fastify/static` for api). Resolution: complete dep list will be the init story's first task.

**Nice-to-have gaps:**

- Multi-tab concurrency: architecture inherits PRD ambiguity. Two tabs editing the same todo will race on the server; no conflict detection. Known limitation; acceptable for solo-local; add `updated_at` column later if ever cared about.
- Refresh during a pending mutation: React Query state is lost; server state is truth on next read. Documented limitation.
- Error UI per-todo visuals: architecture says "TodoItem renders error state" but no wireframe. Implementation-time decision.

### Validation Issues Addressed

The important gaps above are flagged in the architecture for consumption by the epics-and-stories step. None block the architecture from being declared complete.

### Architecture Completeness Checklist

#### Requirements Analysis

- [x] Project context thoroughly analyzed
- [x] Scale and complexity assessed (low complexity, full-stack web)
- [x] Technical constraints identified (locked from PRD)
- [x] Cross-cutting concerns mapped (6 identified)

#### Architectural Decisions

- [x] Critical decisions documented with rationale
- [x] Technology stack fully specified
- [x] Integration patterns defined
- [x] Performance considerations addressed

#### Implementation Patterns

- [x] Naming conventions established (DB / API / code)
- [x] Structure patterns defined (co-located tests, by-feature components)
- [x] Communication patterns specified (React Query for server state, useState for UI)
- [x] Process patterns documented (error handling, validation, retry)

#### Project Structure

- [x] Complete directory structure defined
- [x] Component boundaries established
- [x] Integration points mapped
- [x] Requirements-to-structure mapping complete (all 24 FRs)

### Architecture Readiness Assessment

**Overall status:** READY FOR IMPLEMENTATION

**Confidence level:** **High.** Architecture is internally coherent, covers all 24 FRs and all NFRs, has file-level mapping for every requirement, and defines all conflict points an AI agent or human developer would encounter.

**Key strengths:**

- Boring-tech bias — every choice is a well-trodden primitive.
- Tight scope match — no over-engineering for non-existent multi-user / scale concerns.
- Consistent test story — single command, single runner pattern, full pyramid.
- Type-sharing solved by `packages/shared` — no FE/BE drift.
- Crash-resilience anchored in SQLite WAL, not hand-rolled.

**Areas for future enhancement:**

- Add `updated_at` column when multi-tab or multi-user concurrency becomes real.
- Add a migration framework (numbered SQL files) when a second schema change is needed (Rule of Three).
- Add structured FE logging (Sentry-equivalent) if the app ever ships beyond solo-local.
- Consider Storybook or visual regression testing if UX iteration accelerates.

### Implementation Handoff

**AI agent guidelines:**

- Follow architectural decisions exactly as documented in Step 4.
- Use implementation patterns consistently (Step 5).
- Respect the project structure and component boundaries (Step 6).
- Refer to this document for every architectural question; do not reinvent.
- The PRD is the capability contract; this architecture is the technical contract. Both are binding.

**First implementation priority:**

The init story (Story 1) executes the initialization commands documented in Step 3 (Starter Template Evaluation), enumerates the full dep list including `concurrently`, `msw`, `fastify-type-provider-zod`, `@fastify/static`, `uuidv7`, and produces the complete tree from Step 6 (Project Structure) including all empty placeholder files.
