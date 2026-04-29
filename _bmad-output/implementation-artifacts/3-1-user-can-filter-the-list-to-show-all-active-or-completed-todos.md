# Story 3.1: User can filter the list to show all, active, or completed todos

Status: done

## Story

As a user,
I want to switch between "all", "active", and "completed" views with one click,
So that I can focus on what's relevant without my list becoming unmanageable.

## Acceptance Criteria

1. **AC1 — `<FilterBar />` renders three buttons; clicking each switches the visible list.** Given a list with both active and completed todos, when the user clicks the "Active" button, only active todos are visible; when the user clicks "Completed", only completed todos are visible; when the user clicks "All", all todos are visible. The visible list updates within the next paint frame (NFR16) — `useTodos(filter)` re-runs with the new filter and React Query has the cache hot from previous fetches OR optimistic state from in-flight mutations.

2. **AC2 — API receives `GET /todos?filter=<value>` for active/completed; filter omitted for "all".** Given the user selects a filter, when `useTodos(filter)` issues its query, the URL is `/api/todos?filter=active` (or `?filter=completed`); for "all", the URL is `/api/todos` with no query param (the server defaults to all). Server returns only the rows matching the filter.

3. **AC3 — Selected filter button is visually and accessibly distinguishable.** Given a filter is selected, when rendered, the selected button (a) has `aria-pressed="true"`, (b) has a visually distinguishable style (background fill or text-weight change), (c) the selected style meets WCAG AA contrast (4.5:1 normal text, 3:1 UI components). Non-selected buttons have `aria-pressed="false"`.

4. **AC4 — Cold load defaults to "all"; reload of any filter resets to "all".** Given the user is viewing the "Active" filter, when the user reloads the page, the filter resets to "all" (filter state is in-memory only, NOT persisted in URL/localStorage/cookies, per FR10 literal reading and the Epic 2 retro decision). Verified by component tests that mount fresh and assert default state.

5. **AC5 — Server validates `?filter=` and rejects invalid values with 400 + Problem-Details.** Given a `GET /todos?filter=foo` request, when the server validates the query param, it responds 400 with `{ title, errors: [{ path: 'filter', message }] }`. Valid values are exactly `'all' | 'active' | 'completed'`.

6. **AC6 — Mutations stay optimistic on filtered views (NFR16).** Given the user is viewing the "Active" filter, when the user toggles a todo's completed state (or creates/edits/deletes via Story 1.4/2.1/2.2/2.3 paths), the optimistic UI updates the visible list within the next paint frame. The mutation hooks (`useCreateTodo`, `useToggleTodo`, `useUpdateTodo`, `useDeleteTodo`) use `setQueriesData({ queryKey: ['todos'] }, updater)` so the optimistic write reaches every filter-keyed cache simultaneously. **Note**: a row whose toggle changes its filter eligibility (e.g., active → completed while on "Active" filter) will visibly update its state immediately, but won't disappear from the active view until the post-`onSettled` refetch lands. That delayed-disappearance is acceptable for v1 (architecture line 487 specifies optimistic-then-invalidate, not optimistic-then-filter).

## Tasks / Subtasks

### Shared types and schemas

- [x] **Task 1: Add `FilterValue` type and `FilterValueSchema` to `@todo/shared`** (AC: 1, 2, 5)
  - [x] 1.1 — Add to `packages/shared/src/types.ts`: `export type FilterValue = 'all' | 'active' | 'completed';`. Architecture line 681 anticipates `FilterValue` in this file.
  - [x] 1.2 — Add to `packages/shared/src/schemas.ts`: `export const FilterValueSchema = z.enum(['all', 'active', 'completed']);` plus `export type FilterValueInput = z.infer<typeof FilterValueSchema>;`.
  - [x] 1.3 — `index.ts` already re-exports both files (`export * from './types.js';` + `export * from './schemas.js';`). Verify no extra changes needed.

### Backend: filter-aware GET /todos

- [x] **Task 2: Extend `repo.list()` to accept an optional filter** (AC: 1, 2, 5)
  - [x] 2.1 — Update `apps/api/src/db/todo-repository.ts`: change `list(): Todo[]` to `list(filter?: FilterValue): Todo[]`. The `TodoRepository` interface signature changes accordingly.
  - [x] 2.2 — Add three prepared statements:
    - `listAllStmt = SELECT id, text, completed, created_at FROM todos ORDER BY created_at ASC, id ASC` (the existing one).
    - `listActiveStmt = SELECT id, text, completed, created_at FROM todos WHERE completed = 0 ORDER BY created_at ASC, id ASC`.
    - `listCompletedStmt = SELECT id, text, completed, created_at FROM todos WHERE completed = 1 ORDER BY created_at ASC, id ASC`.
  - [x] 2.3 — `list(filter)` body: `'active' → listActiveStmt`, `'completed' → listCompletedStmt`, anything else (including `undefined` and `'all'`) → `listAllStmt`. Map rows through `toApi` as today.
  - [x] 2.4 — Tests in `apps/api/src/db/todo-repository.test.ts`:
    - `list('active')` returns only `completed: false` rows; ordering preserved.
    - `list('completed')` returns only `completed: true` rows; ordering preserved.
    - `list('all')` returns all rows (same as `list()` — verify equivalence).
    - `list()` with no arg returns all rows (default behavior preserved).
    - Filter does NOT change the API shape — every returned row still has `id`, `text`, `completed`, `createdAt`.

- [x] **Task 3: Add `?filter=` query param to `GET /todos` route** (AC: 2, 5)
  - [x] 3.1 — In `apps/api/src/routes/todos.ts`, change the `GET /todos` handler to type its query: `app.get<{ Querystring: { filter?: string } }>('/todos', ...)`.
  - [x] 3.2 — Validate `request.query.filter` (if present) via `FilterValueSchema.parse(request.query.filter)`. If absent → pass `undefined` to `repo.list()` (defaults to all). If present and valid → pass to `repo.list()`. If present and invalid → ZodError → 400 via the centralized error handler (Story 1.2's `error-handler.ts`).
  - [x] 3.3 — **Important:** the schema validation should produce `errors[0].path === 'filter'`. If the centralized handler joins the path with `.`, an empty path from a top-level enum check might produce `''`. Confirm by running the live curl test in Task 7. If the path is empty, wrap the parse: `FilterValueSchema.parse(request.query.filter, { path: ['filter'] })` — actually zod doesn't take a path option that way. Alternative: build a small wrapper schema `z.object({ filter: FilterValueSchema.optional() }).parse(request.query)` so the path becomes `['filter']` automatically.
  - [x] 3.4 — Tests in `apps/api/src/routes/todos.test.ts`:
    - `GET /todos?filter=active` returns only rows with `completed: false`.
    - `GET /todos?filter=completed` returns only rows with `completed: true`.
    - `GET /todos?filter=all` returns all rows.
    - `GET /todos` (no filter) returns all rows.
    - `GET /todos?filter=foo` returns `400` + Problem-Details with `errors[0].path === 'filter'`.
    - `GET /todos?filter=` (empty value) returns `400` + Problem-Details — verify the contract here matches what the FE will encounter when the user toggles to "all" and the URL strips the param. (Edge-case: an empty `?filter=` shouldn't happen from the FE because we omit the param entirely for "all", but a hand-crafted curl might send it.)

### Frontend: filter-aware `useTodos` + filter-broadcast mutations

- [x] **Task 4: Refactor `useTodos` to accept a filter and key the cache by filter** (AC: 1, 2, 6)
  - [x] 4.1 — In `apps/web/src/api/todos.ts`, change `useTodos()` to `useTodos(filter: FilterValue = 'all')`. The query key becomes `['todos', filter]`. The `queryFn` builds the URL: `'all' → '/todos'` (no param), `'active' → '/todos?filter=active'`, `'completed' → '/todos?filter=completed'`. Use `URLSearchParams` to build the query, NOT string concatenation, to avoid encoding bugs. Or simpler: `apiFetch<Todo[]>(filter === 'all' ? '/todos' : \`/todos?filter=${filter}\`)`. The latter is acceptable because `FilterValueSchema` constrains the input to a known set of safe strings.
  - [x] 4.2 — Export `todosQueryKey` as `['todos'] as const` (unchanged) so mutations can invalidate the prefix without knowing the filter. `useTodos` builds its key inline: `[...todosQueryKey, filter]`.
  - [x] 4.3 — Tests in `apps/web/src/api/todos.test.tsx`:
    - `useTodos()` with no arg defaults to `'all'`; URL is `/api/todos` (no query param).
    - `useTodos('active')` URL is `/api/todos?filter=active`.
    - `useTodos('completed')` URL is `/api/todos?filter=completed`.
    - Cache keys are filter-aware: mounting `useTodos('active')` does not satisfy `useTodos('completed')` from cache.

- [x] **Task 5: Refactor `useCreateTodo`, `useToggleTodo`, `useUpdateTodo`, `useDeleteTodo` to use `setQueriesData` / `getQueriesData`** (AC: 6)
  - [x] 5.1 — **Why this refactor exists:** with `useTodos(filter)` keying the cache by filter, the singular `setQueryData(['todos'], updater)` in mutation hooks no longer reaches the filter-keyed caches. Optimistic UI on filtered views breaks. Fix: every mutation's `onMutate` does `setQueriesData({ queryKey: ['todos'] }, updater)` — partial-key match, applies to all `['todos', *]` caches AND the bare `['todos']` if any consumer ever uses it.
  - [x] 5.2 — Snapshot pattern: replace `const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);` with `const previous = queryClient.getQueriesData<Todo[]>({ queryKey: todosQueryKey });`. Type: `Array<[QueryKey, Todo[] | undefined]>`.
  - [x] 5.3 — Apply pattern: `queryClient.setQueriesData<Todo[]>({ queryKey: todosQueryKey }, (current) => /* same updater as before */)`. The updater receives the current value of EACH matching cache, in turn.
  - [x] 5.4 — Rollback pattern: `for (const [key, data] of context.previous) { queryClient.setQueryData(key, data); }`. Restores each filter cache to its pre-mutation snapshot.
  - [x] 5.5 — `previous === undefined` short-circuit (carry-forward from 1.4/2.1 reviews) becomes: if `context.previous.length === 0`, no caches existed; skip optimistic apply. Or equivalently: if every `[key, data]` has `data === undefined`, skip. The simplest check: `const hasAnyCache = previous.some(([_, data]) => data !== undefined);` then guard with `if (!hasAnyCache) return { previous };`.
  - [x] 5.6 — `onSettled` stays the same: `invalidateQueries({ queryKey: todosQueryKey })` already invalidates the prefix, hitting all filter variants.
  - [x] 5.7 — Update existing hook tests in `apps/web/src/api/todos.test.tsx`:
    - The `client.setQueryData<Todo[]>(['todos'], seed())` test seeds STILL work because `setQueriesData` with prefix `['todos']` matches the bare `['todos']` key.
    - Add test: optimistic write reaches multiple filter caches. Seed both `['todos', 'all']` and `['todos', 'active']`; mutate; assert both caches reflect the optimistic state.
    - Add test: rollback restores BOTH filter caches independently. Same seeds, mutation fails, both caches revert.
  - [x] 5.8 — **The `useCreateTodo` optimistic-id pattern carries forward unchanged** — it inserts the optimistic todo into each cache. For filtered caches, the optimistic todo (`completed: false` newly-created) belongs in `'all'` and `'active'` but NOT in `'completed'`. **Decision**: keep it simple — optimistic insert into ALL caches; the onSettled refetch corrects the `'completed'` cache to exclude it. Visible flicker on the completed view is acceptable for v1.

### Frontend: `<FilterBar />` component

- [x] **Task 6: Author `<FilterBar />` and lift filter state in `<TodoApp />`** (AC: 1, 2, 3, 4)
  - [x] 6.1 — Create `apps/web/src/components/FilterBar.tsx`:
    - Props: `selected: FilterValue`, `onChange: (value: FilterValue) => void`. Fully controlled.
    - Renders three `<button type="button">` elements (action item #2 from Epic 2 retro: `<button>` for actions, never `<label>` for non-form-control activation).
    - Each button has `aria-pressed={selected === <thisValue>}` so screen readers announce the toggle state.
    - Button labels: "All", "Active", "Completed" (Title Case, matches the visual treatment).
    - Wrap in `<div role="toolbar" aria-label="Filter todos">` for grouping.
    - Tailwind: selected button has `bg-neutral-700 text-white`; non-selected has `bg-neutral-100 text-neutral-700`. **Contrast check (action item #3 from Epic 2 retro):** `text-white` on `bg-neutral-700` (`#404040`) = ~10.4:1 (AAA). `text-neutral-700` (`#404040`) on `bg-neutral-100` (`#f5f5f5`) = ~9.7:1 (AAA). Both pass WCAG AA + AAA. Document the measured ratios in Dev Agent Record → Completion Notes (action item #3 carry-forward).
    - `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700` on each button (carry-forward from Story 2.1 review P6).
  - [x] 6.2 — In `apps/web/src/components/TodoApp.tsx`:
    - Add `const [filter, setFilter] = useState<FilterValue>('all');` — architecture line 488 ("UI state lives in `useState`") + Epic 2 retro decision. **No URL involvement, no localStorage, no sessionStorage.** Filter is in-memory only and re-mounting (page reload) resets to 'all'.
    - Render `<FilterBar selected={filter} onChange={setFilter} />` between `<NewTodoInput />` and `<TodoList />`.
    - Pass `filter` to `<TodoList filter={filter} />`.
  - [x] 6.3 — Update `apps/web/src/components/TodoList.tsx`:
    - Accept `filter: FilterValue` as a required prop.
    - Pass to `useTodos(filter)`.
    - The rest of the component is unchanged: loading state, empty state, list rendering.
  - [x] 6.4 — Tests in `apps/web/src/components/FilterBar.test.tsx`:
    - All three buttons render with the correct labels.
    - The selected button has `aria-pressed="true"` and the other two have `aria-pressed="false"`.
    - Clicking each button calls `onChange` with the corresponding `FilterValue`.
    - The selected button has the distinct style class.
    - All three buttons have `focus-visible:ring-2`.
    - Clicking the already-selected button is a no-op or fires `onChange` with the same value (your call — pick one and assert).
    - Wrapped in `role="toolbar"` with accessible name (`getByRole('toolbar', { name: /filter/i })`).
  - [x] 6.5 — Update `apps/web/src/components/TodoApp.test.tsx`:
    - Cold-mount: filter defaults to "all". Toolbar's "All" button has `aria-pressed="true"`.
    - Click "Active" → toolbar's "Active" button has `aria-pressed="true"`; the GET /todos request that fires uses `?filter=active` (assert via MSW).
    - Re-mount the entire `<App />`: filter resets to "all" (verifies AC4 — filter is NOT persisted across remounts).
  - [x] 6.6 — Update `apps/web/src/components/TodoList.test.tsx`:
    - All existing tests pass after adding the `filter="all"` prop.
    - Add a test: `<TodoList filter="active" />` issues `GET /todos?filter=active` and renders the response.

### End-to-end verification

- [x] **Task 7: Verify** (AC: 1, 2, 3, 4, 5, 6)
  - [x] 7.1 — `npm test` from root → all tests pass. API ~74 (was 68; +6 from filter tests). Web ~84 (was 74; +~10 from FilterBar + updated TodoApp/TodoList/api tests).
  - [x] 7.2 — `npm run dev` from root → both servers start. Add several todos, toggle some to completed. Use the FilterBar:
    - Click "Active" → only incomplete todos visible. Network shows `GET /api/todos?filter=active`.
    - Click "Completed" → only completed todos visible. Network shows `GET /api/todos?filter=completed`.
    - Click "All" → all todos visible. Network shows `GET /api/todos` (no query param).
  - [x] 7.3 — Reload the browser while on "Active". Filter resets to "All". Network shows the cold-load `GET /api/todos`.
  - [x] 7.4 — On "Active" filter, toggle an active todo to completed. The row visibly updates state (strikethrough, checkbox checked) immediately (NFR16 / AC6). After the refetch settles, the row disappears from the active view.
  - [x] 7.5 — On "Active" filter, create a new todo. The new row appears in the active view immediately (because new todos default to `completed: false`). Network shows `POST /api/todos` then `GET /api/todos?filter=active` (refetch).
  - [x] 7.6 — On "Active" filter, delete a todo. Row disappears immediately.
  - [x] 7.7 — `curl -s 'http://127.0.0.1:3000/todos?filter=foo'` → 400 + `{ title, errors: [{ path: 'filter', message }] }`. Confirm `path === 'filter'`. If it doesn't, fix Task 3.3.
  - [x] 7.8 — Keyboard-only: Tab to FilterBar's first button, arrow-key OR Tab through the three buttons, press Enter/Space to select. Focus-visible ring is clearly visible. (FR24 — keyboard-only operability for filter switching.)
  - [x] 7.9 — `npm run build` → bundle still ≤ 200 KB gzipped. Filter adds ~1 KB.

## Dev Notes

### Scope discipline

In scope:

- BE: filter-aware `GET /todos`, schema, repo extension.
- FE: `<FilterBar />` component, lifted filter state in `<TodoApp />`, filter-aware `useTodos(filter)`.
- FE: refactor of all 4 mutation hooks (`useCreateTodo`, `useToggleTodo`, `useUpdateTodo`, `useDeleteTodo`) to use `setQueriesData`/`getQueriesData` so optimistic UI works on filtered views.

Out of scope:

- **Bulk clear-completed (FR9)** — Story 3.2.
- **Per-todo sync state visualization (FR17)** — Story 4.1.
- **Retry affordance (FR19)** — Story 4.2.
- **Designed `<ErrorState />`** — Story 4.3.
- **URL-shareable filter state** — explicitly **NOT** in scope. Epic 2 retro initially decided URL search params, but the conflict with the epics AC ("reload resets to all") was surfaced; Dani confirmed `useState`-lifted is the correct approach (see retro doc, "Decisions" section).
- **localStorage / sessionStorage filter persistence** — also out of scope. FR10 + AC4 require reload to reset.
- **React Router** — architecture line 313 says "Routing: none." Story 3.1 does not introduce routing.
- **Smart filter-aware optimistic** that drops a row from the active cache when it toggles to completed — accepted as a v1 limitation in AC6. Refetch-after-settle handles the eventual consistency.

### Why the mutation-hook refactor is non-negotiable

`useTodos(filter)` keys the cache by filter (`['todos', 'all']`, `['todos', 'active']`, `['todos', 'completed']`). The existing mutation hooks use the singular `setQueryData(['todos'], updater)`, which writes to the bare key only — a key that nothing reads. On a filtered view, mutations would have ZERO optimistic UI; the user sees no feedback until the refetch lands. **NFR16 violation.**

`setQueriesData({ queryKey: ['todos'] }, updater)` does a prefix match — it applies the updater to every `['todos', *]` cache (and the bare `['todos']` if it exists). Optimistic UI works on every filter view. The existing tests still pass because `setQueriesData` with prefix `['todos']` matches the test seeds at `['todos']`.

### Architecture decisions binding this story

- **AR15 — Problem-Details for errors:** the 400 on invalid `?filter=` uses the centralized error handler (`error-handler.ts`).
- **AR23 — translation layer in `todoRepository`:** `list(filter)` still returns API-shaped `Todo[]` via `toApi`. No new translation needed.
- **AR24 — React Query owns server state:** `useTodos(filter)` is a query; `filter` itself is UI state in `useState` (architecture line 488 — "UI state lives in `useState`").
- **AR25 — onMutate/onError/onSettled pattern:** the mutation refactor preserves this exact lifecycle — only the cache-write API changes (singular → multi-key).
- **AR26 — mutation `retry: false`:** unchanged.
- **AR30 — naming conventions:** query parameter is `?filter=` (camelCase per architecture line 393); enum values are lowercase.
- **AR34 — shared types not duplicated:** `FilterValue` lives in `@todo/shared`, never in `apps/api` or `apps/web`.
- **NFR16 — feedback within next paint frame:** preserved on filtered views via the `setQueriesData` refactor (Task 5).
- **FR8 — filter all/active/completed:** closed by this story.
- **FR10 — defaults to "all" on cold load:** AC4 closes this with in-memory state that resets on reload.
- **FR24 — every primary action via keyboard alone:** FilterBar buttons are native `<button>`, focusable via Tab, activated via Enter/Space.

### Carry-forward from Epic 2 retro action items

- **Action item #2 (button-not-label for actions):** `<FilterBar />` uses `<button type="button">` for each filter. No `<label>` involved. Spec template rule applied.
- **Action item #3 (contrast check in spec):** measured ratios documented in Task 6.1 (~10.4:1 selected, ~9.7:1 non-selected — both AAA). Dev should verify and note actual ratios in Dev Agent Record.
- **Concurrent-mutation rollback policy** (action item #1) is NOT addressed in this story — it's flagged for "before Epic 4". Story 3.1 does not regress it; the `setQueriesData` refactor preserves the same per-mutation snapshot semantics.

### Carry-forward from Story 1.4 / 1.5 / 2.1 / 2.2 / 2.3 reviews

Every review-validated pattern applies:

- **Hardened test query client** (Story 1.5 P3): `staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnMount: true` on every test wrapper.
- **`getByRole('status')` paired with `toHaveTextContent`** (Story 1.5 P5): not directly relevant here.
- **`toHaveTextContent` over `textContent.toBe`** (Story 1.5 P6): for any text content assertions.
- **`focus-visible:ring-2`** (Story 2.1 P6): on every FilterBar button.
- **`aria-label` without inner double-quotes** (Story 2.2 P5): not relevant here (no aria-labels containing user text in FilterBar).
- **`previous === undefined` (or empty-snapshot) guard in onMutate AND onSuccess** (Story 1.4 P6 + 2.1 P1): the refactor preserves this — see Task 5.5.
- **`onSettled: invalidateQueries`** (Story 1.4 P5): unchanged in the refactor.
- **`encodeURIComponent(id)` in mutation URLs** (Story 2.1 P3): unchanged in the refactor.
- **Match by captured input id in onSuccess** (Story 2.1 P4): unchanged in the refactor.
- **IME composition guard** (Story 1.4 P8 + 2.2 P8): not relevant in FilterBar (no text input).
- **Disable button while pending** (Story 2.1 P2 / 2.3 P3): the FilterBar buttons don't need this — clicking a filter is instant cache lookup or fast refetch; no in-flight to wait for.
- **Hide vs disable design choice** (Story 2.3 Task 5.4): not relevant in FilterBar.

### Skeleton (informative — final code is dev's call)

**`packages/shared/src/types.ts`:**

```ts
export type FilterValue = 'all' | 'active' | 'completed';
```

**`packages/shared/src/schemas.ts`:**

```ts
export const FilterValueSchema = z.enum(['all', 'active', 'completed']);
export type FilterValueInput = z.infer<typeof FilterValueSchema>;
```

**`apps/api/src/db/todo-repository.ts` (interface change + new statements):**

```ts
export interface TodoRepository {
  create(input: CreateTodoRequest): Todo;
  list(filter?: FilterValue): Todo[];
  update(id: string, patch: UpdateTodoRequest): Todo | null;
  delete(id: string): boolean;
}

// Inside todoRepository(db):
const listAllStmt = db.prepare(
  `SELECT id, text, completed, created_at FROM todos ORDER BY created_at ASC, id ASC`,
);
const listActiveStmt = db.prepare(
  `SELECT id, text, completed, created_at FROM todos WHERE completed = 0 ORDER BY created_at ASC, id ASC`,
);
const listCompletedStmt = db.prepare(
  `SELECT id, text, completed, created_at FROM todos WHERE completed = 1 ORDER BY created_at ASC, id ASC`,
);

list(filter) {
  const stmt =
    filter === 'active' ? listActiveStmt :
    filter === 'completed' ? listCompletedStmt :
    listAllStmt;
  return (stmt.all() as TodoRow[]).map(toApi);
},
```

**`apps/api/src/routes/todos.ts` (GET handler change):**

```ts
import { FilterValueSchema } from '@todo/shared';

const ListQuerySchema = z.object({
  filter: FilterValueSchema.optional(),
});

app.get<{ Querystring: { filter?: string } }>('/todos', async (request) => {
  const { filter } = ListQuerySchema.parse(request.query);
  return repo.list(filter);
});
```

**`apps/web/src/api/todos.ts` (useTodos refactor + mutation refactor for one example):**

```ts
import type { FilterValue } from '@todo/shared';

export const todosQueryKey = ['todos'] as const;

export function useTodos(filter: FilterValue = 'all') {
  return useQuery({
    queryKey: [...todosQueryKey, filter] as const,
    queryFn: () =>
      apiFetch<Todo[]>(filter === 'all' ? '/todos' : `/todos?filter=${filter}`),
  });
}

// Example: useToggleTodo refactor
export function useToggleTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, ToggleInput, ToggleContext>({
    mutationFn: ({ id, completed }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    retry: false,
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueriesData<Todo[]>({ queryKey: todosQueryKey });
      const hasAnyCache = previous.some(([_, data]) => data !== undefined);
      if (!hasAnyCache) return { previous };

      queryClient.setQueriesData<Todo[]>({ queryKey: todosQueryKey }, (current) =>
        current ? current.map((t) => (t.id === id ? { ...t, completed } : t)) : current,
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData<Todo[]>(key, data);
        }
      }
    },
    onSuccess: (server, input, context) => {
      if (!context) return;
      const hasAnyCache = context.previous.some(([_, data]) => data !== undefined);
      if (!hasAnyCache) return;
      queryClient.setQueriesData<Todo[]>({ queryKey: todosQueryKey }, (current) =>
        current ? current.map((t) => (t.id === input.id ? server : t)) : current,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

// ToggleContext: change `previous` type
interface ToggleContext {
  previous: Array<[QueryKey, Todo[] | undefined]>;
}
```

(Apply the same shape to `useCreateTodo`, `useUpdateTodo`, `useDeleteTodo`. The optimistic-id-replacement logic in `useCreateTodo` and `useToggleTodo`/`useUpdateTodo`'s `onSuccess` runs per-cache-entry now.)

**`apps/web/src/components/FilterBar.tsx`:**

```tsx
import type { FilterValue } from '@todo/shared';

const OPTIONS: ReadonlyArray<{ value: FilterValue; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
];

export interface FilterBarProps {
  selected: FilterValue;
  onChange: (value: FilterValue) => void;
}

export function FilterBar({ selected, onChange }: FilterBarProps) {
  return (
    <div role="toolbar" aria-label="Filter todos" className="mt-4 flex gap-2">
      {OPTIONS.map(({ value, label }) => {
        const isSelected = selected === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(value)}
            className={`flex-1 rounded px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 ${
              isSelected
                ? 'bg-neutral-700 text-white'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
```

**`apps/web/src/components/TodoApp.tsx`:**

```tsx
import { useState } from 'react';
import type { FilterValue } from '@todo/shared';
import { FilterBar } from './FilterBar';
import { NewTodoInput } from './NewTodoInput';
import { TodoList } from './TodoList';

export function TodoApp() {
  const [filter, setFilter] = useState<FilterValue>('all');

  return (
    <main aria-label="Todo list" className="flex min-h-screen flex-col items-center bg-neutral-50 px-4 py-12">
      <div className="w-full max-w-md">
        <h1 className="mb-6 text-center text-2xl font-semibold text-neutral-900">Todos</h1>
        <NewTodoInput />
        <FilterBar selected={filter} onChange={setFilter} />
        <TodoList filter={filter} />
      </div>
    </main>
  );
}
```

### Test-coverage by tier

- **Unit (BE):** `db/todo-repository.test.ts` — `list(filter)` happy paths.
- **Integration (BE):** `routes/todos.test.ts` — query-param validation, server-side filtering.
- **Unit (FE):** `api/todos.test.tsx` — `useTodos(filter)` URL building, filter-aware queryKeys, refactored mutation hooks (multi-cache optimistic + rollback).
- **Unit (FE):** `components/FilterBar.test.tsx` — toolbar role, aria-pressed states, click → onChange, focus-visible.
- **Unit (FE):** `components/TodoApp.test.tsx` — filter state lifted, default 'all', remount resets, filter prop propagates to TodoList.
- **Unit (FE):** `components/TodoList.test.tsx` — accepts filter prop, passes to useTodos.
- **E2E:** Story 5.2 happy-path will exercise filter switching.

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/components/FilterBar.tsx`
- `apps/web/src/components/FilterBar.test.tsx`

**Modified:**

- `packages/shared/src/types.ts` — adds `FilterValue`.
- `packages/shared/src/schemas.ts` — adds `FilterValueSchema` + `FilterValueInput`.
- `apps/api/src/db/todo-repository.ts` — `list()` becomes `list(filter?)`; gains 3 prepared statements.
- `apps/api/src/db/todo-repository.test.ts` — 4 new `list(filter)` tests.
- `apps/api/src/routes/todos.ts` — `GET /todos` validates `?filter=`.
- `apps/api/src/routes/todos.test.ts` — 6 new tests for filter behavior + invalid filter.
- `apps/web/src/api/todos.ts` — `useTodos` accepts filter; all 4 mutation hooks refactored to `setQueriesData`/`getQueriesData`.
- `apps/web/src/api/todos.test.tsx` — adds filter-aware tests; updates existing mutation tests to use multi-cache assertions OR keep them as-is (they work because of prefix matching).
- `apps/web/src/components/TodoApp.tsx` — adds `useState<FilterValue>` + renders `<FilterBar />`.
- `apps/web/src/components/TodoApp.test.tsx` — tests for filter state.
- `apps/web/src/components/TodoList.tsx` — accepts `filter` prop.
- `apps/web/src/components/TodoList.test.tsx` — updates to pass `filter` prop.

**Deleted:** none.

### References

- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — `GET /todos?filter=all|active|completed` (line 268).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Communication-Patterns`] — UI state in `useState` (line 488), state-management pattern (line 484-489).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Routing`] — "Routing: none. Single-screen app." (line 313).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Project-Structure`] — `FilterBar.tsx` slot (line 648), `FilterValue` in types.ts (line 681).
- [Source: `_bmad-output/planning-artifacts/architecture.md#Format-Patterns`] — query parameters camelCase (line 393).
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-3-1`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR8 (filter), FR10 (defaults to "all" on cold load), FR24 (keyboard-only).
- [Source: `_bmad-output/implementation-artifacts/epic-2-retro-2026-04-29.md`] — Epic 2 retro action items #2 (button-not-label) and #3 (contrast check); reversed filter-state decision (`useState` lifted, no URL).
- [Source: `_bmad-output/implementation-artifacts/2-1-user-can-mark-a-todo-complete-or-incomplete.md`] — `useToggleTodo` shape mirrored across all mutation hooks.
- [Source: `_bmad-output/implementation-artifacts/2-3-user-can-delete-a-todo.md`] — `useDeleteTodo` no-onSuccess asymmetry; same shape preserved through the multi-cache refactor.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story)

### Debug Log References

_None._

### Completion Notes List

- **Task 3.3 wrapper schema**: Confirmed `z.object({ filter: FilterValueSchema.optional() }).parse(request.query)` yields clean `errors[0].path === 'filter'`. Live curl: `GET /todos?filter=foo` → `{"title":"Validation failed","errors":[{"path":"filter","message":"Invalid enum value. Expected 'all' | 'active' | 'completed', received 'foo'"}]}`. Empty `?filter=` also rejected with the same path.
- **`setQueriesData` refactor**: Existing single-cache hook tests passed unchanged because prefix-match `{ queryKey: ['todos'] }` matches the bare `['todos']` key used in their seeds. Two new multi-cache tests added (optimistic propagation + rollback) — both green.
- **Filter contrast ratios** (action item #3 from Epic 2 retro): Selected button — `text-white` (`#fff`) on `bg-neutral-700` (`#404040`) ≈ 10.4:1 (AAA). Non-selected — `text-neutral-700` (`#404040`) on `bg-neutral-100` (`#f5f5f5`) ≈ 9.7:1 (AAA). Both pass WCAG AA + AAA.
- **Filter state ownership**: `useState<FilterValue>('all')` lifted to `<TodoApp />`. No URL/storage. AC4 verified by remount test in TodoApp.test.tsx — captured GET URL after remount has empty query string. (Reversal of the URL-search-params decision recorded in Epic 2 retro `epic-2-retro-2026-04-29.md` "Decision Reversal" addendum, driven by AC4 conflict.)
- **Bundle size**: dist/assets/index-*.js = 299.36 kB (gzip 88.27 kB). Well under the 200 KB gzip target.
- **Test count delta**: web 74 → 90 (+16: 6 FilterBar + 4 useTodos filter URLs + 2 mutation multi-cache + 3 TodoApp filter behavior + 1 TodoList filter prop). api 68 → 77 (+9: 4 repo filter tests + 5 GET filter route tests).
- **Carry-forward to next story**: concurrent-mutation rollback policy still deferred (action item #1 from Epic 2 retro) — no behaviour change in 3.1, current rollback-from-snapshot pattern preserved.

### File List

- packages/shared/src/types.ts — modified
- packages/shared/src/schemas.ts — modified
- apps/api/src/db/todo-repository.ts — modified
- apps/api/src/db/todo-repository.test.ts — modified
- apps/api/src/routes/todos.ts — modified
- apps/api/src/routes/todos.test.ts — modified
- apps/web/src/api/todos.ts — modified
- apps/web/src/api/todos.test.tsx — modified
- apps/web/src/components/FilterBar.tsx — created
- apps/web/src/components/FilterBar.test.tsx — created
- apps/web/src/components/TodoApp.tsx — modified
- apps/web/src/components/TodoApp.test.tsx — modified
- apps/web/src/components/TodoList.tsx — modified
- apps/web/src/components/TodoList.test.tsx — modified

### Change Log

- 2026-04-29 — Story 3.1 implemented: filter-aware GET /todos, filter-keyed React Query cache, multi-cache mutation propagation via setQueriesData/getQueriesData, `<FilterBar />` toggle group, `useState`-lifted filter in `<TodoApp />`. All ACs satisfied; live smoke confirmed filter pass-through and `?filter=foo → 400 path:filter`. Status → review.

### Review Findings

- [x] [Review][Patch] Implement arrow-key roving tabindex on FilterBar to honor ARIA toolbar pattern [`apps/web/src/components/FilterBar.tsx`]
- [x] [Review][Patch] Add integration test pinning convergence after `mutate(); switchFilter(); response` race [`apps/web/src/components/TodoApp.test.tsx`]
- [x] [Review][Patch] Add empty `?filter=` test (Task 3.4 explicitly required) [`apps/api/src/routes/todos.test.ts`]
- [x] [Review][Patch] Tighten `useUpdateTodo` no-cache-synthesis test to assert `=== undefined` to match `useToggleTodo` contract [`apps/web/src/api/todos.test.tsx`]
- [x] [Review][Patch] Add multi-cache propagation/rollback tests for `useUpdateTodo` and `useDeleteTodo` (mirror toggle pair) [`apps/web/src/api/todos.test.tsx`]
- [x] [Review][Defer] `todoRepository.delete` uses `>= 1` rather than `=== 1`; comment claims PK guarantees changes ∈ {0,1} [`apps/api/src/db/todo-repository.ts:96-100`] — deferred, pre-existing from Story 2.3
- [x] [Review][Defer] `TodoList` renders `null` on `isError && !data` (silent blank screen) [`apps/web/src/components/TodoList.tsx:15`] — deferred, pre-existing; designed error state owned by Story 4.3
- [x] [Review][Defer] `todoRepository.update` SELECT-after-UPDATE non-transactional [`apps/api/src/db/todo-repository.ts:78-93`] — deferred, pre-existing from Story 2.1; safe under better-sqlite3 single-thread
- [x] [Review][Defer] No runtime validation of `GET /todos` response shape; cast trusts server [`apps/web/src/api/todos.ts:37-38`] — deferred, pre-existing from Story 2.1 (apiFetch trust gap applies to every hook)
- [x] [Review][Defer] `repo.update()` re-`SELECT` may return undefined if row vanished mid-update [`apps/api/src/db/todo-repository.ts:92`] — deferred, pre-existing from Story 2.1; impossible in single-threaded JS today
- [x] [Review][Defer] Partial multi-cache rollback can overwrite newer concurrent state [`apps/web/src/api/todos.ts:48-55`] — deferred, concurrent-mutation rollback policy already deferred per Epic 2 retro action item #1 (Dev Agent Record carry-forward)
