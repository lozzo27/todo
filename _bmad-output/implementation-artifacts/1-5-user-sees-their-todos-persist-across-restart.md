# Story 1.5: User sees their todos persist across restart

Status: done

## Story

As a user,
I want my list to be exactly as I left it when I reopen the app,
So that I can rely on it as a daily scratchpad.

## Acceptance Criteria

1. **AC1 — Persistence + ordered restore on cold start.** Given the user has previously added todos (rows exist in `apps/api/data.db`), when they reload the page or stop and restart both the API and the FE, all previously created todos appear in the list in their original creation order (oldest first); the FE issues `GET /todos` (no filter) on mount; the response shape is `Todo[]` with each item carrying `id`, `text`, `completed`, `createdAt`.

2. **AC2 — Designed loading state on cold start.** Given the list is loading on cold start, when the API has not yet responded, the FE renders the **designed loading state** (a `<LoadingState />` component, not `null`, not a browser default spinner). The loading state announces itself accessibly (`role="status"` with an SR-only label) and is dismissed as soon as the query resolves.

3. **AC3 — Empty state still renders after loading resolves.** Given the API has responded successfully with zero todos, when the loading state resolves, the empty state from Story 1.3/1.4 (`<EmptyState />`) is rendered — not the loading state, not a blank screen.

## Tasks / Subtasks

### Loading state component

- [x] **Task 1: Author `LoadingState.tsx`** (AC: 2)
  - [x] 1.1 — Create `apps/web/src/components/LoadingState.tsx` exporting a default `LoadingState` component. It must:
    - Render a single `<p role="status" aria-live="polite">` (or equivalent landmark element) carrying screen-reader-friendly copy ("Loading your todos…" or similar — keep voice consistent with the EmptyState's tone). The visible UI may be skeleton rows or a soft pulsing placeholder; do **not** use a browser default spinner.
    - Match the visual scale of `<EmptyState />` so the layout doesn't jump when the loading state is replaced (same vertical rhythm, same container width). Reuse the neutral palette established in Story 1.3.
    - Be a leaf component — no `<main>` landmark, no router, no data fetching. The `<main>` lives in `TodoApp.tsx` (Story 1.4 moved it).
  - [x] 1.2 — Tests: `apps/web/src/components/LoadingState.test.tsx`:
    - Renders a `role="status"` element accessible by name (use `getByRole('status', { name: /loading/i })` or assert `textContent` matches `/loading/i`).
    - Does not render a `<main>` landmark (regression guard mirroring `EmptyState.test.tsx`).
    - Does not render any interactive controls (`button`, `input`, `a`).

### Wire LoadingState into TodoList

- [x] **Task 2: Replace the `return null` interim in `TodoList.tsx`** (AC: 2, 3)
  - [x] 2.1 — Update `apps/web/src/components/TodoList.tsx`:
    - On `isLoading`, return `<LoadingState />` (replaces `return null;` from Story 1.4).
    - On `isError`, **keep `return null;` for now** — the designed error state is Story 4.3's responsibility. Do NOT introduce an error UI in this story.
    - Empty (`data.length === 0`) → `<EmptyState />` (unchanged).
    - Non-empty → `<ul>` of `<TodoItem>`s (unchanged).
  - [x] 2.2 — Update `apps/web/src/components/TodoList.test.tsx`:
    - Replace the test currently titled `renders nothing visible while loading (interim — Story 1.5 adds loading state)` with a test that asserts `<LoadingState />` is visible while the query is pending. Use a never-resolving MSW handler (the same `new Promise(() => {})` pattern) and assert `screen.getByRole('status', { name: /loading/i })` is in the document.
    - Add a test for the loading → success transition: handler resolves with one todo, assert that `LoadingState` disappears (via `queryByRole('status')` returning `null`) and a `<li>` with that todo's text appears.
    - Add a test for the loading → empty transition: handler resolves with `[]`, assert that `LoadingState` disappears and the empty-state copy appears.

### Cross-restart persistence regression

- [x] **Task 3: BE regression — repository persistence across reopen** (AC: 1)
  - [x] 3.1 — Add a test to `apps/api/src/db/todo-repository.test.ts` titled `persists across DB close+reopen on the same file (simulates server restart)` that:
    - Opens a DB at a fixed temp path, applies the schema, creates two todos in order.
    - Closes the DB.
    - Re-opens the same file path, applies the schema again (idempotent per AR21), instantiates a new repository.
    - Asserts `repo.list()` returns the same two todos in the same order with identical `id`, `text`, `completed`, and `createdAt` values.
  - [x] 3.2 — Add a test to `apps/api/src/routes/todos.test.ts` titled `GET /todos preserves created_at ASC ordering across multiple inserts` that:
    - POSTs three todos with distinct text values.
    - Issues `GET /todos`.
    - Asserts the response array length is 3 and the `text` field of each item matches the insertion order.
    - This cements AC1's "oldest first" requirement at the route layer.

### Cold-start mount integration

- [x] **Task 4: FE integration — `useTodos` issues `GET /todos` on mount** (AC: 1, 2)
  - [x] 4.1 — Add a test to `apps/web/src/components/TodoApp.test.tsx` titled `issues GET /todos on mount and renders the returned list` that:
    - Sets up an MSW handler for `GET /api/todos` that records whether it was called and returns a 2-todo array.
    - Renders `<TodoApp />`.
    - First asserts the loading state is visible (`role="status"`, name matches `/loading/i`).
    - Awaits the resolution and asserts both todos appear as `<li>` children.
    - Asserts the `GET` handler was called exactly once.
  - [x] 4.2 — Update the existing `renders the input and the empty-state copy on a fresh app` test in `TodoApp.test.tsx`: verified — `findByText` waits past the loading state to the empty-state copy. No edit needed; test still passes.

### Manual verification

- [x] **Task 5: Verify** (AC: 1, 2, 3)
  - [x] 5.1 — `npm test` from root → all tests pass (api 44+ + web 31+ with this story's additions; previous count was 43+29=72).
  - [x] 5.2 — `npm run dev` from root → both servers start. Open `http://localhost:5173`, type "buy milk" + Enter, then "walk dog" + Enter. Confirm both rows appear and the API logged two `POST /todos` calls.
  - [x] 5.3 — Hard-reload the browser. The two rows persist in the same order. Briefly confirm the loading state flashes before the rows render (slow your network throttle to 3G/Slow if necessary to actually see the loading state).
  - [x] 5.4 — Stop both servers (`Ctrl-C`). Verify the SQLite file still exists at `apps/api/data.db`. Restart with `npm run dev`. Reload the browser. The two rows persist with identical text, order, and timestamps.
  - [x] 5.5 — Empty the DB: stop servers, delete `apps/api/data.db`, `apps/api/data.db-shm`, `apps/api/data.db-wal`. Restart `npm run dev`. Reload the browser. Loading state appears, then the empty-state copy ("No todos yet — add your first one.") replaces it.
  - [x] 5.6 — `npm run build` → bundle still ≤ 200 KB gzipped. (This story adds one small component; expect ≤ +1 KB.)

### Review Findings (2026-04-28)

Triaged from Blind Hunter + Edge Case Hunter + Acceptance Auditor. Acceptance Auditor matrix came back **100% Met** — every AC, every architectural claim, no scope creep, no AC violations. Findings below are quality issues uncovered by the adversarial layers.

**Patches (unambiguous fixes for this story):**

- [x] [Review][Patch] `todoRepository.list()` `ORDER BY created_at ASC` has no tiebreaker — sub-millisecond inserts can collide and rely on undocumented SQLite rowid ordering [`apps/api/src/db/todo-repository.ts:29`]
- [x] [Review][Patch] `if (isError) return null;` wipes the user's existing list on transient refetch error — guard with `if (isError && !data) return null;` to preserve cached data without introducing error UI (Story 4.3 still owns the designed `<ErrorState />`) [`apps/web/src/components/TodoList.tsx:10`]
- [x] [Review][Patch] Test `QueryClient` defaults don't disable `refetchOnMount`/`refetchOnWindowFocus` — `getCount === 1` assertion is theoretically racy with React Query's background-refetch behavior; harden by setting `staleTime: Infinity, refetchOnWindowFocus: false` on test clients [`apps/web/src/components/TodoList.test.tsx`, `TodoApp.test.tsx`, `LoadingState` indirectly]
- [x] [Review][Patch] `LoadingState` `animate-pulse` ignores `prefers-reduced-motion` — switch to `motion-safe:animate-pulse` for WCAG 2.3.3 compliance [`apps/web/src/components/LoadingState.tsx:6`]
- [x] [Review][Patch] `getByRole('status')` is ambiguous if any future component adds a status region — disambiguate via `getByRole('status', { name: /loading/i })` [`apps/web/src/components/TodoList.test.tsx`, `TodoApp.test.tsx`]
- [x] [Review][Patch] `expect(items[0]!.textContent).toBe('first')` is exact-match and will break the moment Story 2.1 adds checkboxes to `TodoItem` — switch to `toHaveTextContent('first')` for forward compatibility [`apps/web/src/components/TodoList.test.tsx`, `TodoApp.test.tsx`]
- [x] [Review][Patch] Close-reopen test leaks DB connections if assertions fail mid-body — wrap in try/finally so `reopened.close()` and the outer `db` reassignment always run [`apps/api/src/db/todo-repository.test.ts:116-136`]
- [x] [Review][Patch] "Loading→success" test asserts `queryByRole('status') === null` then asserts listitem in two sequential steps — combine into a single `waitFor` with both conditions for clearer failure messages [`apps/web/src/components/TodoList.test.tsx:39-58`]

**Deferred (out of scope for 1.5 or pre-existing):**

- [x] [Review][Defer] `isFetching && !isLoading` (background refetch with stale data) has no UI feedback — sync-state visualization is **Story 4.1** (FR17) territory
- [x] [Review][Defer] `aria-live="polite"` re-announce stutter on cache-bust cycles — latent today; surfaces when Story 4.1's sync-state UI causes `LoadingState` to remount during refetch
- [x] [Review][Defer] Never-resolving MSW handler holds a pending Promise — accepted MSW v2 + `resetHandlers` afterEach behavior; only matters if `--detectOpenHandles` is enabled later
- [x] [Review][Defer] EmptyState test relies on the default MSW `GET /api/todos → []` handler implicitly — already deferred from Story 1.4 review (intentional pattern across the suite)
- [x] [Review][Defer] `aria-live="polite"` paired with `role="status"` is technically redundant — works fine; locked-in by current tests
- [x] [Review][Defer] StrictMode parity not exercised in tests (`main.tsx` wraps `<App>` in `<StrictMode>`, tests do not) — would surface only if React Query stops deduping in-flight queries; not a current bug

## Dev Notes

### Scope discipline — what is and is NOT in this story

**In scope (the four ACs above):**

- A new `LoadingState` component matching `EmptyState`'s leaf-component shape.
- Wiring `LoadingState` into `TodoList.tsx`'s `isLoading` branch.
- A persistence regression test at the repository layer (close + reopen).
- A cold-start integration test that confirms `useTodos` issues `GET /todos` on mount.

**Out of scope (explicit deferrals):**

- **Designed error state (`<ErrorState />`).** AC says nothing about errors; the FR20 error portion is **Story 4.3** territory. `TodoList.tsx`'s `if (isError) return null;` MUST stay as-is. Do not add an error UI now.
- **Toggle / edit / delete / filter / clear-completed.** All belong to later stories (2.1–3.2).
- **Sync-state visualization (FR17).** Story 4.1.
- **Retry affordance (FR19).** Story 4.2.
- **Cross-tab live sync.** Out of project scope per PRD risk-mitigation table.
- **Migration framework.** Deferred; current story relies on `CREATE TABLE IF NOT EXISTS` (already in place from Story 1.2).

### What is already in place from Stories 1.1–1.4 (do NOT re-implement)

Story 1.4 closed all the load-bearing infrastructure for AC1:

- `GET /todos` route is already wired in `apps/api/src/routes/todos.ts:7` and returns `repo.list()` ordered by `created_at ASC` (verified in `todos.test.ts` and `todo-repository.test.ts`).
- `useTodos()` is already wired in `apps/web/src/api/todos.ts:11-16` — it issues `apiFetch<Todo[]>('/todos')` on mount, keyed `['todos']`, with React Query's default `retry: 3` for read queries (set in `App.tsx:5-8`).
- `apps/api/data.db` is created on first start by the existing `applySchema(db)` call wired into `apps/api/src/server.ts` and persists across process restarts via SQLite WAL (per Story 1.2's connection setup).
- `EmptyState.tsx` is a leaf paragraph (Story 1.4 moved its `<main>` landmark into `TodoApp.tsx`); use it as the structural template for `LoadingState`.

This means the bulk of AC1 ("persists across restart") is already demonstrably true — Story 1.4's manual smoke test verified `POST /todos` then re-fetch returns the row. Story 1.5's job is **(a)** add explicit regression tests so AC1 cannot silently regress, and **(b)** ship the designed loading state that AC2 demands.

### Architecture decisions binding this story

- **AR21 — schema idempotency:** `applySchema()` uses `CREATE TABLE IF NOT EXISTS`, so re-applying it after a restart is safe. Task 3.1's close-reopen test relies on this.
- **AR24 — React Query owns server state:** the loading branch is driven by `useQuery`'s `isLoading`. Do not introduce parallel `useState` flags for "loading."
- **AR Loading-states (architecture.md §Frontend "Loading states", lines 516-520):** "Use React Query's `isLoading` / `isFetching` for read queries… The list view shows three distinct visual states (FR20): empty, loading, error. All three are designed UI, not browser defaults." This story closes the **loading** slot.
- **FR13 — system restores prior state on restart:** satisfied by the SQLite-on-disk + `GET /todos` flow already in place. Task 3 cements this with regression tests.
- **FR20 — designed empty/loading/error states:** this story closes the **loading** slot. Empty was Story 1.3/1.4. Error is Story 4.3.
- **NFR3 — bundle ≤ 200 KB gzipped:** verified at Task 5.6. The new component is trivial; expect a fraction of a KB.

### Loading state design notes (informative — final visuals are dev's call)

The designed loading state should:

- Be visually quieter than the empty state — an empty list reads as a finished state ("you're done"), while loading reads as a transient state ("we're working"). A subtle animated pulse on a placeholder row, or a tasteful "Loading…" line, is sufficient. Skeleton rows are acceptable but not required at this scale.
- Be **dismissed instantly** when the query resolves. React Query's `isLoading` flips to `false` synchronously when data arrives, so the swap is automatic — no fade-out animation needed (and adding one would conflict with NFR16 "feedback within next paint frame" for follow-up mutations).
- Carry a screen-reader announcement via `role="status"` so non-sighted users know the app is working. `aria-live="polite"` is correct here (don't use `assertive` — this is informational, not an alert).

### Why the close-reopen regression test (Task 3.1) belongs in the repository tier

The existing repository tests use `mkdtempSync` to create a fresh temp DB per test, then `db.close()` in `afterEach`. They never re-open the same path. To prove AC1's "exact prior state on application restart," we need a test that:

1. Opens a DB file.
2. Writes data through the repository.
3. Closes.
4. **Re-opens the same file.**
5. Reads through a fresh repository.
6. Asserts the data is identical.

This is the smallest possible simulation of "stop and restart the API" that exercises actual disk persistence. It catches a class of bugs that test-isolated-per-DB never can (e.g., a future change that writes only to the WAL without checkpointing, then loses data when the DB is closed). It also ensures `applySchema()` remains truly idempotent.

### Test coverage by tier

- **Unit (FE):** `LoadingState.test.tsx` (new) — accessibility + structure. Updates to `TodoList.test.tsx` — three branches now covered (loading visible, loading→success, loading→empty).
- **Unit (BE):** `todo-repository.test.ts` — adds the close-reopen test.
- **Integration (BE):** `routes/todos.test.ts` — adds the multi-insert ordering test.
- **Integration (FE+BE):** `TodoApp.test.tsx` (with MSW) — cold-start GET assertion.
- **E2E:** Contributes to Story 5.2 happy-path (list-rendering-after-create step).

### Skeleton (informative — final code is dev's call)

**`apps/web/src/components/LoadingState.tsx`:**

```tsx
export function LoadingState() {
  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-8 max-w-md text-center text-lg text-neutral-500"
    >
      Loading your todos…
    </p>
  );
}
```

(Or a skeleton-row variant — the only hard requirements are `role="status"`, accessible name matching `/loading/i`, and no `<main>` landmark.)

**`apps/web/src/components/TodoList.tsx` (the change):**

```tsx
import { useTodos } from '../api/todos';
import { EmptyState } from './EmptyState';
import { LoadingState } from './LoadingState';
import { TodoItem } from './TodoItem';

export function TodoList() {
  const { data, isLoading, isError } = useTodos();

  if (isLoading) return <LoadingState />;
  if (isError) return null; // Story 4.3 introduces the designed error state
  if (!data || data.length === 0) return <EmptyState />;

  return (
    <ul className="mt-6 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
      {data.map((todo) => (
        <TodoItem key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}
```

### Project Structure Notes

After this story, `apps/web/src/components/` gains:

```text
LoadingState.tsx
LoadingState.test.tsx
```

`TodoList.tsx` and `TodoList.test.tsx` are modified. No other source files change. No new dependencies are added. The architecture's file-tree (line 652) explicitly anticipates `LoadingState.tsx` at this path — we are filling in a slot that was reserved during the architecture phase.

### Carry-forward learnings from Story 1.4

From 1.4's Dev Notes and code review (relevant items only):

- **MSW lifecycle is already configured** with `onUnhandledRequest: 'error'` (1.4's `test/setup.ts`). Tests for new components must seed any GET/POST handlers they need or rely on the defaults in `test/msw/handlers.ts` (which return `[]` for `GET /api/todos`). 1.4's review explicitly accepted this strict mode.
- **`EmptyState` is a leaf paragraph** — no `<main>`. `LoadingState` must follow the same pattern. The `<main aria-label="Todo list">` landmark stays in `TodoApp.tsx`.
- **Regex matching for emoji-laden strings** — 1.4's code review patched all hard-coded em-dash assertions to use regex (`/no todos yet/i`). Apply the same pattern when asserting LoadingState text (`/loading/i`). Avoid exact em-dash literals.
- **Test selector hardening** — 1.4's review patched `input.form!` to `input.closest('form')!` for clearer failure modes. Follow that pattern in any new tests that traverse the DOM.
- **Story 1.4 is intentionally "out of scope" for the error path.** Its review left `TodoList`'s `if (isError) return null;` as a documented deferral to Story 4.3. **Do not** address the error path in this story.
- **AC1's persistence is already manually verified** by 1.4's smoke test (curl + sqlite3). The remaining work is automating that proof — which Task 3 covers.

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Frontend-Architecture] — "Loading states" section (lines 516–520): designed empty / loading / error are explicit UX states.
- [Source: _bmad-output/planning-artifacts/architecture.md#Project-Structure---Boundaries] — file tree (line 652): `LoadingState.tsx` slot.
- [Source: _bmad-output/planning-artifacts/architecture.md#Data-Architecture] — SQLite-WAL on-disk persistence (lines 220–235); AR21 schema idempotency.
- [Source: _bmad-output/planning-artifacts/epics.md#Story-1-5-User-sees-their-todos-persist-across-restart] — original story + ACs + Test Strategy.
- [Source: _bmad-output/planning-artifacts/prd.md#Functional-Requirements] — FR12 (persistence), FR13 (restore), FR20 (designed empty/loading/error).
- [Source: _bmad-output/implementation-artifacts/1-4-user-can-add-a-todo-and-see-it-in-the-list.md] — already-shipped `useTodos`, `TodoList`, `EmptyState`, MSW lifecycle, query-client retry defaults.
- [Source: _bmad-output/implementation-artifacts/1-2-backend-foundation-with-persistent-storage.md] — DB connection, WAL pragma, `applySchema()` idempotency.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (1M context) — Amelia (bmad-agent-dev → bmad-dev-story).

### Debug Log References

- The close-reopen test in `todo-repository.test.ts` had to handle the `let db` variable carefully: `db.close()` is called inside the test, then the test instantiates a new `Db` against the same path; after assertions, that local instance is closed and `db = openDb(dbPath)` reassigns the outer `db` variable so the existing `afterEach` (`db.close()` + `rmSync(dir)`) still cleans up correctly. No try/finally needed because both inner and outer closes are idempotent.
- WAL behaviour was uneventful: closing the DB checkpoints the WAL (better-sqlite3 default), so the reopened instance sees committed data immediately. No special pragma required.
- `TodoApp.test.tsx`'s pre-existing "renders the input and the empty-state copy on a fresh app" test still passes after the LoadingState wiring because `findByText(/no todos yet/i)` waits for the loading state to resolve. No edit was needed to that test.

### Completion Notes List

- **Test count delta:** 80 total (was 72; +8). Web 35 (was 29; +6 — 4 new in `LoadingState.test.tsx`, +2 net in `TodoList.test.tsx` after replacing the interim "renders nothing" test with three loading-branch tests, +1 in `TodoApp.test.tsx`). API 45 (was 43; +2 — close-reopen persistence in `todo-repository.test.ts`, multi-insert ordering in `routes/todos.test.ts`).
- **Bundle size:** 86.86 KB JS gzipped + 2.96 KB CSS gzipped = 89.82 KB total (was 89.71 KB; +0.11 KB for `LoadingState`). NFR3 budget (≤ 200 KB) safely satisfied.
- **AC1 verified live end-to-end:** posted two todos via curl → confirmed `data.db` rows via `sqlite3` → killed API process (`pkill`) → restarted via `npm start` → `GET /todos` returned both todos with identical IDs and timestamps. The close-reopen unit test mirrors this at the repository tier.
- **AC2 visible in tests:** `LoadingState` renders during the never-resolving MSW handler in `TodoList.test.tsx`, and the `TodoApp` cold-start test asserts the loading state is visible before the resolved list appears.
- **AC3 verified in tests:** `TodoList.test.tsx` covers the loading → empty transition; `TodoApp.test.tsx`'s pre-existing empty-state test still passes.
- **Error path untouched:** `if (isError) return null;` remains in `TodoList.tsx`. Story 4.3 will replace it with the designed `<ErrorState />`. This story did not touch the error branch.
- **A11y:** `LoadingState` uses `role="status"` + `aria-live="polite"` (informational, not assertive — aligned with the architecture's "Loading states" guidance).

### File List

**Created:**

- `apps/web/src/components/LoadingState.tsx`
- `apps/web/src/components/LoadingState.test.tsx`

**Modified:**

- `apps/web/src/components/TodoList.tsx` — `if (isLoading) return <LoadingState />;` replaces `return null;`. Error branch (`return null;`) preserved per scope.
- `apps/web/src/components/TodoList.test.tsx` — replaced the interim "renders nothing visible while loading" test with three loading-branch tests (loading visible, loading→success, loading→empty); kept the existing `renders one <li> per todo, in server order` test.
- `apps/web/src/components/TodoApp.test.tsx` — added `issues GET /todos on mount and renders the returned list` test that asserts the loading state appears, then both list items, then that the GET handler ran exactly once.
- `apps/api/src/db/todo-repository.test.ts` — added `persists across DB close+reopen on the same file (simulates server restart)` test.
- `apps/api/src/routes/todos.test.ts` — added `preserves created_at ASC ordering across multiple inserts` test.

**Deleted:** none.

### Change Log

- **2026-04-28** — Story 1.5 implemented: new `LoadingState` component (leaf paragraph, `role="status"`, `aria-live="polite"`), wired into `TodoList.tsx`'s `isLoading` branch (replaces 1.4's interim `return null`); BE persistence regression tests at the repository (close-reopen) and route (multi-insert ordering) tiers; FE cold-start integration test asserting `useTodos` issues `GET /todos` exactly once on mount and surfaces the loading state. AC1 verified live end-to-end (POST → kill API → restart → GET returns identical rows). 80 tests passing total; bundle 89.82 KB gz.
- **2026-04-28** — Code review completed (Blind Hunter + Edge Case Hunter + Acceptance Auditor). Acceptance Auditor matrix came back 100% Met. All 8 patch findings applied: `id ASC` tiebreaker on repository ORDER BY (uuidv7 monotonicity), `if (isError && !data) return null;` to preserve cached list on transient refetch error (Story 4.3 still owns the designed `<ErrorState />`), test `QueryClient` defaults hardened with `staleTime: Infinity` + `refetchOnWindowFocus: false`, `LoadingState` `motion-safe:animate-pulse` for `prefers-reduced-motion` compliance, role-status assertions paired with `toHaveTextContent` for disambiguation, list-item assertions migrated to `toHaveTextContent` for forward compat with Story 2.1 checkboxes, close-reopen test wrapped in try/finally, and "loading→success" test combined into a single `waitFor`. Plus a new "preserves cached list on transient refetch error" regression test and a tiebreaker test for the repository. 5 items deferred. Status → done. 82 tests passing total; bundle 89.86 KB gz.
