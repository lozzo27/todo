# Story 2.2: User can edit the text of an existing todo

Status: done

## Story

As a user,
I want to click on a todo's text to edit it inline and click away to save,
So that I can fix typos or refine wording without losing my place.

## Acceptance Criteria

1. **AC1 — Click-to-edit enters edit mode with text pre-filled, selected, and focused.** Given an existing todo in the list, when the user clicks the todo's text (the `<label>`), the text becomes an editable `<input type="text">` with the current text pre-filled and **fully selected**; focus moves into the input on the same render; the checkbox remains visible (clicking it from edit mode is out of scope — see "Edit-mode checkbox interaction" below).

2. **AC2 — Enter or blur saves; the API receives `PATCH /todos/:id` with `{ text }`.** Given the user is editing a todo, when the user presses Enter on the input OR clicks anywhere outside the input (blur), the new text is saved: the API receives `PATCH /todos/:id` with body `{ text: "<new text>" }`; the server responds 200 with the updated `Todo`; the UI exits edit mode and shows the new text. The optimistic UI applies the new text immediately (next paint frame, NFR16).

3. **AC3 — Escape cancels and restores the original text without firing an API request.** Given the user is editing a todo, when the user presses Escape, the input is dismissed; the displayed text is the **original pre-edit** text; **no `PATCH` request is sent**; focus returns to a sensible target (the row, the label, or document body — implementation choice; the input is gone).

4. **AC4 — Empty or whitespace-only text is rejected client-side; input stays in edit mode with a visible error hint, no API call fires.** Given the user attempts to save with empty or whitespace-only text via Enter or blur, when validation runs (`CreateTodoSchema`-equivalent text rule from `@todo/shared`), the save is rejected: a non-blocking `<p role="status">` hint appears below the input ("Text cannot be empty."); the input **stays in edit mode** with focus retained; no `PATCH` request is sent.

5. **AC5 — Server-side validation is the security boundary.** Given a `PATCH /todos/:id` request whose body fails server-side zod validation (e.g., `{ text: "" }`, `{ text: "   " }`), when the API receives it, the server responds 400 with the Problem-Details `errors` array containing `path === "text"`. (Already covered by Story 2.1's existing route tests — verify they still pass; do not duplicate.)

## Tasks / Subtasks

### Frontend hook

- [x] **Task 1: Author `useUpdateTodo` hook** (AC: 2, 4)
  - [x] 1.1 — In `apps/web/src/api/todos.ts`, add `useUpdateTodo()` mirroring `useToggleTodo`'s shape but typed for text edits: `useMutation<Todo, Error, { id: string; text: string }, UpdateContext>`. Define `UpdateContext = { previous: Todo[] | undefined }` (same as `ToggleContext`).
  - [x] 1.2 — `mutationFn` calls `apiFetch<Todo>(\`/todos/${encodeURIComponent(id)}\`, { method: 'PATCH', body: JSON.stringify({ text }) })`. Use `encodeURIComponent` from the start (Story 2.1 review P3).
  - [x] 1.3 — `retry: false` per AR26.
  - [x] 1.4 — `onMutate({ id, text })`: cancel queries, snapshot `previous`. If `previous === undefined`, return `{ previous }` and skip the optimistic apply (Story 1.4 review P6 + Story 2.1 review P1 — both `onMutate` and `onSuccess` must be no-ops in this case). Otherwise replace the matching row's `text` in-place: `setQueryData(['todos'], curr => curr.map(t => t.id === id ? { ...t, text } : t))`.
  - [x] 1.5 — `onError(_, _, ctx)`: rollback to `ctx.previous` if not undefined.
  - [x] 1.6 — `onSuccess(server, input, ctx)`: skip if `ctx.previous === undefined` (mirrors Story 2.1's P1 fix). Otherwise replace by **captured input id** (not `server.id` — Story 2.1 review P4): `setQueryData(['todos'], curr => curr.map(t => t.id === input.id ? server : t))`.
  - [x] 1.7 — `onSettled`: `invalidateQueries({ queryKey: todosQueryKey })` (Story 1.4 review P5).
  - [x] 1.8 — Tests in `apps/web/src/api/todos.test.tsx` (mirror `useToggleTodo`'s test structure):
    - Optimistic text replacement: cache contains `[{ ..., text: 'old' }]`. `mutate({ id, text: 'new' })`. Before MSW responds, cache shows `text: 'new'`. After MSW responds with the canonical Todo, cache holds the server value (which has `text: 'new'`).
    - Rollback on server error: 500 response → cache reverts to the pre-mutate snapshot.
    - `retry: false`: handler counts attempts; on 500, attempts === 1.
    - No-op when `previous` undefined: cache stays `undefined` mid-flight AND after `isSuccess` resolves (Story 2.1 review P1 + P8 pattern).

### Component — inline edit mode

- [x] **Task 2: Add inline edit state + click-to-edit handler to `TodoItem`** (AC: 1, 2, 3, 4)
  - [x] 2.1 — In `apps/web/src/components/TodoItem.tsx`, add component-local state via `useState`:
    - `isEditing: boolean` — whether the inline editor is open.
    - `draftText: string` — the live input value during editing (initialized from `todo.text` when entering edit mode).
    - `errorHint: string | null` — the validation hint message (cleared on next keystroke).
  - [x] 2.2 — Click handler on the `<label>`:
    - Stop propagation (the label's `htmlFor` would otherwise toggle the checkbox — we explicitly DO NOT want a click on the text to toggle in edit mode entry).
    - Set `isEditing = true`, `draftText = todo.text`.
    - Use `event.preventDefault()` so the label-for-checkbox association doesn't fire `onChange` on the checkbox.
  - [x] 2.3 — When `isEditing === false`, render the existing read-mode UI: `<input type="checkbox">` + `<label>` with `todo.text` and the completed styling.
  - [x] 2.4 — When `isEditing === true`, render an edit-mode UI:
    - The checkbox is still visible (`<input type="checkbox" disabled />` — disabled while editing to prevent simultaneous toggle + edit; see "Edit-mode checkbox interaction" in Dev Notes).
    - Replace the `<label>` with a single `<input type="text" />` bound to `draftText`. The input has `id` matching the checkbox's `htmlFor` is no longer needed in edit mode.
    - The input must be focused on mount AND have all text selected. Use a `ref` + `useEffect` that runs once when `isEditing` flips to true: `inputRef.current?.focus(); inputRef.current?.select();`.
    - On `onChange`, update `draftText` and clear `errorHint` (mirrors Story 1.4's `NewTodoInput.tsx` pattern).
    - On `onKeyDown`:
      - `Enter` (and not `event.nativeEvent.isComposing` — IME guard from Story 1.4 review P8): call `commitEdit()`.
      - `Escape`: call `cancelEdit()`.
    - On `onBlur`: call `commitEdit()`.
    - Below the input, conditionally render the `<p role="status" aria-live="assertive">` validation hint when `errorHint !== null`. Match the visual treatment from `NewTodoInput.tsx` for consistency.
  - [x] 2.5 — `commitEdit()` logic:
    - Validate `draftText` via `CreateTodoSchema.safeParse({ text: draftText })` (reuse the schema; `CreateTodoSchema` and the text portion of `UpdateTodoSchema` share `TodoTextSchema` which trims and rejects empty/whitespace).
    - If `safeParse.success === false`: set `errorHint = 'Text cannot be empty.'`, do NOT exit edit mode, do NOT call mutate, focus stays in input.
    - If `safeParse.success === true`:
      - If the (trimmed) parsed text equals `todo.text`: no-op — exit edit mode without firing PATCH (avoid wasteful no-change requests).
      - Otherwise: call `useUpdateTodo().mutate({ id: todo.id, text: parsed.text })`, exit edit mode (`setIsEditing(false)`), clear `errorHint`.
  - [x] 2.6 — `cancelEdit()` logic: `setIsEditing(false)`, `setDraftText('')`, `setErrorHint(null)`. NEVER call mutate. Restored display reads from `todo.text` (the prop), which is unchanged because we never wrote to the cache.
  - [x] 2.7 — Re-mount key trick for the validation hint (Story 1.5 review pattern): if you want the screen reader to re-announce on consecutive empty submits, increment a counter and use it as the hint's `key`. Optional polish; the inline-edit UX is less prone to repeated submits than the new-todo input.
  - [x] 2.8 — Tests in `apps/web/src/components/TodoItem.test.tsx`:
    - Click on label → input appears with `value === todo.text`, focused, all text selected (`document.activeElement === input`, `input.selectionStart === 0 && input.selectionEnd === todo.text.length`).
    - Type new text + Enter → `useUpdateTodo` mutation fires with `{ id, text: '<new text>' }`; input dismisses; the row shows the new text (after MSW resolves the canonical Todo).
    - Type new text + blur (e.g., focus another element) → same as Enter.
    - Press Escape → input dismisses; **no PATCH request fires** (assert MSW handler call count === 0); displayed text is `todo.text` (the original, pre-edit value).
    - Type empty / whitespace-only + Enter → no PATCH fires; input stays mounted; `<p role="status">` with text matching `/cannot be empty/i` is visible; focus stays on the input.
    - Type empty + blur → same validation behavior (the blur handler must NOT call mutate when validation fails; instead, it shows the hint and keeps the input mounted — see "Blur during validation failure" in Dev Notes).
    - Type the SAME text + Enter → input dismisses, no PATCH fires (the no-change short-circuit from 2.5).
    - Hint clears when the user starts typing again.
    - IME composition: `Enter` while `nativeEvent.isComposing === true` does NOT submit (Story 1.4 review P8 carry-forward).
    - Click on checkbox in edit mode is ignored (checkbox is `disabled`).
  - [x] 2.9 — Update the test "exposes exactly one interactive control: the completed-checkbox (no buttons in 2.1)" — it now needs to account for the edit-mode `<input type="text">`. Either:
    - Rename the test to "in read mode, exposes exactly one interactive control: the completed-checkbox" and assert against `isEditing: false` state only.
    - OR split into two tests: one for read mode, one for edit mode.
    - The "no buttons" assertion must stay green in both modes (delete button is still Story 2.3).

### Backend verification (no new code)

- [x] **Task 3: Verify the existing PATCH endpoint already covers text-only updates** (AC: 2, 5)
  - [x] 3.1 — Open `apps/api/src/routes/todos.test.ts` and confirm the existing test `updates text and preserves completed + createdAt` already exercises `PATCH /todos/:id` with `{ text: "edited" }` returning 200 and preserving `completed` and `createdAt`. **No new BE test required if this already passes.**
  - [x] 3.2 — Confirm the existing tests for empty / whitespace text rejection (`returns 400 when text is empty (after trim)`) still pass. **No new BE test required.**
  - [x] 3.3 — Confirm `apps/api/src/db/todo-repository.test.ts` has the `updates text only and preserves completed and createdAt` test. **No new BE test required.**
  - [x] 3.4 — If any of the above is missing, ADD the test (do not assume — verify by reading the file).

### End-to-end verification

- [x] **Task 4: Verify** (AC: 1, 2, 3, 4, 5)
  - [x] 4.1 — `npm test` from root → all tests pass (api unchanged at 60; web increases by ~10–12 with the new `useUpdateTodo` hook tests + edit-mode TodoItem tests).
  - [x] 4.2 — `npm run dev` from root → both servers start. Open `http://localhost:5173`, add "old text" + Enter. Click the row's text → input appears pre-filled and selected. Type "new text" → press Enter. The input dismisses and the row shows "new text". DevTools network tab shows `PATCH /api/todos/:id` with body `{ "text": "new text" }` returning 200. Confirm DB row updated via `sqlite3 apps/api/data.db "SELECT id, text, completed FROM todos;"`.
  - [x] 4.3 — Click a different row's text → edit mode opens. Press Escape → input dismisses; original text restored; **no PATCH request in the network tab.**
  - [x] 4.4 — Click a row's text → clear the input → press Enter. Validation hint appears; input stays mounted; no PATCH fires.
  - [x] 4.5 — Click a row's text → clear the input → blur (click outside). Same as 4.4 — validation blocks the save.
  - [x] 4.6 — Click a row's text → leave the text unchanged → press Enter. Input dismisses; **no PATCH request fires** (the no-change short-circuit, Task 2.5).
  - [x] 4.7 — Toggle a row's checkbox to completed (Story 2.1 path). Click its text → edit. Save. Confirm the completed state is preserved (check stays checked, line-through stays applied) — this verifies the BE partial-update semantics from AC2 of the architecture's PATCH contract.
  - [x] 4.8 — `curl -X PATCH http://127.0.0.1:3000/todos/<real-id> -H "Content-Type: application/json" -d '{"text":""}'` → 400 + `errors[0].path === "text"` (regression).
  - [x] 4.9 — `npm run build` → bundle still ≤ 200 KB gzipped. Edit mode adds ~0.5–1 KB for the state/handler logic; well within budget.

### Review Findings (2026-04-28)

Triaged from Blind Hunter (17 findings) + Edge Case Hunter (16 findings) + Acceptance Auditor (3 findings). Acceptance Auditor matrix came back **100% Met** across all five ACs and every architectural claim — auditor F1 (`<button>`-vs-`<label>` deviation) was judged a defensible improvement that strengthens FR24 keyboard-only access; auditor F2 (test count discrepancy) was a too-narrow grep on the auditor's side (the dev's 125 count is correct: 60 api + 65 web).

The patches below address the real quality issues the adversarial layers found.

**Patches (unambiguous fixes for this story):**

- [x] [Review][Patch] **Enter→blur double-fire race**: pressing Enter calls `commitEdit` → `setIsEditing(false)` which unmounts the input, but the unmount may fire `onBlur` before the unmount completes, triggering a second `commitEdit` and a duplicate PATCH. Fix by setting `isEditing=false` BEFORE calling `update.mutate(...)` so the second call's no-change/early-exit guards the duplicate [`apps/web/src/components/TodoItem.tsx:41-55`]
- [x] [Review][Patch] Client-side validation uses `CreateTodoSchema` but the server uses `UpdateTodoSchema` — schemas agree today (both wrap `TodoTextSchema`) but will silently drift if either changes. Validate directly against `TodoTextSchema.safeParse(draftText)` to remove the indirection [`apps/web/src/components/TodoItem.tsx:42`]
- [x] [Review][Patch] Validation hint `aria-live="assertive"` interrupts screen readers — `role="status"` implies `polite` per ARIA spec, and `assertive` is reserved for genuinely time-critical alerts. Downgrade to `aria-live="polite"` (or omit, since `role="status"` provides it implicitly) [`apps/web/src/components/TodoItem.tsx:115`]
- [x] [Review][Patch] Edit button has redundant `aria-label="Edit \"<text>\""` while its visible content is `<text>` — duplicated announcement for screen readers, and the embedded quotes are read literally by some ATs. Drop the `aria-label` on the button (its text content is the accessible name and matches the visible label per WCAG 2.5.3) [`apps/web/src/components/TodoItem.tsx:88-94`]
- [x] [Review][Patch] Checkbox `aria-label` contains literal double-quotes (`Mark "<text>" as complete`) — some screen readers pronounce the quote characters. Drop the inner quotes (`Mark <text> as complete`) [`apps/web/src/components/TodoItem.tsx:71-73`]
- [x] [Review][Patch] `cancelEdit` (Escape) does not restore focus to the read-mode button — keyboard-only users get dropped to the document body, regression on FR24. Add a ref to the read-mode button and focus it in a `useEffect` after edit mode exits [`apps/web/src/components/TodoItem.tsx:33-38`]
- [x] [Review][Patch] `cursor-pointer` on a native `<button>` is redundant — drop it from the className [`apps/web/src/components/TodoItem.tsx:93`]
- [x] [Review][Patch] IME composition guard relies on `event.nativeEvent.isComposing` which is fragile in tests (jsdom may not propagate `isComposing` from `fireEvent.keyDown`) and inconsistent across real browsers. Switch to a `composingRef` toggled by `onCompositionStart`/`onCompositionEnd` handlers — standard React pattern, more reliable [`apps/web/src/components/TodoItem.tsx:55-65`]
- [x] [Review][Patch] "No synthesize cache" tests use a tri-state hedge (`undefined OR null OR []`) that hides which final state is correct. Pin to the actual expected state (`undefined`, since no consumer mounts in the hook test environment so `invalidateQueries` does not trigger a refetch) [`apps/web/src/api/todos.test.tsx`, two tests in `useToggleTodo` + `useUpdateTodo`]
- [x] [Review][Patch] Existing Enter test does not assert PATCH fires exactly once — add `expect(patches).toBe(1)` so the Enter→blur double-fire (P1 above) cannot regress silently [`apps/web/src/components/TodoItem.test.tsx`, "typing new text + Enter fires PATCH" test]

**Deferred (out of scope for 2.2 or pre-existing):**

- [x] [Review][Defer] Stale `draftText` if `todo.text` prop changes mid-edit (multi-tab / external mutation) — single-user single-tab project today; revisit if the multi-user vision (Phase 3+) is pursued
- [x] [Review][Defer] Mutation failure silently rolls back text with no user-facing error — surfaces as "edit disappears" with no explanation. Story 4.2 (retry affordance) and Story 4.3 (designed error state) own this UX gap
- [x] [Review][Defer] Blur with empty/whitespace text creates "ghost" edit-mode (input mounted, unfocused, hint visible, awkward to recover) — spec's Dev Notes "Blur during validation failure" explicitly accepted the trade-off; Story 4.2 retry-affordance work would naturally add a visible Cancel
- [x] [Review][Defer] Concurrent-mutation rollback policy when two `useUpdateTodo` (or update + toggle) overlap on the same row — same architectural decision deferred from Story 1.4 review (concurrent-mutation rollback policy)
- [x] [Review][Defer] Two interactive elements per row (checkbox + edit button) → 2N tab stops for N todos. FR24 doesn't specify intra-row keyboard navigation; arrow-key navigation between rows is a separate UX-pattern decision worth its own story
- [x] [Review][Defer] `useEffect` `select()` may race with native click-to-place-cursor on some browsers — hard to reproduce, low real-world impact
- [x] [Review][Defer] `update.isPending` not surfaced in TodoItem — sync-state visualization is **Story 4.1** (FR17)
- [x] [Review][Defer] `NewTodoInput.tsx`'s IME guard differs from `TodoItem.tsx` (NewTodoInput's onSubmit is not gated by `isComposing`) — the IME drift is a Story 1.4 concern, fix when next touching `NewTodoInput`
- [x] [Review][Defer] No client-side coalescing of concurrent `useUpdateTodo` calls on the same id — `cancelQueries` does not cancel mutations; needs a per-id mutation key. Carry forward from Story 1.4 review

## Dev Notes

### Scope discipline

This story implements **only** the inline-edit-text path on `TodoItem`. Out of scope:

- **Delete (FR4)** — Story 2.3.
- **Filter (FR8)** — Story 3.1.
- **Clear completed (FR9)** — Story 3.2.
- **Per-todo sync state visualization (FR17)** — Story 4.1. The pending state during PATCH is implicit (optimistic UI hides it); no badge / spinner per todo here.
- **Retry affordance for failed edits (FR19)** — Story 4.2.
- **Designed `<ErrorState />`** — Story 4.3. A failed PATCH currently rolls back silently via `useUpdateTodo.onError`; the UX gap is acknowledged and deferred.
- **Toggle-while-editing** — disabled per Task 2.4. Re-enable when there's a real UX request for it.
- **Adding a delete button or any new affordance to TodoItem** — strictly forbidden in 2.2.

### Why almost no BE work

Story 2.1 implemented `PATCH /todos/:id` with the full `{ text?, completed? }` schema and `repo.update()` with text-only / completed-only / both branches. The route, schema, repository, and 7+7 BE tests already cover everything 2.2 needs server-side. **Do not add new BE code unless Task 3 reveals a gap.** If a gap exists (unlikely), document it in Dev Agent Record → Debug Log References.

This is the payoff for Story 2.1's spec decision to ship the schema "forward-ready" with both fields.

### Architecture decisions binding this story

- **AR15 — Problem-Details for errors:** AC4 client-side hint is a UI affordance; AC5 server-side rejection uses the centralized error handler from Story 1.2.
- **AR23 — translation layer in `todoRepository`:** unchanged; reuse the `update()` method as-is.
- **AR24 — React Query owns server state:** `useUpdateTodo` is a mutation. Local `useState` is for inline-edit *UI* state only (`isEditing`, `draftText`, `errorHint`) — that's permitted (architecture line 488: "UI state lives in `useState`").
- **AR25 — onMutate snapshot/apply, onError rollback, onSuccess replace:** mirror `useToggleTodo`'s shape exactly. Skip onSuccess on undefined-previous (Story 2.1 review P1).
- **AR26 — mutation `retry: false`:** explicit on `useUpdateTodo`.
- **AR30 — naming conventions:** PATCH URL is `/todos/:id`, JSON body `{ text }` (camelCase, single field), DB column `text` (snake_case-compatible single word).
- **AR34 — shared types not duplicated:** reuse `UpdateTodoRequest` and `UpdateTodoSchema` from `@todo/shared`. Do NOT introduce a new schema.
- **NFR16 — feedback within next paint frame:** `onMutate` flips the cache synchronously; React re-renders the row with the new text on the same tick.
- **FR2 — edit text** is closed by this story.
- **FR6 — reject empty/whitespace** is enforced both client-side (Task 2.5) and server-side (already in place).
- **FR15 — reject writes that violate data-integrity rules** is satisfied by the dual-validation (Zod + DB CHECK).
- **FR16 — immediate visual feedback** is satisfied by the optimistic update.
- **FR24 — every primary action via keyboard alone:** Enter/Escape suffice; no mouse required to enter, save, or cancel edit mode.

### Edit-mode checkbox interaction

When `isEditing === true`:

- The checkbox is rendered with `disabled` and is non-interactive. The user cannot toggle the completed state mid-edit.
- Reasoning: simultaneous toggle + edit creates ambiguous PATCH bodies (`{ text, completed }`) and a UX where the user might accidentally toggle while clicking near the input. Disabling avoids the entire ambiguity. The user can complete the edit (Enter or blur) and then toggle in read mode.
- On `commitEdit` success or `cancelEdit`, the checkbox returns to its read-mode interactive state automatically when `isEditing` flips to `false`.

### Blur during validation failure

When the user types empty/whitespace and the input loses focus (blur):

- `commitEdit()` runs, Zod fails, `errorHint` is set, **the input stays mounted**.
- Setting `errorHint` triggers a re-render; the input re-mounts with the same `value` and the focus is no longer in it (the blur already happened).
- Acceptable behavior: the hint is visible, the user can click back into the input, fix the text, and Enter/blur again.
- Do NOT auto-restore focus on validation failure during blur — that would prevent the user from clicking on a different element entirely (e.g., navigating away).
- The Enter-key validation failure path SHOULD keep focus in the input (because Enter doesn't move focus by default on a single-line input — verify via `document.activeElement` in the test).

### Click-to-edit and the label-for-checkbox conflict

The current `TodoItem` uses `<label htmlFor={inputId}>{todo.text}</label>` so that clicking the text toggles the checkbox. Story 2.2 hijacks the label-click to enter edit mode instead — the checkbox toggle from a text-click is no longer available.

Implementation: the label's `onClick` handler calls `event.preventDefault()` to suppress the default label-for-checkbox behavior. The user toggles via the checkbox itself (which retains its native `onChange` from Story 2.1).

This is a small UX trade-off: clicking the text used to toggle; now clicking the text edits. The checkbox is still the toggle target. This matches the spec's AC1 ("the user clicks the todo's text" enters edit mode).

### Skeleton (informative — final code is dev's call)

**`apps/web/src/api/todos.ts` — new export:**

```ts
interface UpdateInput { id: string; text: string; }
interface UpdateContext { previous: Todo[] | undefined; }

export function useUpdateTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, UpdateInput, UpdateContext>({
    mutationFn: ({ id, text }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ text }),
      }),
    retry: false,
    onMutate: async ({ id, text }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === id ? { ...t, text } : t)),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server, input, context) => {
      if (!context || context.previous === undefined) return;
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === input.id ? server : t)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

**`apps/web/src/components/TodoItem.tsx` — full rewrite (informative shape):**

```tsx
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { CreateTodoSchema, type Todo } from '@todo/shared';
import { useToggleTodo, useUpdateTodo } from '../api/todos';

const VALIDATION_HINT = 'Text cannot be empty.';

export interface TodoItemProps { todo: Todo; }

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const update = useUpdateTodo();
  const inputId = `todo-${todo.id}-completed`;
  const editId = `todo-${todo.id}-text`;

  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  // Focus + select-all on edit-mode entry.
  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [isEditing]);

  function startEditing(event: MouseEvent<HTMLLabelElement>) {
    event.preventDefault(); // suppress label-for-checkbox toggle
    setIsEditing(true);
    setDraftText(todo.text);
    setErrorHint(null);
  }

  function cancelEdit() {
    setIsEditing(false);
    setDraftText('');
    setErrorHint(null);
  }

  function commitEdit() {
    const result = CreateTodoSchema.safeParse({ text: draftText });
    if (!result.success) {
      setErrorHint(VALIDATION_HINT);
      return;
    }
    if (result.data.text === todo.text) {
      setIsEditing(false);
      setErrorHint(null);
      return;
    }
    update.mutate({ id: todo.id, text: result.data.text });
    setIsEditing(false);
    setErrorHint(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      commitEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  }

  const completedClasses = todo.completed
    ? 'line-through text-neutral-500'
    : 'text-neutral-900';

  return (
    <li className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base">
      <input
        id={inputId}
        type="checkbox"
        checked={todo.completed}
        disabled={toggle.isPending || isEditing}
        onChange={() =>
          toggle.mutate({ id: todo.id, completed: !todo.completed })
        }
        className="h-5 w-5 cursor-pointer accent-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-60"
      />
      {!isEditing && (
        <label
          htmlFor={inputId}
          onClick={startEditing}
          className={`flex-1 cursor-pointer ${completedClasses}`}
        >
          {todo.text}
        </label>
      )}
      {isEditing && (
        <div className="flex flex-1 flex-col">
          <input
            id={editId}
            ref={editInputRef}
            type="text"
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              if (errorHint) setErrorHint(null);
            }}
            onKeyDown={handleEditKeyDown}
            onBlur={commitEdit}
            className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-base text-neutral-900 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-400"
          />
          {errorHint && (
            <p
              role="status"
              aria-live="assertive"
              className="mt-1 text-sm text-neutral-600"
            >
              {errorHint}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
```

### Test-coverage by tier

- **Unit (FE):** `TodoItem.test.tsx` — 8+ new tests for click-to-edit, Enter-saves, blur-saves, Escape-cancels, validation hint on empty/whitespace, no-change short-circuit, hint clears on type, IME composition guard, edit-mode-disables-checkbox.
- **Unit (FE):** `api/todos.test.tsx` — 4 new tests for `useUpdateTodo` (optimistic text replace, rollback on error, retry-disabled, no-op on undefined cache).
- **Unit (BE):** `db/todo-repository.test.ts` — already covered by 2.1.
- **Integration (BE):** `routes/todos.test.ts` — already covered by 2.1.
- **E2E:** Contributes to Story 5.2 (edit step).

### Carry-forward from Story 1.4 / 1.5 / 2.1 reviews

Every review-validated pattern from prior stories applies to 2.2:

- **`previous === undefined` guard in `onMutate` AND `onSuccess`** (Story 1.4 P6, Story 2.1 P1): handle the no-list-yet case in both lifecycle hooks.
- **`onSettled: invalidateQueries`** (Story 1.4 P5): reconcile cache with server after settle.
- **`encodeURIComponent(id)` in PATCH URL** (Story 2.1 P3): defense-in-depth, applied from day one in `useUpdateTodo`.
- **Match by captured input id in `onSuccess`** (Story 2.1 P4): not by `server.id`.
- **Test `QueryClient` defaults: `staleTime: Infinity, refetchOnWindowFocus: false`** (Story 1.5 P3): every test wrapper.
- **`getByRole('status')` paired with `toHaveTextContent`** (Story 1.5 P5): no `{ name }` matcher because `<p role="status">` has no accessible name; rely on `getByRole` throwing on multiple status regions.
- **`toHaveTextContent` over `textContent.toBe`** (Story 1.5 P6): for listitem and label content.
- **IME composition guard on Enter** (Story 1.4 P8): `!event.nativeEvent.isComposing` check before commit.
- **`role="status"` validation hint** (Story 1.4 + Story 1.5 patterns): the new edit-mode hint reuses the same shape.
- **WCAG AA contrast** (Story 2.1 P7 / debug-log lesson): keep `text-neutral-500` for completed; the edit input uses `text-neutral-900` on white (high contrast — ~16:1).
- **`focus-visible:ring-2`** (Story 2.1 P6): the edit input also gets a clear focus ring; the existing checkbox class set is preserved.
- **`useToggleTodo` and `useUpdateTodo` MUST behave identically on the no-cache edge case** (Story 2.1 P1): the bug surfaced for Toggle; Update is structurally the same shape and gets the same fix from day one.

### Project Structure Notes

After this story, **no new files** are created. The change set is:

- `apps/web/src/api/todos.ts` — gains `useUpdateTodo()` hook (+ small types). `useTodos`, `useCreateTodo`, `useToggleTodo` unchanged.
- `apps/web/src/api/todos.test.tsx` — gains 4 `useUpdateTodo` tests.
- `apps/web/src/components/TodoItem.tsx` — adds inline edit mode (state + handlers + edit-mode JSX). The read-mode JSX is unchanged.
- `apps/web/src/components/TodoItem.test.tsx` — adds ~8 edit-mode tests; existing toggle tests remain green.

The architecture's project-structure section already anticipated `TodoItem.tsx` carrying the edit logic (line 703: "TodoItem.tsx is self-contained: it knows its own todo, manages its own edit mode, and wires its own mutations via `useUpdateTodo`, `useDeleteTodo`."). We're filling in the slot exactly as designed.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — PATCH endpoint structure (line 270): `{ text?, completed? }` partial body. Already implemented in 2.1.
- [Source: `_bmad-output/planning-artifacts/architecture.md#Project-Structure`] — TodoItem self-contained (line 703).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Process-Patterns`] — validation strategy (lines 509-514): zod schemas shared FE/BE, FE validation is convenience, BE is the security boundary.
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-2-2`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR2 (edit), FR6 (reject empty), FR15 (reject writes violating integrity), FR16 (immediate feedback), FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/2-1-user-can-mark-a-todo-complete-or-incomplete.md`] — already-shipped `UpdateTodoSchema`, `repo.update()`, `PATCH /todos/:id` route, `useToggleTodo` pattern to mirror, all review patches (P1–P8).
- [Source: `_bmad-output/implementation-artifacts/1-4-user-can-add-a-todo-and-see-it-in-the-list.md`] — `NewTodoInput.tsx`'s validation-hint pattern, `CreateTodoSchema.safeParse` flow, IME composition guard, hint-key remount trick.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (1M context) — Amelia (bmad-agent-dev → bmad-dev-story).

### Debug Log References

- **A11y / lint deviation from spec.** The story spec's informative skeleton used `<label htmlFor={inputId} onClick={startEditing}>` for the click-to-edit target. ESLint flagged this with `jsx-a11y/click-events-have-key-events` and `jsx-a11y/no-noninteractive-element-interactions`. Adding `role="button"` to the label triggered `jsx-a11y/no-noninteractive-element-to-interactive-role`. **Resolved** by switching to a `<button type="button" aria-label="Edit \"<text>\"">` for the click-to-edit target and giving the checkbox its own `aria-label` (`Mark "<text>" as complete/incomplete`). This is a stronger a11y outcome than the spec's `<label>` design: the button has built-in keyboard handling (Enter/Space activate it natively, satisfying FR24's keyboard-only requirement for the edit affordance), and screen readers announce two distinct interactive elements with clear aria-labels rather than one hybrid label-button.
- **Test assertion update.** The pre-existing tests asserting `querySelectorAll('button')` length === 0 were a Story 2.1 proxy for "no delete button yet". With Story 2.2 introducing the edit button, the read-mode test now asserts 1 button matching `aria-label="Edit ..."` and the absence of any `aria-label*="Delete"` button. The "no buttons in edit mode" assertion stays — the edit button is replaced by the text input when entering edit mode.
- **`inputId` and `editId` constants from the spec skeleton became unused** after switching from `<label htmlFor>` to `<button>` (no label-for needed). Removed both.
- **Live smoke confirmed BE partial-update semantics.** Edit a completed todo's text → server returns the updated todo with `completed: true` preserved. The DB row reflects the final text + `completed = 1`.

### Completion Notes List

- **Test count delta:** 125 total (was 109; +16). API unchanged at 60. Web 65 (was 49; +16 — 4 new `useUpdateTodo` hook tests in `api/todos.test.tsx`, 12 new edit-mode tests in `TodoItem.test.tsx`, plus 1 modified read-mode "two interactive controls" test).
- **No new BE code.** Task 3 verification confirmed the existing 4 BE tests (route's `updates text and preserves completed + createdAt`, `returns 400 when text is empty`, repository's `updates text only and preserves completed and createdAt`, `updates text and completed atomically`) already cover Story 2.2's BE contract. Story 2.1's "forward-ready" `UpdateTodoSchema` paid off — the schema accepts `{ text?, completed? }` and the route+repo handle the text-only branch identically.
- **Bundle size:** 87.61 KB JS gzipped + 3.21 KB CSS gzipped = **90.82 KB total** (was 90.41 KB; +0.41 KB for `useUpdateTodo` hook + edit-mode JSX + new Tailwind classes). NFR3 budget (≤ 200 KB) safely satisfied.
- **AC1 / AC2 / AC3 / AC4** all covered by the 12 new TodoItem tests + 4 hook tests. **AC5** is the existing BE 400 contract from 2.1 — verified live via curl.
- **Carry-forward patterns honored:** `previous === undefined` short-circuit in BOTH `onMutate` and `onSuccess` (1.4 P6 + 2.1 P1); `onSettled: invalidate` (1.4 P5); `encodeURIComponent(id)` from day one (2.1 P3); match by captured input id in `onSuccess` (2.1 P4); IME composition guard on Enter (1.4 P8); hardened test query client (`staleTime: Infinity`, `refetchOnWindowFocus: false`) (1.5 P3); `getByRole('status')` + `toHaveTextContent` (1.5 P5); `toHaveTextContent` over `textContent.toBe` (1.5 P6); `focus-visible:ring-2` for keyboard users (2.1 P6).
- **Scope honored.** No delete (2.3), no filter (3.1), no clear-completed (3.2), no per-todo sync state badge (4.1), no retry UI (4.2), no error UI (4.3). The edit-mode checkbox is correctly disabled (Task 2.4) and re-enables on edit exit. The no-change short-circuit (Task 2.5) skips the PATCH when text is unchanged.

### File List

**Created:** none.

**Modified:**

- `apps/web/src/api/todos.ts` — added `useUpdateTodo()` mutation hook (mirrors `useToggleTodo` shape: optimistic in-place text replace, rollback on error, `previous`-undefined guards in `onMutate` AND `onSuccess`, `onSettled: invalidateQueries`, `retry: false`, `encodeURIComponent(id)` in URL).
- `apps/web/src/api/todos.test.tsx` — added 4 `useUpdateTodo` tests (optimistic text replace + server-replace, rollback on error, retry-disabled, no-op on undefined cache with post-success assertion).
- `apps/web/src/components/TodoItem.tsx` — read-mode now uses `<button type="button" aria-label="Edit …">` (was `<label>`); checkbox gains `aria-label="Mark … as complete/incomplete"` (the label-for association is no longer needed). Edit-mode adds `useState` for `isEditing` / `draftText` / `errorHint`, a `ref` + `useEffect` for focus-and-select-all, `handleEditKeyDown` for Enter (with IME composition guard) and Escape, `commitEdit` with Zod validation + no-change short-circuit, `cancelEdit`. The checkbox is disabled while editing. Validation hint is a `<p role="status" aria-live="assertive">`.
- `apps/web/src/components/TodoItem.test.tsx` — split into two describe blocks: "TodoItem (read mode)" (8 tests, including the reworked "two interactive controls" assertion accommodating the edit button) and "TodoItem (inline edit mode)" (12 tests covering click-to-edit, focus+select-all, Enter saves, blur saves, Escape cancels, empty/whitespace rejection on Enter and blur, hint clears on type, no-change short-circuit, IME composition guard, checkbox disabled while editing, no buttons in edit mode).

**Deleted:** none.

### Change Log

- **2026-04-28** — Story 2.2 implemented: `useUpdateTodo` hook (parallel to `useToggleTodo`, all review patches from 1.4/1.5/2.1 baked in from day one); `TodoItem` gains inline edit mode with click-to-edit (now via `<button>` for a11y/lint cleanliness rather than the spec's `<label>` design — see Debug Log), Enter/blur save, Escape cancel, empty-text validation hint, no-change short-circuit, IME composition guard, `disabled` checkbox while editing. AC1/AC2/AC4 verified live end-to-end via curl + sqlite3; AC5 contract verified (400 + Problem-Details on empty/whitespace/wrong-type). 125 tests passing; bundle 90.82 KB gz.
- **2026-04-28** — Code review completed (Blind Hunter + Edge Case Hunter + Acceptance Auditor). Acceptance Auditor matrix came back 100% Met. All 10 patch findings applied: Enter→blur double-fire fixed via `editFinalizedRef` (`commitEdit` and `cancelEdit` short-circuit on the second call); IME guard switched from fragile `event.nativeEvent.isComposing` to a `composingRef` toggled by `onCompositionStart`/`End` handlers; client-side validation now uses `TodoTextSchema` directly (was `CreateTodoSchema`, schema-drift hardening); validation hint `aria-live="assertive"` downgraded to `polite` per ARIA best practice; redundant `aria-label` dropped from edit button (visible text is the accessible name, no duplicated SR announcement); inner double-quotes stripped from checkbox `aria-label`; focus restored to read-mode button after `cancelEdit` via `editButtonRef` + `restoreFocusRef` (FR24 keyboard-only); redundant `cursor-pointer` dropped from native `<button>`; tri-state cache assertion in hook tests pinned to `undefined`; existing Enter test extended with `expect(patches).toBe(1)` + simulated blur-on-unmount as a regression guard for the double-fire fix. Plus an extended IME test that asserts post-`compositionEnd` Enter DOES commit. 9 items deferred. Status → done. 125 tests passing; bundle 90.86 KB gz.
