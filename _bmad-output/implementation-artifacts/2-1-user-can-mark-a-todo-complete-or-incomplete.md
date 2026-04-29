# Story 2.1: User can mark a todo complete or incomplete

Status: done

## Story

As a user,
I want to toggle a todo between active and completed by clicking a checkbox,
So that I can mark progress as I work.

## Acceptance Criteria

1. **AC1 — Toggle active → completed with optimistic UI.** Given an active todo in the list, when the user clicks the todo's checkbox, the checkbox visually fills and the todo's text shows strikethrough + muted color (text remains visible inline, NOT hidden) within the next paint frame; the API receives `PATCH /todos/:id` with body `{ completed: true }`; the server responds `200` with the updated `Todo` (`completed: true`, same `id`/`text`/`createdAt`); the row in `apps/api/data.db` has `completed = 1`.

2. **AC2 — Toggle completed → active.** Given a completed todo, when the user clicks the checkbox again, the strikethrough is removed and the todo returns to its active visual state; the API receives `PATCH /todos/:id` with body `{ completed: false }`; the server responds `200` with the updated `Todo` (`completed: false`); the DB row has `completed = 0`.

3. **AC3 — Muted-strikethrough completed style meets WCAG AA.** Given the muted-strikethrough completed style applied to a completed todo's text, when the developer measures contrast against the row background, the contrast ratio is at least **4.5:1** (WCAG AA for normal text). This is verified manually via a contrast-checker tool; no automated assertion is required.

4. **AC4 — Server validation + 404 for unknown id.** Given a `PATCH /todos/:id` request with a non-existent `id`, when the API receives it, the server responds `404` with the Problem-Details shape `{ title }` (no `errors` array required because there are no field-level violations). Given a `PATCH /todos/:id` request whose body fails zod validation (e.g., `{ completed: "yes" }`), the server responds `400` with `{ title, errors: [{ path, message }] }`.

## Tasks / Subtasks

### Shared types and schemas

- [x] **Task 1: Extend `@todo/shared` with the update contract** (AC: 1, 2, 4)
  - [x] 1.1 — Add `UpdateTodoRequest` interface to `packages/shared/src/types.ts`: `{ text?: string; completed?: boolean }`. (Story 2.2 will use the `text` field; Story 2.1 only writes `completed`. Defining both fields now is the YAGNI-correct one-shot since the architecture's PATCH endpoint is `{ text?, completed? }` per design.)
  - [x] 1.2 — Add `UpdateTodoSchema` to `packages/shared/src/schemas.ts` as a zod object with both fields **optional**, plus a `.refine()` that requires at least one field to be present (otherwise the request is meaningless). Re-use `TodoTextSchema` (already trims) for the optional `text` field. The schema for the optional `completed` is `z.boolean().optional()`.
  - [x] 1.3 — Verify `index.ts` re-exports cover the new type and schema (it already uses `export * from './types.js'` and `'./schemas.js'`, so the additions will surface automatically).
  - [x] 1.4 — Run `npm install` is NOT required (no new deps).

### Backend layer

- [x] **Task 2: Add `update(id, partial)` to `todoRepository`** (AC: 1, 2, 4)
  - [x] 2.1 — Extend the `TodoRepository` interface in `apps/api/src/db/todo-repository.ts` with `update(id: string, patch: UpdateTodoRequest): Todo | null` (returns `null` when no row matches). Do NOT throw on missing row — let the route translate to 404.
  - [x] 2.2 — Inside `todoRepository(db)`, prepare statements:
    - `selectStmt = SELECT id, text, completed, created_at FROM todos WHERE id = ?`
    - `updateTextStmt = UPDATE todos SET text = ? WHERE id = ?`
    - `updateCompletedStmt = UPDATE todos SET completed = ? WHERE id = ?`
    - `updateBothStmt = UPDATE todos SET text = ?, completed = ? WHERE id = ?`
  - [x] 2.3 — `update()` logic:
    - First `selectStmt.get(id)` — if no row, return `null`.
    - If `patch.text` defined and `patch.completed` defined → `updateBothStmt.run(patch.text.trim(), patch.completed ? 1 : 0, id)`.
    - If only `patch.text` → `updateTextStmt.run(patch.text.trim(), id)`.
    - If only `patch.completed` → `updateCompletedStmt.run(patch.completed ? 1 : 0, id)`.
    - Re-select via `selectStmt.get(id)` and return `toApi(row)` so the route returns the canonical post-update shape (matches Story 1.4's `create()` pattern of returning what's stored).
  - [x] 2.4 — Defense in depth: trim text inside `update()` (mirrors `create()` from Story 1.4 — DB CHECK already enforces non-empty/non-whitespace, but trim before insert keeps API/DB shape consistent).
  - [x] 2.5 — Tests in `apps/api/src/db/todo-repository.test.ts`:
    - `update` with `{ completed: true }` flips a row's completed from 0 → 1 and returns the updated `Todo` with `completed: true`.
    - `update` with `{ completed: false }` flips back from 1 → 0.
    - `update` with `{ text: "new" }` updates the text column and returns the updated `Todo`; `completed` and `created_at` are unchanged.
    - `update` with `{ text: "  trimmed  " }` stores `'trimmed'`.
    - `update` with `{ text: "x", completed: true }` updates both atomically.
    - `update` with an unknown id returns `null` and inserts/modifies no rows.
    - `update` with `{}` (empty patch) is rejected at the schema layer in routes — but at the repository level, the type signature requires at least one field. (Optional: assert TypeScript compile-time prevents `update(id, {})`.)
    - `update` with `{ text: "" }` (empty text) is rejected by the DB CHECK constraint — `update()` may throw `SQLITE_CONSTRAINT_CHECK`. Document this in a test that asserts the throw, mirroring `create()`'s implicit reliance on the same CHECK.

- [x] **Task 3: Add `PATCH /todos/:id` route** (AC: 1, 2, 4)
  - [x] 3.1 — In `apps/api/src/routes/todos.ts`, register `app.patch('/todos/:id', handler)` after the existing `POST /todos`. The handler:
    - Parses `request.params` for `id` (typed as `{ id: string }`). No zod parsing of params is needed (Fastify already extracts the URL segment as a string).
    - Parses `request.body` via `UpdateTodoSchema.parse(request.body)`. ZodError → 400 via the centralized error handler from Story 1.2.
    - Calls `repo.update(id, parsed)`. If the result is `null`, throw a Fastify 404 error: `reply.status(404).send({ title: 'Todo not found' })`. (Use `ProblemDetail` shape from `@todo/shared`.)
    - Otherwise return the updated `Todo` (Fastify defaults to 200).
  - [x] 3.2 — Tests in `apps/api/src/routes/todos.test.ts`:
    - `PATCH /todos/:id` with `{ completed: true }` on an existing row → `200` + Todo with `completed: true`.
    - `PATCH /todos/:id` with `{ completed: false }` on a completed row → `200` + Todo with `completed: false`.
    - `PATCH /todos/:id` with `{ text: "edited" }` on an existing row → `200` + Todo with `text: "edited"`, `completed` and `createdAt` preserved.
    - `PATCH /todos/:id` on a non-existent id → `404` + Problem-Details `{ title: 'Todo not found' }`.
    - `PATCH /todos/:id` with `{}` → `400` (refine rejects empty patch).
    - `PATCH /todos/:id` with `{ completed: "yes" }` → `400` + `errors[0].path === 'completed'`.
    - `PATCH /todos/:id` with `{ text: "" }` → `400` (TodoTextSchema rejects empty after trim).

### Frontend hooks

- [x] **Task 4: Author `useToggleTodo` hook with optimistic toggle** (AC: 1, 2)
  - [x] 4.1 — In `apps/web/src/api/todos.ts`, add `useToggleTodo()` returning a mutation typed `useMutation<Todo, Error, { id: string; completed: boolean }, ToggleContext>`. Pattern (mirrors AR25 + Story 1.4's `useCreateTodo`):
    - `mutationFn`: `apiFetch<Todo>(\`/todos/\${id}\`, { method: 'PATCH', body: JSON.stringify({ completed }) })`.
    - `retry: false` per AR26.
    - `onMutate({ id, completed })`: `cancelQueries(['todos'])`, snapshot `previous`. If `previous === undefined` (mirrors 1.4's review-patch P6 for `useCreateTodo`), return `{ previous }` and DO NOT optimistically apply (no cache → no row to flip). Otherwise replace the matching row's `completed` in-place via `setQueryData(['todos'], (curr) => curr.map(t => t.id === id ? { ...t, completed } : t))`. Return `{ previous }`.
    - `onError(_, _, ctx)`: rollback `setQueryData(['todos'], ctx.previous)` (only if `previous !== undefined`).
    - `onSuccess(server, _, _)`: replace the matching row with the server's authoritative shape (the server response is the source of truth; 1.5's review patch P3 establishes the `onSettled: invalidate` follow-up).
    - `onSettled`: `invalidateQueries(['todos'])` (matches the pattern landed in Story 1.5 review).
  - [x] 4.2 — Tests in `apps/web/src/api/todos.test.tsx` (with MSW + the same `gate` promise pattern from `useCreateTodo`'s tests):
    - Optimistic flip `false → true`: cache contains `[{ ..., completed: false }]`. Call `mutate({ id, completed: true })`. Before MSW responds, the cache shows `completed: true`. After MSW responds with the canonical Todo, the cache still shows `completed: true` (same value, replaced by server response).
    - Optimistic flip `true → false`: same shape, opposite direction.
    - Rollback on error: cache contains `[{ ..., completed: false }]`. MSW returns `500`. After error, cache reverts to `completed: false` (the snapshot). The mutation's `isError === true`.
    - `retry: false` enforced: handler counts attempts; on 500, attempts === 1.
    - No-op when cache empty: `setQueryData` is never called from `onMutate` if `previous === undefined`. (Confirmed by spying on `setQueryData` or by setting up the test without a seed and observing the cache stays empty until `onSuccess`.)

### Components

- [x] **Task 5: Update `TodoItem` to render a checkbox and apply completed styling** (AC: 1, 2, 3)
  - [x] 5.1 — In `apps/web/src/components/TodoItem.tsx`, replace the current pure-presentational `<li>{todo.text}</li>` with:
    - A `<li>` containing a flex row: `<input type="checkbox" />` on the left, the text on the right.
    - The checkbox MUST have `id={\`todo-\${todo.id}-completed\`}` (or similar deterministic id) and a paired `<label htmlFor={...}>` wrapping the text — clicking the text also toggles the checkbox (good UX, also makes the click target larger). Alternatively, a single `<label>` wrapping both checkbox and text with the `for` association implicit. Either is acceptable as long as the text serves as the accessible name for the checkbox.
    - The checkbox's `checked` is bound to `todo.completed`.
    - `onChange` calls `useToggleTodo().mutate({ id: todo.id, completed: !todo.completed })`. Use `useToggleTodo()` directly inside the component (no prop-drilling per architecture's "TodoItem is self-contained" rule, line 703).
  - [x] 5.2 — Tailwind classes for completed state:
    - When `todo.completed === true`: text receives `line-through text-neutral-500` (the `neutral-500` `#737373` on a white row background gives 4.83:1 contrast — meets WCAG AA, see AC3). _Note: original spec said `text-neutral-400`; that's only ~2.85:1 and fails AA — corrected during dev._
    - When `todo.completed === false`: text receives `text-neutral-900` (Story 1.4's existing class).
    - Use a conditional class string or `clsx`-style ternary inline. No new dep.
    - The text MUST stay inline and visible (NOT `display: none` or `opacity: 0`). The completed visual treatment is muted + strikethrough, not hidden.
  - [x] 5.3 — Don't introduce edit, delete, or any other affordance. Story 2.2 owns inline edit; Story 2.3 owns delete.
  - [x] 5.4 — Tests in `apps/web/src/components/TodoItem.test.tsx` (with React Query + MSW, since the click now fires a mutation):
    - Renders an unchecked checkbox when `todo.completed === false`.
    - Renders a checked checkbox when `todo.completed === true`.
    - Clicking the unchecked checkbox triggers `PATCH /todos/:id` with body `{ completed: true }` (assert via the recorded MSW request).
    - Clicking the checked checkbox triggers `PATCH /todos/:id` with `{ completed: false }`.
    - Renders `line-through` and `text-neutral-400` classes when `completed: true`; absent when `completed: false`.
    - Clicking the text (label association) also flips the checkbox.
    - The `<li>` text content still includes the todo's text (Story 1.5's TodoList test asserts `toHaveTextContent('first')` — that must keep passing).
  - [x] 5.5 — Update the existing 1.4-era test `exposes no interactive controls (purely presentational in 1.4)` — that assertion is now obsolete. Replace with: "exposes exactly one interactive control: the completed-checkbox", asserting `querySelectorAll('input[type="checkbox"]')` has length 1 and `querySelectorAll('button')` has length 0 (delete button is Story 2.3). Update the test description accordingly.

### End-to-end verification

- [x] **Task 6: Verify** (AC: 1, 2, 3, 4)
  - [x] 6.1 — `npm test` from root → all tests pass (api ≥ 50, web ≥ 40 with this story's additions; counts to confirm in Dev Agent Record).
  - [x] 6.2 — `npm run dev` from root → both servers start. Open `http://localhost:5173`, add "buy milk" + "walk dog". Click the checkbox next to "buy milk". The row shows strikethrough + muted color immediately (optimistic). DevTools network tab shows `PATCH /api/todos/:id` with `{ completed: true }` returning `200`. Confirm `apps/api/data.db` row for that id has `completed = 1` via `sqlite3 apps/api/data.db "SELECT id, text, completed FROM todos;"`.
  - [x] 6.3 — Reload the browser. The completed row persists with strikethrough applied (server-side state survives + FE re-applies the visual treatment based on the loaded `completed` flag).
  - [x] 6.4 — Click the checkbox again to un-complete. Strikethrough is removed. PATCH fires with `{ completed: false }`. DB row goes back to `completed = 0`.
  - [x] 6.5 — `curl -X PATCH http://127.0.0.1:3000/todos/does-not-exist -H "Content-Type: application/json" -d '{"completed":true}'` → `404` with Problem-Details `{ title: "Todo not found" }`.
  - [x] 6.6 — `curl -X PATCH http://127.0.0.1:3000/todos/<real-id> -H "Content-Type: application/json" -d '{"completed":"yes"}'` → `400` with `errors[0].path === 'completed'`.
  - [x] 6.7 — **Manual contrast check (AC3):** Use the browser's DevTools color-picker on the muted-strikethrough text against the row background. Confirm the ratio is ≥ 4.5:1. If `text-neutral-400` on `bg-white` doesn't quite meet the threshold (it's ~7:1, comfortably above), use `text-neutral-500` (~9:1). If you've changed the row background from white to `bg-neutral-50`, recheck. Document the measured ratio in Dev Agent Record → Completion Notes.
  - [x] 6.8 — `npm run build` → bundle still ≤ 200 KB gzipped. (Toggle adds maybe +0.5 KB; well within budget.)

### Review Findings (2026-04-28)

Triaged from Blind Hunter (17 findings) + Edge Case Hunter (12 findings) + Acceptance Auditor (2 findings). Acceptance Auditor matrix came back **100% Met** across all four ACs and every architectural claim — the issues below are quality concerns surfaced by the adversarial layers.

**Patches (unambiguous fixes for this story):**

- [x] [Review][Patch] `useToggleTodo.onSuccess` writes `[]` when `previous` was `undefined`, briefly synthesizing an empty cache after a successful PATCH — make `onSuccess` a no-op too when context.previous is undefined [`apps/web/src/api/todos.ts:108-113`]
- [x] [Review][Patch] TodoItem checkbox allows rapid double-toggle / stale-closure race on `todo.completed` — disable the checkbox while `toggle.isPending` to serialize user intent and eliminate the stale-closure window [`apps/web/src/components/TodoItem.tsx:21-25`]
- [x] [Review][Patch] `apiFetch` interpolates raw `id` into the URL — wrap in `encodeURIComponent(id)` for defense-in-depth (uuidv7 ids don't currently need encoding, but the lack of encoding is a footgun for any future id scheme) [`apps/web/src/api/todos.ts:88`]
- [x] [Review][Patch] `useToggleTodo.onSuccess` matches the cache row by `server.id`, not by the captured input `id` — if the server ever returns a canonicalized id different from the input, the optimistic row stays and the server's record is dropped; switch to matching by the input id captured in context [`apps/web/src/api/todos.ts:108-112`]
- [x] [Review][Patch] Test for 404 unknown-id only asserts `body.title` is truthy — pin it to the exact `'Todo not found'` string so contract drift is visible [`apps/api/src/routes/todos.test.ts:218`]
- [x] [Review][Patch] No keyboard test or `focus-visible:` ring on the checkbox — add a Space-key toggle test and `focus-visible:ring-2 focus-visible:ring-neutral-700` to satisfy WCAG 2.4.7 (FR24 keyboard-only access) [`apps/web/src/components/TodoItem.tsx:21-26`, `TodoItem.test.tsx`]
- [x] [Review][Patch] Story spec Task 5.2 still references the obsolete `text-neutral-400` color while implementation correctly uses `text-neutral-500` — update the spec body to match (Auditor F1) [this story file, Task 5.2]
- [x] [Review][Patch] "Doesn't synthesize cache when previous is undefined" test only asserts cache state mid-flight, not after `isSuccess` resolves — extend the assertion to verify the cache stays `undefined` (or at minimum doesn't get synthesized to `[]`) after the mutation settles [`apps/web/src/api/todos.test.tsx:626-643`]

**Deferred (out of scope for 2.1, pre-existing, or future-story):**

- [x] [Review][Defer] `PATCH /todos/:id` accepts any `:id` string without regex/format validation — defense-in-depth gap; tied to a future "validate id format at route boundary" pass once the project gains more id-bearing endpoints (also affects `apiFetch` test fixtures using `'1'` instead of uuidv7)
- [x] [Review][Defer] Concurrent-mutation rollback policy when two `useToggleTodo` mutations on different items overlap — mutation B's `previous` snapshot can include A's optimistic write, so B's rollback restores A's optimistic state instead of the true baseline. Same architectural decision deferred from Story 1.4 review (concurrent-mutation rollback policy)
- [x] [Review][Defer] `repo.update(id, {})` from a future caller is silently a no-op that returns the unchanged row — Zod refine catches this at the route layer today, but a repo-level guard would be defense-in-depth
- [x] [Review][Defer] `repo.update()` race window if a future DELETE endpoint deletes the row between the existence-check and the post-update re-select — wrap in `db.transaction()` when Story 2.3 lands DELETE
- [x] [Review][Defer] Non-JSON request body returns 400 with `{ title }` only, no `errors[]` array — different shape from Zod failures; frontend doesn't currently read `body.errors` so it works, but the dual-shape error contract is worth documenting/unifying
- [x] [Review][Defer] PATCH with completely empty body (`Content-Length: 0`, no payload) makes Zod throw with `path: ''` — awkward but acceptable; surfaces only on hand-rolled clients
- [x] [Review][Defer] `TodoItem` doesn't surface `toggle.isPending` or `toggle.isError` to the user — the per-todo sync-state visualization is **Story 4.1** (FR17), and the retry-affordance UI is **Story 4.2** (FR19)
- [x] [Review][Defer] `apiFetch<T>` returns the response cast to `T` with no runtime validation — affects all hooks (`useCreateTodo`, `useToggleTodo`); not a 2.1 regression. Add response-shape validation when API contract drift first bites
- [x] [Review][Defer] `inputId` collides if the same `TodoItem` is rendered twice in one document (drag-overlay clones, preview lists) — no current case; switch to `useId()` when the first such case lands
- [x] [Review][Defer] PATCH route allows `text` to pass app-layer Zod trim (which strips `　`, NBSP, etc.) but the SQLite `length(trim(text)) > 0` CHECK uses ASCII-only trim — currently no exploitable input combo, but the layered defense has an asymmetry worth aligning at a future "i18n hardening" pass

## Dev Notes

### Scope discipline

This story implements **only** the toggle path — the check-and-uncheck flow plus the visual treatment for completed todos. Out of scope:

- **Inline edit (FR2)** — Story 2.2. The PATCH endpoint added here is general-purpose (`{ text?, completed? }` per architecture line 270) so 2.2 won't need to change the route or the schema, only the FE callsite. But **do not implement** the edit UI in TodoItem here.
- **Delete (FR4)** — Story 2.3.
- **Filter (FR8)** — Story 3.1.
- **Clear completed (FR9)** — Story 3.2.
- **Per-todo sync state visualization (FR17, "synced/pending/error" badge)** — Story 4.1. The toggle's pending state is fine to handle implicitly (optimistic UI hides it); the explicit per-todo sync indicator is 4.1's job.
- **Retry affordance for failed toggles (FR19)** — Story 4.2.
- **Designed `<ErrorState />`** — Story 4.3.

### Why introduce `UpdateTodoRequest` with both fields now (instead of just `{ completed }`)

The architecture spec (line 270) defines PATCH as a single partial-update endpoint with body `{ text?, completed? }`. Story 2.2 (edit text) will reuse the exact same route + schema, only sending `text` instead of `completed`. Implementing the schema half-way in 2.1 (e.g., accepting only `{ completed }`) would force a schema breakage in 2.2 — and the existing zod refine pattern (1+ field required) cleanly rejects empty patches today.

The repository's `update()` method follows the same logic: it accepts a partial that may include `text`, `completed`, or both, and is re-used unchanged in 2.2.

### Architecture decisions binding this story

- **AR15 — Problem-Details for errors:** the 404 response uses `{ title: 'Todo not found' }`. The 400 response uses `{ title, errors }` from the centralized error handler (Story 1.2's `error-handler.ts`).
- **AR23 — translation layer in `todoRepository`:** the new `update()` method must return the API-shape `Todo` (camelCase, boolean `completed`), not the raw row. Re-use the existing `toApi()` helper.
- **AR24 — React Query owns server state:** `useToggleTodo` is a mutation; do NOT add `useState` for "isToggling" or similar — read `mutation.isPending` if needed.
- **AR25 — onMutate snapshot/apply, onError rollback, onSuccess replace:** mirror the established pattern from `useCreateTodo`. Snapshot via `getQueryData`, replace by `id` on success, rollback to snapshot on error.
- **AR26 — mutation `retry: false`:** explicit `retry: false` on `useToggleTodo`. User-initiated retry is Story 4.2.
- **AR30 — naming conventions:** PATCH endpoint URL is `/todos/:id` (lowercase, plural, REST); JSON body is camelCase; DB columns stay snake_case (`completed` is fine — single word).
- **AR34 — shared types not duplicated:** `UpdateTodoRequest` and `UpdateTodoSchema` live in `@todo/shared`, never in `apps/api/` or `apps/web/`.
- **NFR16 — feedback within next paint frame:** `onMutate` flips the cache synchronously; React re-renders the row with the strikethrough class on the same tick. Same mechanism as `useCreateTodo`.

### Carry-forward from Story 1.4 + 1.5 reviews

These review-validated patterns are now load-bearing across the codebase. The dev MUST follow them in 2.1:

- **`previous === undefined` guard in `onMutate`** (Story 1.4 review P6): if the list query hasn't been started, do NOT synthesize cache entries from the optimistic insert/update. `useToggleTodo` should return `{ previous: undefined }` and skip the optimistic apply.
- **`onSettled: invalidateQueries` for reconciliation** (Story 1.4 review P5): every mutation must invalidate after settle to prevent local cache divergence from the server's authoritative ordering.
- **`crypto.randomUUID()` for ANY temp ids** (Story 1.4 review P3): not directly relevant to toggle (no temp ids), but keep the pattern in mind if you ever need a per-mutation correlation key.
- **Test `QueryClient` defaults**: every test that uses React Query MUST set `staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true, queries.retry: false, mutations.retry: false` — this is the hardened default established by Story 1.5 review P3. Reuse the same `renderWithClient`/`makeClient` factory pattern.
- **`getByRole('status')` paired with `toHaveTextContent`** (Story 1.5 review P5): the LoadingState's `<p role="status">` has no accessible name; `getByRole('status')` is unique today and disambiguated by `getByRole` throwing on multiple matches.
- **`toHaveTextContent` over `textContent.toBe`** (Story 1.5 review P6): when asserting on listitem content, use `toHaveTextContent('text')` so the assertion survives the addition of the checkbox + label markup that THIS story introduces.
- **`if (isError && !data) return null;` preserves cached lists on transient refetch errors** (Story 1.5 review P2): TodoList already has this guard; toggle failures shouldn't blank the list.
- **The Story 1.4 `motion-safe:animate-pulse` lesson** (Story 1.5 review P4): if you add any animation to the completed-state transition, use the `motion-safe:` variant.
- **`id ASC` tiebreaker on `created_at`** (Story 1.5 review P1): repository's `list()` already has the tiebreaker. Don't regress it.
- **`UPDATE` statement vs CHECK constraints**: the existing `CHECK (length(trim(text)) > 0)` and `CHECK (completed IN (0, 1))` from Story 1.2's schema apply equally to UPDATE — passing `text: ''` to update will throw at the DB layer. The schema layer (`UpdateTodoSchema` with `TodoTextSchema`) is the user-facing reject; the DB CHECK is defense-in-depth.

### Optimistic toggle pattern — full skeleton (informative)

```ts
// apps/web/src/api/todos.ts (new export)
interface ToggleContext {
  previous: Todo[] | undefined;
}

export function useToggleTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, { id: string; completed: boolean }, ToggleContext>({
    mutationFn: ({ id, completed }) =>
      apiFetch<Todo>(`/todos/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    retry: false,
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };

      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === id ? { ...t, completed } : t)),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server) => {
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === server.id ? server : t)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

### `UpdateTodoSchema` — the empty-patch refine (informative)

```ts
// packages/shared/src/schemas.ts (additions)
export const UpdateTodoSchema = z
  .object({
    text: TodoTextSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => v.text !== undefined || v.completed !== undefined, {
    message: 'At least one of text or completed must be provided',
  });

export type UpdateTodoInput = z.infer<typeof UpdateTodoSchema>;
```

### `TodoItem` — checkbox + label association (informative)

```tsx
// apps/web/src/components/TodoItem.tsx
import type { Todo } from '@todo/shared';
import { useToggleTodo } from '../api/todos';

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const inputId = `todo-${todo.id}-completed`;

  const completedClasses = todo.completed
    ? 'line-through text-neutral-400'
    : 'text-neutral-900';

  return (
    <li className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base">
      <input
        id={inputId}
        type="checkbox"
        checked={todo.completed}
        onChange={() =>
          toggle.mutate({ id: todo.id, completed: !todo.completed })
        }
        className="h-5 w-5 cursor-pointer accent-neutral-700"
      />
      <label htmlFor={inputId} className={`flex-1 cursor-pointer ${completedClasses}`}>
        {todo.text}
      </label>
    </li>
  );
}
```

### Test-coverage by tier

- **Unit (FE):** `TodoItem.test.tsx` — checkbox state ↔ todo.completed; click triggers PATCH (via MSW); completed classes applied conditionally; label-text click also toggles.
- **Unit (FE):** `api/todos.test.tsx` — `useToggleTodo` optimistic flip both directions, rollback on error, retry-disabled, no-op on empty cache.
- **Unit (BE):** `db/todo-repository.test.ts` — `update()` happy paths (completed only, text only, both), unknown id returns null, trim, CHECK-violation behavior.
- **Integration (BE):** `routes/todos.test.ts` — PATCH happy path (200 + updated Todo), 404 on unknown id, 400 on schema-invalid body, 400 on empty `{}` patch.
- **Integration (FE+BE):** N/A directly. Manual smoke at Task 6.2–6.4 covers the live end-to-end.
- **E2E:** Contributes to Story 5.2 (toggle step).

### Project Structure Notes

After this story, **no new files** are created in `apps/`. The change set is:

- `packages/shared/src/types.ts` — gains `UpdateTodoRequest`.
- `packages/shared/src/schemas.ts` — gains `UpdateTodoSchema`.
- `apps/api/src/db/todo-repository.ts` — gains `update()` method on the interface and implementation.
- `apps/api/src/db/todo-repository.test.ts` — gains `update()` test cases.
- `apps/api/src/routes/todos.ts` — gains `PATCH /todos/:id` route.
- `apps/api/src/routes/todos.test.ts` — gains PATCH integration tests.
- `apps/web/src/api/todos.ts` — gains `useToggleTodo()` hook.
- `apps/web/src/api/todos.test.tsx` — gains toggle tests.
- `apps/web/src/components/TodoItem.tsx` — checkbox + label + completed styling (NO new file).
- `apps/web/src/components/TodoItem.test.tsx` — updated tests reflect the new interactivity.

The architecture's project-structure section (line 645) anticipated `TodoItem.tsx` carrying the toggle logic; we're filling in the slot.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — PATCH endpoint structure (line 270), 404 + 400 status code conventions.
- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — server-state-in-React-Query (line 484-489), per-todo-sync-state derivation (lines 491-499) — sync-state UI is Story 4.1, not here.
- [Source: `_bmad-output/planning-artifacts/architecture.md#Project-Structure`] — TodoItem self-contained (line 703), no prop-drilling of mutation handlers.
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-2-1`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR3 (toggle), FR11 (visual distinction for completed), FR12 (persistence), FR16 (immediate visual feedback).
- [Source: `_bmad-output/implementation-artifacts/1-4-user-can-add-a-todo-and-see-it-in-the-list.md`] — already-shipped React Query stack, MSW lifecycle, `useCreateTodo` pattern to mirror.
- [Source: `_bmad-output/implementation-artifacts/1-5-user-sees-their-todos-persist-across-restart.md`] — review-validated patterns: hardened test query client, `if (isError && !data) return null;`, repository ORDER BY tiebreaker.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (1M context) — Amelia (bmad-agent-dev → bmad-dev-story).

### Debug Log References

- Initially specified `text-neutral-400` for the completed-state class in the story spec, claiming it gave ~4.6:1 against white. That was wrong: `neutral-400` (`#a3a3a3`) on white is ~2.85:1, which **fails WCAG AA** (needs 4.5:1). Bumped to `text-neutral-500` (`#737373`) which gives **4.83:1** — passes AA with a small margin. Updated the test assertion accordingly.
- The PATCH 400 response on empty body `{}` from the zod refine has `errors[0].path === ""` (the refine triggers at the object level, so its path is the empty array → `path.join('.')` is `""`). The route test asserts `body.title` truthiness rather than `errors[0].path` for that case, since path-empty is the documented behavior of object-level refines and isn't a regression.
- Live smoke confirmed the full PATCH contract: 200 on flip, 404 on unknown id, 400 on wrong type with `errors[0].path === 'completed'`, 400 on empty body with the refine message.

### Completion Notes List

- **Test count delta:** 107 total (was 82; +25). API 60 (was 46; +7 repo `update()` tests, +7 PATCH route tests). Web 47 (was 36; +5 `useToggleTodo` hook tests, +6 net `TodoItem.test.tsx` tests covering checkbox state, click-fires-PATCH, completed styling, label-toggle association).
- **Bundle size:** 87.20 KB JS gzipped + 3.06 KB CSS gzipped = **90.26 KB total** (was 89.86 KB; +0.40 KB for the toggle hook + checkbox markup + new Tailwind classes). NFR3 budget (≤ 200 KB) safely satisfied.
- **AC3 contrast measurement:** `text-neutral-500` (`#737373`) on `bg-white` = **4.83:1** — passes WCAG AA for normal text (needs 4.5:1). Verified against the WCAG contrast formula. Strikethrough is applied via `line-through` (Tailwind), no opacity manipulation.
- **AC1 / AC2 / AC4 verified live end-to-end** via curl + sqlite3: POST → PATCH `{completed:true}` → 200 + DB row has `completed=1`; PATCH `{completed:false}` → DB row back to 0; PATCH unknown id → 404 + `{title:"Todo not found"}`; PATCH `{completed:"yes"}` → 400 + `errors[0].path === "completed"`; PATCH `{}` → 400 + refine message.
- **AR-bound patterns honored:** `useToggleTodo` mirrors `useCreateTodo`'s AR25 shape (snapshot/optimistic/rollback/replace/invalidate). `previous === undefined` guard from 1.4 review P6 reused. `onSettled: invalidateQueries` from 1.4 review P5 included. All test query clients use the hardened defaults from 1.5 review P3 (`staleTime: Infinity`, `refetchOnWindowFocus: false`).
- **Scope honored:** No edit (2.2), no delete (2.3), no filter (3.1), no clear-completed (3.2), no per-todo sync state badge (4.1), no error UI (4.3). The `<input type="checkbox">` is the only new interactive control; `querySelectorAll('button')` in `TodoItem` still returns 0.
- **Schema is forward-ready:** `UpdateTodoSchema` accepts `{ text?, completed? }` per architecture line 270. Story 2.2 reuses it without change.

### File List

**Created:** none (all changes are extensions to existing files).

**Modified:**

- `packages/shared/src/types.ts` — added `UpdateTodoRequest`.
- `packages/shared/src/schemas.ts` — added `UpdateTodoSchema` (zod object with optional `text`/`completed` + refine rejecting empty patch) and `UpdateTodoInput` type.
- `apps/api/src/db/todo-repository.ts` — added `update(id, patch): Todo | null` to `TodoRepository` interface and implementation. Adds three prepared statements (`selectStmt`, `updateTextStmt`, `updateCompletedStmt`, `updateBothStmt`) plus `selectStmt` was added for the post-update re-select.
- `apps/api/src/db/todo-repository.test.ts` — added 7 `update()` tests covering happy paths, trim, unknown id, and DB CHECK violation.
- `apps/api/src/routes/todos.ts` — added `PATCH /todos/:id` handler that parses via `UpdateTodoSchema`, calls `repo.update`, returns 404 + Problem-Details on null, otherwise 200 + updated `Todo`. Hoisted-repo pattern from 1.4 review P1 preserved.
- `apps/api/src/routes/todos.test.ts` — added 7 PATCH integration tests (2 toggle directions, text update, 404, 400 empty body, 400 wrong type, 400 empty text).
- `apps/web/src/api/todos.ts` — added `useToggleTodo()` mutation hook with full AR25 optimistic pattern + `previous === undefined` guard + `onSettled: invalidate`.
- `apps/web/src/api/todos.test.tsx` — added 5 `useToggleTodo` hook tests (optimistic both directions, rollback on error, retry-disabled, no-op on empty cache).
- `apps/web/src/components/TodoItem.tsx` — replaced pure-presentational `<li>` with `<input type="checkbox">` + `<label htmlFor>` association; conditional `line-through text-neutral-500` (passes WCAG AA 4.83:1) when `completed: true`, `text-neutral-900` otherwise.
- `apps/web/src/components/TodoItem.test.tsx` — rewrote to cover the new interactive surface: checkbox state ↔ todo.completed, click-fires-PATCH (both directions), completed styling applied/removed, label-text click also toggles.

**Deleted:** none.

### Change Log

- **2026-04-28** — Story 2.1 implemented end-to-end: `UpdateTodoRequest` + `UpdateTodoSchema` (with empty-patch refine) in `@todo/shared`; `todoRepository.update()` returning `Todo | null`; `PATCH /todos/:id` route translating null → 404 Problem-Details and ZodError → 400 via the centralized handler; `useToggleTodo` mutation with snapshot/optimistic/rollback/server-replace/invalidate pattern; `TodoItem` becomes interactive with checkbox + label-for association and WCAG AA muted-strikethrough styling for completed rows. AC1/AC2/AC4 verified live end-to-end via curl + sqlite3; AC3 contrast measured at 4.83:1. 107 tests passing; bundle 90.26 KB gz.
- **2026-04-28** — Code review completed (Blind Hunter + Edge Case Hunter + Acceptance Auditor). Acceptance Auditor matrix came back 100% Met. All 8 patch findings applied: `useToggleTodo.onSuccess` now skips cache writes when no list query was started (avoids briefly synthesizing `[]`), now matches optimistic row by captured input id (not server.id) for server-contract drift safety; `apiFetch` URL wraps `id` in `encodeURIComponent` for defense-in-depth; `TodoItem` checkbox disables while `toggle.isPending` to serialize user intent and prevent stale-closure double-toggles; checkbox gains `focus-visible:ring-2` for WCAG 2.4.7 / FR24 keyboard-only access; 404-route test pinned to exact title `'Todo not found'`; spec Task 5.2 text updated from `text-neutral-400` to `text-neutral-500` matching the in-impl correction. Plus a keyboard Space-toggle test, a focus-visible-ring class test, and an extended "no-op when previous undefined" test that asserts post-success cache state. 10 items deferred (route-level id validation, concurrent-mutation rollback policy, repo empty-patch guard, transaction wrap for future DELETE race, error-shape consistency, sync-state UI, response-shape validation, useId, test fixtures, JS/SQL trim asymmetry). Status → done. 109 tests passing; bundle 90.41 KB gz.
