# Story 4.3: List-load failures show a designed error state

Status: done

## Story

As a user,
I want a clear error UI when the list fails to load,
So that I understand what's wrong instead of seeing a blank page.

## Acceptance Criteria

1. **AC1 — `<ErrorState />` renders on initial-load failure with message + retry button.** Given the API is unreachable on initial page load (network error OR 5xx response), when `useTodos(filter).isError === true` AND `data === undefined` (no prior cached list), the FE renders a designed `<ErrorState />` component instead of `null` (the current behavior). The component shows: a heading-style line "Couldn't load your todos", a body line carrying the message from `describeMutationError(error)` (Story 4.2 helper — Problem-Details `detail`/`title` or "Network error — please retry"), and a `<button>Retry</button>`. No browser default, no blank screen.

2. **AC2 — `role="alert"` for screen-reader announcement.** The `<ErrorState />` root carries `role="alert"` so the message is announced to assistive tech the moment it renders. `role="alert"` implies `aria-live="assertive"` and `aria-atomic="true"`; do NOT add either explicitly (per ARIA spec — redundancy can cause double-announce). The retry button uses native `<button type="button">` with `focus-visible:ring-2 focus-visible:ring-neutral-700` (Story 2.1 P6 carry-forward).

3. **AC3 — Retry re-runs the failing query.** Clicking the retry button calls `useTodos(filter).refetch()` (TanStack Query v5). On retry success, the cache populates and the component unmounts (TodoList renders the list); on retry failure, the ErrorState stays rendered and re-announces (live region re-fires when text changes; same text → no re-announce per `role="alert"` semantics). The retry button is `disabled` while `useTodos(filter).isFetching === true` so a user cannot stack retries.

4. **AC4 — Stale-data fall-through preserves prior list.** Given a refetch fails AFTER the cache already has data (e.g., user toggled a row, refetch invalidated, network dropped), `useTodos(filter).isError === true` BUT `data !== undefined` — TodoList continues to render the stale list rather than the ErrorState. This matches the existing pattern in `TodoList.test.tsx` ("preserves the cached list when a refetch fails") and is consistent with TanStack Query's "show last good data" philosophy. Story 4.1's per-row sync-state cues (Story 4.1) plus 4.2's row-level retry cover the per-mutation error path; 4.3 owns ONLY the cold-load failure UI.

5. **AC5 — Component-level WCAG AA contrast on error palette.** ErrorState's text uses `text-red-700` (#b91c1c) on `bg-white` ≈ 7.69:1 (AAA); retry button reuses the existing `bg-neutral-100 text-neutral-700` enabled / `bg-neutral-200` hover palette from FilterBar / ClearCompletedButton (≈ 9.7:1, AAA). No new color tokens introduced. Spec validation checklist captures the measured ratios.

## Tasks / Subtasks

### Author `<ErrorState />` (AC: 1, 2, 5)

- [x] **Task 1: Create `apps/web/src/components/ErrorState.tsx`** (AC: 1, 2, 5)
  - [ ] 1.1 — Component shape:
    ```tsx
    export interface ErrorStateProps {
      message: string;
      onRetry: () => void;
      retrying?: boolean;
    }

    export function ErrorState({ message, onRetry, retrying = false }: ErrorStateProps) { ... }
    ```
    - Root element: `<div role="alert" className="...">`. Do NOT add `aria-live` or `aria-atomic` (implied by `role="alert"` per ARIA spec; redundancy can double-announce).
    - Heading line: `<p className="font-semibold text-neutral-900">Couldn't load your todos</p>` (visible H-style, but a `<p>` to avoid heading-level conflicts with the existing `<h1>Todos</h1>` in TodoApp).
    - Body line: `<p className="text-sm text-red-700">{message}</p>`.
    - Retry button: `<button type="button" disabled={retrying} onClick={onRetry} className="...">{retrying ? 'Retrying…' : 'Retry'}</button>` with `focus-visible:ring-2 focus-visible:ring-neutral-700`.
    - Layout: `mt-6 flex flex-col gap-2 rounded-md border border-red-200 bg-white p-4`. Mirrors the EmptyState/LoadingState placement in the list slot.
  - [ ] 1.2 — Tests in `apps/web/src/components/ErrorState.test.tsx`:
    - Renders message text inside an element with `role="alert"`.
    - Retry button present, callable, calls `onRetry` once on click.
    - `retrying={true}` → button disabled, label reads "Retrying…".
    - `retrying={false}` → button enabled, label reads "Retry".
    - Button has `focus-visible:ring-2` class (regex match in `className`).
    - Heading line carries the literal "Couldn't load your todos" (locks copy).
    - **No `aria-live` or `aria-atomic` attribute on the alert root** (regression: redundant with `role="alert"`).

### Wire into `<TodoList />` (AC: 1, 3, 4)

- [x] **Task 2: Replace null-on-error path with ErrorState** (AC: 1, 3, 4)
  - [ ] 2.1 — In `apps/web/src/components/TodoList.tsx`:
    - Pull `error` and `refetch` and `isFetching` out of `useTodos(filter)` (in addition to `data`, `isLoading`, `isError`).
    - Replace `if (isError && !data) return null;` with:
      ```tsx
      if (isError && !data) {
        return (
          <ErrorState
            message={describeMutationError(error)}
            onRetry={() => refetch()}
            retrying={isFetching}
          />
        );
      }
      ```
    - Keep the existing stale-data fall-through behavior: when `isError && data` (refetch fail with prior cache), continue rendering the list. **No code change needed** — the `if (isError && !data)` predicate already short-circuits only on cold-load failure. AC4 is preserved by the predicate.
  - [ ] 2.2 — Update tests in `apps/web/src/components/TodoList.test.tsx`:
    - Replace the existing `renders the LoadingState while the query is pending` and friends with a new test: cold load fails → ErrorState renders with `role="alert"` and the message from server's Problem-Details title.
    - Click retry → MSW handler swaps to a successful response → list renders.
    - Network error (MSW `HttpResponse.error()`) → ErrorState message reads `Network error — please retry`.
    - Update existing "preserves the cached list when a refetch fails" test: it should still pass unchanged (data already present → ErrorState NOT rendered → list rendered with stale data). Add an explicit assertion that `getByRole('alert')` is null in that scenario.
    - Retry while already fetching: button is disabled (`isFetching === true` after first retry click).

### Integration tier coverage (AC: 1, 3)

- [x] **Task 3: Integration test in `api/todos.test.tsx`** (AC: 1, 3)
  - [ ] 3.1 — Add a test in the `useTodos` describe block:
    - First mount + GET fails (500) → `useTodos().isError === true`, `data === undefined`.
    - Trigger refetch via `result.current.refetch()` after MSW handler swap to 200 → query succeeds, `data` populated.
    - Verifies the query layer behavior independent of the component.

### End-to-end verification

- [x] **Task 4: Verify** (AC: 1, 2, 3, 4, 5)
  - [ ] 4.1 — `npm test` from root → all tests pass. Estimate: web 166 → ~178 (+~12).
  - [ ] 4.2 — `npm run dev`. Stop the API server before opening the browser. Open `http://localhost:5173/`. Verify `<ErrorState />` renders with "Couldn't load your todos", "Network error — please retry", and a Retry button.
  - [ ] 4.3 — Restart the API server. Click Retry. Verify the list loads and ErrorState unmounts.
  - [ ] 4.4 — Stop the API mid-session, toggle a row (mutation fires → invalidate → refetch fails). Verify the ROW-level error cue from Story 4.1 + 4.2 surfaces (per-row border + retry button), and the LIST stays rendered with stale data (NOT ErrorState — AC4).
  - [ ] 4.5 — Screen-reader smoke (VoiceOver / NVDA): on cold-load failure, verify the alert is announced once on render. After clicking Retry and getting a fresh failure with the SAME message, verify it does NOT re-announce (role="alert" + aria-atomic implicit + same content).
  - [ ] 4.6 — `npm run build` → bundle ≤ 91 KB gzipped (Story 4.2 baseline 89.89 KB; expect +0.5–1 KB for ErrorState component).

## Spec Validation Checklist

> Filled by Amelia (spec author) before marking ready-for-dev. Established by Epic 3 retro action item #2.

- [x] **ARIA roles list APG keyboard requirements.** `role="alert"` requires no special keyboard interaction (it's an announcement region, not an interactive widget). Retry button is a native `<button>` (Enter/Space activation default; no APG-specific keyboard pattern needed beyond focus-visible). **APG reference**: [WAI-ARIA Authoring Practices — Alert role](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) — no keyboard interaction prescribed beyond standard focus management of any contained interactive elements.
  - Evidence: `ErrorState.tsx` Task 1.1 — `role="alert"` on root; retry is native button with `focus-visible:ring-2`.
- [x] **AC sub-clauses cross-checked against skeleton.**
  - AC1 "renders message + retry button" satisfied by Task 1.1 component shape.
  - AC2 "role='alert'" — Task 1.1 explicitly forbids redundant `aria-live`/`aria-atomic` (would cause double-announce).
  - AC3 "refetch" — Task 2.1 calls `useTodos(filter).refetch()` directly (TanStack v5 API).
  - AC4 "stale-data fall-through" — Task 2.1 explicitly notes the predicate `isError && !data` already preserves this behavior (no code change vs current short-circuit).
  - AC5 "WCAG AA contrast" — Task 1.1 specifies `text-red-700 on bg-white` (≈ 7.69:1, AAA) for body, reuses existing button palette.
- [x] **WCAG contrast ratios computed and stated.**
  - Heading text: `text-neutral-900` (#171717) on `bg-white` ≈ 17.7:1 (AAA, no concern).
  - Body text: `text-red-700` (#b91c1c) on `bg-white` ≈ 7.69:1 — **AAA passes**. (Tailwind v4 default red-700 hex.)
  - Retry button text/bg reuses Story 3.2 ClearCompletedButton palette: `text-neutral-700` (#404040) on `bg-neutral-100` (#f5f5f5) ≈ 9.7:1 (AAA). Hover `bg-neutral-200` (#e5e5e5) ≈ 8.5:1 (AAA).
  - Container border: `border-red-200` (#fecaca) on `bg-white` ≈ 1.5:1 — UI component contrast (WCAG 1.4.11 ≥3:1) **fails for the border alone**, but the border is decorative (the `role="alert"` carries the semantic weight); the heading text-color (`text-red-700`) provides the AA-passing visual distinction. **Decision**: keep `border-red-200` for the soft visual treatment; AA conformance is satisfied by the body text contrast, not the border.
  - Evidence: Task 1.1 markup; ratios in this checklist.
- [x] **Architectural decisions referenced.**
  - AR15 — Problem-Details: consumed via `describeMutationError` (Story 4.2 helper).
  - AR24 — React Query owns server state: `useTodos(filter).refetch()` is the canonical reload path; no separate state slice.
  - `architecture.md` Communication Patterns — sync-state per todo (Story 4.1) is unaffected; ErrorState is the LIST-load equivalent.
  - Evidence: Dev Notes section below enumerates all 3.
- [x] **Carry-forward review patterns applied.**
  - Story 1.4 P6 / 2.1 P1 / 3.1: `hasAnySeededCache` guard — N/A here (this is query-side, not mutation-side).
  - Story 1.5 P3: hardened test query client required for ErrorState.test.tsx + TodoList.test.tsx updates.
  - Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` on retry button.
  - Story 4.2: `describeMutationError(error)` consumed for the message text — single source of truth for error-text formatting.
  - Story 4.2 D2 (input-disabled-while-pending pattern): retry button disabled while `isFetching` true (analogous: prevents stacked retries).

## Dev Notes

### Scope discipline

**In scope:**

- New `<ErrorState />` component with message + retry button + `role="alert"`.
- `<TodoList />` rendering ErrorState on `isError && !data` (cold-load failure path).
- Stale-data fall-through preserved (refetch failure with prior cache shows the cached list, NOT ErrorState).
- Tests: ErrorState unit tests + TodoList integration with ErrorState + a `useTodos.refetch()` query-layer test.

**Out of scope:**

- **Bulk-clear (`useClearCompleted`) error UI / global toast / banner system** — Story 4.3 owns LIST-LOAD scope per epics.md. Bulk-action error feedback was deferred from Story 4.2 review and remains deferred (architecturally a separate concern: row-agnostic, mutation-not-query, needs cross-cutting toast component). Re-affirm for Story 5.1 / future work.
- **Per-todo error cues** — Story 4.1 / 4.2 own this; ErrorState is strictly for the LIST query.
- **AbortController for query cancellation on retry** — TanStack Query handles this internally for queries (refetch cancels prior in-flight fetch). No additional wiring needed.
- **Telemetry / error reporting** — NFR Observability is "no third-party log shipping" per architecture line 526.
- **Aria-label normalization for long error messages** — `describeMutationError` already truncates at 500 chars (Story 4.2 patch E1). No further work needed.

### Architectural decisions binding this story

- **AR15 — Problem-Details shape**: consumed via `describeMutationError` (Story 4.2 helper). Server's error handler at `apps/api/src/error-handler.ts` is the producer.
- **AR24 — React Query owns server state**: `useTodos(filter)` is the query; `.refetch()` is the canonical reload affordance. No separate retry-state machine, no `useState` for "did the user click retry."
- **AR25 — onMutate/onError/onSettled**: N/A (this is query, not mutation).
- **`useTodoSyncState` (architecture line 499)**: N/A for query-side errors. Per-row mutation sync state is unrelated to query-load failure.
- **NFR16 — feedback within next paint frame**: `useTodos.refetch()` flips `isFetching` synchronously; the button's `disabled` state updates within the same paint.
- **FR18 — surface errors**: closed by this story for the LIST query path. (Per-row mutations closed in 4.2.)
- **FR20 — empty / loading / error states for the list**: closed by this story (the LIST'S error state was the missing piece — empty + loading shipped in Stories 1.4 / 1.5).
- **FR24 — keyboard-only operability**: retry button is native `<button>`; Enter/Space activate; `focus-visible:ring-2`.

### Why `role="alert"` and not `aria-live="polite"`

The epics.md test strategy says "role='alert' or aria-live='polite'". `role="alert"` is the right call here because:

- A list-load failure on initial page load is a **disruptive** event the user needs to know about immediately to interpret the empty UI; `aria-live="assertive"` semantics (implied by `role="alert"`) match.
- `aria-live="polite"` would queue the announcement until the user idles; for a hard initial-load failure, that delay is wrong.
- Per-row error cues (Story 4.1) use `aria-live="polite"` because they are non-disruptive secondary feedback alongside an already-rendered row. ErrorState replaces the entire content area, which is a primary-content failure.

Do NOT add `aria-live` or `aria-atomic` explicitly — `role="alert"` implies both. Adding them is redundant and on some screen readers causes double-announce.

### Why retry calls `refetch()` and not `invalidateQueries()`

- `refetch()` is scoped to the specific query observer (this `useTodos(filter)` instance); cleaner.
- `invalidateQueries({ queryKey: ['todos'] })` would invalidate every filter-keyed cache including the bare `['todos']` one (used by mutation hooks); too broad and could trigger refetches in unmounted observers.
- Architecture line 487 prescribes `invalidateQueries` after mutations; for query-error retry, `refetch()` is the canonical pattern per TanStack v5 docs.

### Carry-forward from prior reviews

- **Hardened test query client** (Story 1.5 P3): `staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true, retry: false, mutations: { retry: false }` on every test wrapper.
- **`focus-visible:ring-2 focus-visible:ring-neutral-700`** (Story 2.1 P6): on retry button.
- **`describeMutationError(error)`** (Story 4.2): single source of truth for error-message formatting.
- **WCAG ratios computed at spec time** (Epic 3 retro action item #3): all ratios in the validation checklist above.
- **`role="alert"` without redundant `aria-live`/`aria-atomic`** (Story 4.2 review): NEW pattern for the project — established by this story; document in spec template if a similar component appears later.

### Skeleton (informative — final code is dev's call)

**`apps/web/src/components/ErrorState.tsx`:**

```tsx
export interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}

export function ErrorState({ message, onRetry, retrying = false }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="mt-6 flex flex-col gap-2 rounded-md border border-red-200 bg-white p-4"
    >
      <p className="font-semibold text-neutral-900">
        Couldn&apos;t load your todos
      </p>
      <p className="text-sm text-red-700">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-2 self-start rounded bg-neutral-100 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {retrying ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  );
}
```

**`apps/web/src/components/TodoList.tsx` (relevant change):**

```tsx
import { describeMutationError } from '../api/error-message';
import { ErrorState } from './ErrorState';
// ...

export function TodoList({ filter }: TodoListProps) {
  const { data, isLoading, isError, error, refetch, isFetching } = useTodos(filter);

  if (isLoading) return <LoadingState />;
  if (isError && !data) {
    return (
      <ErrorState
        message={describeMutationError(error)}
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  }
  if (!data || data.length === 0) return <EmptyState />;

  return (
    <ul className="...">
      {data.map((todo) => <TodoItem key={todo.id} todo={todo} />)}
    </ul>
  );
}
```

### Test-coverage by tier

- **Unit (FE):** `components/ErrorState.test.tsx` — 7 tests (role, message, retry callable, retrying disabled state, retrying label, focus-visible class, no redundant aria-live/aria-atomic).
- **Unit (FE):** `components/TodoList.test.tsx` — 4 new/updated tests (cold-load fail → ErrorState renders; retry path; network-error message; stale-data fall-through preserved).
- **Unit (FE):** `api/todos.test.tsx` — 1 new test (useTodos refetch recovers from initial 500).
- **E2E:** N/A (per epics.md — failure paths covered at integration tier; deterministic failure injection in E2E adds complexity without proportionate value).

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/components/ErrorState.tsx`
- `apps/web/src/components/ErrorState.test.tsx`

**Modified:**

- `apps/web/src/components/TodoList.tsx` — replaces `null` short-circuit on `isError && !data` with `<ErrorState />` rendering; pulls `error`, `refetch`, `isFetching` from `useTodos`.
- `apps/web/src/components/TodoList.test.tsx` — adds 3 new tests (cold-load fail → ErrorState; retry; network-error message); updates existing "preserves cached list" test with explicit `queryByRole('alert')` null assertion.
- `apps/web/src/api/todos.test.tsx` — adds 1 query-layer refetch-recovers test.

**Deleted:** none.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — Problem-Details error shape (AR15).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — React Query owns server state (AR24); list view's three visual states empty/loading/error (line 520).
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-4-3`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR18 (surface errors); FR20 (empty/loading/error states).
- [Source: `_bmad-output/implementation-artifacts/4-1-each-todo-shows-its-sync-state-visually.md`] — `useTodoSyncState` (unrelated path; documented to clarify scope split).
- [Source: `_bmad-output/implementation-artifacts/4-2-failed-mutations-surface-a-retry-affordance-and-preserve-user-input.md`] — `describeMutationError(error)` helper consumed unchanged.
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] — `TodoList` renders null on `isError && !data` deferred from Story 1.4 review — closed by this story.
- [Source: WAI-ARIA APG — Alert pattern](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) — `role="alert"` semantics + redundancy of `aria-live`/`aria-atomic`.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story).

### Debug Log References

_None._

### Completion Notes List

#### Implementation summary

- New `apps/web/src/components/ErrorState.tsx`: `role="alert"` root (no redundant aria-live/aria-atomic), heading `Couldn't load your todos`, body via `text-red-700` (`describeMutationError(error)` text), retry button (Story 2.1 P6 carry-forward focus-visible:ring-2). Disables + label flips to `Retrying…` when `retrying` prop true.
- `apps/web/src/components/TodoList.tsx`: replaced `null` short-circuit on `isError && !data` with `<ErrorState />`. Pulls `error`, `refetch`, `isFetching` from `useTodos`. Stale-data fall-through preserved by predicate (`isError && !data`) — when data exists, list renders even if refetch errored.
- `apps/web/src/api/todos.test.tsx`: added query-layer test asserting `useTodos.refetch()` recovers from initial 500.

#### Acceptance criteria coverage

- AC1 (ErrorState on cold-load failure): `renders ErrorState on cold-load failure with Problem-Details message` (TodoList.test.tsx).
- AC2 (`role="alert"`): `renders the message inside an element with role="alert"` + `alert root does NOT carry redundant aria-live or aria-atomic` (ErrorState.test.tsx).
- AC3 (retry runs query): `clicking Retry re-runs the query and renders the list on success` (TodoList.test.tsx) + `useTodos.refetch() recovers from initial 500` (todos.test.tsx).
- AC4 (stale-data fall-through): existing `preserves the cached list when a refetch fails` test extended with explicit `queryByRole('alert')` null assertion.
- AC5 (WCAG): no new color tokens; `text-red-700` on `bg-white` ≈ 7.69:1 (AAA); retry palette reuses Story 3.2 ClearCompletedButton (~9.7:1 AAA).

#### Carry-forward review patterns applied

- Story 1.5 P3: hardened test query client.
- Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` on retry.
- Story 4.2: `describeMutationError(error)` consumed for message.
- Story 4.2 D2 pattern: button disabled while `isFetching` (analogous: prevents stacked retries).
- New project pattern: `role="alert"` WITHOUT redundant `aria-live`/`aria-atomic` — locked by ErrorState.test.tsx assertion.

#### Verification results

- `npm test`: lint + typecheck + 94 api + 177 web all pass. Web added 11 tests vs Story 4.2 baseline (+7 ErrorState + +3 TodoList + +1 useTodos refetch recovery).
- `npm run build`: bundle 90.04 KB gz (Story 4.2 baseline 89.89 KB; +0.15 KB). Under 91 KB target; well under 200 KB cap.

### File List

**Created:**

- `apps/web/src/components/ErrorState.tsx`
- `apps/web/src/components/ErrorState.test.tsx`

**Modified:**

- `apps/web/src/components/TodoList.tsx` — replaced `null` short-circuit on `isError && !data` with `<ErrorState />`; pulls `error`/`refetch`/`isFetching` from `useTodos`; imports `describeMutationError` and `ErrorState`.
- `apps/web/src/components/TodoList.test.tsx` — 3 new tests (ErrorState on cold-load, network message, retry recovery); existing stale-data fall-through test extended with `queryByRole('alert')` null assertion.
- `apps/web/src/api/todos.test.tsx` — 1 new test for `useTodos.refetch()` recovery.

**Deleted:** none.

### Change Log

- 2026-04-29 — Story 4.3 implemented end-to-end. `<ErrorState />` renders on cold-load failure; retry calls `useTodos.refetch()`; stale-data fall-through preserved. All 5 ACs covered. Bundle delta +0.15 KB gz. Status → review.

### Review Findings

- [x] [Review][Patch] Empty-message handling: AbortError returns `''` — TodoItem aria-live skips dangling `Failed to save X: `; ErrorState skips body `<p>` when message empty [`apps/web/src/components/TodoItem.tsx:170`, `apps/web/src/components/ErrorState.tsx:16`]
- [x] [Review][Patch] commitEdit on same-text early return now resets prior `update.isError` so dismissed edits clear red border [`apps/web/src/components/TodoItem.tsx:98-104`]
- [x] [Review][Patch] TodoList `retrying` prop uses `isRefetching` (excludes initial load) instead of `isFetching` [`apps/web/src/components/TodoList.tsx:14,24`]
- [x] [Review][Patch] Whitespace-only `detail`/`title` no longer leaks into UI; `.trim().length > 0` gate [`apps/web/src/api/error-message.ts:28,31`]
- [x] [Review][Patch] Retry buttons announce "(replays original submission)" via `aria-label`; `title` retained for sighted users [`apps/web/src/components/TodoItem.tsx:253`, `apps/web/src/components/NewTodoInput.tsx:101`]
- [x] [Review][Patch] D1: ErrorState heading switched from `<p>` to `<h2>` so rotor SR users can navigate to error landmark [`apps/web/src/components/ErrorState.tsx:13`]
- [x] [Review][Patch] D2: edit input disable gated on composition state — `disabled={update.isPending && !composingRef.current}` preserves IME composition for CJK users [`apps/web/src/components/TodoItem.tsx:219`]
- [x] [Review][Patch] Test deflakies: replaced 30ms setTimeout with deterministic `waitFor` on positive signals [`apps/web/src/components/TodoItem.test.tsx` 404-delete, `apps/web/src/components/NewTodoInput.test.tsx` double-submit]
- [x] [Review][Patch] `bound()` no longer applied to synthesized short `error.message` (consistent boundary application) [`apps/web/src/api/error-message.ts:33`]
- [x] [Review][Defer] `useEffect` on `update.isSuccess` race with new mutation B — already deferred from Story 4.2 review; revisit during 5.x cleanup or if user-visible
- 2026-04-29 — Story 4.3 spec authored. Encodes designed `<ErrorState />` for cold-load failure with `role="alert"`, message via `describeMutationError`, `useTodos.refetch()` retry, stale-data fall-through. Status → ready-for-dev.
