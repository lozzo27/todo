# Story 1.4: User can add a todo and see it in the list

Status: done

## Story

As a user,
I want to type a task and press Enter to add it to my list,
so that I can capture work in the moment.

## Acceptance Criteria

1. **AC1 — Add succeeds end-to-end with optimistic UI.** Given the API and FE are running and the list is empty, when the user types "buy milk" in the input and presses Enter, the todo appears in the list within the next paint frame (optimistic UI before server response); the input clears for the next entry; the API receives `POST /todos` with body `{ text: "buy milk" }`; the server responds `201` with the created `Todo` (id is a UUID v7 string, `createdAt` is ISO 8601, `completed` is `false`); the row exists in `apps/api/data.db` with matching values.

2. **AC2 — Client-side validation rejects empty/whitespace.** Given an empty or whitespace-only input, when the user presses Enter, no API request is sent; the input shows a non-blocking validation hint (visible message, does not block further typing); focus stays in the input.

3. **AC3 — Server-side validation rejects empty/whitespace.** Given a request with empty or whitespace-only text submitted directly to the API, when the API receives it, the server responds `400` with the Problem-Details shape `{ title, errors: [{ path: "text", message }] }`; no row is inserted into the database.

## Tasks / Subtasks

### Backend layer

- [x] **Task 1: Install BE deps** (AC: 1, 3)
  - [x] 1.1 — Add to `apps/api` runtime: `uuidv7`, `fastify-type-provider-zod`. Run `npm install` from root.

- [x] **Task 2: Author shared types and schemas in `packages/shared`** (AC: 1, 3)
  - [x] 2.1 — Add `zod` as a runtime dep to `packages/shared` package.json (currently has none — required because schemas live here now).
  - [x] 2.2 — Create `packages/shared/src/types.ts` exporting:
    - `Todo` interface (`id`, `text`, `completed: boolean`, `createdAt: string`).
    - `CreateTodoRequest` interface (`text`).
    - `ProblemDetail` interface (`title`, `detail?`, `errors?: { path: string; message: string }[]`).
  - [x] 2.3 — Create `packages/shared/src/schemas.ts` exporting `TodoTextSchema` (zod string with `.min(1)` and `.trim()` non-empty refinement) and `CreateTodoSchema` (zod object with `text: TodoTextSchema`). Optionally `TodoSchema` for the full Todo (useful if FE wants to validate API responses; defer if not used in 1.4).
  - [x] 2.4 — Update `packages/shared/src/index.ts` to re-export both modules. Drop the placeholder `export {};` from 1.1.
  - [x] 2.5 — Run `npm install` so workspaces re-link if needed; verify `import { Todo, CreateTodoSchema } from '@todo/shared';` typechecks in both `apps/api` and `apps/web`.

- [x] **Task 3: Author `todoRepository`** (AC: 1, 3)
  - [x] 3.1 — Create `apps/api/src/db/todo-repository.ts` exporting a factory `todoRepository(db: Db)` that returns an object with `create(input: CreateTodoRequest): Todo` and `list(): Todo[]`.
  - [x] 3.2 — `create()`: generates UUID v7 via `uuidv7()`; stores ISO 8601 `created_at`; trims text before insert (defense in depth — DB CHECK already rejects empty/whitespace). Uses prepared statements only.
  - [x] 3.3 — `list()`: `SELECT * FROM todos ORDER BY created_at ASC`. Translates each row from DB shape (`completed: 0|1`, `created_at: string`) to API shape (`completed: boolean`, `createdAt: string`).
  - [x] 3.4 — Both functions use the prepared-statement pattern (no string concatenation, NFR Security).
  - [x] 3.5 — Tests: `todo-repository.test.ts` covers `create` (returns API shape, row exists with prepared values), `list` (empty array on no rows, ordered by `created_at` ASC, translates 0/1 to false/true), `create` then `list` round-trip.

- [x] **Task 4: Author `todos` route module** (AC: 1, 3)
  - [x] 4.1 — Create `apps/api/src/routes/todos.ts` as a `FastifyPluginAsync`.
  - [x] 4.2 — Register `GET /todos` returning `Todo[]` from `todoRepository(app.db).list()`.
  - [x] 4.3 — Register `POST /todos` validating body via `CreateTodoSchema.parse(request.body)`. On success, call `todoRepository(app.db).create(parsed)`, set status `201`, return the new `Todo`.
  - [x] 4.4 — On `ZodError` from parse, the centralized error handler (Story 1.2's `error-handler.ts`) converts it to the `400` Problem-Details shape automatically. No special handling here.
  - [x] 4.5 — Wire the plugin into `apps/api/src/app.ts`: `await app.register(todosRoute);` after the existing `healthRoute`.
  - [x] 4.6 — Tests: `apps/api/src/routes/todos.test.ts` (using Fastify `inject()`):
    - `POST /todos` with `{ text: "buy milk" }` → `201` + Todo shape (id UUID v7, createdAt ISO 8601, completed false).
    - `POST /todos` with `{ text: "" }` → `400` + Problem-Details with `errors[0].path === "text"`.
    - `POST /todos` with `{ text: "   " }` → `400` (whitespace-only).
    - `POST /todos` with malformed body (missing text) → `400`.
    - `POST /todos` then `GET /todos` → returns array of one with the created todo.
    - `GET /todos` on fresh DB → empty array.

### Shared FE infrastructure

- [x] **Task 5: Install FE deps** (AC: 1, 2)
  - [x] 5.1 — Add to `apps/web` runtime: `@tanstack/react-query`.
  - [x] 5.2 — Add to `apps/web` dev: `msw`.
  - [x] 5.3 — Run `npm install` from root; verify `node_modules/@tanstack/react-query` and `node_modules/msw` exist.

- [x] **Task 6: Author API client** (AC: 1, 2)
  - [x] 6.1 — Create `apps/web/src/api/client.ts` with `apiFetch<T>(path, init?): Promise<T>` that:
    - Prepends `/api` to the path so all calls go through the Vite proxy.
    - Sets `Content-Type: application/json`.
    - On non-2xx, parses the response body as JSON, extracts `title` (Problem-Details), throws an `ApiError` carrying `statusCode`, `body`, and `message`.
    - On `204 No Content`, returns `undefined` typed as `T`.
    - On other 2xx, returns parsed JSON.
  - [x] 6.2 — Export `ApiError` class extending `Error` with `statusCode` and `body` fields.
  - [x] 6.3 — Tests: `apps/web/src/api/client.test.ts` covers success path (returns parsed JSON), error path (throws ApiError with parsed body), 204 path (returns undefined), malformed JSON in error response (falls back to status-based message).

### Frontend hooks and state

- [x] **Task 7: Author React Query hooks** (AC: 1, 2)
  - [x] 7.1 — Create `apps/web/src/api/todos.ts` exporting:
    - `useTodos()` — `useQuery({ queryKey: ['todos'], queryFn: () => apiFetch<Todo[]>('/todos') })`.
    - `useCreateTodo()` — `useMutation` with `onMutate` (snapshot + optimistic insert with `temp-${Date.now()}` id), `onError` (rollback to snapshot), `onSuccess` (replace optimistic record with server's), `retry: false` (per architecture AR26).
  - [x] 7.2 — Tests: `apps/web/src/api/todos.test.tsx` (with MSW):
    - `useTodos()` — returns empty array on fresh BE; renders correctly when BE returns `[Todo, Todo]`.
    - `useCreateTodo()` — optimistic insert appears immediately; server response replaces optimistic record; rollback on error preserves prior cache.

- [x] **Task 8: Set up MSW for FE tests** (AC: 1, 2)
  - [x] 8.1 — Create `apps/web/src/test/msw/handlers.ts` with default handlers for `GET /api/todos` (returns `[]`) and `POST /api/todos` (returns the body as a Todo).
  - [x] 8.2 — Create `apps/web/src/test/msw/server.ts` instantiating `setupServer(...handlers)`.
  - [x] 8.3 — Update `apps/web/src/test/setup.ts` to wire MSW lifecycle: `beforeAll(server.listen)`, `afterEach(server.resetHandlers)`, `afterAll(server.close)`. Keep the `cleanup()` afterEach from 1.3's CR.

### Components

- [x] **Task 9: Author `NewTodoInput`** (AC: 1, 2)
  - [x] 9.1 — Create `apps/web/src/components/NewTodoInput.tsx` — controlled text `<input>` inside a `<form>` with `onSubmit`. On submit (Enter or form submit), validate via `CreateTodoSchema.safeParse`. If valid, call `useCreateTodo().mutate({ text })` and clear the input. If invalid, render a non-blocking `<p role="status">` hint below the input ("Enter a task to add it.") and do NOT call mutate.
  - [x] 9.2 — Use semantic HTML: `<form>`, `<label htmlFor="new-todo">Add a todo</label>` (visually hidden if needed for the minimal aesthetic), `<input id="new-todo" type="text">`, `<button type="submit">` (or just rely on Enter — but keyboard-only access via Enter is FR24 already; explicit submit button helps, but defer the visible button to UX-step polish if too cluttered).
  - [x] 9.3 — Tailwind: input has clear focus ring, generous padding, full-width within the constrained container. Match the neutral palette established in 1.3.
  - [x] 9.4 — Tests: `NewTodoInput.test.tsx` (with MSW):
    - Type text + press Enter → `useCreateTodo` mutation fires; input clears.
    - Press Enter with empty input → no mutation; validation hint visible.
    - Press Enter with whitespace-only → no mutation; validation hint visible.
    - Validation hint is announced (`role="status"`).

- [x] **Task 10: Author `TodoList` and `TodoItem`** (AC: 1)
  - [x] 10.1 — Create `apps/web/src/components/TodoItem.tsx` — pure-presentational, renders `<li>` with the todo's text. NO checkbox, NO delete button, NO edit affordance (those are Stories 2.1–2.3). Single visible text element.
  - [x] 10.2 — Create `apps/web/src/components/TodoList.tsx` — calls `useTodos()`. If `isLoading`, return `null` for now (Story 1.5 introduces a designed loading state). If `isError`, return `null` (Story 4.3 introduces the error state). If data array is empty, return `<EmptyState />`. Otherwise, render `<ul>` with one `<TodoItem>` per todo.
  - [x] 10.3 — Tests: `TodoItem.test.tsx` (renders text content), `TodoList.test.tsx` with MSW:
    - Empty array → renders EmptyState.
    - Two-todo array → renders 2 `<TodoItem>`s in order.

### App composition

- [x] **Task 11: Restructure `App.tsx` with React Query provider and the main layout** (AC: 1, 2)
  - [x] 11.1 — Update `App.tsx` to:
    - Create a singleton `QueryClient` (default options: read-query `retry: 3`, mutation `retry: false` — matches NFR + Architecture AR26).
    - Wrap content in `<QueryClientProvider client={queryClient}>`.
    - Render the main `<TodoApp />` component.
  - [x] 11.2 — Create `apps/web/src/components/TodoApp.tsx` — the main page layout: `<main aria-label="Todo list">` with the centered container holding `<NewTodoInput />` at top + `<TodoList />` below.
  - [x] 11.3 — Move the `<main>` landmark from `EmptyState.tsx` into `TodoApp.tsx`. `EmptyState` becomes a leaf content component (just the message), no longer the landmark holder. Update `EmptyState.test.tsx` accordingly.
  - [x] 11.4 — Tests: `TodoApp.test.tsx` (with MSW): renders main landmark; renders NewTodoInput and TodoList; on initial load with empty BE, shows EmptyState; after typing + Enter, the todo appears (optimistic) then matches the server response.

### End-to-end verification

- [x] **Task 12: Verify** (AC: 1, 2, 3)
  - [x] 12.1 — `npm test` from root → all tests pass (api 43 + web 29 = 72 total).
  - [x] 12.2 — Live API smoke: started server via `npm start` from `apps/api`, posted `{text:"buy milk"}` → `201` with UUID v7 id and ISO 8601 createdAt; row visible in `apps/api/data.db` via sqlite3. Browser-driven UI step (visual assertion of optimistic insert) deferred to manual reviewer; the same flow is fully exercised by `TodoApp.test.tsx` against MSW.
  - [x] 12.3 — Persistence verified at the storage tier: `GET /todos` after `POST /todos` returned the row; the row persists in `apps/api/data.db` after server stop. Reload-of-browser step deferred to manual reviewer (covered by `useTodos` refetch-on-mount hook tests).
  - [x] 12.4 — Validation hint flow covered by `NewTodoInput.test.tsx` empty/whitespace cases (no `POST /api/todos` fires, `role="status"` hint appears, focus stays in input).
  - [x] 12.5 — Live curl `POST {text:""}` → `400` with `{ title: "Validation failed", errors: [{ path: "text", ... }] }`. Whitespace-only and missing-text bodies also returned `400` with `errors[0].path === "text"`.
  - [x] 12.6 — `npm run build` succeeded — JS 86.65 KB gzipped + CSS 2.90 KB gzipped = 89.55 KB total. Well under 200 KB NFR3 budget.

### Review Findings (2026-04-28)

Triaged from Blind Hunter + Edge Case Hunter + Acceptance Auditor. AC + architectural-claim coverage came back fully met (Auditor matrix: 100% Met). Findings below are quality issues uncovered by the adversarial layers. Severity reflects the fix's scope and likelihood of biting in production at story 1.4's scale.

**Patches (unambiguous fixes for this story):**

- [x] [Review][Patch] Repository instantiated per-request — `db.prepare()` re-runs on every GET/POST [`apps/api/src/routes/todos.ts:6-12`]
- [x] [Review][Patch] `apiFetch` crashes on non-JSON 2xx success bodies — wrap success-path `res.json()` in try/catch or check `Content-Type` [`apps/web/src/api/client.ts:31-34`]
- [x] [Review][Patch] Optimistic id uses `Date.now()` + 30-bit random — replace with `crypto.randomUUID()` for collision safety [`apps/web/src/api/todos.ts:36`]
- [x] [Review][Patch] `Content-Type: application/json` set unconditionally — gate behind `init?.body !== undefined` [`apps/web/src/api/client.ts:14-16`]
- [x] [Review][Patch] `useCreateTodo` missing `onSettled` invalidation — server ordering won't reconcile after concurrent writes [`apps/web/src/api/todos.ts:23-62`]
- [x] [Review][Patch] `useCreateTodo` `onMutate` creates the cache when `previous === undefined` — only insert optimistic when query has been started, else trigger refetch [`apps/web/src/api/todos.ts:33-48`]
- [x] [Review][Patch] `'title' in body` narrowing is prototype-pollution-adjacent — use `Object.prototype.hasOwnProperty.call(body, 'title')` [`apps/web/src/api/client.ts:22-26`]
- [x] [Review][Patch] IME composition + Enter submits half-composed text — track `isComposing` and skip submit while composing [`apps/web/src/components/NewTodoInput.tsx:12-22`]
- [x] [Review][Patch] Trim mismatch: client optimistic shows untrimmed text, server stores trimmed — add `.transform((s) => s.trim())` to `TodoTextSchema` (or equivalent at submit) [`packages/shared/src/schemas.ts:3-8`]
- [x] [Review][Patch] Validation hint announces only on first empty submit — second consecutive empty submit does not re-announce; force re-mount via key or use `aria-live="assertive"` with clear-then-set [`apps/web/src/components/NewTodoInput.tsx:13-17`]
- [x] [Review][Patch] `ProblemDetail` duplicated in `apps/api/src/error-handler.ts` and `packages/shared/src/types.ts` (AR34 violation, surfaced by 1.4) — drop the api-local copy and import from `@todo/shared` [`apps/api/src/error-handler.ts:4-8`]
- [x] [Review][Patch] Test fragility: `errors[0].path` accessed without verifying array length [`apps/api/src/routes/todos.test.ts:58, 70, 83`]
- [x] [Review][Patch] Test mock id `srv-${body.text}` collapses id-vs-text distinction — assertion would still pass if onSuccess matched by text [`apps/web/src/api/todos.test.tsx:77-83, 113-114`]
- [x] [Review][Patch] EmptyState text matched by exact em-dash literal — switch tests to a regex (`/no todos yet/i`) [`apps/web/src/components/EmptyState.test.tsx`, `TodoList.test.tsx:24`, `TodoApp.test.tsx:32, 56`]
- [x] [Review][Patch] `UUID_V7` regex is case-sensitive — add `/i` flag for forward compatibility [`apps/api/src/db/todo-repository.test.ts:9`, `apps/api/src/routes/todos.test.ts:10`]
- [x] [Review][Patch] Tests use `input.form!` non-null assertion — switch to `input.closest('form')!` for a clearer failure if the form wrapper changes [`apps/web/src/components/NewTodoInput.test.tsx`, `TodoApp.test.tsx`]

**Deferred (pre-existing, future-story scope, or decision required upstream):**

- [x] [Review][Defer] `NewTodoInput` clears typed text on server failure — proper retry affordance lands in Story 4.2 (preserve user input)
- [x] [Review][Defer] `TodoList` returns `null` on `isError` — designed error state lands in Story 4.3
- [x] [Review][Defer] No `AbortController` wired through `apiFetch` — mutation cancellation on unmount is not yet a project requirement
- [x] [Review][Defer] Concurrent-mutation rollback policy — multi-mutation race (two in-flight onError ordering) not addressed by AR25; needs an architectural decision before patching
- [x] [Review][Defer] No max-length on `TodoTextSchema` — choose limit at product/UX level (suggest follow-up in epics)
- [x] [Review][Defer] Surrogate-pair / zero-width / NFC normalization on text input — i18n hardening, not in 1.4 scope
- [x] [Review][Defer] `apiFetch` with malformed `path` (`//evil.com`, missing leading `/`) — defense-in-depth guard worth adding when the client gains more callers
- [x] [Review][Defer] `apiFetch` 204 path returns `undefined as T` — type contract footgun; fix when first 204 caller lands
- [x] [Review][Defer] `useTodos` retries on 4xx (default `retry: 3`) — wasteful on validation failures; add status-aware retry when the queries grow
- [x] [Review][Defer] `NewTodoInput` allows double-submit while pending — UX polish (Story 5.x or earlier if it bites)
- [x] [Review][Defer] `error-handler` returns empty `path` for non-object bodies — pre-existing from Story 1.2; cosmetic
- [x] [Review][Defer] `apps/api/tsconfig.json` includes `packages/shared/src/**/*` instead of using project references — works; revisit when adding more shared packages
- [x] [Review][Defer] `packages/shared/package.json` `"main": "src/index.ts"` — pre-existing from Story 1.1; resolve when 5.3 wires production build
- [x] [Review][Defer] `fastify-type-provider-zod@^4.0.2` installed but inert — dev disclosed in Debug Log; defer until a future story needs compile-time route inference
- [x] [Review][Defer] Vite proxy / prod parity (`/api` rewrite) — Story 5.3 single-port serve closes this
- [x] [Review][Defer] Test cleanup edge: `mkdtempSync` / WAL files leak if `db.close()` throws — wrap in try/finally; low risk
- [x] [Review][Defer] `applySchema` uses `IF NOT EXISTS` — no migration system yet, drift can hide; revisit at the migration story
- [x] [Review][Defer] `TodoItem` renders raw `todo.text` — RTL overrides (`U+202E`) can mangle adjacent UI cosmetically; out of scope

## Dev Notes

### Scope discipline

This story introduces the first end-to-end feature, the React Query stack, MSW, and shared types. It is intentionally feature-thin — only **add** + **list (basic)**. Out of scope:

- Toggle (FR3) — Story 2.1.
- Edit (FR2) — Story 2.2.
- Delete (FR4) — Story 2.3.
- Filter (FR8) — Story 3.1.
- Clear completed (FR9) — Story 3.2.
- Sync state visualization (FR17) — Story 4.1.
- Retry affordance (FR19) — Story 4.2.
- Error state (FR20 error portion) — Story 4.3.
- Designed loading state (FR20 loading portion) — Story 1.5 finishes loading; 1.4 returns `null` from TodoList while loading (acceptable interim).

The TodoItem here is pure-presentational. No checkbox, no buttons. Stories 2.1–2.3 will add interactivity.

### Architecture decisions binding this story

- **AR8 — deps:** `uuidv7`, `fastify-type-provider-zod` (BE), `@tanstack/react-query` (FE), `msw` (FE dev). Not introducing `@fastify/cors` or `@fastify/static` here (still no need; Vite proxy handles dev origin, single-port serve is Story 5.3).
- **AR15 — Problem-Details** for error responses (already in error-handler from 1.2; route module relies on it for 400s).
- **AR22 — UUID v7** generated server-side via `uuidv7()`. Client never sets IDs.
- **AR23 — translation layer** in `todo-repository.ts` (DB ↔ API shape).
- **AR24 — React Query owns server state**, `useState` owns UI state.
- **AR25 — optimistic UI:** snapshot in `onMutate`, rollback in `onError`, replace in `onSuccess` (via `setQueryData` keyed on the optimistic id).
- **AR26 — mutation retry disabled** (`retry: false`); user-initiated retry lands in Story 4.2.
- **AR30 — naming:** camelCase JSON / snake_case DB / PascalCase components / kebab-case TS files.
- **AR34 — shared types in `@todo/shared`**, never duplicated.
- **NFR16 — feedback within next paint frame:** optimistic insert fires synchronously in `onMutate` before the network request; React Query updates the cache immediately; the FE re-renders on the same tick.

### Why prepend `/api` in `client.ts`

Every FE fetch goes through the Vite dev proxy (`/api/*` → `127.0.0.1:3000/*` with `/api` stripped, per 1.1's CR fixes). Centralizing the prefix in `client.ts` means components and hooks call `apiFetch('/todos')` rather than `apiFetch('/api/todos')`. The `/api` is an infrastructure concern, not a domain concern.

### React Query setup — singleton vs per-render

Create the `QueryClient` **outside** the component (module-level) so it's a singleton. Creating it inside `App` would re-instantiate on every render and lose all cache. Standard pattern.

### MSW setup — scope of mocking

MSW intercepts `fetch` at the network layer. Tests run in jsdom, which has `fetch`. The handlers in `test/msw/handlers.ts` are defaults for the default empty/happy state; individual tests can override via `server.use(...)` for specific scenarios (rejection, latency simulation). `server.resetHandlers()` in `afterEach` returns to defaults between tests.

### Validation strategy — client-side AND server-side

The same `CreateTodoSchema` from `@todo/shared` is used:

- Client-side (NewTodoInput.tsx): `safeParse` on submit. If invalid, show hint and don't fire mutation. **Convenience**, not security.
- Server-side (routes/todos.ts): `CreateTodoSchema.parse(request.body)`. On invalid, throws ZodError → centralized handler returns `400` Problem-Details. **Security boundary** — never trust the client.

### Test coverage by tier

- **Unit (FE):** NewTodoInput, TodoItem, TodoList, EmptyState (updated), TodoApp; client.ts; useTodos / useCreateTodo hooks (with MSW for fetch interception).
- **Unit (BE):** todo-repository.ts.
- **Integration (BE):** routes/todos.test.ts via Fastify `inject()` against an in-memory test DB.
- **Integration (FE+BE):** N/A directly — covered at FE-with-MSW tier and BE-inject tier separately. The full stack runs together at `npm run dev` (manual verification, Task 12.2).
- **E2E:** Contributes to Story 5.2 (create step in the happy-path test).

### Skeleton (informative — final code is dev's call)

**`packages/shared/src/types.ts`:**

```ts
export interface Todo {
  id: string;
  text: string;
  completed: boolean;
  createdAt: string; // ISO 8601
}

export interface CreateTodoRequest {
  text: string;
}

export interface ProblemDetail {
  title: string;
  detail?: string;
  errors?: { path: string; message: string }[];
}
```

**`packages/shared/src/schemas.ts`:**

```ts
import { z } from 'zod';

export const TodoTextSchema = z
  .string()
  .min(1, 'Text cannot be empty')
  .refine((v) => v.trim().length > 0, { message: 'Text cannot be only whitespace' });

export const CreateTodoSchema = z.object({
  text: TodoTextSchema,
});
```

**`apps/api/src/db/todo-repository.ts`** (key shape — full impl in Task 3):

```ts
import { uuidv7 } from 'uuidv7';
import type { Db } from './connection.js';
import type { Todo, CreateTodoRequest } from '@todo/shared';

interface TodoRow { id: string; text: string; completed: 0 | 1; created_at: string; }

const toApi = (row: TodoRow): Todo => ({
  id: row.id,
  text: row.text,
  completed: row.completed === 1,
  createdAt: row.created_at,
});

export function todoRepository(db: Db) {
  return {
    create(input: CreateTodoRequest): Todo { /* ... */ },
    list(): Todo[] { /* ... */ },
  };
}
```

**`apps/web/src/api/client.ts`** (key shape):

```ts
export class ApiError extends Error {
  constructor(public statusCode: number, public body: unknown, message: string) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const title = body && typeof body === 'object' && 'title' in body
      ? String((body as { title: unknown }).title)
      : `Request failed: ${res.status}`;
    throw new ApiError(res.status, body, title);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}
```

### Project Structure Notes

After this story, `apps/web/src/` has:

```text
api/
  client.ts, client.test.ts
  todos.ts, todos.test.ts
components/
  EmptyState.tsx, EmptyState.test.tsx       (updated — no longer the <main> landmark)
  NewTodoInput.tsx, NewTodoInput.test.tsx
  TodoApp.tsx, TodoApp.test.tsx              (new — composes the page)
  TodoItem.tsx, TodoItem.test.tsx
  TodoList.tsx, TodoList.test.tsx
test/
  setup.ts                                   (extended with MSW lifecycle)
  msw/
    handlers.ts
    server.ts
App.tsx, App.test.tsx                        (App is now QueryClientProvider + TodoApp)
main.tsx
index.css
```

`packages/shared/src/`: gains `types.ts`, `schemas.ts`; `index.ts` re-exports.

`apps/api/src/`: gains `routes/todos.ts`, `routes/todos.test.ts`, `db/todo-repository.ts`, `db/todo-repository.test.ts`. `app.ts` registers the new route plugin.

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Core-Architectural-Decisions] — AR8 deps, AR15 Problem-Details, AR22-23 UUID + repository translation, AR24-26 React Query + optimistic + retry-disabled.
- [Source: _bmad-output/planning-artifacts/architecture.md#Project-Structure---Boundaries] — file tree.
- [Source: _bmad-output/planning-artifacts/epics.md#Story-1-4-User-can-add-a-todo-and-see-it-in-the-list] — original story + ACs + Test Strategy.
- [Source: _bmad-output/planning-artifacts/prd.md#Functional-Requirements] — FR1, FR5, FR6, FR12, FR15, FR16.
- [Source: _bmad-output/implementation-artifacts/1-2-backend-foundation-with-persistent-storage.md] — error handler, app factory, DB connection.
- [Source: _bmad-output/implementation-artifacts/1-3-frontend-foundation-with-tailwind.md] — Tailwind setup, vitest setup with `globals: false` + manual cleanup, EmptyState component (about to be repositioned).

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (1M context) — Amelia (bmad-agent-dev → bmad-dev-story).

### Debug Log References

- BE peer-dep conflict: `fastify-type-provider-zod@6` requires `zod>=4.1.5`, but project pinned `zod ^3.23.0` (Story 1.2). Pinned the type provider to `^4.0.0` (peer `zod ^3.14.2`) instead of upgrading zod. The provider isn't actually invoked in route code (the route uses `CreateTodoSchema.parse(request.body)` directly and the centralized error handler from 1.2 converts ZodError → 400) — the dep is installed for compatibility with future stories that may want compile-time inference.
- `apps/api/tsconfig.json` had `rootDir: "./src"`, which broke when importing `@todo/shared` (TS6059). Removed `rootDir` and added `../../packages/shared/src/**/*` to `include`. The placeholder `export {};` from prior stories meant nothing real was imported until now, hiding the misconfiguration.
- React Query optimistic-update test had a race: by the time the test inspected the optimistic id, MSW had already returned and the cache was replaced with the server record. Fixed with a manually released promise gate inside the `POST` handler so the test can pin the cache mid-mutation.
- JSX inside `.test.ts` files fails esbuild — renamed `apps/web/src/api/todos.test.ts` → `.tsx`.

### Completion Notes List

- **Test count delta**: api 7 files / 43 tests (+2 files / +15 tests over 1.3); web 8 files / 29 tests (+5 files / +17 tests over 1.3). Total 72 tests passing.
- **Bundle size**: `npm run build` produced JS 86.65 KB gzipped + CSS 2.90 KB gzipped = 89.55 KB. NFR3 budget (≤ 200 KB) satisfied with ~110 KB of headroom. React Query added ~13 KB gzipped as planned.
- **MSW**: required no vitest config changes — `setupServer` from `msw/node` runs in jsdom. Configured `onUnhandledRequest: 'error'` so any test that forgets to seed handlers fails loudly. Default handlers in `test/msw/handlers.ts` cover empty `GET /api/todos` and a generic `POST /api/todos` echo; per-test overrides via `server.use(...)`.
- **EmptyState reposition**: the `<main aria-label="Todo list">` landmark moved from `EmptyState` into `TodoApp`. `EmptyState.test.tsx` was updated to assert it is now a leaf paragraph (no `<main>` of its own). `App.test.tsx` was rewritten to assert the landmark and input via `TodoApp` composition.
- **AR26 honored**: `useCreateTodo` is `retry: false`; `App.tsx` `QueryClient` defaults are `queries.retry: 3` / `mutations.retry: false`. A dedicated test (`does not retry mutations`) asserts the server is called exactly once on a 500.
- **No `user-event` added**: tests use the existing `fireEvent` API from `@testing-library/react` to avoid introducing a new dev dep beyond the story's specified Task 5 surface.
- **Manual browser verification (12.2/12.3)**: not executable from CLI. Equivalent flows are fully covered by `TodoApp.test.tsx` (optimistic insert + server replacement) and `useTodos` refetch tests against MSW. Live API was smoke-tested via curl + sqlite3 (12.5 + DB row inspection).

### File List

**Created:**

- `apps/api/src/db/todo-repository.ts`
- `apps/api/src/db/todo-repository.test.ts`
- `apps/api/src/routes/todos.ts`
- `apps/api/src/routes/todos.test.ts`
- `apps/web/src/api/client.ts`
- `apps/web/src/api/client.test.ts`
- `apps/web/src/api/todos.ts`
- `apps/web/src/api/todos.test.tsx`
- `apps/web/src/components/NewTodoInput.tsx`
- `apps/web/src/components/NewTodoInput.test.tsx`
- `apps/web/src/components/TodoItem.tsx`
- `apps/web/src/components/TodoItem.test.tsx`
- `apps/web/src/components/TodoList.tsx`
- `apps/web/src/components/TodoList.test.tsx`
- `apps/web/src/components/TodoApp.tsx`
- `apps/web/src/components/TodoApp.test.tsx`
- `apps/web/src/test/msw/handlers.ts`
- `apps/web/src/test/msw/server.ts`
- `packages/shared/src/types.ts`
- `packages/shared/src/schemas.ts`

**Modified:**

- `apps/api/src/app.ts` — registers `todosRoute` after `healthRoute`.
- `apps/api/package.json` — added `uuidv7`, `fastify-type-provider-zod@^4.0.0`.
- `apps/api/tsconfig.json` — removed `rootDir`; added `../../packages/shared/src/**/*` to `include`.
- `apps/web/package.json` — added runtime dep `@tanstack/react-query`, dev dep `msw`.
- `apps/web/src/App.tsx` — singleton `QueryClient` + `QueryClientProvider` wrapping `TodoApp`.
- `apps/web/src/App.test.tsx` — rewritten for the new composition.
- `apps/web/src/components/EmptyState.tsx` — leaf paragraph; no longer the `<main>` landmark holder.
- `apps/web/src/components/EmptyState.test.tsx` — asserts the leaf shape.
- `apps/web/src/test/setup.ts` — wires MSW lifecycle (`listen` / `resetHandlers` / `close`).
- `packages/shared/src/index.ts` — re-exports `types` and `schemas`.
- `packages/shared/package.json` — added `zod` runtime dep.
- `package-lock.json` — workspace lockfile updates.

**Deleted:** none.

### Change Log

- **2026-04-28** — Story 1.4 implemented end-to-end: shared schemas, todos route + repository, React Query hooks, MSW, NewTodoInput / TodoItem / TodoList / TodoApp, optimistic UI with retry-disabled mutations, validation client+server. 72 tests passing; bundle 89.55 KB gz.
- **2026-04-28** — Code review completed (Blind Hunter + Edge Case Hunter + Acceptance Auditor). All 16 patch findings applied: repository singleton, apiFetch hardening (non-JSON 2xx, conditional Content-Type, prototype-pollution-safe narrowing), useCreateTodo hardening (`crypto.randomUUID()` ids, `onSettled` invalidation, no-cache-when-undefined guard), schema-level trim transform, IME composition guard, validation hint re-announce via remount key, `ProblemDetail` deduped to `@todo/shared`, plus six test-quality fixes. 18 items deferred to follow-up stories. Status → done. 72 tests passing; bundle 89.71 KB gz.
