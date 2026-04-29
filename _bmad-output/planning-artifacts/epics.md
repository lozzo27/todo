---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-create-stories
  - step-04-final-validation
status: complete
completedAt: '2026-04-28'
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/architecture.md
project_name: 'todo'
date: '2026-04-28'
---

# todo — Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for `todo`, decomposing the requirements from the PRD and Architecture into implementable stories. No UX Design document exists for this project; visual decisions are governed by the architecture's Tailwind + no-component-library defaults and resolved at implementation time.

## Requirements Inventory

### Functional Requirements

#### Todo Management

- **FR1:** User can create a new todo by providing text and confirming the action.
- **FR2:** User can edit the text of an existing todo.
- **FR3:** User can toggle a todo between active and completed states.
- **FR4:** User can delete an individual todo.
- **FR5:** Each todo carries a textual description, a completion status, and a creation timestamp.
- **FR6:** System rejects creation or edit of a todo whose text is empty or whitespace-only.

#### List Views & Filtering

- **FR7:** User can view all todos in a single list whose ordering is consistent across sessions.
- **FR8:** User can filter the visible list to show only active todos, only completed todos, or all todos.
- **FR9:** User can clear all completed todos in a single action.
- **FR10:** System defaults to the "all todos" view on cold load.
- **FR11:** Completed todos are visually distinguishable from active todos while remaining inline in the list.

#### Persistence & Reliability

- **FR12:** System persists every confirmed create, edit, toggle, and delete to durable local storage.
- **FR13:** System restores the exact prior state of every todo on application restart.
- **FR14:** System maintains data integrity through abrupt termination (process kill, host restart) without partial-write corruption or orphan records.
- **FR15:** System rejects writes that would violate data-integrity rules and reports the rejection to the user.

#### Feedback & Error Handling

- **FR16:** User receives immediate visual feedback for create, edit, toggle, and delete actions, with eventual confirmation that the change has been persisted.
- **FR17:** System visually distinguishes between *synced*, *pending*, and *error* states for individual todos.
- **FR18:** System surfaces backend or network errors to the user with an actionable message; no error is silently swallowed.
- **FR19:** User can retry a failed action without re-entering any data.
- **FR20:** System renders distinct visual states for an empty list, a loading list, and a list-load failure.

#### Operability

- **FR21:** Operator can run the application locally with a single documented command, requiring no manual configuration.
- **FR22:** Operator can locate the persistent data file at a documented, predictable location on the host filesystem.
- **FR23:** README documents the run command prominently and accurately reflects the actual setup procedure.
- **FR24:** User can perform every primary action (create, edit, toggle, delete, filter, clear-completed) via keyboard alone.

### NonFunctional Requirements

#### Performance

- **NFR1:** API and UI interactions meet sub-100 ms p95 perceived latency on the local environment.
- **NFR2:** Time to Interactive < 2 s on cold load (Lighthouse, local).
- **NFR3:** Frontend JS bundle ≤ 200 KB gzipped (verified at every build).
- **NFR4:** Optimistic UI must produce visible feedback within the next paint frame, regardless of server round-trip time.

#### Reliability & Durability

- **NFR5:** Zero data loss for all confirmed writes across `SIGTERM`, `SIGKILL`, and host abrupt restart.
- **NFR6:** At least 10 successive crash-and-recover cycles must show 100 % retention.
- **NFR7:** No partial-write corruption under any failure mode.
- **NFR8:** No orphan records — persistence-layer changes are atomic.
- **NFR9:** Application starts cleanly from any persisted state (no migration-required-to-boot).

#### Accessibility

- **NFR10:** WCAG 2.1 Level AA across keyboard, focus, semantics, color contrast, screen-reader announcements.
- **NFR11:** Full keyboard operability for every primary action; visible focus indicators on every interactive element.

#### Maintainability & Code Quality

- **NFR12:** ≥ 80 % line coverage on frontend and backend, measured separately.
- **NFR13:** Single `npm test` command runs lint + type-check + unit + integration + E2E and exits 0 on a clean clone.
- **NFR14:** TypeScript `strict` mode (or equivalent), ESLint at `recommended` minimum, Prettier formatting enforced.
- **NFR15:** No commented-out code on main branch; TODO markers only when paired with a tracked issue or story reference.
- **NFR16:** Code-review gate — every story passes the BMad code-review skill before being marked done.
- **NFR17:** Dependencies > 100 KB minified or < 1k weekly npm downloads require a justification in the PR description.

#### Security (Baseline)

- **NFR18:** Server-side input validation on every endpoint that accepts a body or query parameter (via shared zod schemas).
- **NFR19:** Output encoding via React's default escaping; `dangerouslySetInnerHTML` is forbidden.
- **NFR20:** All SQL queries are parameterized via `better-sqlite3.prepare()`; never string-concatenate user input into SQL.
- **NFR21:** No secrets in repo; `.gitignore` covers `*.db`, `*.db-wal`, `*.db-shm`, `.env*`.
- **NFR22:** Server binds `127.0.0.1` by default — never `0.0.0.0`. No accidental LAN exposure.

#### Portability

- **NFR23:** Application runs on macOS and Linux out of the box; Windows support is best-effort.
- **NFR24:** No platform-specific binaries committed to the repo.

#### Observability

- **NFR25:** Backend logs every API request to stdout as structured JSON: timestamp, method, path, status, duration (pino default).
- **NFR26:** Backend logs uncaught exceptions with full stack trace at `error` level.
- **NFR27:** Frontend logs uncaught errors via `console.error` only. No `console.log` survives in committed code.

#### Out-of-scope NFR categories (recorded for traceability)

- Scalability, availability/SLA, disaster recovery/backup, authentication/authorization, internationalization, compliance (GDPR/HIPAA/PCI-DSS/SOC 2), rate limiting — all explicitly N/A per PRD.

### Additional Requirements

These are technical implementation requirements derived from the Architecture document. They affect epic scoping and story acceptance criteria.

#### Project scaffolding (drives init / foundation stories)

- **AR1:** Initialize repo with npm workspaces; four workspaces — `apps/web`, `apps/api`, `packages/shared`, `e2e`.
- **AR2:** Scaffold frontend via `npm create vite@latest web -- --template react-ts`.
- **AR3:** Hand-roll backend as a minimal Fastify + TypeScript server (no `fastify-cli` scaffolder).
- **AR4:** Root `package.json` provides aggregated scripts: `dev`, `build`, `test`, `lint`, `typecheck`, `start`.
- **AR5:** Base configs at repo root: `tsconfig.base.json`, `eslint.config.js` (flat config), `.prettierrc`, `.gitignore`, `.nvmrc`.
- **AR6:** Vite dev proxy `/api → http://localhost:3000` configured in `apps/web/vite.config.ts`.
- **AR7:** Optional `docker-compose.yml` provided at repo root as alternate run path.

#### Required dependencies (install during init story)

- **AR8:** Backend runtime — `fastify`, `better-sqlite3`, `zod`, `fastify-type-provider-zod`, `@fastify/cors`, `@fastify/static`, `uuidv7`.
- **AR9:** Backend dev — `typescript`, `tsx`, `vitest`, `@types/node`, `@types/better-sqlite3`.
- **AR10:** Frontend runtime — `react`, `react-dom`, `@tanstack/react-query`, `zod`, `@todo/shared`.
- **AR11:** Frontend dev — `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `postcss`, `autoprefixer`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `msw`, `eslint`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react`, `eslint-plugin-react-hooks`.
- **AR12:** E2E runtime — `@playwright/test`.
- **AR13:** Root dev — `concurrently`, `prettier`.

#### API contract (drives backend route stories)

- **AR14:** Six endpoints + health: `GET /todos?filter=all|active|completed`, `POST /todos`, `PATCH /todos/:id`, `DELETE /todos/:id`, `DELETE /todos?completed=true`, `GET /health`.
- **AR15:** Error response shape — simplified Problem-Details: `{ title: string, detail?: string, errors?: { path: string, message: string }[] }`.
- **AR16:** Server-side filtering on `GET /todos` (not client-side).
- **AR17:** `PATCH /todos/:id` allows partial updates (text only, completed only, or both in same request).

#### Database schema (drives schema and repository stories)

- **AR18:** Single `todos` table — `id TEXT PRIMARY KEY`, `text TEXT NOT NULL` with `CHECK length(trim(text)) > 0`, `completed INTEGER NOT NULL DEFAULT 0` with `CHECK completed IN (0,1)`, `created_at TEXT NOT NULL` (ISO 8601).
- **AR19:** Index `idx_todos_completed` on `completed` column.
- **AR20:** SQLite WAL mode set via `PRAGMA journal_mode=WAL` on connection open.
- **AR21:** Schema applied via idempotent `CREATE TABLE IF NOT EXISTS` on every server start.
- **AR22:** UUID v7 IDs generated server-side via `uuidv7` package; client never sets IDs or timestamps.
- **AR23:** Repository layer (`apps/api/src/db/todo-repository.ts`) translates between DB shape (snake_case, 0/1 booleans) and API shape (camelCase, true/false booleans).

#### Frontend architecture (drives FE foundation and feature stories)

- **AR24:** TanStack Query (React Query) owns all server state. `useState` owns ephemeral UI state. No global UI state store for v1.
- **AR25:** Optimistic UI via React Query `onMutate` snapshot/apply, `onError` rollback, `onSettled` invalidation pattern.
- **AR26:** React Query mutation retry disabled by default; user-initiated retry via UI per FR19. Read queries retry with React Query default.
- **AR27:** `useTodoSyncState(id)` hook derives synced/pending/error per todo from React Query mutation cache (FR17).
- **AR28:** Tailwind CSS for styling. No component library (no shadcn, Radix, MUI). Hand-rolled accessible components.
- **AR29:** No client-side routing. App stays on `/`.

#### Cross-cutting patterns (every story respects these)

- **AR30:** Naming conventions — camelCase JSON at API / snake_case in DB / PascalCase React components / kebab-case non-component TS files.
- **AR31:** Tests co-located with source as `*.test.ts(x)`. No `__tests__/` directories.
- **AR32:** No barrel `index.ts` files except in `packages/shared` (single re-export point for the shared package).
- **AR33:** ESLint rule `no-console: ["error", { "allow": ["error"] }]` — `console.log` is forbidden in committed code.
- **AR34:** Shared types and zod schemas live in `packages/shared` and are imported as `@todo/shared`. Never duplicated in `apps/web` or `apps/api`.

#### Operability (drives operability story)

- **AR35:** Single root `npm install` installs all workspaces.
- **AR36:** Root `npm run dev` runs FE (Vite on `:5173`) and BE (`tsx --watch` on `:3000`) in parallel via `concurrently`.
- **AR37:** Root `npm start` builds and runs single-port production-style server (BE serves `apps/web/dist/` via `@fastify/static`).
- **AR38:** SQLite database file at `apps/api/data.db`; documented in README.
- **AR39:** README documents the run command in the first 30 lines and accurately reflects the working setup.

### UX Design Requirements

**Not applicable.** No UX Design document exists for this project. Visual and interaction details are governed by:

- The PRD's Accessibility Level section (WCAG 2.1 AA, keyboard, semantics, contrast, aria-live).
- The Architecture's Tailwind-no-component-library default.
- Story-level acceptance criteria where specific visual states are required (empty / loading / error / strikethrough+muted for completed).

If wireframes or a style guide are produced later via `bmad-create-ux-design`, this section will be backfilled and downstream stories may need refinement.

### FR Coverage Map

| FR | Epic | Notes |
| --- | --- | --- |
| FR1 — create | Epic 1 | Foundational create flow |
| FR2 — edit text | Epic 2 | Inline edit on existing todo |
| FR3 — toggle complete | Epic 2 | Checkbox interaction |
| FR4 — delete | Epic 2 | Delete affordance |
| FR5 — Todo shape | Epic 1 | Schema + shared types |
| FR6 — reject empty | Epic 1 | zod + DB CHECK from day one |
| FR7 — list ordering | Epic 1 | Server-side `ORDER BY` |
| FR8 — filter | Epic 3 | Server-side filter param |
| FR9 — clear completed | Epic 3 | Bulk DELETE |
| FR10 — default to "all" | Epic 1 | Initial state on cold load |
| FR11 — visual distinction for completed | Epic 2 | Required when toggle exists |
| FR12 — persist writes | Epic 1 | Foundational |
| FR13 — restore on restart | Epic 1 | Foundational |
| FR14 — atomic writes / no corruption | Epic 1 | WAL mode set in foundation story |
| FR15 — reject invalid writes | Epic 1 | zod + DB CHECK |
| FR16 — immediate visual feedback | Epic 1 (create), reused in Epic 2 / 3 | Optimistic UI pattern established once |
| FR17 — synced / pending / error states | Epic 4 | Full visualization layer |
| FR18 — surface errors | Epic 4 | No silent failures |
| FR19 — retry without re-entering data | Epic 4 | Retry UI |
| FR20 — empty / loading / error states | Epic 1 (empty + loading), Epic 4 (error) | Split for incremental delivery |
| FR21 — single-command run | Epic 1 | First story = init = single-command works |
| FR22 — predictable data file location | Epic 1 | Documented in foundation |
| FR23 — README run command prominent | Epic 1 | Initial README in init story |
| FR24 — full keyboard navigation | Epic 5 | Cross-cutting DoD for every story; Epic 5 audits |

NFRs are cross-cutting and apply to every story's acceptance criteria (test pyramid, performance, accessibility, security baseline, etc.) rather than mapping to a single epic.

## Epic List

The five epics below are summarized here; each has its own detailed section with stories further down the document.

| # | Epic | User outcome | FRs covered |
| --- | --- | --- | --- |
| 1 | Capture and Persist | I can write down a task and it stays in my list across restarts. | FR1, FR5, FR6, FR7, FR10, FR12, FR13, FR14, FR15, FR16 (create), FR20 (empty + loading), FR21, FR22, FR23 |
| 2 | Modify Individual Tasks | I can keep my list current — fix typos, mark done or undone, and remove tasks I no longer need. | FR2, FR3, FR4, FR11 |
| 3 | Organize at Scale | When my list grows, I can focus on what's active and clean up what's done in one click. | FR8, FR9 |
| 4 | Resilient Feedback Under Failure | When the server or network hiccups, I never lose data and I always know what's happening. | FR17, FR18, FR19, FR20 (error state) |
| 5 | Demo-Grade Polish | A peer can clone this repo and see a polished, fully-keyboard-accessible app running in under 2 minutes. | FR24 |

**Epic narratives:**

- **Epic 1** — Foundational. Establishes project skeleton, persistence layer, create-and-list flow, and operability (single-command run, README, predictable data file). Crash-resilient writes baked in from the first persistence story.
- **Epic 2** — Adds single-todo operations (edit text, toggle complete, delete) plus the visual distinction for completed todos.
- **Epic 3** — List-management features for non-trivial lists: filter all/active/completed, bulk clear-completed.
- **Epic 4** — Wires the optimistic-UI machinery from Epics 1-3 to its visible failure modes: per-todo sync-state visualization, surfaced error UI with retry, designed list-load error state.
- **Epic 5** — Final polish: full keyboard navigation audit, accessibility verification, Playwright E2E happy-path test, README final polish, crash-test script, demo-readiness verification.

### Dependency Notes

- Epic 1 stands alone: capture + view + persist + run = a working (if minimal) app.
- Epic 2 builds on Epic 1's CRUD layer but is standalone — Epic 2 doesn't require Epic 3 to function.
- Epic 3 builds on Epic 1+2 — filter / bulk-clear requires todos with completion state.
- Epic 4 builds on Epic 1+2+3 — adds visualization for failure modes that already happen silently after earlier epics.
- Epic 5 builds on Epic 1-4 — final polish over a complete app.

Each epic, once shipped, leaves the app in a usable state.

## Test Strategy Overview

Every story ships with explicit test coverage at one or more tiers. This section establishes shared conventions; per-story **Test Strategy** blocks (after each story's Acceptance Criteria) list the concrete scenarios for that story.

### Test Stack

- **Unit:** Vitest. FE uses `@testing-library/react` + `@testing-library/jest-dom` in a jsdom environment. BE uses Vitest with an in-memory SQLite for repository-layer tests.
- **Integration:** Vitest. BE routes tested via Fastify's `inject()` (in-process, real DB). FE API hooks tested with MSW (Mock Service Worker) intercepting `fetch`.
- **E2E:** Playwright. A single `webServer` config starts both FE and BE; tests run against the real running stack.

### Test Placement

- Unit and integration tests are co-located with source as `<source>.test.ts(x)`.
- E2E tests live in the `e2e/` workspace under `e2e/tests/*.spec.ts`.
- Vitest auto-discovers `*.test.ts(x)` within each workspace.

### Coverage and Tier Allocation

- ≥ 80 % line coverage on FE and BE separately (NFR12).
- Every API endpoint has at least one integration test.
- Exactly one E2E happy-path test is consolidated in Story 5.2 (per architecture / NFR — single-E2E policy keeps suite runtime low and avoids flake compounding at solo-local scale).
- Per-story E2E scenarios are noted as "contributes to Story 5.2" rather than separate tests.
- Failure-path scenarios (Epic 4) are covered at the integration tier (FE with MSW simulating server failure) rather than as separate E2E tests — adding failure-path E2E tests would inflate runtime without proportionate value.

### What Is NOT Tested Automatically

- Visual regression / screenshot tests — out of scope for v1.
- Cross-browser matrix — Playwright runs Chromium only by default; multi-browser is optional.
- Performance / Lighthouse runs — ad-hoc, not in `npm test`.
- Crash-test script — Story 5.3 adds a documented manual script; not in `npm test`.
- Color contrast measurement — manual at story level; ESLint `jsx-a11y` covers structural a11y but not numeric contrast ratios.

## Epic 1: Capture and Persist

The user can write down a task and have it remain in their list across application restarts. This epic establishes the project foundation, persistence layer, basic create/list flow, and operability story.

### Story 1.1: Initialize project foundation

As an operator,
I want to clone the repo and run a single setup command,
So that I have a working dev environment with all workspaces configured and dependencies installed.

**Acceptance Criteria:**

**Given** a fresh clone of the repo
**When** the operator runs `npm install` from the repo root
**Then** all four workspaces (`apps/web`, `apps/api`, `packages/shared`, `e2e`) install successfully
**And** `npm run dev` from root starts both Vite (`:5173`) and Fastify (`:3000`) servers in parallel
**And** `npm test` runs lint + type-check across all workspaces and exits 0
**And** the README documents the run command in its first 30 lines

**Given** the repo state after this story
**When** the operator inspects the file tree
**Then** the structure matches the architecture's Project Structure section (Step 6) exactly
**And** `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.nvmrc` exist at root with the documented content
**And** `.gitignore` covers `node_modules/`, `dist/`, `*.db`, `*.db-wal`, `*.db-shm`, `.env*`

**Test Strategy:**

- **Unit:** N/A — story is pure scaffolding; no application logic exists yet.
- **Integration:** Manual / CI-equivalent verification — `npm install` succeeds on a clean clone; `npm test` exits 0; `npm run dev` starts both servers; aggregated workspace scripts are wired correctly.
- **E2E:** N/A — no app behaviour yet.

### Story 1.2: Backend foundation with persistent storage

As a developer,
I want a Fastify server with SQLite-WAL persistence and a health endpoint,
So that the API can accept requests and survive crashes without partial writes.

**Acceptance Criteria:**

**Given** the project foundation from Story 1.1
**When** `npm run dev:api` starts the server
**Then** Fastify listens on `127.0.0.1:3000` (never `0.0.0.0`)
**And** `GET /health` responds 200 with `{ ok: true }`
**And** SQLite opens with `PRAGMA journal_mode=WAL` set
**And** the `todos` table is created via idempotent `CREATE TABLE IF NOT EXISTS` with all columns and CHECK constraints from architecture AR18
**And** the `idx_todos_completed` index exists

**Given** the API is running
**When** the operator runs `kill -9` on the API process and restarts it
**Then** the database file at `apps/api/data.db` survives without corruption
**And** the smoke test `apps/api/src/server.test.ts` passes

**Test Strategy:**

- **Unit:**
  - `apps/api/src/db/connection.test.ts` — opens SQLite with WAL pragma set; verify via `PRAGMA journal_mode` query.
  - `apps/api/src/db/schema.test.ts` — applying schema is idempotent (run twice, no error, schema unchanged).
  - `apps/api/src/config.test.ts` — defaults applied; `process.env.PORT` and `process.env.DB_PATH` override correctly.
- **Integration:**
  - `apps/api/src/server.test.ts` — Fastify boots via `inject()`; `GET /health` returns `200` with `{ ok: true }`; server bind address is `127.0.0.1`.
  - On first boot, `todos` table is created with all columns and CHECK constraints; `idx_todos_completed` index exists.
- **E2E:** N/A — no UI yet.

### Story 1.3: Frontend foundation with Tailwind

As a developer,
I want a Vite + React + Tailwind app with a designed empty state,
So that the UI shell exists and signals the visual quality bar from day one.

**Acceptance Criteria:**

**Given** the project foundation from Story 1.1
**When** the operator runs `npm run dev:web`
**Then** Vite serves the SPA at `http://localhost:5173`
**And** Tailwind directives are loaded and a sample utility class renders correctly
**And** the page shows an intentional empty state with the copy *"No todos yet — add your first one."*
**And** the empty state renders without any API call (it is static at this stage)

**Given** the FE app
**When** the developer inspects the bundle via `vite build`
**Then** the production bundle is < 200 KB gzipped
**And** the dev proxy `/api → http://localhost:3000` is configured in `vite.config.ts`

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/EmptyState.test.tsx` — renders the documented copy and the expected element structure.
  - `apps/web/src/App.test.tsx` — renders without crashing; shows EmptyState in the absence of data.
- **Integration:** N/A at this stage — no API integration wired yet.
- **E2E:** N/A — covered later by Story 5.2.
- **Build assertion:** `vite build` output reports gzipped JS < 200 KB. Asserted via the build step's reported sizes (not a runtime test).

### Story 1.4: User can add a todo and see it in the list

As a user,
I want to type a task and press Enter to add it to my list,
So that I can capture work in the moment.

**Acceptance Criteria:**

**Given** the API and FE are running and the list is empty
**When** the user types "buy milk" in the input and presses Enter
**Then** the todo appears in the list within the next paint frame (optimistic UI)
**And** the input clears for the next entry
**And** the API receives `POST /todos` with body `{ text: "buy milk" }`
**And** the server responds 201 with the created `Todo` (id is a UUID v7 string, createdAt is ISO 8601, completed is false)
**And** the row exists in `apps/api/data.db` with matching values

**Given** an empty input
**When** the user presses Enter without typing anything
**Then** no API request is sent (client-side zod validation rejects empty/whitespace-only input)
**And** the input shows a non-blocking validation hint

**Given** a string of whitespace
**When** the user submits via the API directly
**Then** the API responds 400 with the Problem-Details shape `{ title, errors: [{ path: "text", message }] }`
**And** no row is inserted into the database

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/NewTodoInput.test.tsx` — input change handling; Enter submission; client-side empty/whitespace rejection; non-blocking validation hint visible.
  - `apps/web/src/api/todos.test.ts` — `useCreateTodo` mutation calls `POST` with correct body; optimistic insert into RQ cache before server response.
  - `apps/api/src/db/todo-repository.test.ts` — `create()` inserts row with all fields; returns translated API shape (camelCase `createdAt`, boolean `completed`); generates UUID v7 id.
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `POST /todos` with valid body returns `201` + Todo shape; with empty/whitespace body returns `400` + Problem-Details `errors` array; row exists in DB after success.
  - `apps/web/src/api/todos.test.ts` (with MSW) — full `useCreateTodo` flow through `fetch` + optimistic apply + reconciliation against server response.
- **E2E:** Contributes to Story 5.2 happy-path (create step).

### Story 1.5: User sees their todos persist across restart

As a user,
I want my list to be exactly as I left it when I reopen the app,
So that I can rely on it as a daily scratchpad.

**Acceptance Criteria:**

**Given** the user has previously added todos
**When** they reload the page or restart both the API and the FE
**Then** all previously created todos appear in the list in their original creation order (oldest first)
**And** the FE issues `GET /todos` (no filter) on mount
**And** the response shape is `Todo[]` with each item carrying `id`, `text`, `completed`, `createdAt`

**Given** the list is loading on cold start
**When** the API has not yet responded
**Then** the FE renders the designed loading state (not a browser default spinner)

**Given** the API has responded successfully with zero todos
**When** the loading state resolves
**Then** the empty state from Story 1.3 is rendered

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/TodoList.test.tsx` — renders TodoItem per row; renders LoadingState when `isLoading`; renders EmptyState when result is `[]`.
  - `apps/web/src/api/todos.test.ts` — `useTodos()` issues `GET /todos` on mount and returns the `Todo[]` shape.
  - `apps/web/src/components/LoadingState.test.tsx` — renders the designed loading state (not a default browser spinner).
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `GET /todos` (no filter) returns all rows ordered by `created_at ASC`; response shape matches `Todo[]`.
  - `apps/api/src/db/todo-repository.test.ts` — `list()` returns existing rows in correct order across in-memory DB recreation (simulates server restart with persistent data).
- **E2E:** Contributes to Story 5.2 happy-path (list rendering after create).

## Epic 2: Modify Individual Tasks

The user can keep their list current — fix typos, mark items done or undone, and remove items they no longer need.

### Story 2.1: User can mark a todo complete or incomplete

As a user,
I want to toggle a todo between active and completed by clicking a checkbox,
So that I can mark progress as I work.

**Acceptance Criteria:**

**Given** an active todo in the list
**When** the user clicks the todo's checkbox
**Then** the checkbox visually fills and the todo's text shows strikethrough + muted color (kept inline, not hidden)
**And** the API receives `PATCH /todos/:id` with body `{ completed: true }`
**And** the server returns 200 with the updated `Todo`
**And** the optimistic update precedes the server response (next paint frame)

**Given** a completed todo
**When** the user clicks the checkbox again
**Then** the strikethrough is removed and the todo returns to active visual state
**And** the API receives `PATCH /todos/:id` with body `{ completed: false }`

**Given** the muted-strikethrough completed style
**When** the developer measures contrast
**Then** the muted text color meets WCAG AA contrast ratio (4.5:1) against the background

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/TodoItem.test.tsx` — checkbox click triggers `useToggleTodo` mutation; toggle handles both `false → true` and `true → false`; renders `line-through` + muted-color classes when `completed: true`, removes them when `completed: false`.
  - `apps/web/src/api/todos.test.ts` — `useToggleTodo` calls `PATCH` with correct body (`{ completed: <bool> }`); applies optimistic update before server response.
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `PATCH /todos/:id` with `{ completed: true }` returns `200` + updated Todo; with non-existent id returns `404` + Problem-Details.
  - `apps/web/src/api/todos.test.ts` (MSW) — `useToggleTodo` end-to-end optimistic apply + reconciliation.
- **E2E:** Contributes to Story 5.2 (toggle step).
- **Manual:** Color-contrast measurement on the muted-strikethrough style (≥ 4.5:1 against background). No automated contrast assertion at this scale.

### Story 2.2: User can edit the text of an existing todo

As a user,
I want to click on a todo's text to edit it inline and click away to save,
So that I can fix typos or refine wording without losing my place.

**Acceptance Criteria:**

**Given** an existing todo in the list
**When** the user clicks the todo's text
**Then** the text becomes an editable input with the current text pre-filled and selected
**And** focus moves into the input

**Given** the user is editing a todo
**When** the user clicks anywhere outside the input or presses Enter
**Then** the new text is saved
**And** the API receives `PATCH /todos/:id` with body `{ text: "<new text>" }`
**And** the server returns 200 and the UI shows the updated text

**Given** the user is editing a todo
**When** the user presses Escape
**Then** the edit is cancelled and the original text is restored
**And** no API request is sent

**Given** the user attempts to save with empty or whitespace-only text
**When** they click away or press Enter
**Then** the save is rejected (zod validation) and the input remains in edit mode with a visible error hint

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/TodoItem.test.tsx` — click on text enters edit mode (input rendered, focused, text pre-filled and selected); Enter and click-away both save; Escape cancels and restores original; empty/whitespace blocked at save with visible error hint, no API call fired.
  - `apps/web/src/api/todos.test.ts` — `useUpdateTodo` calls `PATCH` with body `{ text }` (text-only update).
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `PATCH /todos/:id` with `{ text: "..." }` returns `200`; empty or whitespace text returns `400`; partial-update semantics preserve `completed` and `created_at`.
- **E2E:** Contributes to Story 5.2 (edit step).

### Story 2.3: User can delete a todo

As a user,
I want to delete a todo with a single click on its delete button,
So that I can remove items I no longer need.

**Acceptance Criteria:**

**Given** an existing todo in the list
**When** the user clicks the delete button on that todo
**Then** the todo disappears from the list within the next paint frame (optimistic)
**And** the API receives `DELETE /todos/:id`
**And** the server returns 204 No Content
**And** the row is removed from the database

**Given** a non-existent todo id
**When** the API receives `DELETE /todos/:id` for it
**Then** the server returns 404 with Problem-Details shape

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/TodoItem.test.tsx` — delete button click triggers `useDeleteTodo`; optimistic removal from RQ cache.
  - `apps/web/src/api/todos.test.ts` — `useDeleteTodo` calls `DELETE /todos/:id`; applies optimistic removal.
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `DELETE /todos/:id` returns `204` and removes the row; non-existent id returns `404` + Problem-Details.
  - `apps/api/src/db/todo-repository.test.ts` — `delete()` returns affected-row-count and removes only the targeted row.
- **E2E:** Contributes to Story 5.2 (delete is exercised via clear-completed in the happy path; standalone delete is tested at integration tier).

## Epic 3: Organize at Scale

When the list grows, the user can focus on what's active and clean up what's done.

### Story 3.1: User can filter the list to show all, active, or completed todos

As a user,
I want to switch between "all", "active", and "completed" views with one click,
So that I can focus on what's relevant without my list becoming unmanageable.

**Acceptance Criteria:**

**Given** a list with both active and completed todos
**When** the user clicks the "Active" filter button
**Then** only active todos are visible
**And** the API receives `GET /todos?filter=active`
**And** the filter button shows a visibly selected state

**Given** the "Active" filter is selected
**When** the user clicks "Completed"
**Then** only completed todos are visible
**And** the filter switch happens within the next paint frame

**Given** the user is viewing the "Active" filter
**When** the user reloads the page
**Then** the filter resets to "all" (filter preference is not persisted across cold loads, per FR10)

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/FilterBar.test.tsx` — three buttons render; clicking each updates filter state via callback; selected state visually distinguishable; default is "all".
  - `apps/web/src/App.test.tsx` — filter state lifted at App; passes filter to TodoList; resets to "all" on remount (no localStorage persistence).
  - `apps/web/src/api/todos.test.ts` — `useTodos(filter)` issues `GET /todos?filter=<value>` and updates query key correctly.
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `GET /todos?filter=active` returns only `completed=0` rows; `?filter=completed` returns only `completed=1`; no filter or `?filter=all` returns all rows.
  - Invalid `filter` value (e.g., `?filter=foo`) returns `400` with Problem-Details.
- **E2E:** Contributes to Story 5.2 (filter all → active → completed steps).

### Story 3.2: User can clear all completed todos in one action

As a user,
I want a "Clear completed" button that removes all completed todos at once,
So that I can keep my list focused on active work.

**Acceptance Criteria:**

**Given** the list contains at least one completed todo
**When** the user clicks "Clear completed"
**Then** all completed todos are removed from the view in one action
**And** the API receives `DELETE /todos?completed=true`
**And** the server returns 204 No Content
**And** all rows where `completed = 1` are removed from the database
**And** active todos are unaffected

**Given** the list contains no completed todos
**When** the user views the list
**Then** the "Clear completed" button is either hidden or disabled (UX call at implementation)

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/ClearCompletedButton.test.tsx` — disabled (or hidden) when no completed todos; enabled when ≥ 1 completed; click triggers `useClearCompleted` mutation.
  - `apps/web/src/api/todos.test.ts` — `useClearCompleted` calls `DELETE /todos?completed=true` and invalidates the todos query on settle.
- **Integration:**
  - `apps/api/src/routes/todos.test.ts` — `DELETE /todos?completed=true` removes only `completed=1` rows; active rows untouched; returns `204`.
  - `apps/api/src/db/todo-repository.test.ts` — `clearCompleted()` returns deleted-count and only affects `completed=1` rows.
- **E2E:** Contributes to Story 5.2 (clear-completed step at end of happy path).

## Epic 4: Resilient Feedback Under Failure

When the server or network hiccups, the user never loses data and always knows what's happening.

### Story 4.1: Each todo shows its sync state visually

As a user,
I want each todo to visually indicate whether its current state is synced, pending, or in error,
So that I never wonder if my changes were saved.

**Acceptance Criteria:**

**Given** a todo with no in-flight mutation
**When** the user views the list
**Then** the todo renders in its default (synced) visual state with no indicator badge

**Given** a mutation is in flight on a todo (create, edit, toggle, or delete)
**When** the response is still pending
**Then** the todo renders a "pending" visual cue (subtle indicator — exact form is implementation choice, but distinct from synced)

**Given** a mutation on a todo has failed
**When** the failure has not yet been retried successfully
**Then** the todo renders an "error" visual cue distinct from synced and pending
**And** the error cue includes a retry affordance (button or icon)

**Given** the developer inspects the implementation
**When** the sync-state logic is reviewed
**Then** the state is derived via the `useTodoSyncState(id)` hook reading from React Query's mutation cache (not stored in a separate state slice)

**Test Strategy:**

- **Unit:**
  - `apps/web/src/api/sync-state.test.ts` — `useTodoSyncState(id)` returns `"synced"` when no in-flight mutation, `"pending"` when an `isPending` mutation matches the id, `"error"` when an `isError` mutation matches and is not yet cleared. Tests use a stub mutation cache.
  - `apps/web/src/components/TodoItem.test.tsx` — renders the correct visual cue for each of `synced` / `pending` / `error`; cues are visually distinguishable from each other.
- **Integration:** N/A — sync-state is derived UI logic; covered at the component tier with a stubbed mutation cache.
- **E2E:** N/A — exercising sync-state cues in E2E requires deterministic failure injection mid-test, which is fragile at this scale. Failure paths are covered at integration tier in Stories 4.2 / 4.3.

### Story 4.2: Failed mutations surface a retry affordance and preserve user input

As a user,
I want a clear retry option when a save fails,
So that I never have to re-type a task or re-apply an edit.

**Acceptance Criteria:**

**Given** a network or server error during create / edit / toggle / delete
**When** the API request fails (non-2xx response or network error)
**Then** the failed action is surfaced with an actionable error message (not silently swallowed)
**And** the user-typed text or applied change is preserved in the optimistic state
**And** a retry control invokes the same mutation again with the same payload

**Given** the user clicks retry on a failed action
**When** the retry succeeds
**Then** the error indicator clears and the todo returns to synced state

**Given** an error from the server
**When** the response is received
**Then** the error message comes from the Problem-Details `title` and `detail` fields, not raw network errors

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/TodoItem.test.tsx` — error visual cue includes a retry button; clicking retry invokes the same mutation again with the same payload; error message text is sourced from Problem-Details `title` / `detail` fields rather than raw error objects.
  - `apps/web/src/api/todos.test.ts` — mutation `onError` preserves the optimistic state (does not roll back to last-server-known if user input would be lost).
- **Integration:**
  - `apps/web/src/api/todos.test.ts` (with MSW) — for each mutation (`useCreateTodo`, `useUpdateTodo`, `useToggleTodo`, `useDeleteTodo`):
    - Simulate a `500` response → optimistic state preserved, mutation moves to `error`, retry path re-issues request with same payload, success on retry clears the error.
    - Simulate a network error (MSW network reject) → same behaviour as 500; error message reflects "network" semantics.
    - Simulate a `400` Problem-Details response → error message comes from `title` + `detail`, not raw text.
- **E2E:** Optional. A "fail-then-retry" Playwright scenario is **not** required by NFR (single-E2E policy). Failure paths covered at integration tier above. Skip for v1.

### Story 4.3: List-load failures show a designed error state

As a user,
I want a clear error UI when the list fails to load,
So that I understand what's wrong instead of seeing a blank page.

**Acceptance Criteria:**

**Given** the API is unreachable on initial page load
**When** `GET /todos` fails (network error or 5xx)
**Then** the FE renders the designed error state (not a browser default or blank screen)
**And** the error state includes a message and a retry button
**And** clicking retry re-issues the query

**Given** an `ErrorState` component renders
**When** the developer inspects accessibility
**Then** the error message is announced via `role="alert"` or `aria-live="polite"` for screen readers

**Test Strategy:**

- **Unit:**
  - `apps/web/src/components/ErrorState.test.tsx` — renders message + retry button; carries `role="alert"` or `aria-live="polite"`; clicking retry invokes the provided callback.
  - `apps/web/src/components/TodoList.test.tsx` — renders ErrorState when the list query has `isError: true`; clicking retry re-runs the query.
- **Integration:**
  - `apps/web/src/api/todos.test.ts` (with MSW) — simulate `GET /todos` failure (500 and network error); verify `useTodos()` enters error state; ErrorState renders; retry recovers when the next request succeeds.
- **E2E:** N/A — adding a list-failure E2E adds complexity without proportionate value at this scale. Covered at integration tier.

## Epic 5: Demo-Grade Polish

A peer can clone this repo and see a polished, fully-keyboard-accessible app running in under 2 minutes.

### Story 5.1: All primary actions are operable via keyboard alone

As a user,
I want to perform every primary action (add, edit, toggle, delete, filter, clear) using only the keyboard,
So that the app is accessible to keyboard users and supports power-user workflows.

**Acceptance Criteria:**

**Given** the app is loaded with focus on the new-todo input
**When** the user presses Tab repeatedly
**Then** focus moves through every interactive element in a logical order without traps
**And** every focused element shows a visible focus indicator

**Given** focus on a todo's checkbox
**When** the user presses Space
**Then** the todo toggles between active and completed

**Given** focus on a todo's text
**When** the user presses Enter
**Then** the todo enters edit mode

**Given** focus on the filter buttons
**When** the user uses arrow keys (or Tab + Enter)
**Then** the user can switch filters without a mouse

**Given** the developer runs the accessibility audit
**When** ESLint runs with `eslint-plugin-jsx-a11y` at `recommended`
**Then** zero accessibility lint errors are reported across `apps/web/src`

**Test Strategy:**

- **Unit:**
  - Component tests use `@testing-library/user-event` for keyboard interactions:
    - `TodoItem.test.tsx` — Space toggles checkbox when focused; Enter on text enters edit mode; Escape exits edit mode.
    - `FilterBar.test.tsx` — arrow keys (or Tab + Enter) navigate filters; selected state is reachable via keyboard.
    - `NewTodoInput.test.tsx` — Enter submits.
    - `ClearCompletedButton.test.tsx` — Enter / Space activates.
  - `apps/web/src/App.test.tsx` — Tab order traverses every interactive element in a logical sequence with no traps; every focused element has a visible focus indicator (asserted via class or computed style).
- **Integration:** N/A — keyboard logic is per-component.
- **E2E:** Optional keyboard-only Playwright pass is **not** required by NFR. Skip for v1; covered at unit tier above.
- **Static check:** `npm run lint` runs ESLint with `eslint-plugin-jsx-a11y` at `recommended` and reports zero errors across `apps/web/src`. This check is part of `npm test`.

### Story 5.2: Playwright happy-path E2E test green

As a developer,
I want at least one end-to-end test exercising the full create → toggle → edit → filter → clear flow,
So that core integration is automatically verified before any "done" claim.

**Acceptance Criteria:**

**Given** the e2e workspace
**When** `npm run test:e2e` runs from the repo root
**Then** Playwright starts both the API and the FE via its `webServer` config
**And** the test creates a todo, toggles it complete, edits another todo's text, filters to active, filters to completed, clears completed, all asserting expected DOM state at each step
**And** the test passes consistently (10 successive runs, no flakes)

**Given** `npm test` from the repo root
**When** the command runs end-to-end
**Then** lint + type-check + unit + integration + Playwright all run and exit 0 on a clean clone

**Test Strategy:**

- **Unit:** N/A — this story's deliverable IS the E2E test.
- **Integration:** N/A.
- **E2E:**
  - `e2e/tests/happy-path.spec.ts` — full happy path: load empty state → create "first todo" → create "second todo" → toggle first complete → edit second's text → filter to "active" (assert second-only visible) → filter to "completed" (assert first-only visible) → filter back to "all" → clear completed → assert only second remains.
  - Playwright `webServer` config in `playwright.config.ts` starts both `apps/web` and `apps/api` automatically before tests; tears down after.
  - 10 successive runs flake-free is the acceptance bar (per AC). Verified manually after Story 5.2 lands; if flaky, root-cause and fix before merging.
- **Wiring assertion:**
  - `npm test` from the repo root invokes lint + type-check + unit (Vitest) + integration (Vitest) + E2E (Playwright) in sequence and exits `0` on a clean clone with one preceding `npm install`.

### Story 5.3: Demo-readiness verification — single-command, README, crash test

As an operator,
I want a peer to clone the repo and have a polished, working app running in under 2 minutes,
So that the build itself is demo-able without me hand-holding.

**Acceptance Criteria:**

**Given** a fresh clone of the repo on a machine with Node LTS installed
**When** the operator runs the command from the README's first run section
**Then** the app is accessible and interactive in under 2 minutes (Node `npm install` + `npm run dev`)
**And** the app's empty state, add-todo flow, and persistence all work without any further configuration

**Given** the optional Docker path
**When** the operator runs `docker compose up`
**Then** the same outcome occurs (FE on `:5173` or single-port, BE persisted, all features functional)

**Given** the developer runs the documented crash-test script
**When** the test kills the API mid-write across 10 cycles
**Then** 100 % of confirmed writes are retained and no `data.db` corruption is detected

**Given** the README
**When** a reviewer reads it cold
**Then** the run command is in the first 30 lines
**And** the README accurately describes the actual setup (no drift between docs and reality)
**And** the README mentions the persistent data file location (`apps/api/data.db`)

**Test Strategy:**

- **Unit:** N/A.
- **Integration:** N/A.
- **E2E:** Indirect — Story 5.2's E2E suite must pass after a clean clone + `npm install`. This story does not add new automated tests; it verifies the demo-readiness bar by exercising the full setup path.
- **Manual + scripted (not part of `npm test`):**
  - **Crash-test script** (`apps/api/scripts/crash-test.sh` or equivalent) — kills the API mid-write 10 cycles, asserts 100 % retention of confirmed writes by checking row counts before/after each kill. Documented in README; run on demand.
  - **Cold-clone smoke check** — from a fresh directory or different machine, run the README's documented commands; verify `< 2 min` to interactive (Node-LTS path).
  - **README accuracy review** — line-by-line confirmation that documented commands match the actual scripts in `package.json`; documented data-file location matches `apps/api/src/config.ts` default; no broken cross-references.
