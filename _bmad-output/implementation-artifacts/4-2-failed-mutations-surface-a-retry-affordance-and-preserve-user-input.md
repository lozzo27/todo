# Story 4.2: Failed mutations surface a retry affordance and preserve user input

Status: done

## Story

As a user,
I want a clear retry option when a save fails,
So that I never have to re-type a task or re-apply an edit.

## Acceptance Criteria

1. **AC1 — Error cue includes a readable message sourced from Problem-Details.** When a mutation fails with a 4xx/5xx HTTP response carrying a Problem-Details body (`{ title, detail?, errors? }`), the row's error cue surfaces a human-readable message: prefer `body.detail` if present; else `body.title`; else the HTTP status fallback (e.g., `"Request failed: 500"`). Error message lives inside the row's `aria-live="polite"` region from Story 4.1 (announced once per state change). For row-scoped errors the message stays per-row; bulk-clear failures are out of scope (Story 4.3).

2. **AC2 — Network errors surface a generic, actionable message.** When a mutation fails with a non-HTTP error (fetch rejected, network down, CORS preflight rejection, JSON parse failure of an OK response), the error cue surfaces `"Network error — please retry"` rather than raw `TypeError: Failed to fetch` or similar engine-emitted text. The detection criterion is `error instanceof ApiError ? <Problem-Details path> : <network path>` — keep the `instanceof` guard rather than string-matching the message.

3. **AC3 — `<NewTodoInput />` preserves user-typed text on failed create.** Given the user types text and submits, when `useCreateTodo.mutate` fails, the input's `value` retains the typed text (does NOT clear on error). The form shows an inline retry button labelled `Retry` and the error message (per AC1/AC2) below the input via the existing `role="status" aria-live="assertive"` region. Clicking retry re-invokes `createTodo.mutate({ text })` with the preserved text. On success, the input clears as today.

4. **AC4 — `<TodoItem />` preserves draft text on failed inline edit.** Given the user edits a row's text and commits via Enter / blur, when `useUpdateTodo.mutate` fails, the row re-enters (or remains in) edit mode with `draftText` restored to the user's last typed value. The row's error cue is rendered alongside the edit input. On retry success, the row exits edit mode and renders the synced state. (Cancel via Escape during error-edit-mode discards the draft and clears the error; this matches the pre-error Cancel semantics from Story 2.2.)

5. **AC5 — `useDeleteTodo` retry treats 404 as success (idempotent).** When the user retries a failed delete, if the second DELETE returns 404 (server confirms the row is gone — possibly removed by a prior successful attempt or another tab), the mutation resolves as success rather than re-erroring. Implemented in `useDeleteTodo.mutationFn` by catching `ApiError` with `statusCode === 404` and returning `undefined` (success). Other 4xx/5xx still error normally.

6. **AC6 — Successful retry clears the error cue and returns the row to synced.** Given a row in error state, when the user clicks retry and the retry succeeds, the row's `useTodoSyncState(id)` returns `'synced'` (per Story 4.1 reduction: latest terminal status is the retry's success). The error border, retry button, and live announcement clear within the same paint frame as the success.

## Tasks / Subtasks

### Shared error-message helper (AC: 1, 2)

- [x] **Task 1: Author `describeMutationError(error)` helper** (AC: 1, 2)
  - [ ] 1.1 — Create `apps/web/src/api/error-message.ts` exporting `describeMutationError(error: unknown): string`. Logic:
    - If `error instanceof ApiError`: read `error.body` as `ProblemDetail | null`. If `body?.detail` (string), return it. Else if `body?.title` (string), return it. Else return `error.message` (fallback already populated by `ApiError` constructor with `Request failed: ${statusCode}`).
    - Else: return `'Network error — please retry'`.
  - [ ] 1.2 — Export `ProblemDetail` type via re-export from `@todo/shared` if not already exposed at the FE boundary.
  - [ ] 1.3 — Tests in `apps/web/src/api/error-message.test.ts`:
    - `ApiError` with `body.detail` → returns detail.
    - `ApiError` with `body.title` only → returns title.
    - `ApiError` with no body (`null`) → returns `error.message`.
    - Generic `Error` (e.g., `new Error('boom')`) → returns `'Network error — please retry'`.
    - `TypeError` (simulating fetch reject) → returns `'Network error — please retry'`.
    - Non-Error throw (`'string'`, `null`) → returns `'Network error — please retry'`.

### `useDeleteTodo` 404-as-success refinement (AC: 5)

- [x] **Task 2: Make delete idempotent on retry** (AC: 5)
  - [ ] 2.1 — In `apps/web/src/api/todos.ts`, refactor `useDeleteTodo`'s `mutationFn` to catch `ApiError` with `statusCode === 404` and return `undefined`:
    ```ts
    mutationFn: async ({ id }) => {
      try {
        await apiFetch<void>(`/todos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 404) {
          return; // idempotent: row already gone
        }
        throw err;
      }
    },
    ```
  - [ ] 2.2 — Tests in `apps/web/src/api/todos.test.tsx`:
    - First DELETE 404 → mutation resolves as `success` (NOT error).
    - First DELETE 500 → mutation errors normally (regression).
    - Sequence: first DELETE 500 → user retries → second DELETE 404 → mutation success; `useTodoSyncState(id)` reads `'synced'` after retry.

### `<NewTodoInput />` input preservation (AC: 3)

- [x] **Task 3: Preserve typed text on failed create + inline retry** (AC: 3)
  - [ ] 3.1 — In `apps/web/src/components/NewTodoInput.tsx`:
    - Track the **last submitted text** via local state: `const [pendingText, setPendingText] = useState<string | null>(null)`.
    - On `handleSubmit`: set `pendingText = result.data.text`; call `createTodo.mutate({ text: result.data.text })`. **Do NOT clear `text` immediately** — wait for `createTodo.isSuccess` to clear via `useEffect`.
    - `useEffect(() => { if (createTodo.isSuccess && pendingText !== null) { setText(''); setPendingText(null); } }, [createTodo.isSuccess])`. Reset hook also resets the mutation: `createTodo.reset()`.
    - On `createTodo.isError`: render an inline error region (reuse the existing `role="status" aria-live="assertive"` slot or add a parallel `aria-live="polite"` region). Message comes from `describeMutationError(createTodo.error)`. Render a `<button type="button">Retry</button>` that calls `createTodo.mutate({ text: pendingText! })`. Disable retry while `createTodo.isPending`.
    - The text input remains the user's typing target while the mutation is pending or in error — **do NOT disable the input** so the user can edit before retry. Note: clicking retry uses `pendingText`, not the current `text` value, so on-the-fly edits aren't included unless the user submits the form again. Document this in the spec validation checklist.
  - [ ] 3.2 — Tests in `apps/web/src/components/NewTodoInput.test.tsx`:
    - Successful submit clears the input (regression).
    - Failed submit (500) keeps the typed text in the input; renders inline retry button + error message text from `body.title`.
    - Retry click re-issues POST with the same payload as the original submit (capture URL + body via MSW).
    - Retry success after retry clears the input and removes the retry button.
    - Network error → message reads `Network error — please retry`.
    - 400 with Problem-Details → message reads `body.detail` (or `body.title` if no detail).

### `<TodoItem />` edit-mode preservation (AC: 4)

- [x] **Task 4: Preserve draft text on failed inline update** (AC: 4)
  - [ ] 4.1 — In `apps/web/src/components/TodoItem.tsx`:
    - Track the most-recent edit submission via local state: `const [lastSubmittedText, setLastSubmittedText] = useState<string | null>(null)`.
    - In `commitEdit()`: if `result.data !== todo.text`, set `lastSubmittedText = result.data`. Call `update.mutate({ id, text: result.data })`. **Do NOT exit edit mode immediately on submit.** Instead, monitor mutation status:
      - `useEffect(() => { if (update.isSuccess) { setIsEditing(false); setDraftText(''); setLastSubmittedText(null); update.reset(); } }, [update.isSuccess])` — exit edit mode on success.
      - `useEffect(() => { if (update.isError) { setIsEditing(true); /* draftText already preserved */ } }, [update.isError])` — re-enter edit mode on error (or stay if not yet exited). The user can re-edit and submit again, OR click the retry button.
    - In edit mode during error: render the row's error cue (border-l-red-500 + error message via aria-live region) AND the edit input. The `Retry` button replays `update.mutate({ id, text: lastSubmittedText! })` — NOT the current `draftText` (so the user can edit-and-resubmit via Enter, OR retry the original submission via the Retry button).
    - Cancel (Escape) during error-edit-mode: existing `cancelEdit()` runs; additionally `update.reset()` to clear the error state from the mutation cache so `useTodoSyncState` returns to `'synced'`.
  - [ ] 4.2 — Update existing TodoItem tests to align with the new lifecycle:
    - The current `commitEdit` blur test asserts `isEditing=false` immediately after blur. After this story, `isEditing=false` only after `update.isSuccess`. Update the test to gate via MSW success handler.
    - Add tests:
      - Failed update (500) keeps the row in edit mode with `draftText` preserved.
      - Retry click in error-edit-mode replays PATCH with the originally-submitted text.
      - Successful retry exits edit mode and renders synced.
      - Escape during error-edit-mode discards the draft AND clears the error cue (`update.reset()` invoked).
      - Network error → message reads `Network error — please retry`.

### Wire `describeMutationError` into the row error cue (AC: 1, 2)

- [x] **Task 5: Render error message in TodoItem's aria-live region** (AC: 1, 2, 6)
  - [ ] 5.1 — In `TodoItem.tsx`:
    - Pick the most-recent errored mutation among `[toggle, update, deleteTodo]` by `submittedAt` (mirror Story 4.1's Hook). Build helper inline OR move to `sync-state.ts` as `useTodoMostRecentError(id)` returning the `Error | null` of the latest errored mutation.
    - Compute `errorMessage = mostRecentError ? describeMutationError(mostRecentError) : ''`.
    - Update the existing aria-live region from Story 4.1: when `syncState === 'error'`, append the error message: `liveAnnouncement = ${`Failed to save ${todo.text}: ${errorMessage}`}`. Pending and synced announcements unchanged.
    - Optionally: render the error message visibly below the row (small subtle text). **Decision: announce via aria-live only for v1; visible per-row error text creates layout pressure on a small list. Defer visible message to Story 4.3 (designed error state).** Note the trade-off in the spec validation checklist.
  - [ ] 5.2 — Tests in `apps/web/src/components/TodoItem.test.tsx`:
    - aria-live announcement on error includes the Problem-Details title (e.g., `Failed to save buy milk: Validation failed`).
    - Network error announcement reads `Failed to save buy milk: Network error — please retry`.
    - On retry success: aria-live region returns to `''` (synced has no announcement).

### End-to-end verification

- [x] **Task 6: Verify** (AC: 1, 2, 3, 4, 5, 6)
  - [ ] 6.1 — `npm test` from root → all tests pass. Estimate: web 140 → ~160 (+~20).
  - [ ] 6.2 — `npm run dev`. Start API. Type a todo, kill API mid-POST (or use throttled offline). Verify input retains text + inline retry + error message from `body.title` (or "Network error" if API was killed).
  - [ ] 6.3 — Restart API; click retry; verify input clears and todo appears in list.
  - [ ] 6.4 — Edit an existing row; kill API mid-PATCH; verify edit mode preserved with draft text + error border + retry button.
  - [ ] 6.5 — Restart API; click retry; verify edit mode exits and row shows updated text.
  - [ ] 6.6 — Delete a row twice in quick succession (open two browser tabs OR use curl to delete, then click delete in browser); verify second-call 404 is treated as success (no error border).
  - [ ] 6.7 — `npm run build` → bundle ≤ 91 KB gzipped (Story 4.1 baseline 89.31 KB; expect +1–2 KB for error helper + preservation logic).

## Spec Validation Checklist

> Filled by Amelia (spec author) before marking ready-for-dev. Established by Epic 3 retro action item #2.

- [x] **ARIA roles list APG keyboard requirements.** No new `role="X"` introduced. NewTodoInput's existing `role="status"` for hint stays. TodoItem's aria-live region from Story 4.1 stays. Retry buttons are native `<button>` (default Enter/Space). **N/A — no new ARIA roles.**
- [x] **AC sub-clauses cross-checked against skeleton.**
  - AC3's "input retains text" satisfied by NOT clearing `text` until `createTodo.isSuccess` (Task 3.1). Retry uses `pendingText` (originally-submitted) not current `text` — explicit in Task 3.1; documented limitation that on-the-fly edits require re-submit.
  - AC4's "edit mode preserved" satisfied by gating `isEditing=false` on `update.isSuccess` rather than synchronous on submit (Task 4.1). Trade-off: edit-mode lifecycle now coupled to mutation lifecycle; existing tests asserting synchronous edit-exit need update.
  - AC5's "404 as success" implemented at `mutationFn` level so `onSuccess`/`onError` lifecycles run correctly (404 path returns `undefined` → success path).
- [x] **WCAG contrast ratios computed and stated.** No new color classes introduced. Existing palette unchanged. **N/A — no new visual elements.**
- [x] **Architectural decisions referenced.**
  - `architecture.md` Communication Patterns — Concurrent-mutation rollback policy preserved (no change to onMutate/onError lifecycle from 4.1).
  - `architecture.md` Communication Patterns — Per-todo sync state via `useTodoSyncState(id)` reused (no change to hook).
  - AR15 — Problem-Details: error helper consumes the documented shape (`{ title, detail?, errors? }`).
  - AR24/25/26: preserved.
- [x] **Carry-forward review patterns applied.**
  - Story 1.4 P5 / 3.1 / 4.1: `onSettled: invalidateQueries` preserved.
  - Story 1.4 P6 / 2.1 P1 / 3.1: `hasAnySeededCache` guard preserved.
  - Story 1.5 P3: hardened test query client required for new test files.
  - Story 2.1 P3: `encodeURIComponent(id)` in mutation URLs preserved.
  - Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` on new retry buttons.
  - Story 4.1: snapshot-with-skip-if-stale preserved (no change to MultiCacheContext shape).
  - Story 4.1: `gcTime: 0` preserved on all mutation hooks.
  - Story 4.1 D1 aria-live region: extended (not replaced) to include error message text.

## Dev Notes

### Scope discipline

**In scope:**

- `describeMutationError(error)` helper extracting message from `ApiError.body` (Problem-Details) or falling back to "Network error".
- `useDeleteTodo` 404-as-success refinement.
- `<NewTodoInput />` input preservation + inline retry on failed create.
- `<TodoItem />` edit-mode preservation + inline retry on failed update.
- `<TodoItem />` aria-live region extended to include error message from `describeMutationError`.

**Out of scope:**

- **Designed `<ErrorState />` component for list-load failure** — Story 4.3.
- **Bulk-clear (`useClearCompleted`) error UI** — Story 4.3 owns global toast/banner for row-agnostic failures.
- **Toast/banner global error system** — Story 4.3.
- **Visible per-row error text in synced layout** — Task 5.1 explicitly defers visible message to Story 4.3 (aria-live only for v1).
- **Aria-label normalization for long/control-char text in retry buttons** — carry-forward to Story 5.1.
- **Concurrent-mutation policy refinement** — already resolved in Story 4.1; no further change.

### Architectural decisions binding this story

- **AR15 — Problem-Details shape** (`{ title, detail?, errors? }`): consumed by `describeMutationError`. Server-side error handler at `apps/api/src/error-handler.ts` is the producer; FE is the consumer.
- **AR24/25/26**: preserved.
- **Concurrent-mutation rollback (resolved 2026-04-29)**: preserved; no change to `MultiCacheContext`.
- **Filter-aware optimistic policy (resolved 2026-04-29)**: preserved.
- **Per-todo sync state (architecture line 499)**: extended in Task 5 with most-recent-error helper but reduction rule unchanged.
- **NFR16 — feedback within next paint frame**: preserved (input preservation does not delay optimistic UI; retry replay is synchronous).
- **FR18 — surface errors**: closed by this story (per-row scope; bulk + list-load = 4.3).
- **FR19 — retry without re-entering data**: closed by this story.
- **FR24 — keyboard-only operability**: preserved (retry buttons are native `<button>`).

### Why edit-mode lifecycle is coupled to mutation lifecycle

Today (post-Story 2.2): `commitEdit()` synchronously sets `isEditing=false`, then fires `update.mutate(...)`. On error, the optimistic write rolls back, but edit mode is gone — the user's draft is lost.

Story 4.2 inverts the sequence: stay in edit mode until `update.isSuccess`. On error, edit mode is preserved with the draft intact. The trade-off: a brief flash of edit-mode-while-pending after Enter (the user sees the input still focused with their text) until the server responds. Acceptable per NFR16 reading (feedback is immediate via the pending dot from Story 4.1; the user understands the action is in flight).

Existing tests that assert synchronous edit-exit (e.g., "blur commits and exits edit mode") need updating to gate the assertion via MSW success handler.

### Why retry replays the originally-submitted payload, not the current draft

NewTodoInput: typed text continues to be editable while the mutation is pending. The retry button uses `pendingText` (the text that was submitted) so that retry semantics are deterministic — the user retries the SAME action, not a freshly-typed one. To submit edited text, the user re-submits the form (Enter or click Submit). Document this in the spec validation checklist.

TodoItem: same principle. `lastSubmittedText` captures the text that was submitted; retry replays it. The user can re-edit and Enter to commit the new text (a fresh submission), bypassing retry.

### Carry-forward from prior reviews

- **Hardened test query client** (Story 1.5 P3): required on every new test file.
- **`onSettled: invalidateQueries`**: unchanged.
- **`hasAnySeededCache` guard**: unchanged.
- **`encodeURIComponent(id)`**: unchanged.
- **`focus-visible:ring-2`**: applied to new retry buttons in NewTodoInput.
- **`mutation.reset()` after success**: NEW pattern introduced in this story to clear settled mutation state so `useTodoSyncState` does not return stale `'synced'` based on an old success entry. Apply consistently in NewTodoInput and TodoItem useEffects.
- **Multi-cache pattern**: unchanged.
- **`useRef`-based onClick guard**: N/A here (per-row retry buttons already disabled while pending from Story 4.1 patches).

### Skeleton (informative — final code is dev's call)

**`apps/web/src/api/error-message.ts`:**

```ts
import type { ProblemDetail } from '@todo/shared';
import { ApiError } from './client';

export function describeMutationError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as ProblemDetail | null;
    if (body && typeof body === 'object') {
      if (typeof body.detail === 'string' && body.detail.length > 0) {
        return body.detail;
      }
      if (typeof body.title === 'string' && body.title.length > 0) {
        return body.title;
      }
    }
    return error.message;
  }
  return 'Network error — please retry';
}
```

**`apps/web/src/api/todos.ts` (`useDeleteTodo` mutationFn refactor only):**

```ts
mutationFn: async ({ id }) => {
  try {
    await apiFetch<void>(`/todos/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (err) {
    if (err instanceof ApiError && err.statusCode === 404) {
      return; // idempotent: row already gone server-side
    }
    throw err;
  }
},
```

**`apps/web/src/components/NewTodoInput.tsx` (input preservation):**

```tsx
const [text, setText] = useState('');
const [pendingText, setPendingText] = useState<string | null>(null);
const createTodo = useCreateTodo();

useEffect(() => {
  if (createTodo.isSuccess && pendingText !== null) {
    setText('');
    setPendingText(null);
    createTodo.reset();
  }
}, [createTodo.isSuccess]);

function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const result = CreateTodoSchema.safeParse({ text });
  if (!result.success) { /* ... existing hint ... */ return; }
  setPendingText(result.data.text);
  createTodo.mutate({ text: result.data.text });
}

// In JSX, when createTodo.isError:
{createTodo.isError && (
  <div className="mt-2">
    <p role="status" aria-live="polite" className="text-sm text-red-700">
      {describeMutationError(createTodo.error)}
    </p>
    <button
      type="button"
      onClick={() => pendingText !== null && createTodo.mutate({ text: pendingText })}
      disabled={createTodo.isPending}
      className="mt-1 rounded bg-neutral-100 px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      Retry
    </button>
  </div>
)}
```

**`apps/web/src/components/TodoItem.tsx` (edit-mode preservation — relevant additions):**

```tsx
const [lastSubmittedText, setLastSubmittedText] = useState<string | null>(null);

useEffect(() => {
  if (update.isSuccess) {
    setIsEditing(false);
    setDraftText('');
    setLastSubmittedText(null);
    update.reset();
  }
}, [update.isSuccess]);

useEffect(() => {
  if (update.isError) {
    setIsEditing(true);
    // draftText is preserved; lastSubmittedText is preserved.
  }
}, [update.isError]);

// Modify commitEdit: do NOT setIsEditing(false) anymore. Let useEffect handle it.
function commitEdit() {
  if (editFinalizedRef.current) return;
  const result = TodoTextSchema.safeParse(draftText);
  if (!result.success) { setErrorHint(VALIDATION_HINT); return; }
  if (result.data === todo.text) {
    editFinalizedRef.current = true;
    setIsEditing(false);
    setErrorHint(null);
    return;
  }
  editFinalizedRef.current = true;
  setLastSubmittedText(result.data);
  update.mutate({ id: todo.id, text: result.data });
  // Do NOT setIsEditing(false) here — wait for update.isSuccess.
  setErrorHint(null);
}

// In handleRetry, replay with lastSubmittedText:
function handleRetry() {
  if (toggle.isError && toggle.variables) toggle.mutate(toggle.variables);
  if (update.isError && lastSubmittedText !== null) {
    update.mutate({ id: todo.id, text: lastSubmittedText });
  }
  if (deleteTodo.isError && deleteTodo.variables) deleteTodo.mutate(deleteTodo.variables);
}

// In cancelEdit: also reset update state if errored
function cancelEdit() {
  if (editFinalizedRef.current) return;
  editFinalizedRef.current = true;
  restoreFocusRef.current = true;
  setIsEditing(false);
  setDraftText('');
  setLastSubmittedText(null);
  if (update.isError) update.reset();
  setErrorHint(null);
}
```

**`apps/web/src/components/TodoItem.tsx` (aria-live region with error message — Task 5):**

```tsx
const mostRecentError = pickMostRecentError(toggle, update, deleteTodo);
const errorMessage = mostRecentError ? describeMutationError(mostRecentError) : '';

const liveAnnouncement =
  syncState === 'pending'
    ? `Saving ${todo.text}`
    : syncState === 'error'
      ? `Failed to save ${todo.text}: ${errorMessage}`
      : '';
```

### Test-coverage by tier

- **Unit (FE):** `api/error-message.test.ts` — 6 tests covering Problem-Details + network paths.
- **Unit (FE):** `api/todos.test.tsx` — 3 new tests for `useDeleteTodo` 404-as-success.
- **Unit (FE):** `components/NewTodoInput.test.tsx` — 6 tests covering preservation, retry, error message variants.
- **Unit (FE):** `components/TodoItem.test.tsx` — ~6 tests covering edit-mode preservation, retry replay, escape-clears-error, error message in aria-live.
- **E2E:** N/A — failure paths covered at integration tier.

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/api/error-message.ts`
- `apps/web/src/api/error-message.test.ts`

**Modified:**

- `apps/web/src/api/todos.ts` — `useDeleteTodo.mutationFn` adds 404-as-success.
- `apps/web/src/api/todos.test.tsx` — 3 new tests.
- `apps/web/src/components/NewTodoInput.tsx` — input preservation + inline retry.
- `apps/web/src/components/NewTodoInput.test.tsx` — 6 new tests.
- `apps/web/src/components/TodoItem.tsx` — edit-mode preservation; retry replays `lastSubmittedText`; aria-live region includes error message via `describeMutationError`.
- `apps/web/src/components/TodoItem.test.tsx` — update existing tests for new edit-mode lifecycle; ~6 new tests.

**Deleted:** none.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — Problem-Details error shape (AR15).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — sync state via `useTodoSyncState(id)` reused unchanged.
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-4-2`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR18 (surface errors), FR19 (retry without re-entering data), FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/4-1-each-todo-shows-its-sync-state-visually.md`] — `useTodoSyncState`, snapshot-with-skip-if-stale, gcTime:0, aria-live region; review-patches applied for D1/D2/D3 + B1/B4/B12/E11.
- [Source: `_bmad-output/implementation-artifacts/2-2-user-can-edit-the-text-of-an-existing-todo.md`] — `commitEdit` / `cancelEdit` lifecycle; IME composition guard; double-finalization ref.
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] — items absorbed by this story: 404-as-success retry semantics; edit-mode preservation; create-text preservation; Problem-Details message extraction.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story).

### Debug Log References

_None._

### Completion Notes List

#### Implementation summary

Implemented per-row error UX end-to-end. Backend untouched. Frontend ships:

- New `apps/web/src/api/error-message.ts` with `describeMutationError(error: unknown): string`. Reads `ApiError.body` as Problem-Details (`detail` → `title` → `error.message`); non-`ApiError` falls back to `Network error — please retry`.
- `useDeleteTodo.mutationFn` catches `ApiError` with `statusCode === 404` and returns `undefined` (idempotent retry — second DELETE on already-gone row resolves as success).
- `<NewTodoInput />` keeps typed text in input until `createTodo.isSuccess`; on `isError`, renders inline `role="status"` error message + Retry button replaying `pendingText`. `useEffect` watches `isSuccess` to clear the input and call `mutation.reset()`.
- `<TodoItem />` edit-mode lifecycle inverted: `commitEdit` no longer sets `isEditing=false` synchronously. Instead, two `useEffect` blocks handle lifecycle: `update.isSuccess` exits edit mode + clears `lastSubmittedText`; `update.isError` resets `editFinalizedRef` so subsequent Escape/blur can cancel cleanly, and ensures the row stays in (or re-enters) edit mode with `draftText` preserved.
- `handleRetry` for update path uses `lastSubmittedText` rather than `mutation.variables` so retry replays the originally-submitted text deterministically (user can edit-and-resubmit via Enter for fresh submission, or click Retry for the original).
- `cancelEdit` and `startEditing` call `update.reset()` when `update.isError` to clear settled errors so `useTodoSyncState` returns to `'synced'` on cancel.
- aria-live region from Story 4.1 D1 extended: `Failed to save ${todo.text}: ${describeMutationError(mostRecentError)}` replaces static "retry available" suffix. Most-recent error picked via `submittedAt`-descending sort across `[toggle, update, deleteTodo]`.

#### Spec deviations

None substantive. The retry button moved out of the `!isEditing` block to a sibling-of-edit-block position so it renders in BOTH read mode AND error-edit-mode (the spec implied this in Task 4.1 prose; the structural change makes it explicit).

#### Acceptance criteria coverage

- AC1 (Problem-Details message): `aria-live announcement uses Problem-Details detail when present` (TodoItem.test.tsx) + `error message comes from body.title when no detail is present` (NewTodoInput.test.tsx) + 7 error-message.test.ts unit tests.
- AC2 (network message): `aria-live announcement uses generic network message on non-ApiError` (TodoItem.test.tsx) + `shows generic network message when the server is unreachable` (NewTodoInput.test.tsx) + error-message.test.ts.
- AC3 (NewTodoInput preservation): `keeps typed text in the input on failed create` + `retry replays the original payload and clears input on success` (NewTodoInput.test.tsx).
- AC4 (TodoItem edit-mode preservation): `failed update keeps row in edit mode with draftText preserved` + `Escape during error-edit-mode clears the error cue` (TodoItem.test.tsx).
- AC5 (404-as-success): `treats 404 as success (idempotent retry semantics)` + `500 still errors normally (regression)` + `retry sequence: first 500 errors → second 404 succeeds` (todos.test.tsx).
- AC6 (success clears error): `successful retry of failed update exits edit mode and returns to synced` (TodoItem.test.tsx).

#### Carry-forward review patterns applied

- Story 1.4 P5 / 3.1 / 4.1: `onSettled: invalidateQueries` preserved.
- Story 1.4 P6 / 2.1 P1 / 3.1: `hasAnySeededCache` guard preserved.
- Story 1.5 P3: hardened test query client used in new test files (existing render helper for NewTodoInput.test.tsx already had `retry: false` on queries + mutations).
- Story 2.1 P3: `encodeURIComponent(id)` preserved in delete URL.
- Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` on new NewTodoInput Retry button.
- Story 4.1: snapshot-with-skip-if-stale preserved (no change to MultiCacheContext).
- Story 4.1: `gcTime: 0` preserved on all 5 mutation hooks.
- Story 4.1 D1 aria-live region: extended with error message text.
- New pattern (Story 4.2): `mutation.reset()` after success (NewTodoInput) + on cancel/restart (TodoItem) so `useTodoSyncState` does not return stale results based on settled mutations.

#### Verification results

- `npm test` (root): lint + typecheck + 94 api + 159 web all pass. Web added 19 tests vs 4.1 baseline (+7 error-message + +4 useDeleteTodo retry/idempotent + +5 NewTodoInput preservation + +5 TodoItem 4.2 lifecycle/announcement minus 1 reused 4.1 test updated).
- `npm run build`: bundle 89.75 KB gz (Story 4.1 baseline 89.31 KB; +0.44 KB gz). Under 91 KB target; well under 200 KB cap.

### File List

**Created:**

- `apps/web/src/api/error-message.ts`
- `apps/web/src/api/error-message.test.ts`

**Modified:**

- `apps/web/src/api/todos.ts` — `useDeleteTodo.mutationFn` adds 404-as-success; imports `ApiError`.
- `apps/web/src/api/todos.test.tsx` — 3 new tests (404 success, 500 regression, retry-after-error sequence).
- `apps/web/src/components/NewTodoInput.tsx` — input preservation lifecycle (`pendingText` state + `useEffect` on `isSuccess`); inline error message + Retry button; imports `describeMutationError`.
- `apps/web/src/components/NewTodoInput.test.tsx` — 5 new tests (preservation, retry replay, network error, body.title fallback).
- `apps/web/src/components/TodoItem.tsx` — `lastSubmittedText` state; `useEffect` on `update.isSuccess` (exit edit mode); `useEffect` on `update.isError` (re-enter + reset finalized ref); `commitEdit` keeps `isEditing=true`; `handleRetry` replays `lastSubmittedText` for update path; `cancelEdit`/`startEditing` call `update.reset()` on error; aria-live announcement extended with `describeMutationError`; retry button moved to sibling-of-edit-block position.
- `apps/web/src/components/TodoItem.test.tsx` — 5 new tests + 1 existing test updated for new aria-live announcement shape.
- `apps/web/src/components/TodoApp.test.tsx` — 1 existing test updated for new input-clear timing (post-success rather than synchronous).

**Deleted:** none.

### Change Log

- 2026-04-29 — Story 4.2 implemented end-to-end. `describeMutationError` helper extracts Problem-Details message; `useDeleteTodo` 404-as-success; NewTodoInput preserves typed text on error + inline retry; TodoItem edit-mode lifecycle inverted (stay in edit until success); aria-live announcement includes error message. All 6 ACs covered. Bundle delta +0.44 KB gz. Status → review.
- 2026-04-29 — Story 4.2 spec authored. Encodes Problem-Details message extraction, input preservation on failed create + edit, idempotent delete retry, and aria-live error announcement extension. Status → ready-for-dev.

### Review Findings

- [x] [Review][Patch] A1/E4: JSON-parse-of-OK-response wrapped as ApiError → user sees "Response was not valid JSON (status N)" instead of AC2-required network message. Throw plain Error (not ApiError) on OK-body parse failure [`apps/web/src/api/client.ts:36-43`]
- [x] [Review][Patch] E1: truncate long detail/title at 500 chars to bound aria-live announcement size [`apps/web/src/api/error-message.ts:9-17`]
- [x] [Review][Patch] E24: NewTodoInput rapid double-submit fires two POSTs; add `if (createTodo.isPending) return;` early-return [`apps/web/src/components/NewTodoInput.tsx:29-41`]
- [x] [Review][Patch] B9: missing test asserting 404-delete does not light up error border [`apps/web/src/components/TodoItem.test.tsx`]
- [x] [Review][Patch] E5: AbortError/cancellation routed as "Network error — please retry" surfaces fake retry prompt; add `instanceof DOMException && name === 'AbortError'` short-circuit returning empty string [`apps/web/src/api/error-message.ts`]
- [x] [Review][Patch] D1 resolution: retry replays originally-submitted payload (not current draft) — document via `title="Retry original submission"` attribute on both retry buttons [`apps/web/src/components/TodoItem.tsx`, `apps/web/src/components/NewTodoInput.tsx`]
- [x] [Review][Patch] D2 resolution: edit input editable while update.isPending → second Enter silently dropped; disable input via `disabled={update.isPending}` so user sees in-flight feedback [`apps/web/src/components/TodoItem.tsx:215-232`]
- [x] [Review][Defer] E7: useEffect on update.isSuccess race with new mutation B (theoretical; rapid commit-edit-recommit cycle); generation-counter solution architectural — revisit during Story 4.3 cleanup
- [x] [Review][Defer] B10: 404-as-success + server-list disagreement could resurrect row via invalidate refetch — rare; current `onSettled: invalidateQueries` self-corrects when server is authoritative
- [x] [Review][Defer] E14: Escape during update.isPending stuck state — D2 (input disabled) blocks the key event entirely; full mutation cancellation requires AbortController (deferred from Story 1.4 review)
