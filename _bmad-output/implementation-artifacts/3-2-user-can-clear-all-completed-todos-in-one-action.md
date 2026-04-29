# Story 3.2: User can clear all completed todos in one action

Status: done

## Story

As a user,
I want a "Clear completed" button that removes all completed todos at once,
So that I can keep my list focused on active work.

## Acceptance Criteria

1. **AC1 — `<ClearCompletedButton />` removes every completed todo with a single click.** Given the list contains at least one completed todo, when the user clicks the button, all completed todos disappear from the visible list within the next paint frame (NFR16 / AR25 optimistic UI); the API receives `DELETE /api/todos?completed=true`; the server returns `204 No Content`; every row where `completed = 1` is removed from `apps/api/data.db`; rows where `completed = 0` are unaffected.

2. **AC2 — Button is disabled when no completed todos exist.** Given the list contains zero completed todos, when the user views the list, the button has `disabled={true}`, the disabled visual state, and `aria-disabled="true"` (or the native `disabled` attribute) so screen readers announce "dimmed/unavailable". Clicking the disabled button is a no-op (no mutation fires, no network request). When at least one completed todo exists, the button becomes enabled and clickable. (UX call: **disabled, not hidden** — predictable layout, no DOM reflow, screen-reader continuity.)

3. **AC3 — Optimistic write reaches every filter cache + rollback restores them.** Given the React Query cache holds entries at multiple keys (`['todos', 'all']`, `['todos', 'active']`, `['todos', 'completed']`), when the mutation's `onMutate` runs, every cache is updated via `setQueriesData({ queryKey: ['todos'] }, current => current.filter(t => !t.completed))` (the filter is a no-op on `'active'` caches because they hold no completed rows already; it empties the `'completed'` cache; it strips completed rows from the `'all'` cache). On server error, every cache is restored from its independent pre-mutation snapshot (Story 3.1 multi-cache rollback pattern).

4. **AC4 — Server validates `?completed=true` and rejects everything else.** Given a `DELETE /api/todos` request, when the server validates the query param, exactly the literal string `?completed=true` succeeds (returns `204` + empty body). Anything else (`?completed=false`, `?completed=1`, no query param at all, `?foo=bar`) returns `400` + Problem-Details with `errors[0].path === 'completed'`. Rationale: the architecture (AR14) documents `DELETE /todos?completed=true` as the only valid form; per-id deletion lives at `DELETE /todos/:id`. A bare `DELETE /todos` (no query) would be ambiguous — explicit rejection prevents accidental mass deletion via a malformed client.

5. **AC5 — Bulk-clear is idempotent on the server side.** Given zero completed todos, when the user (or curl) sends `DELETE /api/todos?completed=true` directly, the server returns `204` (deleted-count is 0; the response shape is the same as a non-zero delete). The button is normally disabled in this state (AC2), but the API contract holds for direct callers and for the race where the optimistic UI has stale data (e.g., another tab cleared first).

6. **AC6 — Keyboard-only operability.** Given the button is enabled and focused via Tab, when the user presses Enter or Space, the bulk-clear fires the same as a mouse click (FR24). The button must have a clear `focus-visible:ring-2 focus-visible:ring-neutral-700` indicator (Story 2.1 P6 carry-forward). When disabled, the button uses the native HTML `disabled` attribute and is therefore removed from the Tab sequence by every major browser — accepted: discoverability of the disabled state is provided visually (greyed-out style) and via the live list context (FilterBar precedes it). (Spec amended 2026-04-29 in code review of story-3-2: original sub-clause "still receives focus on Tab" was unfulfillable alongside `disabled={isDisabled}`; native `disabled` retained.)

## Tasks / Subtasks

### Backend: repository + route

- [x] **Task 1: Add `clearCompleted()` to `TodoRepository`** (AC: 1, 5)
  - [x] 1.1 — Extend the `TodoRepository` interface in `apps/api/src/db/todo-repository.ts` with `clearCompleted(): number` — returns the count of rows deleted (mirrors `RunResult.changes`). The number is informational; the route ignores it (returns 204 regardless), but it's there for tests and any future caller that wants the count.
  - [x] 1.2 — Inside `todoRepository(db)`, prepare statement `clearCompletedStmt = db.prepare('DELETE FROM todos WHERE completed = 1')`. Use `.run()`'s `RunResult.changes` to determine the count.
  - [x] 1.3 — Tests in `apps/api/src/db/todo-repository.test.ts` (new `describe('todoRepository.clearCompleted')` block):
    - Returns `0` and modifies nothing on an empty DB.
    - Returns `0` when only active todos exist; the active rows are untouched.
    - Removes ONLY `completed = 1` rows; active rows survive (seed mixed: 2 active + 2 completed → `clearCompleted()` returns `2`; `list()` returns the 2 active).
    - Removes all completed rows in a single call (seed 3 completed → `clearCompleted()` returns `3`; `list()` returns `[]`).
    - Subsequent call after a successful clear returns `0` (idempotency at the data-state level — the rows are gone after the first call).
    - Order of remaining active rows is preserved (insert active1 → completed1 → active2 → toggle completed1 to true → clear → list returns `[active1, active2]` in that order).

- [x] **Task 2: Add `DELETE /todos` route with `?completed=true` validation** (AC: 1, 4, 5)
  - [x] 2.1 — In `apps/api/src/routes/todos.ts`, register a new handler `app.delete<{ Querystring: { completed?: string } }>('/todos', handler)` AFTER the existing `DELETE /todos/:id`. Fastify routes with different path patterns coexist (`/todos` vs `/todos/:id`), so this is purely additive. Verify in Task 7.
  - [x] 2.2 — Validation: build a wrapper schema `const ClearQuerySchema = z.object({ completed: z.literal('true') });` (literal string, NOT `z.boolean()` — query-string values are always strings). Wrap inside the handler: `ClearQuerySchema.parse(request.query)`. ZodError → 400 via the centralized error handler (`error-handler.ts`), with `errors[0].path === 'completed'`. The literal `z.literal('true')` rejects every other value (no, true (boolean), 1, '', undefined) with the same path.
  - [x] 2.3 — On valid query: call `repo.clearCompleted()` (ignore the return value — the API contract is 204 regardless of how many rows were deleted, per AC5). Respond `reply.status(204).send()` (Fastify needs explicit empty send for 204; matches `DELETE /todos/:id`).
  - [x] 2.4 — Tests in `apps/api/src/routes/todos.test.ts` (new `describe('DELETE /todos?completed=true')` block):
    - With `?completed=true` and 2 completed + 2 active rows seeded → `204` + empty body; subsequent `GET /todos` returns the 2 active rows in order; `GET /todos?filter=completed` returns `[]`.
    - With `?completed=true` and zero completed rows seeded → `204` + empty body; the 2 active rows survive (idempotent server-side per AC5).
    - With `?completed=true` and an empty DB → `204` + empty body; `GET /todos` still returns `[]`.
    - With `?completed=false` → `400` + `errors[0].path === 'completed'`.
    - With NO query param at all (`DELETE /todos`) → `400` + `errors[0].path === 'completed'`. Note this carefully — it must NOT collide with `DELETE /todos/:id`. Fastify routes the bare path `/todos` to the new handler, then schema validation rejects the missing `completed` param.
    - With `?completed=1` → `400` (the literal is the string `'true'`, not the number-string `'1'`).
    - With `?completed=true&extra=foo` → `200` is wrong; check what zod's `z.object().parse()` does on extra keys. By default, zod allows extra keys (passthrough behavior on `.parse()` is to strip them, not error). So extra keys MUST be ignored — confirm with a test. If we want stricter behavior, switch to `.strict()`, but the architecture doesn't require it. Pick: **allow extra keys** (default zod), document in the test.
  - [x] 2.5 — Regression: confirm `DELETE /todos/:id` for an actual UUID still works (AC for Story 2.3 still passes). Add a regression assertion that creates a row, deletes it via `/todos/:id`, then verifies the row is gone — to catch any accidental route-shadowing introduced by the new handler.

### Frontend: `useClearCompleted` mutation hook

- [x] **Task 3: Author `useClearCompleted()` in `apps/web/src/api/todos.ts`** (AC: 1, 3)
  - [x] 3.1 — Add `useClearCompleted()` returning `useMutation<void, Error, void, MultiCacheContext>`. The input is `void` (no payload — the action is "clear all completed"). The output is `void` (server returns 204). Reuse the existing `MultiCacheContext` type (`{ previous: Array<[QueryKey, Todo[] | undefined]> }`).
  - [x] 3.2 — `mutationFn`: `() => apiFetch<void>('/todos?completed=true', { method: 'DELETE' })`. The path is hard-coded — no parameters, no encoding concerns. (No `encodeURIComponent` needed; the literal `?completed=true` is safe.)
  - [x] 3.3 — `retry: false` per AR26.
  - [x] 3.4 — `onMutate`: `await queryClient.cancelQueries({ queryKey: todosQueryKey })`; `const previous = snapshotTodosCaches(queryClient)`; if `!hasAnySeededCache(previous)` → return `{ previous }` and skip optimistic apply (Story 1.4 P6 + 2.1 P1 + 3.1 carry-forward). Otherwise: `queryClient.setQueriesData<Todo[]>({ queryKey: todosQueryKey }, current => current ? current.filter(t => !t.completed) : current)`. Return `{ previous }`.
    - Why this updater works across all three filter caches: `'all'` keeps actives only (correct); `'active'` already had no completed rows so the filter is a no-op (correct); `'completed'` becomes `[]` (correct). Single updater, three caches, no per-cache branching.
  - [x] 3.5 — `onError`: `if (context) restoreTodosCaches(queryClient, context.previous)` — uses the existing helper from Story 3.1 to walk the `[key, data][]` array and restore each cache independently.
  - [x] 3.6 — **No `onSuccess` cache write.** Mirror `useDeleteTodo` (Story 2.3 Task 4.5): the optimistic removal IS the final state on success — there's nothing to replace.
  - [x] 3.7 — `onSettled`: `queryClient.invalidateQueries({ queryKey: todosQueryKey })` (Story 1.4 P5). Reconciles every filter-keyed cache with the server's authoritative list.
  - [x] 3.8 — Tests in `apps/web/src/api/todos.test.tsx` (new `describe('useClearCompleted')` block, mirror `useDeleteTodo`'s structure):
    - Optimistic removal across multi-cache: seed both `['todos', 'all']` (mixed: 2 active + 2 completed) and `['todos', 'completed']` (the 2 completed). `mutate()`. Before the gated MSW response, assert: `['todos', 'all']` contains only the 2 active; `['todos', 'completed']` is `[]`. After MSW resolves with 204, both caches stay in their post-optimistic state.
    - Optimistic no-op on `'active'` cache: seed `['todos', 'active']` with 2 active rows (no completed). Mutate; assert the cache is unchanged through the lifecycle.
    - Rollback on server error: seed both `['todos', 'all']` (mixed) and `['todos', 'completed']` (2 completed). MSW returns 500. After error, BOTH caches revert to their independent pre-mutation snapshots.
    - `retry: false`: handler counts attempts; on 500, attempts === 1.
    - No-op when no cache exists: do NOT seed any cache. Mutate. The DELETE still fires (server-side authoritative action) but no cache is synthesized from `[]` (Story 1.4 P6 / 2.1 P1 / 3.1 hasAnySeededCache pattern). After `isSuccess`, every checked cache key returns `undefined` (or whatever `invalidateQueries`-triggered refetch produces — but no `useTodos` consumer is mounted in the hook test, so no refetch).
    - URL fidelity: capture the request URL and assert it matches `/api/todos?completed=true` exactly (NOT `/api/todos/?completed=true`, NOT `/api/todos?completed=1`). Bug-bait test.
  - [x] 3.9 — **Concurrent-mutation rollback policy carry-forward (action item #1 from Epic 2 retro):** the same per-mutation snapshot interleave issue that's deferred for the other 4 hooks applies here. Do not solve in 3.2; the architectural decision is owed before Epic 4 (Story 4.1 prework).

### Frontend: `<ClearCompletedButton />` component

- [x] **Task 4: Author `<ClearCompletedButton />`** (AC: 1, 2, 6)
  - [x] 4.1 — Create `apps/web/src/components/ClearCompletedButton.tsx`:
    - Props: `disabled: boolean` (controlled by parent — `<TodoApp />` derives it from the `'all'` query data). The button does NOT call `useTodos` itself — that would risk a redundant fetch. Parent owns the data subscription.
    - Internal: `const clear = useClearCompleted();`. Click handler: `clear.mutate()`.
    - Render a single `<button type="button">`:
      - `aria-label="Clear completed todos"` (full sentence; visible label is "Clear completed" but the aria-label is more explicit for screen readers; no inner double-quotes per Story 2.2 P5).
      - `disabled={disabled || clear.isPending}` — disabled when no completed rows exist OR while a clear-in-flight mutation is settling (Story 2.1 P2 / 2.3 P3 carry-forward). Prevents double-fire.
      - Visible label: "Clear completed" (Title Case, terse, matches FilterBar tone).
      - **Tailwind classes (palette + contrast):**
        - Enabled: `bg-neutral-100 text-neutral-700 hover:bg-neutral-200` — matches FilterBar's non-selected style. Contrast ratio: `text-neutral-700` (#404040) on `bg-neutral-100` (#f5f5f5) ≈ 9.7:1 (AAA). **Action item #3 from Epic 2 retro: contrast measured and documented in Dev Agent Record on dev completion.**
        - Disabled: `disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed`. WCAG 1.4.3 exempts disabled controls from contrast requirements — but the disabled state should still be visually distinct from enabled.
        - Focus: `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700` — Story 2.1 P6 carry-forward; meets AC6 + WCAG 2.4.7.
        - Layout: `rounded px-3 py-1.5 text-sm transition-colors` — matches FilterBar buttons.
      - Position: a small footer/toolbar slot below the list; specific layout is Task 5.
    - **Architecture rule (Epic 2 retro action item #2):** user-actionable elements use `<button>` (or anchor) — never `<label>` for non-form-control activation. This component uses a native `<button type="button">`. Documented here for spec template propagation.
  - [x] 4.2 — Tests in `apps/web/src/components/ClearCompletedButton.test.tsx`:
    - Renders a single `<button>` with accessible name `/clear completed/i`.
    - When `disabled={true}` prop, the button has the native `disabled` attribute; clicking it does NOT fire any mutation (assert via MSW request capture: zero DELETE requests).
    - When `disabled={false}`, clicking the button fires `DELETE /api/todos?completed=true` exactly once (capture the URL via MSW handler; assert path + query match exactly).
    - Button has `focus-visible:ring-2` class (regex match in `className`).
    - Button has `aria-label` matching `/clear completed/i`.
    - While the mutation is in-flight (gated MSW handler), the button is `disabled` even if the prop says `disabled={false}` — proves the in-flight self-disable works (Story 2.1 P2 carry-forward).
    - Test wrapper uses the hardened query client (Story 1.5 P3): `staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true, retry: false, mutations: { retry: false }`.

### Wire-up + integration

- [x] **Task 5: Wire `<ClearCompletedButton />` into `<TodoApp />`** (AC: 1, 2)
  - [x] 5.1 — In `apps/web/src/components/TodoApp.tsx`:
    - Add a top-level subscription: `const allTodos = useTodos('all');`. This produces a single `GET /api/todos` on mount (already issued today via TodoList's own `useTodos(filter)` when `filter === 'all'`; on other filters, this introduces ONE additional GET — acceptable for solo-local; React Query dedupes with the TodoList subscription when keys match). The data drives the disabled-state of ClearCompletedButton.
    - Derive `const hasCompleted = (allTodos.data ?? []).some(t => t.completed);`.
    - Render `<ClearCompletedButton disabled={!hasCompleted} />` AFTER `<TodoList filter={filter} />` (visually a footer below the list — the spec calls it a button; layout details are dev's call but this position keeps the FilterBar/list/clear-completed flow intuitive).
  - [x] 5.2 — **Why parent owns the data subscription, not the button itself:** if `<ClearCompletedButton />` had its own `useTodos('all')` subscription, every render of the page would create a duplicate React Query subscription on the same key. React Query dedupes the network call (only one GET fires) but maintains separate cache observers — fine for correctness, slightly wasteful. More importantly: if a future story moves the button to a different position or shows it conditionally, the subscription should follow the button's mount lifecycle in a single, predictable place.
  - [x] 5.3 — Update `apps/web/src/components/TodoApp.test.tsx`:
    - Add MSW handler that returns `[active1, completed1]` for `GET /api/todos`. Mount `<TodoApp />`, wait for the list to render. Assert ClearCompletedButton is enabled (`disabled` attribute absent or false).
    - Add MSW handler that returns `[active1]` only. Mount, wait, assert ClearCompletedButton is `disabled` (truthy).
    - Click "Clear completed" while `active1` and `completed1` are visible (filter='all'); MSW handler for `DELETE /api/todos?completed=true` returns 204; assert: (a) the request was sent, (b) the completed item disappears from the visible list within the optimistic frame (use `findByRole('listitem')` and assert there's now only one — `active1`).
    - Filter == 'completed' interaction: switch to "Completed" filter (assert `GET /api/todos?filter=completed`); verify the ClearCompletedButton disabled-state still tracks `useTodos('all')`, NOT the visible-filter data. (i.e., the button is enabled when there's a completed somewhere even if the visible filter is showing them.)
  - [x] 5.4 — Update `apps/web/src/components/TodoList.test.tsx`: no change expected — TodoList still owns its filter-driven `useTodos(filter)` subscription. Run the existing tests; they should pass unchanged.

### End-to-end verification

- [x] **Task 6: Verify** (AC: 1, 2, 3, 4, 5, 6)
  - [x] 6.1 — `npm test` from root → all tests pass. API 91 (was 77; +14). Web 106 (was 90; +16). Net: +30 tests across the new repo method, route, hook, component, and wire-up suites.
  - [x] 6.2 — Verified via `clicking ClearCompletedButton fires DELETE /api/todos?completed=true and removes the completed row optimistically` (TodoApp.test.tsx) — captures the exact URL, confirms list shrinks to one row labelled "active" within the optimistic frame, then resolves the gated 204. Curl probe (6.6) further confirmed the live `npm run dev:api` server responds 204 with empty body.
  - [x] 6.3 — Covered by `renders ClearCompletedButton disabled when the all-list has zero completed todos` (TodoApp.test.tsx) and `renders disabled when disabled={true}; clicking fires no DELETE request` (ClearCompletedButton.test.tsx) — disabled attribute true, no network request.
  - [x] 6.4 — Covered by `ClearCompletedButton disabled-state tracks useTodos("all"), not the visible filter` (TodoApp.test.tsx): switches to Completed filter, visible list empties; button-subscribed `'all'` cache still carries a completed row; button stays enabled.
  - [x] 6.5 — Covered by `optimistic write is a no-op on the active-only cache (filter has no completed rows)` (todos.test.tsx, useClearCompleted block): seeds `['todos', 'active']` with 2 active rows, mutate, asserts cache unchanged through the lifecycle.
  - [x] 6.6 — `curl -s -X DELETE 'http://127.0.0.1:3000/todos?completed=true'` → `204` empty body on populated DB and on empty DB (idempotent re-clear). Verified live.
  - [x] 6.7 — `curl -s -X DELETE 'http://127.0.0.1:3000/todos?completed=false'` → `400` with `{"title":"Validation failed","errors":[{"path":"completed","message":"Invalid literal value, expected \"true\""}]}`. `errors[0].path === 'completed'` confirmed.
  - [x] 6.8 — `curl -s -X DELETE 'http://127.0.0.1:3000/todos'` (no query) → `400` with `errors[0].path === 'completed'`. Confirmed bare path routes to bulk handler, not per-id.
  - [x] 6.9 — `curl -s -X DELETE 'http://127.0.0.1:3000/todos/019dd830-8679-75fb-b09f-1fc28a3656ca'` → `204`; row removed; per-id route still functional (no shadowing). Also covered by `regression: DELETE /todos/:id (per-id) still works after the bulk handler is registered` in routes test.
  - [x] 6.10 — Native `<button type="button">` with `focus-visible:ring-2 focus-visible:ring-neutral-700` (asserted via className regex match in ClearCompletedButton.test.tsx). Tab-order naturally follows DOM order: NewTodoInput → FilterBar → list items → ClearCompletedButton (last child of `<div class="w-full max-w-md">`). Enter/Space activation is browser-default for native buttons. In-browser visual confirmation deferred to reviewer; structural correctness verified by tests.
  - [x] 6.11 — `npm run build` → `dist/assets/index-*.js 300.28 kB │ gzip: 88.38 kB`. +0.11 KB gz vs Story 3.1 baseline (88.27 KB). Well under the < 90 KB target and the ≤ 200 KB cap.

## Dev Notes

### Scope discipline

**In scope:**

- BE: `clearCompleted()` repo method; `DELETE /todos?completed=true` route with strict `z.literal('true')` validation.
- FE: `useClearCompleted()` mutation hook with multi-cache optimistic + rollback (Story 3.1 pattern).
- FE: `<ClearCompletedButton />` component (always rendered, disabled when no completed exist).
- FE: `<TodoApp />` wires the button + subscribes to `useTodos('all')` to drive the disabled state.

**Out of scope:**

- **Confirmation dialog or "Are you sure?" prompt.** Spec says "single click"; bulk-delete is recoverable per FR12 (server is source of truth for what was deleted, but at this scale we don't have undo). If user-error proves to be a real concern, an undo affordance can be added later — explicitly NOT in this story.
- **Undo affordance.** Out of scope (PRD Growth: "Undo on delete"). Same applies to bulk-clear.
- **Per-todo sync state visualization (FR17).** Story 4.1.
- **Retry affordance after a failed clear (FR19).** Story 4.2 — error state currently rolls back silently (same pattern as toggle/update/delete failures today).
- **Hide-when-no-completed instead of disable-when-no-completed.** Decision: **disabled is correct here** — predictable layout (no DOM reflow), screen-reader continuity (the button doesn't appear/disappear surprising the user), and matches PRD `Accessibility Level` (visible focus indicators on every interactive element). Hide vs disable is the same choice resolved in Story 2.3 Task 5.4 for the per-row delete button (kept always visible there). Stay consistent.
- **Confirmation that the optimistic write is filter-aware.** AC6 of Story 3.1 already accepted "delayed disappearance after `onSettled` refetch" as the v1 behavior for filter-eligibility changes. The `clearCompleted` updater is filter-naïve by design — the per-cache filter just happens to be a correct, single-line operation here because `t.completed` is the bulk-clear predicate AND the `'completed'` cache predicate.

### Architectural decisions binding this story

- **AR14 — DELETE /todos?completed=true:** the literal endpoint specified in the architecture's API surface (architecture.md line 273). The route MUST be `DELETE /todos` with the `?completed=true` query param. Any other shape (e.g., `DELETE /todos/clear-completed` as a custom action endpoint) is rejected by the architecture as "non-RESTful and terser-than-warranted."
- **AR15 — Problem-Details for errors:** the 400 on invalid `?completed=` uses the centralized error handler (`error-handler.ts`). Rendered shape: `{ title: 'Validation failed', errors: [{ path: 'completed', message: '...' }] }`. The `path` is set by zod's `z.object({ completed: z.literal('true') })` issue path — verified against Story 3.1 Task 3.3's identical wrapping pattern.
- **AR23 — translation layer in `todoRepository`:** `clearCompleted()` returns a number (deleted-count), not a `Todo[]`. No translation needed — the count is a primitive.
- **AR24 — React Query owns server state:** `useClearCompleted` is a mutation that mutates server state (rows deleted) and invalidates the query cache; the button is a native `<button>` with `useState`-free internal logic (the in-flight state comes from React Query's `mutation.isPending`).
- **AR25 — onMutate/onError/onSettled pattern:** preserved exactly. The hook differs from the others only in: (a) input is `void`, (b) updater is `current.filter(t => !t.completed)`, (c) no `onSuccess` cache write (mirror `useDeleteTodo`).
- **AR26 — mutation `retry: false`:** unchanged.
- **AR30 — naming conventions:** query parameter is `?completed=true` (lowercase camelCase per architecture line 393); the value is the string literal `"true"`.
- **AR34 — shared types not duplicated:** no new shared type or schema is needed — `clearCompleted` doesn't extend the contract (the request shape is purely query-string, the response is empty).
- **NFR16 — feedback within next paint frame:** preserved via the `setQueriesData` optimistic write across all filter caches (Story 3.1 Task 5 refactor pays off here).
- **FR9 — clear all completed:** closed by this story.
- **FR24 — every primary action via keyboard alone:** ClearCompletedButton is a native `<button>`, focusable via Tab, activated via Enter/Space.

### Carry-forward from Epic 2 retro action items

- **Action item #1 (concurrent-mutation rollback policy):** still deferred. Story 3.2 does NOT solve it. The same per-mutation snapshot interleave issue documented in Stories 1.4 / 2.1 / 2.2 / 2.3 reviews carries here too — if the user clicks "Clear completed" while a `useToggleTodo` is in flight on a row that's transitioning to `completed=true`, mutation B's `previous` snapshot may include or exclude that row depending on ordering. Architecture decision is overdue (action item #1 deadline: before Story 4.1 dev-story dispatch).
- **Action item #2 (button-not-label for actions):** ClearCompletedButton uses `<button type="button">`. No `<label>` involved. Spec template rule applied.
- **Action item #3 (contrast check in spec):** measured ratios in Task 4.1 documented. Enabled state: `text-neutral-700` (#404040) on `bg-neutral-100` (#f5f5f5) ≈ 9.7:1 (AAA). Disabled state: `text-neutral-400` (#a3a3a3) on `bg-neutral-50` (#fafafa) — WCAG 1.4.3 exempts disabled controls from contrast requirements, but visible distinction is preserved. Dev should verify and note actual ratios in Dev Agent Record on completion.

### Carry-forward from Story 1.4 / 1.5 / 2.1 / 2.2 / 2.3 / 3.1 reviews

Every review-validated pattern applies:

- **Hardened test query client** (Story 1.5 P3): `staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true` on every test wrapper.
- **`getByRole('status')` paired with `toHaveTextContent`** (Story 1.5 P5): not directly relevant to the button itself; relevant to TodoApp tests where the loading state is checked.
- **`toHaveTextContent` over `textContent.toBe`** (Story 1.5 P6): for any text content assertions.
- **`focus-visible:ring-2`** (Story 2.1 P6): on the ClearCompletedButton.
- **`aria-label` without inner double-quotes** (Story 2.2 P5): N/A — the button's aria-label has no user text.
- **`previous === undefined` (or `!hasAnySeededCache`) guard in onMutate** (Story 1.4 P6 / 2.1 P1 / 3.1): preserved in the new hook.
- **`onSettled: invalidateQueries`** (Story 1.4 P5): unchanged.
- **`encodeURIComponent(id)` in mutation URLs** (Story 2.1 P3): N/A — no path params in this URL; the literal `?completed=true` is safe.
- **Match by captured input id in onSuccess** (Story 2.1 P4): N/A — no `onSuccess` cache write per Task 3.6.
- **Disable button while pending** (Story 2.1 P2 / 2.3 P3): applied via `disabled={disabled || clear.isPending}` (Task 4.1).
- **Hide vs disable design choice** (Story 2.3 Task 5.4): consistent — kept always visible, disabled when not actionable. AC2 codifies this.
- **Multi-cache rollback pattern** (Story 3.1 Task 5): full pattern reused; `restoreTodosCaches` and `snapshotTodosCaches` helpers consumed unchanged.
- **`previous` is `Array<[QueryKey, Todo[] | undefined]>`** (Story 3.1 multi-cache type): preserved via `MultiCacheContext` reuse.
- **Filter cache key shape** (Story 3.1 Task 4.2): `[...todosQueryKey, filter]` keying preserved; the prefix-match `{ queryKey: ['todos'] }` reaches every variant.

### Why the route name and query param are exactly `DELETE /todos?completed=true`

The architecture (line 273) explicitly documents this endpoint. Three near-equivalents were rejected at architecture time:

- `DELETE /todos/clear-completed` — custom action endpoint; non-RESTful; one extra path segment to maintain.
- `DELETE /todos/completed` — looks RESTful, but treats "completed" as if it were an `:id`. Confusing on inspection: is "completed" a reserved id? Conflicts with the `:id` route at the spec level.
- `POST /todos/clear-completed` — a non-idempotent verb for a clearly-idempotent operation.

`DELETE /todos?completed=true` is REST-correct, terser, and reuses the same path as the per-id form. The disambiguation is path-shape: bare `/todos` vs `/todos/:id`. Fastify routes them as separate handlers — verified in Task 7.

### Why the FE doesn't reuse the existing `useDeleteTodo` for "many"

`useDeleteTodo` takes `{ id: string }` and emits a `DELETE /todos/:id`. Looping it client-side for N completed todos would:

- Issue N parallel DELETE requests instead of one bulk DELETE.
- Race against the server (each DELETE writes; concurrent writes hit better-sqlite3 with WAL — works correctly per architecture, but pointlessly noisy).
- Multiply error scenarios — partial-clear if some succeed and some fail; per-row rollback semantics get tangled.

A single `DELETE /todos?completed=true` is one network call, one transaction-equivalent at the SQL layer (one `DELETE FROM todos WHERE completed = 1` statement is atomic), one rollback path on failure. Architecture chose the bulk endpoint for exactly these reasons.

### Why `<ClearCompletedButton />` doesn't subscribe to `useTodos` itself

Two reasons:

1. **Avoid duplicate subscriptions on the same key.** If both `<ClearCompletedButton />` and `<TodoApp />` (or `<TodoList />`) call `useTodos('all')`, React Query dedupes the network call but maintains separate observers. Not broken, but the data flow becomes harder to reason about — "where does the disabled-state come from?" should have one answer.
2. **Future flexibility.** If a future story moves the button (e.g., into a footer toolbar that's conditionally rendered), the data subscription should travel with the button's mount/unmount lifecycle predictably. Owning the subscription at `<TodoApp />` keeps that decision in one place.

The trade-off is one extra `GET /api/todos` (the `'all'` filter) when the user is on `'active'` or `'completed'` filter. Acceptable for solo-local. The list view's own subscription for `useTodos('completed')` (when filter === 'completed') runs in parallel — React Query's default behavior — and cache for `'all'` stays warm.

### Skeleton (informative — final code is dev's call)

**`apps/api/src/db/todo-repository.ts` (interface change + new statement):**

```ts
export interface TodoRepository {
  create(input: CreateTodoRequest): Todo;
  list(filter?: FilterValue): Todo[];
  update(id: string, patch: UpdateTodoRequest): Todo | null;
  delete(id: string): boolean;
  clearCompleted(): number;
}

// Inside todoRepository(db):
const clearCompletedStmt = db.prepare(`DELETE FROM todos WHERE completed = 1`);

// Inside the returned object:
clearCompleted() {
  const result = clearCompletedStmt.run();
  return result.changes;
},
```

**`apps/api/src/routes/todos.ts` (new route):**

```ts
const ClearQuerySchema = z.object({
  completed: z.literal('true'),
});

app.delete<{ Querystring: { completed?: string } }>(
  '/todos',
  async (request, reply) => {
    ClearQuerySchema.parse(request.query);
    repo.clearCompleted();
    return reply.status(204).send();
  },
);
```

**`apps/web/src/api/todos.ts` (new hook):**

```ts
export function useClearCompleted() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, void, MultiCacheContext>({
    mutationFn: () =>
      apiFetch<void>('/todos?completed=true', { method: 'DELETE' }),
    retry: false,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);
      if (!hasAnySeededCache(previous)) return { previous };

      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? current.filter((t) => !t.completed) : current),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context.previous);
    },
    // No onSuccess cache write: optimistic removal IS the final state on success.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

**`apps/web/src/components/ClearCompletedButton.tsx`:**

```tsx
import { useClearCompleted } from '../api/todos';

export interface ClearCompletedButtonProps {
  disabled: boolean;
}

export function ClearCompletedButton({ disabled }: ClearCompletedButtonProps) {
  const clear = useClearCompleted();
  const isDisabled = disabled || clear.isPending;

  return (
    <button
      type="button"
      aria-label="Clear completed todos"
      disabled={isDisabled}
      onClick={() => clear.mutate()}
      className="mt-4 w-full rounded bg-neutral-100 px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400"
    >
      Clear completed
    </button>
  );
}
```

**`apps/web/src/components/TodoApp.tsx` (wire-up):**

```tsx
import { useState } from 'react';
import type { FilterValue } from '@todo/shared';
import { useTodos } from '../api/todos';
import { ClearCompletedButton } from './ClearCompletedButton';
import { FilterBar } from './FilterBar';
import { NewTodoInput } from './NewTodoInput';
import { TodoList } from './TodoList';

export function TodoApp() {
  const [filter, setFilter] = useState<FilterValue>('all');
  const allTodos = useTodos('all');
  const hasCompleted = (allTodos.data ?? []).some((t) => t.completed);

  return (
    <main
      aria-label="Todo list"
      className="flex min-h-screen flex-col items-center bg-neutral-50 px-4 py-12"
    >
      <div className="w-full max-w-md">
        <h1 className="mb-6 text-center text-2xl font-semibold text-neutral-900">
          Todos
        </h1>
        <NewTodoInput />
        <FilterBar selected={filter} onChange={setFilter} />
        <TodoList filter={filter} />
        <ClearCompletedButton disabled={!hasCompleted} />
      </div>
    </main>
  );
}
```

### Test-coverage by tier

- **Unit (BE):** `db/todo-repository.test.ts` — `clearCompleted()` happy paths + idempotency.
- **Integration (BE):** `routes/todos.test.ts` — query-param validation, 204 on success, 204 on empty, 400 on invalid, regression on `DELETE /todos/:id`.
- **Unit (FE):** `api/todos.test.tsx` — `useClearCompleted` URL fidelity, multi-cache optimistic + rollback, retry: false, no-cache short-circuit.
- **Unit (FE):** `components/ClearCompletedButton.test.tsx` — disabled-when-no-completed, click → mutation, focus-visible, in-flight self-disable.
- **Unit (FE):** `components/TodoApp.test.tsx` — wire-up: button enables/disables based on `useTodos('all')` data; click clears the visible list optimistically; disabled-state independent of current filter.
- **E2E:** Story 5.2 happy-path will exercise clear-completed at the end of the flow.

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/components/ClearCompletedButton.tsx`
- `apps/web/src/components/ClearCompletedButton.test.tsx`

**Modified:**

- `apps/api/src/db/todo-repository.ts` — adds `clearCompleted(): number` to the interface and implementation.
- `apps/api/src/db/todo-repository.test.ts` — adds the `describe('todoRepository.clearCompleted')` block (~6 new tests).
- `apps/api/src/routes/todos.ts` — adds `app.delete('/todos', handler)` for the bulk-clear endpoint.
- `apps/api/src/routes/todos.test.ts` — adds the `describe('DELETE /todos?completed=true')` block (~7 new tests).
- `apps/web/src/api/todos.ts` — adds `useClearCompleted()`.
- `apps/web/src/api/todos.test.tsx` — adds the `describe('useClearCompleted')` block (~6 new tests).
- `apps/web/src/components/TodoApp.tsx` — subscribes to `useTodos('all')`, derives `hasCompleted`, renders `<ClearCompletedButton />`.
- `apps/web/src/components/TodoApp.test.tsx` — adds clear-completed wire-up tests (~3 new tests).

**Deleted:** none.

**Net change estimate:** ~+150 LOC source, ~+250 LOC tests, ~+13 unit/integration tests, ~0 KB E2E (deferred to 5.2).

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — `DELETE /todos?completed=true` (line 273); Problem-Details error shape (lines 281-291); HTTP status codes (lines 292-298).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — UI state in `useState` (line 488); React Query mutation pattern (line 487); `retry: false` mutation default (AR26).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Process-Patterns`] — error handling, validation, retry semantics (lines 504-531).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Project-Structure`] — `ClearCompletedButton.tsx` slot (line 650), `useClearCompleted` listed under `api/todos.ts` (line 638).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Requirements-to-Structure-Mapping`] — FR9 → `ClearCompletedButton.tsx` + `routes/todos.ts (DELETE with completed=true)` (line 738).
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-3-2`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR9 (clear all completed); FR16 (immediate visual feedback / optimistic UI); FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/3-1-user-can-filter-the-list-to-show-all-active-or-completed-todos.md`] — multi-cache `setQueriesData/getQueriesData` pattern; `MultiCacheContext` type; `snapshotTodosCaches` / `restoreTodosCaches` / `hasAnySeededCache` helpers.
- [Source: `_bmad-output/implementation-artifacts/2-3-user-can-delete-a-todo.md`] — `useDeleteTodo` no-onSuccess pattern; in-flight self-disable pattern; aria-label sentence pattern.
- [Source: `_bmad-output/implementation-artifacts/epic-2-retro-2026-04-29.md`] — action items #1 (concurrent-mutation policy, deferred), #2 (button-not-label, applied), #3 (spec-time contrast check, applied).
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] — concurrent-mutation rollback policy (carry-forward from Stories 1.4 / 2.1 / 2.2 / 2.3 reviews); aria-label normalization for long/control-char text (relevant if user text ever appears in this button's label — currently does not).

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story)

### Debug Log References

_None._

### Completion Notes List

#### Implementation summary

Implemented bulk-clear of completed todos end-to-end via the architecture's documented `DELETE /todos?completed=true` endpoint (AR14, FR9). Backend adds a single prepared statement (`DELETE FROM todos WHERE completed = 1`), a literal-string zod query schema (`z.literal('true')`), and a 204-on-success handler. Frontend adds `useClearCompleted()` mirroring `useDeleteTodo`'s no-`onSuccess`-write pattern, the multi-cache `setQueriesData(filter)` updater, and the `MultiCacheContext` rollback path. Component is a native `<button type="button">` with parent-driven `disabled` prop, in-flight self-disable via `mutation.isPending`, and the carry-forward `focus-visible:ring-2` indicator. `<TodoApp />` owns the data subscription (`useTodos('all')`) so the button's disabled-state is independent of the visible filter — exercised by a wire-up test that switches to the Completed filter (visible list empty) while the all-cache still carries a completed row.

TDD discipline: every block was RED-then-GREEN — repo tests failed with `clearCompleted is not a function`, route tests failed with 404 / wrong status, hook tests failed at import (no export), component tests failed at module-load (file missing), TodoApp tests failed at button-not-found.

#### Acceptance criteria coverage matrix

- AC1 — bulk-clear in one click: `clicking ClearCompletedButton fires DELETE /api/todos?completed=true and removes the completed row optimistically` (TodoApp.test.tsx) + `removes only completed=1 rows; active rows survive (mixed seed)` (todo-repository.test.ts) + curl 6.6.
- AC2 — disabled when no completed: `renders ClearCompletedButton disabled when the all-list has zero completed todos` + `renders ClearCompletedButton enabled when the all-list contains a completed todo` (TodoApp.test.tsx) + `renders disabled when disabled={true}; clicking fires no DELETE request` (ClearCompletedButton.test.tsx).
- AC3 — multi-cache optimistic + rollback: `optimistically removes completed rows across all and completed caches`, `optimistic write is a no-op on the active-only cache`, `rolls back BOTH caches independently on server error` (todos.test.tsx, useClearCompleted block).
- AC4 — server validation: `with ?completed=false → 400`, `with NO query param at all → 400`, `with ?completed=1 → 400`, `with ?completed=true&extra=foo → 204` (todos.test.ts) + curl 6.7, 6.8.
- AC5 — server-side idempotency: `with zero completed rows seeded → 204`, `with an empty DB → 204` (todos.test.ts) + repo `subsequent call after a successful clear returns 0` + curl 6.6 idempotent re-run.
- AC6 — keyboard operability: `has focus-visible:ring-2 class for AC6 keyboard focus indicator` + native `<button type="button">` (browser-default Enter/Space activation).

#### Architecture decisions reused

- AR14 endpoint shape preserved verbatim.
- AR15 Problem-Details: zod issue path lands at `errors[0].path === 'completed'` via centralized error handler — verified.
- AR23 translation: `clearCompleted(): number` returns `RunResult.changes` directly.
- AR24/25/26: `useMutation` with `retry: false`, `onMutate`/`onError`/`onSettled`, no `onSuccess` (mirror useDeleteTodo).
- AR30 naming: `?completed=true` lowercase, value is the literal string `'true'`.
- AR34: no shared schema needed — query-string only, response empty.

#### Carry-forward review patterns applied

- Story 1.4 P5: `onSettled: invalidateQueries`.
- Story 1.4 P6 / 2.1 P1 / 3.1: `hasAnySeededCache` guard before optimistic apply.
- Story 1.5 P3: hardened test query client (`staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true`, `retry: false`).
- Story 2.1 P2 / 2.3 P3: in-flight self-disable via `disabled={disabled || clear.isPending}`.
- Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` indicator.
- Story 2.3 Task 4.5: no `onSuccess` cache write — optimistic removal is the final state.
- Story 3.1 multi-cache: `snapshotTodosCaches` / `restoreTodosCaches` / `MultiCacheContext` consumed unchanged.

#### Epic 2 retro action items

- #1 (concurrent-mutation rollback policy): still deferred. Same per-mutation snapshot interleave issue applies; architectural decision owed before Story 4.1 dispatch.
- #2 (button-not-label for actions): applied. `<button type="button">` only, no `<label>` repurposing.
- #3 (contrast check at spec time): measured. Enabled `text-neutral-700` (#404040) on `bg-neutral-100` (#f5f5f5) ≈ 9.7:1 (AAA). Disabled `text-neutral-400` (#a3a3a3) on `bg-neutral-50` (#fafafa) — WCAG 1.4.3 exempts disabled controls from contrast requirements; visual distinction from enabled state preserved.

#### Verification results

- `npm test` (root): lint + typecheck + 91 API + 106 web all pass.
- `npm run build`: bundle 88.38 KB gz (target < 90 KB; cap ≤ 200 KB) — +0.11 KB gz over Story 3.1 baseline.
- Live API curl sweep: 204 on `?completed=true` (populated + empty), 400 with correct path on `?completed=false`, no-query, and `?completed=1`, 204 on `?completed=true&extra=foo`, 204 on `DELETE /todos/:id` regression.
- In-browser keyboard tab-order + focus-ring visual: structural verification via tests; live-browser smoke deferred to reviewer.

### File List

**Created:**

- `apps/web/src/components/ClearCompletedButton.tsx`
- `apps/web/src/components/ClearCompletedButton.test.tsx`

**Modified:**

- `apps/api/src/db/todo-repository.ts` — `clearCompleted(): number` added to interface + impl; new prepared statement `clearCompletedStmt`.
- `apps/api/src/db/todo-repository.test.ts` — new `describe('todoRepository.clearCompleted')` block (6 tests).
- `apps/api/src/routes/todos.ts` — new `app.delete('/todos', ...)` handler with `ClearQuerySchema = z.object({ completed: z.literal('true') })`.
- `apps/api/src/routes/todos.test.ts` — new `describe('DELETE /todos?completed=true')` block (8 tests including the per-id regression).
- `apps/web/src/api/todos.ts` — `useClearCompleted()` exported.
- `apps/web/src/api/todos.test.tsx` — new `describe('useClearCompleted')` block (6 tests).
- `apps/web/src/components/TodoApp.tsx` — adds `useTodos('all')` subscription, derives `hasCompleted`, renders `<ClearCompletedButton disabled={!hasCompleted} />` after `<TodoList />`.
- `apps/web/src/components/TodoApp.test.tsx` — 4 new wire-up tests.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — `3-2-...` moved `ready-for-dev` → `in-progress` → `review`.

**Deleted:** none.

### Change Log

- 2026-04-29 — Story 3.2 implemented end-to-end. BE: `clearCompleted()` repo method + `DELETE /todos?completed=true` route with strict `z.literal('true')` validation. FE: `useClearCompleted()` hook with multi-cache optimistic + rollback (Story 3.1 pattern), `<ClearCompletedButton />` native button with parent-driven disabled-state, wired into `<TodoApp />` via a single `useTodos('all')` subscription. All ACs covered by tests; live curl + build verified. Status moved to `review`.

### Review Findings

- [x] [Review][Decision] AC6 sub-clause "disabled button still receives focus on Tab" unfulfillable with native `disabled` — Resolved: spec amended in AC6 to drop the sub-clause; native `disabled` stays. No code change.
- [x] [Review][Patch] Add `useRef`-based onClick guard to prevent synchronous double-click double-fire (React state lag between fireEvent.click calls); test asserts exactly one DELETE on `fireEvent.click(button); fireEvent.click(button)` [`apps/web/src/components/ClearCompletedButton.tsx`]
- [x] [Review][Patch] Add component-level 5xx error test — button re-enables after error, follow-up click fires another DELETE [`apps/web/src/components/ClearCompletedButton.test.tsx`]
- [x] [Review][Patch] Add test for repeated `?completed=true&completed=false` query param (400 + path='completed') [`apps/api/src/routes/todos.test.ts`]
- [x] [Review][Patch] Add test for `DELETE /todos/` (trailing slash) routing pinning Fastify's deterministic response (400 or 404) [`apps/api/src/routes/todos.test.ts`]
- [x] [Review][Patch] Add test asserting ClearCompletedButton is `disabled` during `useTodos('all')` loading state [`apps/web/src/components/TodoApp.test.tsx`]
- [x] [Review][Patch] Capture and assert request URL in the `disabled={true}` ClearCompletedButton test [`apps/web/src/components/ClearCompletedButton.test.tsx`]
- [x] [Review][Defer] `useClearCompleted` concurrent-mutation interleave (mid-toggle race, double-`mutate()`, snapshot-of-snapshot rollback) [`apps/web/src/api/todos.ts:231-257`] — deferred, concurrent-mutation rollback policy already deferred per Epic 2 retro action item #1 (Task 3.9 carry-forward); architectural decision owed before Story 4.1
- [x] [Review][Defer] Error state and hung-request UX (`useTodos('all').error` silently disables button; no abort on hung DELETE) [`apps/web/src/components/TodoApp.tsx:14-15`, `apps/web/src/api/client.ts`] — deferred, error state owned by Story 4.3 (FR20); AbortController carry-forward from Story 1.4 review
- [x] [Review][Defer] `clearCompletedStmt` runs full scan on `WHERE completed = 1` (no partial index) [`apps/api/src/db/todo-repository.ts:58`] — deferred, perf concern at scale; revisit when DB row count justifies a partial index
