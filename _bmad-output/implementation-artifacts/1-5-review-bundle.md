# Story 1.5 Review Bundle

Complete review surface for Story 1.5 (`user-sees-their-todos-persist-across-restart`). Story 1.5 is a small story; only 7 files were touched (2 created, 5 modified). The entire bundle below is what changed since the just-completed Story 1.4.

For context: Story 1.4 wired the React Query stack, MSW, and `GET /todos` with `useTodos`. Story 1.5's job is to **(a)** add the designed loading state per FR20 and **(b)** add persistence regression tests. The error path (`if (isError) return null;`) is intentionally untouched — Story 4.3 owns the designed error state.

`package-lock.json` is omitted (no dep changes in 1.5).

---

## NEW: apps/web/src/components/LoadingState.tsx

```tsx
export function LoadingState() {
  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-8 max-w-md animate-pulse text-center text-lg text-neutral-500"
    >
      Loading your todos…
    </p>
  );
}
```

---

## NEW: apps/web/src/components/LoadingState.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingState } from './LoadingState';

describe('LoadingState', () => {
  it('renders a role="status" element with an accessible name matching /loading/i', () => {
    render(<LoadingState />);
    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status.textContent).toMatch(/loading/i);
  });

  it('uses aria-live="polite" for non-intrusive announcement', () => {
    render(<LoadingState />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('is a leaf component — does not render its own landmark', () => {
    const { container } = render(<LoadingState />);
    expect(container.querySelector('main')).toBeNull();
  });

  it('exposes no interactive controls', () => {
    const { container } = render(<LoadingState />);
    expect(container.querySelectorAll('button')).toHaveLength(0);
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(container.querySelectorAll('a')).toHaveLength(0);
  });
});
```

---

## MODIFIED: apps/web/src/components/TodoList.tsx

**The change:** `if (isLoading) return null;` (Story 1.4 interim) became `if (isLoading) return <LoadingState />;`. The error path is intentionally unchanged.

```tsx
import { useTodos } from '../api/todos';
import { EmptyState } from './EmptyState';
import { LoadingState } from './LoadingState';
import { TodoItem } from './TodoItem';

export function TodoList() {
  const { data, isLoading, isError } = useTodos();

  if (isLoading) return <LoadingState />;
  if (isError) return null;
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

---

## MODIFIED: apps/web/src/components/TodoList.test.tsx

The 1.4 interim test "renders nothing visible while loading" was replaced with three tests covering the loading branch. The "renders one `<li>` per todo, in server order" test from 1.4 is unchanged.

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoList } from './TodoList';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe('TodoList', () => {
  it('renders the LoadingState while the query is pending', () => {
    server.use(
      http.get(
        '/api/todos',
        () =>
          new Promise(() => {
            // never resolves -> stays in loading state
          }),
      ),
    );

    renderWithClient(<TodoList />);
    const status = screen.getByRole('status');
    expect(status.textContent).toMatch(/loading/i);
  });

  it('replaces the LoadingState with todos once the query resolves', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'first', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));

    renderWithClient(<TodoList />);

    expect(screen.getByRole('status').textContent).toMatch(/loading/i);

    await waitFor(() => {
      expect(screen.queryByRole('status')).toBeNull();
    });
    expect(screen.getByRole('listitem').textContent).toBe('first');
  });

  it('replaces the LoadingState with the EmptyState when the server returns an empty array', async () => {
    renderWithClient(<TodoList />);

    expect(screen.getByRole('status').textContent).toMatch(/loading/i);

    expect(
      await screen.findByText(/no todos yet/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  // (existing test from Story 1.4, unchanged) renders one <li> per todo, in server order
  it('renders one <li> per todo, in server order', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'first',  completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'second', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));

    renderWithClient(<TodoList />);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]!.textContent).toBe('first');
      expect(items[1]!.textContent).toBe('second');
    });
  });
});
```

---

## MODIFIED: apps/web/src/components/TodoApp.test.tsx

Story 1.5 added the `issues GET /todos on mount and renders the returned list` test (lines 36–71 below). All other tests are 1.4-era and unchanged.

```tsx
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoApp } from './TodoApp';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('TodoApp', () => {
  it('exposes the <main> landmark with an accessible name', () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByRole('main', { name: 'Todo list' })).toBeInTheDocument();
  });

  it('renders the input and the empty-state copy on a fresh app', async () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByLabelText(/add a todo/i)).toBeInTheDocument();
    expect(await screen.findByText(/no todos yet/i)).toBeInTheDocument();
  });

  // === NEW IN 1.5 ===
  it('issues GET /todos on mount and renders the returned list', async () => {
    let getCount = 0;
    const todos: Todo[] = [
      { id: '1', text: 'first',  completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'second', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(
      http.get('/api/todos', () => {
        getCount += 1;
        return HttpResponse.json(todos);
      }),
    );

    renderWithClient(<TodoApp />);

    expect(screen.getByRole('status').textContent).toMatch(/loading/i);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]!.textContent).toBe('first');
      expect(items[1]!.textContent).toBe('second');
    });

    expect(getCount).toBe(1);
  });
  // === END NEW ===

  // (existing test from Story 1.4, unchanged)
  it('shows the new todo optimistically and then matches the server response', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const created: Todo = { id: 'srv-99', text: 'buy milk', completed: false, createdAt: '2026-04-28T00:00:00.000Z' };
    server.use(http.post('/api/todos', async () => { await gate; return HttpResponse.json(created, { status: 201 }); }));

    renderWithClient(<TodoApp />);

    expect(await screen.findByText(/no todos yet/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toBe('buy milk');
    expect(input.value).toBe('');

    release();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
  });
});
```

---

## MODIFIED: apps/api/src/db/todo-repository.test.ts

Story 1.5 added the close-reopen persistence test at the bottom (lines 116–136 below). Everything else is 1.4-era and unchanged.

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from './connection.js';
import { applySchema } from './schema.js';
import { todoRepository } from './todo-repository.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'todo-repo-'));
  db = openDb(join(dir, 'test.db'));
  applySchema(db);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

// ... (1.4-era tests for create + list, unchanged) ...

describe('todoRepository.list', () => {
  // ... existing tests for empty, translation, ordering, round-trip, completed-flip ...

  // === NEW IN 1.5 ===
  it('persists across DB close+reopen on the same file (simulates server restart)', () => {
    const dbPath = join(dir, 'test.db');
    const repoBefore = todoRepository(db);
    const a = repoBefore.create({ text: 'first' });
    const b = repoBefore.create({ text: 'second' });

    db.close();

    const reopened = openDb(dbPath);
    applySchema(reopened);
    const repoAfter = todoRepository(reopened);
    const todos = repoAfter.list();

    expect(todos).toHaveLength(2);
    expect(todos[0]).toEqual(a);
    expect(todos[1]).toEqual(b);

    reopened.close();
    // Re-open one more time so the outer afterEach can close it cleanly.
    db = openDb(dbPath);
  });
  // === END NEW ===
});
```

---

## MODIFIED: apps/api/src/routes/todos.test.ts

Story 1.5 added the multi-insert ordering test at the bottom (lines 126–142 below). Everything else is 1.4-era and unchanged.

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
// ... imports unchanged ...

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// ... beforeEach/afterEach unchanged ...

describe('POST /todos', () => {
  // ... 1.4-era tests for 201, 400 empty, 400 whitespace, 400 missing, no-row-on-failure ...
});

describe('GET /todos', () => {
  it('returns an empty array on a fresh DB', async () => { /* unchanged from 1.4 */ });

  it('returns the array of created todos after a POST', async () => { /* unchanged from 1.4 */ });

  // === NEW IN 1.5 ===
  it('preserves created_at ASC ordering across multiple inserts', async () => {
    const texts = ['first', 'second', 'third'];
    for (const text of texts) {
      const res = await app.inject({
        method: 'POST',
        url: '/todos',
        payload: { text },
      });
      expect(res.statusCode).toBe(201);
    }

    const get = await app.inject({ method: 'GET', url: '/todos' });
    expect(get.statusCode).toBe(200);
    const list = get.json() as { text: string }[];
    expect(list).toHaveLength(3);
    expect(list.map((t) => t.text)).toEqual(texts);
  });
  // === END NEW ===
});
```

---

## End of bundle.

Story spec: `_bmad-output/implementation-artifacts/1-5-user-sees-their-todos-persist-across-restart.md`.

Architecture / PRD references: `_bmad-output/planning-artifacts/architecture.md` (sections "Frontend Architecture → Loading states" lines 516–520, file tree line 652), `_bmad-output/planning-artifacts/prd.md` (FR12, FR13, FR20).

Pre-existing files this story builds on (NOT under review here): `apps/web/src/api/todos.ts` (`useTodos`), `apps/api/src/db/connection.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/routes/todos.ts`, `apps/api/src/db/todo-repository.ts`, `apps/web/src/components/EmptyState.tsx`, `apps/web/src/components/TodoApp.tsx`, `apps/web/src/components/TodoItem.tsx`, `apps/web/src/test/msw/{handlers.ts,server.ts}`, `apps/web/src/test/setup.ts`.
