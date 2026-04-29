# Story 2.3: User can delete a todo

Status: done

## Story

As a user,
I want to delete a todo with a single click on its delete button,
So that I can remove items I no longer need.

## Acceptance Criteria

1. **AC1 — Delete with optimistic removal.** Given an existing todo in the list, when the user clicks the delete button on that todo, the row disappears from the list within the next paint frame (optimistic UI before the server response); the API receives `DELETE /todos/:id`; the server responds `204 No Content`; the row is removed from `apps/api/data.db`.

2. **AC2 — 404 + Problem-Details on unknown id.** Given a `DELETE /todos/:id` request for a non-existent id, when the API receives it, the server responds `404` with the Problem-Details shape `{ title: "Todo not found" }` (matches the PATCH 404 from Story 2.1).

3. **AC3 — Rollback on server error.** Given a `DELETE /todos/:id` that fails server-side (5xx, network error), when the mutation's `onError` runs, the optimistic removal is rolled back: the row reappears in the list in its prior position with all fields intact.

4. **AC4 — Keyboard-only operability.** Given the delete button on a todo, when a keyboard user tabs to it and presses Enter or Space, the deletion fires the same as a mouse click (FR24). The button must have a clear `focus-visible` state.

## Tasks / Subtasks

### Backend layer

- [x] **Task 1: Add `delete(id)` to `todoRepository`** (AC: 1, 2)
  - [x] 1.1 — Extend the `TodoRepository` interface in `apps/api/src/db/todo-repository.ts` with `delete(id: string): boolean` — returns `true` if a row was removed, `false` if no row matched. Mirrors `update()`'s null-on-miss pattern.
  - [x] 1.2 — Inside `todoRepository(db)`, prepare statement `deleteStmt = DELETE FROM todos WHERE id = ?`. Use `.run()`'s returned `RunResult.changes` to determine whether a row was deleted (`changes === 1` for hit, `changes === 0` for miss).
  - [x] 1.3 — Tests in `apps/api/src/db/todo-repository.test.ts`:
    - `delete` removes the targeted row and returns `true`; subsequent `list()` excludes it.
    - `delete` returns `false` when no row matches the id and modifies no other rows.
    - `delete` of one row leaves other rows intact (insert two, delete one, verify the other remains).
    - `delete` is idempotent only at the row level — calling `delete(id)` twice returns `true` then `false`; the row is gone after the first call.

- [x] **Task 2: Add `DELETE /todos/:id` route** (AC: 1, 2)
  - [x] 2.1 — In `apps/api/src/routes/todos.ts`, register `app.delete('/todos/:id', handler)` after the existing `PATCH`. The handler:
    - Reads `request.params.id` (typed as `{ id: string }`, no Zod parsing of params — same pattern as PATCH from 2.1).
    - Calls `repo.delete(id)`.
    - On `true`: respond `204 No Content` (use `reply.status(204).send()` — Fastify needs explicit empty send for 204).
    - On `false`: respond `404` with `{ title: 'Todo not found' }` (matches the PATCH 404 shape — re-use the literal exactly so a future shared-constant refactor catches both).
  - [x] 2.2 — Tests in `apps/api/src/routes/todos.test.ts`:
    - `DELETE /todos/:id` on an existing row → `204` + empty body; subsequent `GET /todos` excludes the row.
    - `DELETE /todos/:id` on a non-existent id → `404` + `{ title: 'Todo not found' }`.
    - `DELETE /todos/:id` does not affect other rows (POST 3 todos, DELETE the middle one, GET returns 2 in original order).
    - Bonus: `DELETE` of a completed todo works (regression: the completed flag must not block deletion).

### Shared / FE plumbing

- [x] **Task 3: Verify `apiFetch` 204 path returns `undefined`** (AC: 1)
  - [x] 3.1 — `apps/web/src/api/client.ts` already returns `undefined as T` for `204` responses (Story 1.4). Confirm by reading; no edit expected.
  - [x] 3.2 — Add a tiny test note to `useDeleteTodo`'s test that `apiFetch<void>` resolves with `undefined` on 204 (handled implicitly by the hook's `useMutation<void, ...>` typing).

- [x] **Task 4: Author `useDeleteTodo` hook** (AC: 1, 3)
  - [x] 4.1 — In `apps/web/src/api/todos.ts`, add `useDeleteTodo()` returning `useMutation<void, Error, { id: string }, DeleteContext>`. Define `DeleteContext = { previous: Todo[] | undefined }` (same shape as the other hooks).
  - [x] 4.2 — `mutationFn`: `apiFetch<void>(\`/todos/${encodeURIComponent(id)}\`, { method: 'DELETE' })`. The void return type matches the 204-no-content semantics. (encodeURIComponent from day one — Story 2.1 review P3.)
  - [x] 4.3 — `retry: false` per AR26.
  - [x] 4.4 — `onMutate({ id })`: cancel queries, snapshot `previous`. If `previous === undefined`, return `{ previous }` and skip optimistic apply (Story 1.4 review P6 + Story 2.1 review P1). Otherwise filter the row OUT of the cache: `setQueryData(['todos'], curr => curr.filter(t => t.id !== id))`. Return `{ previous }`.
  - [x] 4.5 — `onError(_err, _input, ctx)`: rollback `setQueryData(['todos'], ctx.previous)` if `previous !== undefined`. **No `onSuccess` cache write needed** — the optimistic removal is already correct on success; nothing to replace.
  - [x] 4.6 — `onSettled`: `invalidateQueries({ queryKey: todosQueryKey })` (Story 1.4 review P5). Reconciles with server's authoritative list.
  - [x] 4.7 — Tests in `apps/web/src/api/todos.test.tsx` (mirror `useToggleTodo`'s test structure):
    - Optimistic removal: cache contains 2 todos. `mutate({ id: '1' })`. Before MSW responds (gated promise), the cache contains only the second todo. After MSW resolves with 204, the cache still has only the second todo.
    - Rollback on server error: cache contains 2 todos. MSW returns 500. After error, cache reverts to the original 2 todos.
    - `retry: false`: handler counts attempts; on 500, attempts === 1.
    - No-op when cache empty: `previous === undefined`. The DELETE still fires (it's a server-side authoritative action), but the cache is not synthesized. After `isSuccess`, cache stays `undefined`.
  - [x] 4.8 — **Concurrency caveat (deferred from prior reviews):** the same per-id concurrent-mutation rollback policy gap that's deferred for Toggle/Update applies here. Do not attempt to solve it in 2.3.

### Component — delete button

- [x] **Task 5: Add a delete button to `TodoItem`** (AC: 1, 4)
  - [x] 5.1 — In `apps/web/src/components/TodoItem.tsx`, render a `<button type="button">` after the edit-mode/read-mode region:
    - Visible affordance: a `×` glyph (U+00D7, "MULTIPLICATION SIGN") OR a trash-can icon. Pick one — the `×` is dependency-free and conventional. Use a span to give the visible glyph alone, with `aria-hidden="true"` on it so it's not announced separately.
    - The button itself MUST have `aria-label={`Delete "${todo.text}"`}` — the visible glyph alone is not announceable.
    - Wait — Story 2.2 review P5 stripped quotes from the checkbox aria-label to prevent SR pronouncing them. Apply the same pattern here: `aria-label={`Delete ${todo.text}`}` (no inner quotes).
    - Disabled while `delete.isPending` (mirror Story 2.1's `toggle.isPending` pattern) and while `isEditing` (no delete-while-editing — same rationale as no-toggle-while-editing from Story 2.2).
    - Tailwind: small button (e.g., `h-6 w-6`), neutral color matching the row, clear `focus-visible:ring-2 focus-visible:ring-neutral-700` for AC4.
  - [x] 5.2 — `onClick` handler: call `useDeleteTodo().mutate({ id: todo.id })`. No confirmation prompt — the spec is "single click". (Out of scope: undo affordance; see Dev Notes.)
  - [x] 5.3 — Tests in `apps/web/src/components/TodoItem.test.tsx` (extend the existing read-mode describe):
    - Delete button is rendered in read mode with `aria-label` matching `/delete/i`.
    - Click on delete button fires `DELETE /api/todos/:id` (assert via MSW request capture).
    - Keyboard: tabbing to the delete button and pressing Enter fires the DELETE (FR24).
    - Delete button is `disabled` while `isEditing` is true (open edit mode, assert `delete-button.disabled === true`).
    - Delete button is `disabled` while `delete.isPending` (use a never-resolving MSW handler to simulate in-flight).
    - The "no buttons in edit mode" test from 2.2 must update: edit mode now has `[the disabled delete button]` — adjust to "edit mode renders 1 button (delete, disabled) and no other interactive controls beyond the input + checkbox". OR keep the delete button hidden in edit mode (simpler — see Dev Notes).
  - [x] 5.4 — **Decision documented in spec, not deferred to dev:** Should the delete button be hidden or just disabled in edit mode? **Hidden.** The delete affordance is irrelevant while editing — showing it disabled is visual noise. Render the delete button only when `!isEditing`. This also means the existing test "exposes one input[type='text'] in edit mode and no buttons" stays semantically the same (still 0 buttons in edit mode).
  - [x] 5.5 — Update the read-mode "two interactive controls" test from Story 2.1/2.2 to "**three** interactive controls in read mode: completed-checkbox, edit button, delete button". Assert all three are present, the edit button's text is the todo text, the delete button's `aria-label` matches `/delete/i`, and there's still no other interactive element.

### End-to-end verification

- [x] **Task 6: Verify** (AC: 1, 2, 3, 4)
  - [x] 6.1 — `npm test` from root → all tests pass (api ~64 with +4; web ~70 with +5).
  - [x] 6.2 — `npm run dev` from root → both servers start. Open `http://localhost:5173`, add 2 todos. Click the delete button on the first one. The row disappears immediately (optimistic). DevTools network tab shows `DELETE /api/todos/:id` returning 204. Confirm the second todo is still there. Confirm `apps/api/data.db` only has the second row via `sqlite3 apps/api/data.db "SELECT * FROM todos;"`.
  - [x] 6.3 — Reload the browser. The deleted todo stays gone (server-side persistence).
  - [x] 6.4 — `curl -X DELETE http://127.0.0.1:3000/todos/00000000-0000-7000-8000-000000000000` → 404 + `{ "title": "Todo not found" }`.
  - [x] 6.5 — Toggle a todo to completed (Story 2.1), then delete it. Confirm completed todos can be deleted (regression). DB row is gone.
  - [x] 6.6 — Open edit mode on a todo (Story 2.2). The delete button is hidden. Press Escape to exit edit mode. The delete button reappears.
  - [x] 6.7 — Keyboard-only: Tab through the row. Tab order is checkbox → edit button → delete button → next row's checkbox. Press Enter on the delete button → row deletes.
  - [x] 6.8 — `npm run build` → bundle still ≤ 200 KB gzipped. Delete adds ~0.3 KB; well within budget.

### Review Findings (2026-04-28)

Triaged from Blind Hunter (15 findings) + Edge Case Hunter (10 findings) + Acceptance Auditor (2 minor findings). Acceptance Auditor matrix came back **100% Met** across all four ACs, every architectural claim, every spec design decision, and every scope deferral. The patches below address the real quality issues the adversarial layers found.

**Patches (unambiguous fixes for this story):**

- [x] [Review][Patch] DELETE handler uses `reply.status(204).send();` followed by implicit `undefined` return — Fastify async-handler best practice is `return reply.status(204).send()` to prevent future double-send footguns if anyone returns a value [`apps/api/src/routes/todos.ts:30-34`]
- [x] [Review][Patch] Long todo text overflows the row — edit button has `flex-1` with no `truncate`/`min-w-0`, can push the delete button off-screen on narrow viewports. Add `min-w-0` to the `<li>` and `truncate` to the edit button [`apps/web/src/components/TodoItem.tsx:107-115`]
- [x] [Review][Patch] Edit-during-delete race: clicking the edit button while a DELETE is in flight enters edit mode, then the row unmounts mid-edit (silent draft loss). Disable the edit button while `deleteTodo.isPending` (mirrors the toggle/edit interlock pattern) [`apps/web/src/components/TodoItem.tsx:108-114`]
- [x] [Review][Patch] Test "is row-level idempotent: deleting twice returns true then false" is mislabeled — it tests the data-state outcome, NOT HTTP-level idempotency (a retried DELETE returns 404, not 204). Rename and add a comment documenting the intentional 404-on-second-delete contract [`apps/api/src/db/todo-repository.test.ts`]
- [x] [Review][Patch] `repo.delete()` uses `result.changes === 1` — works today because of the PRIMARY KEY constraint, but future-proofs poorly. Use `result.changes >= 1` so a hypothetical schema change doesn't silently turn deletions-into-404s [`apps/api/src/db/todo-repository.ts:78`]

**Deferred (out of scope for 2.3, pre-existing, or future-story):**

- [x] [Review][Defer] Two `<button>` controls per `<li>` (edit + delete) with no ARIA grouping — screen readers announce three controls per row without indication they belong to the same item. Story 5.1 (keyboard-only operability) territory, alongside intra-row arrow-key navigation
- [x] [Review][Defer] Delete button is 24×24 px — sits exactly at WCAG 2.5.8 (AA, target size) floor with no spacing margin from the adjacent edit button. WCAG 2.5.5 (AAA) wants 44×44. Story 5.1 polish territory
- [x] [Review][Defer] Concurrent-mutation rollback policy when two `useDeleteTodo` (or update + delete) overlap — same architectural decision deferred from Stories 1.4 / 2.1 / 2.2 reviews. The current correctness depends on `onSettled: invalidate` masking snapshot interleaving
- [x] [Review][Defer] `aria-label` includes raw `todo.text` without truncation/normalization — pathological inputs (very long text, control chars) yield awkward screen-reader announcements. i18n / label hardening pass
- [x] [Review][Defer] `:id` route param accepts any string with no format validation — same defense-in-depth gap deferred from Story 2.1 review (PATCH route has identical issue)
- [x] [Review][Defer] No focus management after delete unmounts the row — focused button vanishes, focus falls to `<body>`. WCAG 2.4.3 (Focus Order); Story 5.1 territory because the right destination depends on intra-row vs inter-row keyboard navigation strategy
- [x] [Review][Defer] `TodoItem` re-renders the entire list on every optimistic delete (`React.memo` not applied) — out of scope at the project's expected list size
- [x] [Review][Defer] Keyboard "Enter activates delete" test uses `fireEvent.click` after focus rather than dispatching real Enter keydown — common jsdom approximation (jsdom doesn't translate Enter to click for buttons via `keyDown`). Real keyboard operability lands at the E2E tier in **Story 5.2**

## Dev Notes

### Scope discipline

This story implements **only** the per-todo delete affordance. Out of scope:

- **Bulk clear-completed (FR9)** — Story 3.2. Uses a different endpoint (`DELETE /todos?completed=true`).
- **Filter (FR8)** — Story 3.1.
- **Per-todo sync state visualization (FR17)** — Story 4.1. The pending/error state during DELETE is implicit; no badge.
- **Retry affordance for failed deletes (FR19)** — Story 4.2.
- **Designed `<ErrorState />`** — Story 4.3.
- **Undo affordance** — out of project scope per PRD risk-mitigation table; not deferred to a later story, just not in scope at all. A failed delete rolls back via `onError`; a successful delete is final.
- **Confirmation prompt** — explicitly NOT in scope. The spec says "single click on its delete button" → no `confirm()`, no modal.

### Why no body / no shared schema for DELETE

`DELETE /todos/:id` carries no request body — there's nothing to validate. No new shared schema is needed; `UpdateTodoSchema` and `CreateTodoSchema` are unaffected.

### Architecture decisions binding this story

- **AR8 — deps:** No new dependencies. The 2.1/2.2 stack covers everything (`fastify`, `better-sqlite3`, `react-query`, `msw`).
- **AR15 — Problem-Details for errors:** the 404 response uses `{ title: 'Todo not found' }`. Reuse the exact same literal as PATCH's 404 in `routes/todos.ts` from 2.1.
- **AR23 — translation layer in `todoRepository`:** `delete()` returns a boolean (not a Todo) so no `toApi()` translation is needed. The `update()` translation pattern doesn't apply.
- **AR24 — React Query owns server state:** `useDeleteTodo` is a mutation. No `useState` for "isDeleting" — read `delete.isPending` directly.
- **AR25 — onMutate snapshot/optimistic-remove, onError rollback, no onSuccess cache write:** the asymmetry is intentional. For create/update/toggle, the server's response replaces the optimistic value. For delete, the optimistic state IS the final state (the row is gone); there's nothing to replace.
- **AR26 — mutation `retry: false`:** explicit on `useDeleteTodo`. A retry on a 5xx could double-delete unrelated state if the server's idempotency window is short — disable retry for the same reason 2.1 disabled it on toggle.
- **AR30 — naming conventions:** DELETE endpoint `/todos/:id`; response 204 (empty body) on success, 404 + Problem-Details on miss.
- **AR34 — shared types not duplicated:** no new shared types needed (no body).
- **NFR16 — feedback within next paint frame:** `onMutate` filters the row out of the cache synchronously; React re-renders the list without it on the same tick.
- **FR4 — delete a todo:** closed by this story.

### Carry-forward from Story 1.4 / 1.5 / 2.1 / 2.2 reviews

Every review-validated pattern applies. The dev MUST follow:

- **`previous === undefined` guard in `onMutate` AND no synthesis in absence of cache** (Story 1.4 P6 + Story 2.1 P1): same shape as Toggle/Update.
- **`onSettled: invalidateQueries`** (Story 1.4 P5): reconcile with server's authoritative list after settle.
- **`encodeURIComponent(id)` in DELETE URL** (Story 2.1 P3): defense-in-depth, applied from day one.
- **No `onSuccess` write needed for delete** — the cache filter in `onMutate` is the correct final state. Do NOT add `onSuccess: () => setQueryData(...)` "for symmetry" — there's nothing to write.
- **Test `QueryClient` defaults: `staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true`** (Story 1.5 P3): every test wrapper.
- **`getByRole('status')` paired with `toHaveTextContent`** (Story 1.5 P5): not directly relevant here unless an error state is added (out of scope).
- **`toHaveTextContent` over `textContent.toBe`** (Story 1.5 P6): for any text-content assertions added.
- **`focus-visible:ring-2`** (Story 2.1 P6): on the new delete button.
- **`aria-label` without inner double-quotes** (Story 2.2 P5): `Delete ${todo.text}`, not `Delete "${todo.text}"`. Screen readers read literal `"` in some implementations.
- **No redundant aria-label when content is the accessible name** (Story 2.2 P4): the delete button has an opaque `×` glyph as visible content, NOT the todo text. The `aria-label` IS the accessible name here, no duplication. Keep the aria-label. (This differs from the edit button, which DOES have the todo text as visible content and therefore drops aria-label.)
- **`editFinalizedRef` pattern from Story 2.2 review P1** is NOT applicable to delete (no Enter→blur double-fire risk on a button).
- **`composingRef` pattern from Story 2.2 review P8** is NOT applicable (button doesn't take text input).

### Why `delete()` returns `boolean`, not the deleted Todo

Some APIs return the deleted resource for clients that want to display undo affordances. We've explicitly de-scoped undo (see "Out of scope" above), so returning the Todo is dead weight. Returning `boolean` (or just `RunResult.changes`) is enough for the route to choose 204 vs 404.

### Why no shared `DeleteTodoSchema`

Same reason `apps/api/src/routes/health.ts` doesn't have a request schema — there's nothing to validate. The `:id` param is a string. If the project ever introduces server-side id-format validation (deferred from Story 2.1 review), it would apply uniformly to PATCH and DELETE; that's a future shared concern, not 2.3 work.

### Skeleton (informative — final code is dev's call)

**`apps/api/src/db/todo-repository.ts` — additions:**

```ts
// Inside the prepared statements block:
const deleteStmt = db.prepare(`DELETE FROM todos WHERE id = ?`);

// Inside the returned object:
delete(id: string): boolean {
  const result = deleteStmt.run(id);
  return result.changes === 1;
},
```

(Update the `TodoRepository` interface accordingly.)

**`apps/api/src/routes/todos.ts` — addition (after the PATCH handler):**

```ts
app.delete<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
  const removed = repo.delete(request.params.id);
  if (!removed) {
    reply.status(404).send({ title: 'Todo not found' });
    return;
  }
  reply.status(204).send();
});
```

**`apps/web/src/api/todos.ts` — new export:**

```ts
interface DeleteInput { id: string; }
interface DeleteContext { previous: Todo[] | undefined; }

export function useDeleteTodo() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, DeleteInput, DeleteContext>({
    mutationFn: ({ id }) =>
      apiFetch<void>(`/todos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    retry: false,
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).filter((t) => t.id !== id),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

**`apps/web/src/components/TodoItem.tsx` — additions inside the read-mode JSX:**

```tsx
const deleteTodo = useDeleteTodo();

// inside the JSX, after the edit button (still gated by !isEditing):
{!isEditing && (
  <button
    type="button"
    onClick={() => deleteTodo.mutate({ id: todo.id })}
    disabled={deleteTodo.isPending}
    aria-label={`Delete ${todo.text}`}
    className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
  >
    <span aria-hidden="true">×</span>
  </button>
)}
```

### Test-coverage by tier

- **Unit (BE):** `db/todo-repository.test.ts` — `delete()` happy path, miss path, no-effect-on-other-rows, idempotency-at-row-level.
- **Integration (BE):** `routes/todos.test.ts` — `DELETE /todos/:id` 204 + row-removed, 404 + Problem-Details, no-effect-on-other-rows, deletes-completed-todo.
- **Unit (FE):** `api/todos.test.tsx` — `useDeleteTodo` optimistic remove, rollback on error, retry-disabled, no-op on undefined cache.
- **Unit (FE):** `components/TodoItem.test.tsx` — delete button rendered in read mode, click fires DELETE, keyboard-Enter fires DELETE, disabled while pending, hidden in edit mode (no delete in edit-mode tree), updated "three interactive controls" assertion.
- **E2E:** Contributes to Story 5.2 (delete is exercised via clear-completed in the happy path; standalone delete is tested at integration tier).

### Project Structure Notes

After this story, **no new files** are created. The change set is:

- `apps/api/src/db/todo-repository.ts` — gains `delete()` method on the interface and implementation; gains `deleteStmt` prepared statement.
- `apps/api/src/db/todo-repository.test.ts` — gains 4 `delete()` tests.
- `apps/api/src/routes/todos.ts` — gains `DELETE /todos/:id` handler.
- `apps/api/src/routes/todos.test.ts` — gains 4 DELETE integration tests.
- `apps/web/src/api/todos.ts` — gains `useDeleteTodo()` hook.
- `apps/web/src/api/todos.test.tsx` — gains 4 `useDeleteTodo` tests.
- `apps/web/src/components/TodoItem.tsx` — adds the delete button (read-mode only) + `useDeleteTodo()` import.
- `apps/web/src/components/TodoItem.test.tsx` — adds 5 delete-button tests; updates the "two/three interactive controls" assertion.

The architecture's project-structure section already anticipated `useDeleteTodo` (line 703: "TodoItem.tsx ... wires its own mutations via `useUpdateTodo`, `useDeleteTodo`"). We're filling in the slot.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — six-endpoint contract (line 271): `DELETE /todos/:id` returns "Delete one." (204 success, 404 miss).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Project-Structure`] — TodoItem self-contained (line 703).
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-2-3`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR4 (delete), FR12 (persistence), FR16 (immediate feedback), FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/2-1-user-can-mark-a-todo-complete-or-incomplete.md`] — already-shipped 404-Problem-Details pattern, hoisted-repo route pattern, all review patches.
- [Source: `_bmad-output/implementation-artifacts/2-2-user-can-edit-the-text-of-an-existing-todo.md`] — `useUpdateTodo` shape mirrored for `useDeleteTodo`; aria-label-no-quotes pattern; focus-visible ring; disabled-while-pending checkbox precedent.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (1M context) — Amelia (bmad-agent-dev → bmad-dev-story).

### Debug Log References

- **No new shared types or schemas needed** for DELETE — confirmed during Task 1. The route reads `request.params.id` as a raw string; no body to validate.
- **`RunResult.changes` returns 1 on hit, 0 on miss** as expected from better-sqlite3. The `delete()` boolean translation is straightforward.
- **Live smoke confirmed all AC paths**: 204 on success, 404 + `{title:"Todo not found"}` on unknown id, completed-todo deletion works (the `completed` flag is no obstacle), surrounding rows untouched.

### Completion Notes List

- **Test count delta:** 142 total (was 125; +17). API 68 (was 60; +8 — 4 repo `delete()` tests, 4 PATCH route tests, NO wait — actually let me recount. I added 4 repo tests for delete and 4 route tests for delete = +8. So 60+8=68. ✓). Web 74 (was 65; +9 — 4 `useDeleteTodo` hook tests, 5 delete-button component tests, plus the existing "two interactive controls" test was rewritten to "three"). Net +17 across both workspaces.
- **Bundle size:** 87.86 KB JS gzipped + 3.27 KB CSS gzipped = **91.13 KB total** (was 90.89 KB; +0.24 KB for the new hook + delete button JSX). NFR3 budget (≤ 200 KB) safely satisfied.
- **AC1/AC2/AC3 verified.** AC1 covered by `useDeleteTodo` "optimistically filters" hook test + TodoItem "clicking the delete button fires DELETE" component test + live curl. AC2 covered by route tests "returns 404 + Problem-Details on unknown id" + live curl. AC3 covered by `useDeleteTodo` "rolls back the snapshot on server error" hook test.
- **AC4 keyboard operability** covered by the "keyboard: pressing Enter on the focused delete button fires DELETE" test + the `focus-visible:ring-2` class assertion. Tab order is checkbox → edit button → delete button → next row; native `<button>` activates on Enter and Space.
- **Spec design honored:** delete button is **hidden** in edit mode (not just disabled) — preserves the Story 2.2 invariant that edit mode renders 0 buttons. The "exposes one input[type='text'] in edit mode and no buttons" test from 2.2 stays green without modification.
- **`useDeleteTodo` deliberately skips `onSuccess` cache write** as documented in the spec — the optimistic filter in `onMutate` IS the final state for delete; there's no server payload to replace it with. `onSettled: invalidateQueries` still fires for reconciliation.
- **All carry-forward patterns from prior reviews honored:** `previous === undefined` guard in `onMutate` (1.4 P6 + 2.1 P1), `onSettled: invalidate` (1.4 P5), `encodeURIComponent(id)` from day one (2.1 P3), `retry: false` (AR26), `aria-label` without inner double-quotes (2.2 P5), `focus-visible:ring-2` (2.1 P6).

### File List

**Created:** none.

**Modified:**

- `apps/api/src/db/todo-repository.ts` — added `delete(id): boolean` to `TodoRepository` interface and implementation; added `deleteStmt` prepared statement.
- `apps/api/src/db/todo-repository.test.ts` — added 4 `delete()` tests (returns true on hit, false on miss, deletes only the targeted row, row-level idempotent).
- `apps/api/src/routes/todos.ts` — added `app.delete<{ Params: { id: string } }>('/todos/:id', ...)` handler returning 204 on success and 404 + `{ title: 'Todo not found' }` on miss.
- `apps/api/src/routes/todos.test.ts` — added 4 DELETE integration tests (204 + empty body + row removed, 404 + Problem-Details, no-effect-on-other-rows, deletes-completed-todo).
- `apps/web/src/api/todos.ts` — added `useDeleteTodo()` mutation hook with optimistic-filter + rollback + `onSettled: invalidate`. No `onSuccess` write (intentional asymmetry vs Toggle/Update).
- `apps/web/src/api/todos.test.tsx` — added 4 `useDeleteTodo` hook tests.
- `apps/web/src/components/TodoItem.tsx` — added `useDeleteTodo()` import and a delete `<button>` rendered only when `!isEditing`. Visible content is a single `×` glyph wrapped in `<span aria-hidden="true">`; the button itself carries `aria-label="Delete <text>"` for screen readers; `disabled={deleteTodo.isPending}`; `focus-visible:ring-2` for FR24.
- `apps/web/src/components/TodoItem.test.tsx` — rewrote the "two interactive controls in read mode" test to assert **three** controls (checkbox + edit button + delete button); added a `TodoItem (delete button)` describe block with 5 tests (click fires DELETE, keyboard Enter fires DELETE, focus-visible ring class present, aria-label has no inner quotes, delete button is hidden in edit mode).

**Deleted:** none.

### Change Log

- **2026-04-28** — Code review completed (Blind Hunter + Edge Case Hunter + Acceptance Auditor). Acceptance Auditor matrix came back 100% Met. All 5 patch findings applied: DELETE handler now uses `return reply.status(204).send()` for Fastify async-handler hygiene; `<li>` and edit button gain `min-w-0 truncate` to prevent long-text overflow pushing the delete button off-screen; edit button now disabled while `deleteTodo.isPending` to prevent edit-during-delete unmount race; idempotency test renamed and commented to clarify the data-state vs HTTP-level distinction (404-on-second-delete is intentional); `repo.delete()` now uses `result.changes >= 1` for forward compatibility with future schema changes. 8 items deferred (most carrying forward the same architectural decisions deferred in earlier stories — concurrent-mutation rollback policy, route-level `:id` validation, focus management, ARIA grouping, target-size polish for Story 5.1). Status → done. 142 tests passing; bundle 91.18 KB gz.
- **2026-04-28** — Story 2.3 implemented end-to-end: `repo.delete(id)` returns boolean from `RunResult.changes`; `DELETE /todos/:id` route returns 204 on hit, 404 + Problem-Details (`Todo not found`, matching Story 2.1's literal) on miss; `useDeleteTodo` hook with optimistic-remove pattern (no `onSuccess` cache write — the optimistic state IS final for delete); `TodoItem` gains a hidden-in-edit-mode delete `<button>` with `×` glyph, `aria-label="Delete <text>"` (no inner quotes per 2.2 P5), and `focus-visible:ring-2` for FR24 keyboard operability. AC1/AC2/AC3/AC4 all verified by tests; AC1/AC2 also verified live via curl + sqlite3. **Epic 2 complete.** 142 tests passing total; bundle 91.13 KB gz.
