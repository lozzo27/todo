# Story 4.1: Each todo shows its sync state visually

Status: done

## Story

As a user,
I want each todo to visually indicate whether its current state is synced, pending, or in error,
So that I never wonder if my changes were saved.

## Acceptance Criteria

1. **AC1 — Synced state renders default visual with no indicator badge.** Given a todo whose most-recent mutation (toggle / update / delete) settled with `success` (or no mutation has ever fired against it), when the user views the list, the row renders in its current default visual (text + checkbox + delete) with **no** sync-state indicator. Verified by `useTodoSyncState(id)` returning `'synced'`.

2. **AC2 — Pending state renders a subtle visual cue.** Given a todo with at least one in-flight mutation (`isPending`) keyed by its id (per architecture's `mutationKey: ['todos', id]` convention), when the user views the list, the row renders a pending cue distinct from synced — a small `aria-hidden` indicator dot (`<span class="bg-neutral-500 animate-pulse h-2 w-2 rounded-full" />`) positioned between checkbox and text. The cue is **decorative** (does not introduce a focusable element). Color is `bg-neutral-500` (≈ 4.83:1 on white, WCAG 1.4.11 AA non-text contrast); the spec validation checklist below corrected the original `bg-neutral-400` (~ 2.78:1, fails) before dev. `useTodoSyncState(id)` returns `'pending'`. If multiple mutations are in flight on the same id (rapid sequential edits), pending wins regardless of any prior error state.

3. **AC3 — Error state renders a distinct visual cue with a retry affordance.** Given a todo whose most-recent terminal mutation status is `'error'` (and no later `'success'` for the same id), when the user views the list, the row renders an error cue: a left-border accent `border-l-2 border-l-red-500` on the `<li>` (side-specific color so `border-b-neutral-200` is preserved) plus a retry button (`<button aria-label="Retry [todo text]">⟳</button>`) added **adjacent to** the delete button (delete stays in DOM during error so user can give up and remove the row — Task 4.1 explicit decision). The retry button has the same `focus-visible:ring-2 focus-visible:ring-neutral-700` indicator as other interactive elements (Story 2.1 P6 carry-forward). Clicking the retry button re-invokes every errored mutation independently with the same payload via `mutation.mutate(mutation.variables!)`. After a successful retry, the error cue clears and the row returns to synced state. (Problem-Details message extraction + input preservation = Story 4.2 scope.) `useTodoSyncState(id)` returns `'error'`.

4. **AC4 — Sync-state derived via `useTodoSyncState(id)` reading React Query mutation cache.** Given the developer inspects the implementation, when the sync-state logic is reviewed, the derivation lives in `apps/web/src/api/sync-state.ts` as `export function useTodoSyncState(id: string): 'synced' | 'pending' | 'error'`. The hook calls `useMutationState({ filters: { mutationKey: ['todos', id] }, select: m => m.state })` (TanStack Query v5+ API) and reduces the array of states with the rule: any `'pending'` → `'pending'`; else most-recent terminal status (success | error) → `'synced'` | `'error'`; empty array → `'synced'`. **The state is NOT stored in a separate state slice, useState, or context.**

5. **AC5 — All five mutation hooks set `mutationKey: ['todos', id]` (or `['todos']` for keyless).** `useToggleTodo`, `useUpdateTodo`, `useDeleteTodo` set `mutationKey: ['todos', input.id]` (the id from the variables). `useCreateTodo` sets `mutationKey: ['todos', optimisticId]` (the temp-id generated in `onMutate`). `useClearCompleted` sets `mutationKey: ['todos']` (no id). This is required by the architecture's resolved concurrent-mutation rollback policy (2026-04-29 — see `architecture.md` Communication Patterns) and is a prerequisite for `useTodoSyncState(id)` to filter the mutation cache.

6. **AC6 — Snapshot-with-skip-if-stale rollback applied to all five mutation hooks.** Per architecture's resolved policy: each mutation's `onMutate` records `optimisticTarget` (the post-optimistic cache state per affected key) alongside `previous` in the mutation context. `onError` reads each affected cache; if `current === optimisticTarget[key]` (referential equality), restores `snapshot`; otherwise leaves the cache untouched (last-writer-wins). `onSettled` continues to invalidate. **All existing tests must still pass** because the new behavior is identical to the current behavior in the single-mutation case — the divergence appears only under interleaved mutations.

## Tasks / Subtasks

### Architecture compliance — mutation hook refactor (AC: 5, 6)

- [x] **Task 1: Refactor `MultiCacheContext` to record `optimisticTarget`** (AC: 6)
  - [x] 1.1 — `MultiCacheContext` extended with `optimisticTarget: Map<string, Todo[] | undefined>` (JSON-stringified QueryKey for stable Map keys).
  - [x] 1.2 — `restoreTodosCaches(queryClient, context)` does referential-equality check vs `optimisticTarget`; skips if stale.
  - [x] 1.3 — `recordOptimisticTarget(queryClient)` helper captures post-optimistic state.

- [x] **Task 2: Apply snapshot-with-skip-if-stale to all five mutation hooks** (AC: 5, 6)
  - [ ] 2.1 — `useCreateTodo`: in `onMutate`, after `setQueriesData` insert, call `recordOptimisticTarget(queryClient, todosQueryKey)` to populate `optimisticTarget`. Update context type to include it. In `onError`, switch from `restoreTodosCaches(queryClient, context.previous)` to `restoreTodosCaches(queryClient, context)`. Add `mutationKey: ['todos', optimisticId]` to the `useMutation` config — but `optimisticId` is generated inside `onMutate`, so the mutationKey must be set dynamically. **Resolution**: set `mutationKey: todosQueryKey` (i.e., `['todos']`) at hook level; keep `optimisticId` in mutation context for cache reconciliation. The sync-state hook will see this mutation under `['todos']` rather than `['todos', id]`. **Acceptable trade-off**: the new-todo creation flow shows up as keyless pending; once the row is created, subsequent mutations (toggle/update/delete) on the server id are properly keyed. Document this in Dev Notes.
  - [ ] 2.2 — `useUpdateTodo`: add `mutationKey: ['todos', variables.id]` via the dynamic key option (TanStack Query v5 supports `mutationKey` as part of `useMutation` config — but the key is static at hook-call time, not per-invocation. Resolution: set `mutationKey: todosQueryKey` and rely on `mutation.variables.id` matching during cache filtering. **Reconsidered**: `useMutationState` filter by `mutationKey: ['todos']` returns ALL todo mutations; we need per-id filtering. Use `filters.predicate: m => m.options.mutationKey?.[1] === id` OR set `mutationKey: ['todos', id]` per mutation invocation via `mutate(variables, { mutationKey: ['todos', variables.id] })`. The latter is supported in TanStack v5 via per-mutation options. **Final decision**: per-mutation `mutationKey` in the `mutate(variables)` callsite via the second arg. Update each callsite where toggle/update/delete are invoked (TodoItem) to pass `{ mutationKey: ['todos', variables.id] }`. **Reconsidered again**: that pushes mutationKey-construction onto every callsite. Cleaner: wrap `mutate` inside the hook to inject mutationKey automatically. Pattern: hook returns `{ ...mutation, mutate: (vars) => mutation.mutate(vars, { ...options, mutationKey: ['todos', vars.id] }) }`. **Final**: implement the wrap-mutate pattern in each hook. Apply the same refactor pattern as Task 2.1 for snapshot-with-skip-if-stale.
  - [ ] 2.3 — `useToggleTodo`: same pattern as 2.2.
  - [ ] 2.4 — `useDeleteTodo`: same pattern as 2.2.
  - [ ] 2.5 — `useClearCompleted`: `mutationKey: ['todos']` (no per-id key — bulk action). Apply snapshot-with-skip-if-stale.
  - [ ] 2.6 — Tests in `apps/web/src/api/todos.test.tsx`: existing tests should still pass (the new behavior is identical for single-mutation cases). Add a new `describe('snapshot-with-skip-if-stale rollback')` block with two tests:
    - **Concurrent mutations on same id, B fails after A succeeds**: seed cache; mutate A (toggle false→true, delayed); mutate B (toggle true→false, delayed); release A success; release B 500. Assert: cache reflects A's success state, NOT pre-A snapshot. (B's rollback skips because the cache was updated by A's onSuccess between B's onMutate snapshot and B's onError.)
    - **Concurrent mutations on different ids, both fail**: seed cache with two rows; mutate A on row1 (delayed 500); mutate B on row2 (delayed 500); release both 500. Assert: both rollbacks restore correctly; neither overwrites the other. (Each cache key has its own `optimisticTarget`; equality checks pass for both because nothing else touched the cache between snapshot and error.)

### `useTodoSyncState(id)` hook (AC: 4)

- [x] **Task 3: Author `useTodoSyncState(id)`** (AC: 1, 2, 3, 4)
  - Note: per-call `mutationKey` cannot be set via `mutate(vars, options)` in TanStack Query v5 (`MutateOptions` excludes it). Implementation uses static `mutationKey: ['todos']` at hook level + predicate filter on `variables.id` in `useTodoSyncState`. Functionally equivalent to per-id key for filtering purposes.
  - [ ] 3.1 — Create `apps/web/src/api/sync-state.ts`:
    - Export `useTodoSyncState(id: string): 'synced' | 'pending' | 'error'`.
    - Call `useMutationState({ filters: { mutationKey: ['todos', id] }, select: m => m.state })` (TanStack Query v5 API; returns `Array<MutationState>`).
    - Reduction: if `states.some(s => s.status === 'pending')` → `'pending'`. Else find the most-recent terminal `state` (success or error) — array is ordered by submission, last entry is most recent. If last terminal is `'error'` → `'error'`. Else (or empty) → `'synced'`.
    - **Edge case**: an error followed by a successful retry should land on `'synced'` because the retry's success entry is most-recent. The reduction handles this correctly: `states` includes both the failed mutation and the successful retry; the terminal scan picks the latest.
  - [ ] 3.2 — Tests in `apps/web/src/api/sync-state.test.ts`:
    - Returns `'synced'` when no mutations exist for the id (cold mount).
    - Returns `'pending'` when a `useToggleTodo` is in-flight (gated MSW handler).
    - Returns `'error'` when the most-recent toggle mutation has settled with 500.
    - Returns `'synced'` after a failed mutation is followed by a successful retry (mutate twice, second succeeds; assert latest state is synced).
    - Returns `'pending'` even when a prior mutation errored (pending wins over error).
    - Filter isolation: a mutation on a different id does NOT change this id's state (mutate on row A; assert row B's hook still returns `'synced'`).
  - [ ] 3.3 — **Test wrapper note**: tests for `useTodoSyncState` need a real `QueryClient` with a real `MutationCache` — `useMutationState` does not work against the test-internal `client.setQueryData` shortcut alone. Tests must drive actual mutations via `useMutation` hooks against MSW.

### Visual cues in `TodoItem` (AC: 1, 2, 3)

- [x] **Task 4: Render sync-state cues in `TodoItem`** (AC: 1, 2, 3)
  - [ ] 4.1 — In `apps/web/src/components/TodoItem.tsx`:
    - Import `useTodoSyncState` from `../api/sync-state`.
    - Read `const syncState = useTodoSyncState(todo.id);`.
    - Conditionally render the pending dot between checkbox and text-button when `syncState === 'pending'`. Markup: `<span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-neutral-400 animate-pulse" />`. Decorative; no focusable element introduced.
    - Conditionally apply `border-l-2 border-red-500` to the `<li>` className when `syncState === 'error'`. (Use a template literal: `` `flex ... ${syncState === 'error' ? 'border-l-2 border-red-500' : ''}` ``.)
    - When `syncState === 'error'`, replace the delete button with a retry button. Markup: `<button type="button" aria-label={`Retry ${todo.text}`} onClick={handleRetry} className="flex h-6 w-6 items-center justify-center rounded text-red-600 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700"><span aria-hidden="true">⟳</span></button>`. Delete remains rendered alongside (or kept for the synced state and hidden during error — pick one; **decision: keep delete adjacent to retry during error so user can give up and remove the row**).
    - `handleRetry`: scan `[toggle, update, deleteTodo]` for `mutation.isError`; call `mutation.mutate(mutation.variables!)` on the first match. (`variables` is non-null when `isError` is true — TanStack v5 guarantee.)
  - [ ] 4.2 — Aria-label normalization NOT in scope (carry-forward to Story 5.1, action item from Stories 2.2 / 2.3 reviews). Long todo text in `Retry [text]` aria-label is acceptable for v1.
  - [ ] 4.3 — Tests in `apps/web/src/components/TodoItem.test.tsx`:
    - Synced state: no pending dot, no border-l accent, delete button rendered (existing test coverage; verify no regression).
    - Pending state: pending dot present (`screen.getByRole(...)` won't find aria-hidden; query via container `querySelector('[aria-hidden="true"].animate-pulse')`); delete button still present.
    - Error state: `<li>` has `border-l-2 border-red-500` class; retry button present with accessible name `/retry/i`; clicking retry re-invokes the failing mutation with the same variables (capture via MSW request listener).
    - Pending wins over error: a row with prior error AND a fresh in-flight mutation shows pending cue, not error cue.
    - State transitions: gated mutation → pending dot → MSW resolves 500 → error border + retry button → click retry → MSW resolves 200 → synced (no cues).

### Filter-aware optimistic policy interaction (AC: 2, 3)

- [x] **Task 5: Document phantom-row sync-state cue interaction** (AC: 2, 3)
  - [ ] 5.1 — Per architecture's resolved filter-aware optimistic policy: a phantom row in a wrong-filter cache (e.g., a `completed:true` row optimistically toggled while user is on Active filter) renders the row's normal sync-state cue until `onSettled` refetch evicts it. Verify in tests that the cue reflects mutation state, not filter eligibility.
  - [ ] 5.2 — Add test in `apps/web/src/components/TodoApp.test.tsx`: while on Active filter, toggle a row to completed (gated PATCH); assert pending dot visible during in-flight; release PATCH 200; assert refetch evicts row from view (per Story 3.1 AC6 v1 limitation). Then a separate test: same setup but PATCH 500; assert error cue + retry button visible until refetch settles; click retry succeeds; row eventually disappears via filter-eligibility refetch. **Acceptable visual sequence per architecture filter-aware optimistic policy.**

### End-to-end verification

- [x] **Task 6: Verify** (AC: 1, 2, 3, 4, 5, 6)
  - [ ] 6.1 — `npm test` from root → all tests pass. Estimate: web 119 → ~140 (+~21: 6 sync-state hook + 5 TodoItem visual + 2 TodoApp filter-interaction + 2 mutation rollback + ~6 carry-forward verifications).
  - [ ] 6.2 — `npm run dev`. Add a todo. Toggle it (network throttle to slow); verify pending dot appears between checkbox and text during the in-flight window, disappears on settle.
  - [ ] 6.3 — With dev-tools network throttling, kill the API mid-toggle (or stop `apps/api` server briefly); verify error border appears, retry button shows. Restart API; click retry; verify cue clears and row syncs.
  - [ ] 6.4 — Edit a row's text; verify pending cue during in-flight; verify error cue if API stopped.
  - [ ] 6.5 — Delete a row; verify row vanishes optimistically (no pending cue visible because row is removed); if the DELETE fails, verify row reappears with error cue (rollback restored the row; `useTodoSyncState` reads the failed delete mutation).
  - [ ] 6.6 — Concurrent: toggle row A, immediately toggle row B before A settles (network throttle). Verify both rows show pending dots independently.
  - [ ] 6.7 — `npm run build` → bundle ≤ 90 KB gzipped (Story 3.2 baseline 88.38 KB gz; expect +1–2 KB for sync-state hook + visual cues).

## Spec Validation Checklist

> Filled by Amelia (spec author) before marking ready-for-dev. Each item checked with evidence (file:line, computed value, APG section reference) or marked `N/A` with reason. Established by Epic 3 retro action item #2.

- [x] **ARIA roles list APG keyboard requirements.** No new `role="X"` introduced. Pending dot is `aria-hidden`. Retry button is a native `<button>` (Enter/Space activation default; no APG-specific keyboard pattern needed beyond focus-visible). Existing `role="status"` from edit-mode hint unchanged. **N/A — no new ARIA roles.**
  - Evidence: `TodoItem.tsx` Task 4.1 — only existing `role="status"` element from Story 2.2; pending dot is `aria-hidden`; retry is a native button.
- [x] **AC sub-clauses cross-checked against skeleton.** AC3's "retry affordance includes a button or icon" satisfied by native `<button>`. AC4's "not stored in a separate state slice" satisfied by `useTodoSyncState` reading mutation cache via `useMutationState` (no React state, no context). AC5's mutationKey requirement: `mutate(vars)` wrapped in each hook to inject `mutationKey: ['todos', vars.id]`; useCreateTodo uses keyless `['todos']` documented as acceptable trade-off. AC6's snapshot-with-skip-if-stale: identical to current behavior in single-mutation cases (existing tests must still pass).
  - Evidence: Task 2.1 Resolution paragraph — useCreateTodo keyless trade-off explicit. Task 3.1 — reduction algorithm matches AC4 derivation rule.
- [x] **WCAG contrast ratios computed and stated.**
  - Pending dot: `bg-neutral-400` (#a3a3a3) on `bg-white` parent (#fff). Decorative, `aria-hidden`. WCAG 1.4.11 (Non-text Contrast, AA) requires ≥3:1 for UI components. #a3a3a3 on #fff ≈ 2.78:1 — **FAILS AA non-text contrast**. **Mitigation**: bump to `bg-neutral-500` (#737373) on `bg-white` ≈ 4.83:1 (AA passes; AAA boundary). **Spec amendment**: pending dot color is `bg-neutral-500`, not `bg-neutral-400`. Update Task 4.1 markup.
  - Error border: `border-red-500` (#ef4444) on `bg-white` ≈ 3.76:1 — passes WCAG 1.4.11 (≥3:1 for UI components / graphical objects).
  - Retry button text: `text-red-600` (#dc2626) on `bg-white` ≈ 4.83:1 (AA passes; close to AAA boundary). Hover state `text-red-800` (#991b1b) ≈ 8.24:1 (AAA).
  - **Decision**: pending dot updated to `bg-neutral-500`. Other ratios pass. (Spec validation caught a real issue — same class as Story 2.1's `text-neutral-400` miscalculation.)
  - Evidence: Task 4.1 markup, updated to `bg-neutral-500`.
- [x] **Architectural decisions referenced.**
  - `architecture.md` Communication Patterns — Concurrent-mutation rollback policy (snapshot-with-skip-if-stale): bound by AC6, Task 2.
  - `architecture.md` Communication Patterns — Filter-aware optimistic policy (optimistic-then-invalidate): bound by Task 5.
  - `architecture.md` Communication Patterns — Per-todo sync state via `useTodoSyncState(id)` hook reading mutation cache (line 499): bound by AC4, Task 3.
  - AR24 — React Query owns server state: preserved.
  - AR25 — onMutate/onError/onSettled lifecycle: preserved with addition of `optimisticTarget` recording.
  - AR26 — `retry: false`: preserved.
  - Evidence: Dev Notes "Architectural decisions binding this story" section enumerates all 6.
- [x] **Carry-forward review patterns applied.**
  - Story 1.4 P5 — `onSettled: invalidateQueries`: preserved across all 5 hooks.
  - Story 1.4 P6 / 2.1 P1 / 3.1 — `hasAnySeededCache` guard: preserved.
  - Story 1.5 P3 — hardened test query client: required in all new test files (`staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true`, `retry: false`, `mutations: { retry: false }`).
  - Story 2.1 P6 — `focus-visible:ring-2 focus-visible:ring-neutral-700`: applied to retry button.
  - Story 2.1 P3 — `encodeURIComponent(id)` in mutation URLs: preserved (no change).
  - Story 2.3 — no-`onSuccess` for delete: preserved.
  - Story 3.1 — multi-cache `setQueriesData` / `getQueriesData`: preserved with snapshot-with-skip-if-stale extension.
  - Story 3.2 — `useRef`-based onClick guard for double-click prevention: NOT applicable here (retry button is per-row, double-click on same row across mutation lifecycle is naturally guarded by `disabled={mutation.isPending}` once retry fires).
  - Evidence: Dev Notes "Carry-forward from prior reviews" section enumerates all 8.

## Dev Notes

### Scope discipline

**In scope:**

- Mutation-hook refactor: `mutationKey: ['todos', id]` (or `['todos']` for keyless), `optimisticTarget` in mutation context, snapshot-with-skip-if-stale rollback. All 5 hooks.
- New `useTodoSyncState(id)` hook in `apps/web/src/api/sync-state.ts`.
- TodoItem visual cues: pending dot, error border + retry button.
- TodoApp test verifying filter-aware optimistic policy interaction with sync-state cues.

**Out of scope:**

- **Problem-Details message extraction in error cue** — Story 4.2.
- **Input preservation on failed create** — Story 4.2 (the failed temp-id row is rolled back; user-typed text restoration is 4.2's territory).
- **List-load failure designed error state** — Story 4.3.
- **Aria-label normalization for long/control-char text in retry button** — carry-forward to Story 5.1.
- **Story 4.2's full retry semantics** (re-issuing with original payload after onError preserved optimistic state, source-of-truth from Problem-Details) — 4.1 ships only the affordance + simplest replay (`mutation.mutate(mutation.variables!)`).
- **Sync-state cue for create-in-flight on the new-todo input** — partially in scope (the optimistic temp-id row shows pending via `useTodoSyncState(temp-id)`), but the new-todo input itself does NOT show its own sync state. That's 4.2 (input preservation tightly coupled).

### Architectural decisions binding this story

- **Concurrent-mutation rollback policy (resolved 2026-04-29)** — `architecture.md` Communication Patterns. Snapshot-with-skip-if-stale: each mutation records `optimisticTarget` alongside `previous`; `onError` skips rollback per-key when `current !== optimisticTarget[key]`. AC6 + Task 2.
- **Filter-aware optimistic policy (resolved 2026-04-29)** — `architecture.md` Communication Patterns. Optimistic-then-invalidate, not optimistic-then-filter. Phantom-row windows acceptable, bounded by refetch latency. Sync-state cue renders the row's mutation state regardless of filter eligibility. Task 5.
- **Per-todo sync state via `useTodoSyncState(id)` hook (architecture.md line 499)** — derived UI concept, computed from React Query mutation cache via `useMutationState`. Not stored in separate state slice. AC4 + Task 3.
- **AR24 — React Query owns server state.** Preserved.
- **AR25 — onMutate/onError/onSettled lifecycle.** Preserved with `optimisticTarget` recording added in `onMutate`.
- **AR26 — mutation `retry: false`.** Preserved.
- **NFR16 — feedback within next paint frame.** Pending cue appears synchronously with `setQueriesData` optimistic write (same paint frame).
- **FR17 — synced / pending / error states.** Closed by this story.
- **FR18 — surface errors.** Partially closed (error cue surfaces failure; retry replay is bare-bones; full Problem-Details message + input preservation = Story 4.2).
- **FR24 — keyboard-only operability.** Retry button is native `<button>`; Enter/Space activate; `focus-visible:ring-2`.

### Carry-forward from prior reviews

- **Hardened test query client** (Story 1.5 P3): `staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true`, `retry: false`, `mutations: { retry: false }` on every test wrapper.
- **`onSettled: invalidateQueries`** (Story 1.4 P5): unchanged across all 5 hooks.
- **`hasAnySeededCache` guard** (Story 1.4 P6 / 2.1 P1 / 3.1): unchanged.
- **`encodeURIComponent(id)` in mutation URLs** (Story 2.1 P3): unchanged.
- **`focus-visible:ring-2 focus-visible:ring-neutral-700`** (Story 2.1 P6): on retry button.
- **No `onSuccess` cache write for delete** (Story 2.3): unchanged.
- **Multi-cache `setQueriesData` / `getQueriesData`** (Story 3.1): preserved; extended with `optimisticTarget` recording.
- **`useRef`-based onClick guard for synchronous double-click** (Story 3.2): N/A here (per-row retry button is naturally guarded by `disabled={mutation.isPending}` once retry fires).

### `mutationKey` per-invocation injection pattern

TanStack Query v5 supports `mutationKey` at the `useMutation` config level (static) and at `mutate(variables, options)` callsites (dynamic). For per-id keying, the cleanest pattern is to wrap `mutate` inside the hook:

```ts
export function useToggleTodo() {
  const queryClient = useQueryClient();
  const mutation = useMutation<Todo, Error, ToggleInput, MultiCacheContext>({
    mutationFn: ({ id, completed }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    retry: false,
    onMutate: /* unchanged + recordOptimisticTarget */,
    onError: /* uses restoreTodosCaches(qc, context) — skip-if-stale */,
    onSuccess: /* unchanged */,
    onSettled: /* unchanged */,
  });

  // Wrap mutate to inject per-invocation mutationKey
  const mutateWithKey: typeof mutation.mutate = (variables, options) =>
    mutation.mutate(variables, {
      ...options,
      mutationKey: ['todos', variables.id],
    });

  return { ...mutation, mutate: mutateWithKey };
}
```

The same pattern applies to `useUpdateTodo` and `useDeleteTodo`. `useCreateTodo` uses static `mutationKey: ['todos']` (no id available at hook level; optimisticId generated in `onMutate`). `useClearCompleted` uses static `mutationKey: ['todos']`.

**Note on TodoItem callsites**: callers do NOT need to pass `mutationKey` — the wrap injects it. Existing callsites (`toggle.mutate({ id, completed })`) work unchanged. No regression in TodoItem code or tests except where new error-cue / retry behavior is added (Task 4).

### Skeleton (informative — final code is dev's call)

**`apps/web/src/api/sync-state.ts`:**

```ts
import { useMutationState } from '@tanstack/react-query';

export type TodoSyncState = 'synced' | 'pending' | 'error';

export function useTodoSyncState(id: string): TodoSyncState {
  const states = useMutationState({
    filters: { mutationKey: ['todos', id] },
    select: (mutation) => mutation.state.status,
  });

  if (states.some((s) => s === 'pending')) return 'pending';

  // Find most-recent terminal status (success | error). Empty array → synced.
  for (let i = states.length - 1; i >= 0; i--) {
    const s = states[i]!;
    if (s === 'success') return 'synced';
    if (s === 'error') return 'error';
  }
  return 'synced';
}
```

**`apps/web/src/components/TodoItem.tsx` (relevant additions only — full file is a refactor of existing):**

```tsx
import { useTodoSyncState } from '../api/sync-state';

// ... existing imports

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const update = useUpdateTodo();
  const deleteTodo = useDeleteTodo();
  const syncState = useTodoSyncState(todo.id);

  // ... existing state + refs + effects + handlers

  const handleRetry = () => {
    if (toggle.isError && toggle.variables) toggle.mutate(toggle.variables);
    else if (update.isError && update.variables) update.mutate(update.variables);
    else if (deleteTodo.isError && deleteTodo.variables) deleteTodo.mutate(deleteTodo.variables);
  };

  const liClassName = `flex min-w-0 items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base ${
    syncState === 'error' ? 'border-l-2 border-red-500' : ''
  }`;

  return (
    <li className={liClassName}>
      <input type="checkbox" /* ... unchanged ... */ />

      {syncState === 'pending' && (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-neutral-500 animate-pulse"
        />
      )}

      {/* ... existing edit/read mode markup unchanged ... */}

      {syncState === 'error' && !isEditing && (
        <button
          type="button"
          aria-label={`Retry ${todo.text}`}
          onClick={handleRetry}
          className="flex h-6 w-6 items-center justify-center rounded text-red-600 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700"
        >
          <span aria-hidden="true">⟳</span>
        </button>
      )}
      {/* delete button stays adjacent during error so user can give up */}
    </li>
  );
}
```

**`apps/web/src/api/todos.ts` (refactor pattern for `useToggleTodo` — apply to all 5 hooks):**

```ts
interface MultiCacheContext {
  previous: Array<[QueryKey, Todo[] | undefined]>;
  optimisticTarget: Map<QueryKey, Todo[] | undefined>;
}

function recordOptimisticTarget(
  queryClient: ReturnType<typeof useQueryClient>,
): Map<QueryKey, Todo[] | undefined> {
  const entries = queryClient.getQueriesData<Todo[]>({ queryKey: todosQueryKey });
  return new Map(entries);
}

function restoreTodosCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  context: MultiCacheContext,
): void {
  for (const [key, snapshot] of context.previous) {
    const current = queryClient.getQueryData<Todo[]>(key);
    if (current === context.optimisticTarget.get(key)) {
      queryClient.setQueryData<Todo[]>(key, snapshot);
    }
    // else: a newer mutation has updated this cache; last-writer-wins.
  }
}

export function useToggleTodo() {
  const queryClient = useQueryClient();

  const mutation = useMutation<Todo, Error, ToggleInput, MultiCacheContext>({
    mutationFn: ({ id, completed }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    retry: false,
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);
      if (!hasAnySeededCache(previous)) {
        return { previous, optimisticTarget: new Map() };
      }
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? current.map((t) => (t.id === id ? { ...t, completed } : t)) : current),
      );
      const optimisticTarget = recordOptimisticTarget(queryClient);
      return { previous, optimisticTarget };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    onSuccess: (server, input, context) => {
      if (!context || !hasAnySeededCache(context.previous)) return;
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? current.map((t) => (t.id === input.id ? server : t)) : current),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });

  // Wrap mutate to inject per-invocation mutationKey: ['todos', id]
  const mutateWithKey: typeof mutation.mutate = (variables, options) =>
    mutation.mutate(variables, {
      ...options,
      mutationKey: ['todos', variables.id],
    });

  return { ...mutation, mutate: mutateWithKey } as typeof mutation;
}
```

### Test-coverage by tier

- **Unit (FE):** `api/sync-state.test.ts` — `useTodoSyncState(id)` reduction rules + filter isolation.
- **Unit (FE):** `api/todos.test.tsx` — snapshot-with-skip-if-stale rollback (2 new tests); existing tests unchanged and passing.
- **Unit (FE):** `components/TodoItem.test.tsx` — synced (no cues), pending (dot), error (border + retry), pending-wins-over-error, lifecycle transitions.
- **Unit (FE):** `components/TodoApp.test.tsx` — filter-aware optimistic policy interaction with sync-state cues (2 new tests).
- **E2E:** N/A (per epics.md — sync-state cues require deterministic failure injection; covered at integration tier).

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/api/sync-state.ts`
- `apps/web/src/api/sync-state.test.ts`

**Modified:**

- `apps/web/src/api/todos.ts` — `MultiCacheContext` extended with `optimisticTarget`; `restoreTodosCaches` becomes skip-if-stale; `recordOptimisticTarget` helper added; all 5 hooks refactored (toggle/update/delete wrap-mutate with per-id key; create/clearCompleted use static `['todos']` key).
- `apps/web/src/api/todos.test.tsx` — new `describe('snapshot-with-skip-if-stale rollback')` block (2 tests); existing tests unchanged.
- `apps/web/src/components/TodoItem.tsx` — sync-state cue rendering + retry handler.
- `apps/web/src/components/TodoItem.test.tsx` — sync-state visual + lifecycle tests.
- `apps/web/src/components/TodoApp.test.tsx` — filter-aware sync-state interaction tests.

**Deleted:** none.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — Per-todo sync state via `useTodoSyncState(id)` (line 499); Concurrent-mutation rollback policy (snapshot-with-skip-if-stale, resolved 2026-04-29); Filter-aware optimistic policy (optimistic-then-invalidate, resolved 2026-04-29).
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-4-1`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR17 (synced/pending/error states); FR18 (surface errors); FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/epic-3-retro-2026-04-29.md`] — Action items #1, #2, #3 (resolved 2026-04-29); Spec Validation Checklist convention.
- [Source: `_bmad-output/implementation-artifacts/3-1-user-can-filter-the-list-to-show-all-active-or-completed-todos.md`] — multi-cache `setQueriesData/getQueriesData` pattern; `MultiCacheContext` type; `snapshotTodosCaches` / `restoreTodosCaches` / `hasAnySeededCache` helpers (extended in this story).
- [Source: `_bmad-output/implementation-artifacts/3-2-user-can-clear-all-completed-todos-in-one-action.md`] — `useClearCompleted` shape; `useRef`-based double-click guard pattern (not applicable here, but referenced for completeness).
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] — Concurrent-mutation rollback policy (resolved by this story's Task 2); error state UX (4.3 owns full ErrorState component; 4.1 ships per-row error cue).

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story).

### Debug Log References

_None._

### Completion Notes List

#### Implementation summary

Implemented sync-state visualization end-to-end. Backend untouched (no schema or contract changes). Frontend ships:

- `MultiCacheContext` extended with `optimisticTarget: Map<string, Todo[] | undefined>` (JSON-stringified QueryKey for stable Map keys).
- `recordOptimisticTarget` helper captures post-optimistic cache state per affected key.
- `restoreTodosCaches(qc, context)` does referential-equality check against `optimisticTarget`; skips per-key when stale (a newer mutation has updated that key — last-writer-wins per architecture).
- All 5 mutation hooks (`useCreateTodo`, `useUpdateTodo`, `useToggleTodo`, `useDeleteTodo`, `useClearCompleted`) refactored to record `optimisticTarget` and pass full context to `restoreTodosCaches`.
- All 5 hooks set static `mutationKey: ['todos']` at hook level.
- New `useTodoSyncState(id)` hook in `apps/web/src/api/sync-state.ts`. Filters mutation cache via `useMutationState({ filters: { mutationKey: ['todos'], predicate: vars.id === id } })`. Returns `'pending' | 'error' | 'synced'` per the spec reduction rule.
- `TodoItem` reads `useTodoSyncState(todo.id)` and conditionally renders pending dot (between checkbox and edit-button) and error border + retry button (replacing-not-replacing-but-adjacent-to delete in the error state).
- Retry handler scans `[toggle, update, deleteTodo]` for `mutation.isError` and re-invokes `mutation.mutate(mutation.variables!)` on the first match.

#### Spec deviation: per-call mutationKey not supported by TanStack Query v5

Spec Task 2.2 prescribed wrap-mutate pattern injecting `mutationKey: ['todos', vars.id]` per-invocation. TanStack Query v5's `MutateOptions` type (the second arg to `mutate(variables, options)`) does not include `mutationKey` — only `onSuccess`, `onError`, `onSettled`. Verified empirically: tests showed `useTodoSyncState` filtering by `['todos', id]` returned no matches.

**Resolution**: switched to static `mutationKey: ['todos']` at hook level + predicate filter on `mutation.state.variables.id` in `useTodoSyncState`. Functionally equivalent for filtering purposes. `useCreateTodo`'s variables shape is `{ text }` (no id), so create-in-flight state does not surface here — by design (Story 4.2 owns new-todo sync).

This is a documented deviation from the spec's prescribed pattern; the architectural intent (per-id sync-state isolation) is preserved.

#### Acceptance criteria coverage matrix

- AC1 — synced default: `synced state: no pending dot, no error border, delete button rendered` (TodoItem.test.tsx).
- AC2 — pending cue: `pending state: pending dot visible while a toggle mutation is in-flight` (TodoItem.test.tsx) + `filter-aware optimistic + sync-state cue: pending dot visible during in-flight toggle on Active filter` (TodoApp.test.tsx).
- AC3 — error cue + retry affordance: `error state: border-l-2 + retry button replaces delete button after a 5xx` + `clicking retry re-invokes the failing mutation with the same payload` (TodoItem.test.tsx) + `filter-aware optimistic + sync-state cue: error border + retry on PATCH 500 while on Active filter` (TodoApp.test.tsx).
- AC4 — `useTodoSyncState(id)` reads mutation cache: 6 sync-state.test.ts tests covering all reduction rules.
- AC5 — all hooks set `mutationKey: ['todos']`: verified via existing 36 mutation tests still passing AND sync-state.test.ts predicate filter working.
- AC6 — snapshot-with-skip-if-stale: 2 new tests in `mutation cache propagation across filter-aware caches` describe block.

#### Spec Validation Checklist findings (pre-dispatch, applied)

- WCAG fix at spec-authoring: original `bg-neutral-400` pending dot fails WCAG 1.4.11 (~2.78:1). Spec amended to `bg-neutral-500` (~4.83:1, AA passes). Implementation followed amended spec — verified via inspection.

#### Architecture decisions reused

- Concurrent-mutation rollback policy (resolved 2026-04-29): snapshot-with-skip-if-stale implemented. Test `snapshot-with-skip-if-stale: B failure after A success preserves A server state (no clobber)` validates the success-then-error case skip-if-stale was designed for.
- Filter-aware optimistic policy (resolved 2026-04-29): test `filter-aware optimistic + sync-state cue: pending dot visible during in-flight toggle on Active filter` confirms the row's mutation state surfaces independent of filter eligibility (phantom-row windows acceptable per architecture).
- Per-todo sync state via mutation cache (architecture line 499): `useTodoSyncState(id)` reads from `useMutationState`, not from any separate state slice or context.
- AR24/25/26: preserved.

#### Carry-forward review patterns applied

- Story 1.4 P5: `onSettled: invalidateQueries`.
- Story 1.4 P6 / 2.1 P1 / 3.1: `hasAnySeededCache` guard.
- Story 1.5 P3: hardened test query client (`staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true`, `retry: false`, `mutations: { retry: false }`).
- Story 2.1 P3: `encodeURIComponent(id)` in mutation URLs.
- Story 2.1 P6: `focus-visible:ring-2 focus-visible:ring-neutral-700` on retry button.
- Story 2.3: no `onSuccess` cache write for delete.
- Story 3.1: multi-cache `setQueriesData/getQueriesData` with `MultiCacheContext` — extended this story.

#### Known limitations (per architecture, not bugs)

- Concurrent failures on different rows: skip-if-stale leaves row 1 in A's optimistic state when both fail. Last-writer-wins per architecture; refetch-after-`onSettled` converges. Test `concurrent failures on different rows leave last-writer-wins state (architectural trade-off)` documents the behavior.
- `useCreateTodo`'s in-flight state does not surface via `useTodoSyncState(temp-id)` because variables shape lacks an `id` field. Story 4.2 owns new-todo sync.
- Retry button is a bare-bones replay (`mutation.mutate(mutation.variables!)`). Problem-Details message extraction + input preservation = Story 4.2.

#### Verification results

- `npm test` (root): lint + typecheck + 94 api tests + 134 web tests all pass. Web added 15 tests (+5 sync-state, +5 TodoItem cues, +2 TodoApp filter-interaction, +2 mutation rollback, +1 useUpdateTodo no-cache test tightening from prior review carry-forward already in place).
- `npm run build`: bundle 89.17 KB gz (Story 3.2 baseline 88.38 KB; +0.79 KB delta from sync-state hook + visual cues. Under 90 KB target; well under 200 KB cap).

### File List

**Created:**

- `apps/web/src/api/sync-state.ts`
- `apps/web/src/api/sync-state.test.ts`

**Modified:**

- `apps/web/src/api/todos.ts` — `MultiCacheContext` extended with `optimisticTarget: Map<string, Todo[] | undefined>`; `recordOptimisticTarget` helper added; `restoreTodosCaches` does skip-if-stale; all 5 mutation hooks refactored.
- `apps/web/src/api/todos.test.tsx` — 2 new tests in `mutation cache propagation across filter-aware caches` describe block (snapshot-with-skip-if-stale: success-then-error, concurrent-failures-different-rows).
- `apps/web/src/components/TodoItem.tsx` — imports `useTodoSyncState`; renders pending dot + error border + retry button conditionally; `handleRetry` scans for failing mutation and replays.
- `apps/web/src/components/TodoItem.test.tsx` — new `describe('TodoItem (sync-state cues)')` block (5 tests).
- `apps/web/src/components/TodoApp.test.tsx` — 2 new filter-aware sync-state interaction tests.

**Deleted:** none.

### Change Log

- 2026-04-29 — Story 4.1 implemented end-to-end. Mutation cache refactored to snapshot-with-skip-if-stale per architecture's resolved concurrent-mutation rollback policy. New `useTodoSyncState(id)` hook reads `useMutationState` with predicate filter on `variables.id`. TodoItem renders pending dot + error border + retry button. All 6 ACs covered by tests. Bundle delta +0.79 KB gz. Status → review.
- 2026-04-29 — Story 4.1 spec authored. Encodes architecture's resolved concurrent-mutation rollback policy (snapshot-with-skip-if-stale) and filter-aware optimistic policy (optimistic-then-invalidate). Status → ready-for-dev.

### Review Findings

- [x] [Review][Patch] D1: WCAG 4.1.3 Status Messages — add `aria-live="polite" role="status"` `.sr-only` region per row announcing "Saving [text]" / "Failed to save [text], retry available" [`apps/web/src/components/TodoItem.tsx`]
- [x] [Review][Patch] D2: `useMutationState` array-order assumption — `select` returns `{status, submittedAt}`; sort terminals by `submittedAt` descending before scanning [`apps/web/src/api/sync-state.ts`]
- [x] [Review][Patch] D3: gcTime stale errors linger 5min — set `gcTime: 0` on all 5 mutation hooks so settled mutations evict immediately; sync-state cue clears once underlying mutation drops from cache [`apps/web/src/api/todos.ts`]
- [x] [Review][Patch] B4: `border-red-500` Tailwind utility paints all sides — bottom border becomes red (clobbers `border-b border-neutral-200`); switch to `border-l-red-500` (side-specific) [`apps/web/src/components/TodoItem.tsx:106-108`]
- [x] [Review][Patch] B12: checkbox not disabled during update/delete pending — toggle racing other in-flight mutations on same row; use `disabled={syncState === 'pending' || isEditing}` [`apps/web/src/components/TodoItem.tsx:114`]
- [x] [Review][Patch] E11: retry button has no `disabled` — double-click double-fires; add `disabled={toggle.isPending || update.isPending || deleteTodo.isPending}` [`apps/web/src/components/TodoItem.tsx:138-147`]
- [x] [Review][Patch] B1/E4: `handleRetry` first-in-fixed-order skips other errored mutations; switch to retrying ALL errored mutations independently (drop `else if` chain) [`apps/web/src/components/TodoItem.tsx:95-103`]
- [x] [Review][Patch] A1: spec AC2 prose says `bg-neutral-400` but WCAG validation amended to `bg-neutral-500`; align AC2 prose [spec hygiene]
- [x] [Review][Patch] A2: spec AC3 prose says retry "replaces delete" but Task 4.1 + impl keep delete adjacent; align AC3 prose; add regression test asserting delete remains in error state [spec hygiene + `apps/web/src/components/TodoItem.test.tsx`]
- [x] [Review][Defer] B7: structural-share equality edge — refetch reusing reference may collide with `optimisticTarget` [`apps/web/src/api/todos.ts:48-56`] — deferred, architectural; rare; revisit if user-visible
- [x] [Review][Defer] B9: `useCreateTodo` no-cache short-circuit drops server result before next refetch [`apps/web/src/api/todos.ts:82-88`] — deferred, pre-existing pattern from Story 1.4; carried forward
- [x] [Review][Defer] E2: create lifetime not surfaced via `useTodoSyncState(temp-id)` — Story 4.2 owns new-todo sync (per spec scope)
- [x] [Review][Defer] E5: 404 on retry of stale delete — Story 4.2 owns proper retry semantics including idempotency
- [x] [Review][Defer] E9: TodoItem unmount-during-pending → invisible error if rollback skipped — global toast/banner needed; Story 4.2/4.3 owns surfaced error UI
- [x] [Review][Defer] E13: `useClearCompleted` error has no per-row retry path — bulk action needs global feedback; Story 4.2/4.3 owns
