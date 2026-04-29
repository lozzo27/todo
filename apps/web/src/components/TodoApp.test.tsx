import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoApp } from './TodoApp';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnMount: true,
      },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe('TodoApp', () => {
  it('exposes the <main> landmark with an accessible name', () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByRole('main', { name: 'Todo list' })).toBeInTheDocument();
  });

  it('renders the input and the empty-state copy on a fresh app', async () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByLabelText(/add a todo/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/no todos yet/i),
    ).toBeInTheDocument();
  });

  it('issues GET /todos on mount and renders the returned list', async () => {
    let getCount = 0;
    const todos: Todo[] = [
      {
        id: '1',
        text: 'first',
        completed: false,
        createdAt: '2026-04-28T00:00:00.000Z',
      },
      {
        id: '2',
        text: 'second',
        completed: false,
        createdAt: '2026-04-28T00:00:01.000Z',
      },
    ];
    server.use(
      http.get('/api/todos', () => {
        getCount += 1;
        return HttpResponse.json(todos);
      }),
    );

    renderWithClient(<TodoApp />);

    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent('first');
      expect(items[1]).toHaveTextContent('second');
    });

    expect(getCount).toBe(1);
  });

  it('cold mount issues GET /todos with no filter (defaults to "all")', async () => {
    const captured: string[] = [];
    server.use(
      http.get('/api/todos', ({ request }) => {
        captured.push(new URL(request.url).search);
        return HttpResponse.json([]);
      }),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      expect(captured.length).toBeGreaterThan(0);
    });
    expect(captured[0]).toBe('');
  });

  it('clicking the "Active" filter button issues GET /todos?filter=active', async () => {
    const captured: string[] = [];
    server.use(
      http.get('/api/todos', ({ request }) => {
        captured.push(new URL(request.url).search);
        return HttpResponse.json([]);
      }),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      expect(captured).toContain('');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));

    await waitFor(() => {
      expect(captured).toContain('?filter=active');
    });

    expect(
      screen.getByRole('button', { name: 'Active' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('remounting TodoApp resets the filter to "all" (filter is not persisted)', async () => {
    const captured: string[] = [];
    server.use(
      http.get('/api/todos', ({ request }) => {
        captured.push(new URL(request.url).search);
        return HttpResponse.json([]);
      }),
    );

    const { unmount } = renderWithClient(<TodoApp />);
    await waitFor(() => expect(captured.length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
    await waitFor(() => expect(captured).toContain('?filter=completed'));

    unmount();

    captured.length = 0;
    renderWithClient(<TodoApp />);

    await waitFor(() => expect(captured.length).toBeGreaterThan(0));
    expect(captured[0]).toBe('');
    expect(
      screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('ClearCompletedButton is disabled while useTodos("all") is loading (data still undefined)', async () => {
    server.use(
      http.get(
        '/api/todos',
        () =>
          new Promise(() => {
            // never resolves — keeps the query in loading state
          }),
      ),
    );

    renderWithClient(<TodoApp />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('renders ClearCompletedButton enabled when the all-list contains a completed todo', async () => {
    const seed: Todo[] = [
      { id: '1', text: 'active', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'completed', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(
      http.get('/api/todos', () => HttpResponse.json(seed)),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
    });

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('renders ClearCompletedButton disabled when the all-list has zero completed todos', async () => {
    const seed: Todo[] = [
      { id: '1', text: 'active only', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    server.use(
      http.get('/api/todos', () => HttpResponse.json(seed)),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(1);
    });

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('clicking ClearCompletedButton fires DELETE /api/todos?completed=true and removes the completed row optimistically', async () => {
    const seed: Todo[] = [
      { id: '1', text: 'active', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'completed', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    let capturedDelete: string | null = null;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('/api/todos', () => HttpResponse.json(seed)),
      http.delete('/api/todos', async ({ request }) => {
        const url = new URL(request.url);
        capturedDelete = url.pathname + url.search;
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });

    fireEvent.click(screen.getByRole('button', { name: /clear completed/i }));

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(1);
      expect(items[0]).toHaveTextContent('active');
    });

    expect(capturedDelete).toBe('/api/todos?completed=true');

    release();
  });

  it('ClearCompletedButton disabled-state tracks useTodos("all"), not the visible filter', async () => {
    server.use(
      http.get('/api/todos', ({ request }) => {
        const url = new URL(request.url);
        const filter = url.searchParams.get('filter');
        if (filter === 'completed') {
          return HttpResponse.json<Todo[]>([]);
        }
        // 'all' (no filter) and 'active' both go through the same handler;
        // for this test, no-filter (all) carries a completed row.
        return HttpResponse.json<Todo[]>([
          { id: '1', text: 'active', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
          { id: '2', text: 'completed', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
        ]);
      }),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Completed' }));

    await waitFor(() => {
      // visible list is the empty handler response for ?filter=completed
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    });

    // Despite the visible list being empty, the all-list still has a completed row.
    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('filter-aware optimistic + sync-state cue: pending dot visible during in-flight toggle on Active filter', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('/api/todos', ({ request }) => {
        const filter = new URL(request.url).searchParams.get('filter');
        if (filter === 'active') {
          return HttpResponse.json<Todo[]>([
            { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
          ]);
        }
        // 'all' (no filter) — same row
        return HttpResponse.json<Todo[]>([
          { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
        ]);
      }),
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(
          { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const { container } = renderWithClient(<TodoApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
    });

    release();

    await waitFor(() => {
      expect(container.querySelector('.animate-pulse')).toBeNull();
    });
  });

  it('filter-aware optimistic + sync-state cue: error border + retry on PATCH 500 while on Active filter', async () => {
    server.use(
      http.get('/api/todos', () =>
        HttpResponse.json<Todo[]>([
          { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
        ]),
      ),
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items[0]!.className).toMatch(/border-l-2/);
    });
    expect(
      screen.getByRole('button', { name: /retry/i }),
    ).toBeInTheDocument();
  });

  it('mutate → switch filter mid-flight → response: caches converge after onSettled invalidate', async () => {
    // User on 'active' filter toggles a row → PATCH starts → user switches to 'completed'
    // before the PATCH lands → PATCH resolves → onSettled invalidates all filter caches.
    // Final visible state must reflect the post-toggle reality on the new filter.
    let releasePatch!: () => void;
    const patchGate = new Promise<void>((r) => {
      releasePatch = r;
    });

    server.use(
      http.get('/api/todos', ({ request }) => {
        const url = new URL(request.url);
        const filter = url.searchParams.get('filter');
        if (filter === 'completed') {
          return HttpResponse.json<Todo[]>([
            { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          ]);
        }
        if (filter === 'active') {
          return HttpResponse.json<Todo[]>([]);
        }
        // default 'all' (no filter param) — pre-toggle: row is active
        return HttpResponse.json<Todo[]>([
          { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
        ]);
      }),
      http.patch('/api/todos/:id', async () => {
        await patchGate;
        return HttpResponse.json<Todo>(
          { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoApp />);

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });

    // Toggle the row — PATCH is now in flight, gated.
    fireEvent.click(screen.getByRole('checkbox'));

    // Switch to 'completed' filter while PATCH is still pending.
    fireEvent.click(screen.getByRole('button', { name: 'Completed' }));

    // Release the PATCH; onSettled will invalidate and refetch all filter caches.
    releasePatch();

    // Convergence: 'completed' filter view shows the toggled row.
    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(1);
      expect(items[0]).toHaveTextContent('task');
    });

    expect(
      screen.getByRole('button', { name: 'Completed' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('Story 5.1 AC1: Tab traverses every interactive element in logical order with no traps', async () => {
    const user = userEvent.setup();
    const seed: Todo[] = [
      { id: '1', text: 'alpha', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'beta', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(seed)));

    renderWithClient(<TodoApp />);

    await screen.findByText('alpha');

    const newTodo = document.getElementById('new-todo') as HTMLInputElement;
    const allFilter = screen.getByRole('button', { name: 'All' });
    const checkboxes = screen.getAllByRole('checkbox');
    const row1Edit = screen.getByRole('button', { name: 'alpha' });
    const row1Delete = screen.getByRole('button', { name: 'Delete alpha' });
    const row2Edit = screen.getByRole('button', { name: 'beta' });
    const row2Delete = screen.getByRole('button', { name: 'Delete beta' });
    const clearCompleted = screen.getByRole('button', {
      name: /clear completed/i,
    });

    const expected = [
      newTodo,
      allFilter,
      checkboxes[0],
      row1Edit,
      row1Delete,
      checkboxes[1],
      row2Edit,
      row2Delete,
      clearCompleted,
    ];

    // Pre-tab: focus is on body.
    expect(document.activeElement).toBe(document.body);

    for (const target of expected) {
      await user.tab();
      expect(document.activeElement).toBe(target);
    }

    // One more Tab past the last stop must leave the document tab order
    // entirely (jsdom's userEvent moves focus to <body> when there is no next
    // tabbable). This proves: (a) no FilterBar button traps focus on Tab-out,
    // and (b) the new-todo input was already visited at the start, so the
    // sequence terminates rather than cycling silently inside the toolbar.
    await user.tab();
    const finalFocus = document.activeElement;
    expect(finalFocus).toBe(document.body);
    // Defence-in-depth: explicitly rule out every FilterBar button — a future
    // change that adds a roving wrap-around inside the toolbar would otherwise
    // pass `toBe(document.body)` only by coincidence.
    expect(finalFocus).not.toBe(allFilter);
    expect(finalFocus).not.toBe(
      screen.getByRole('button', { name: 'Active' }),
    );
    expect(finalFocus).not.toBe(
      screen.getByRole('button', { name: 'Completed' }),
    );
  });

  it('Story 5.1 AC1: every focused element exposes a visible focus indicator class', async () => {
    const user = userEvent.setup();
    const seed: Todo[] = [
      { id: '1', text: 'alpha', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'beta', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(seed)));

    renderWithClient(<TodoApp />);
    await screen.findByText('alpha');

    // Tab to each interactive control and assert it carries the project-wide
    // focus indicator: `focus-visible:ring-neutral-700` (≥10:1 contrast on
    // white per AC9). Single strict pattern across all 9 stops — broader
    // alternations weaken the contract.
    const stopCount = 9;
    for (let i = 0; i < stopCount; i += 1) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      expect(el.className).toMatch(/focus-visible:ring-neutral-700/);
    }
  });

  it('Story 5.1 AC1: Shift+Tab reverses the focus order without trap', async () => {
    const user = userEvent.setup();
    const seed: Todo[] = [
      { id: '1', text: 'alpha', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(seed)));

    renderWithClient(<TodoApp />);
    await screen.findByText('alpha');

    // Tab forward to the row's delete button, then Shift+Tab back.
    const newTodo = document.getElementById('new-todo') as HTMLInputElement;
    const allFilter = screen.getByRole('button', { name: 'All' });
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    const editButton = screen.getByRole('button', { name: 'alpha' });
    const deleteButton = screen.getByRole('button', { name: 'Delete alpha' });

    await user.tab(); // newTodo
    await user.tab(); // allFilter
    await user.tab(); // checkbox
    await user.tab(); // editButton
    await user.tab(); // deleteButton
    expect(document.activeElement).toBe(deleteButton);

    await user.tab({ shift: true });
    expect(document.activeElement).toBe(editButton);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(checkbox);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(allFilter);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(newTodo);
  });

  it('Story 5.1 AC1: error-state Tab order — #new-todo → filter → ErrorState retry → (ClearCompleted disabled, skipped)', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('/api/todos', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoApp />);

    const errorRetry = await screen.findByRole('button', { name: /retry/i });

    const newTodo = document.getElementById('new-todo') as HTMLInputElement;
    const allFilter = screen.getByRole('button', { name: 'All' });
    const clearCompleted = screen.getByRole('button', {
      name: /clear completed/i,
    }) as HTMLButtonElement;

    // ClearCompleted is disabled because hasCompleted is false on error
    // (allTodos.data is undefined).
    expect(clearCompleted.disabled).toBe(true);

    await user.tab();
    expect(document.activeElement).toBe(newTodo);
    await user.tab();
    expect(document.activeElement).toBe(allFilter);
    await user.tab();
    expect(document.activeElement).toBe(errorRetry);

    // Next tab should NOT land on the disabled ClearCompleted button.
    await user.tab();
    expect(document.activeElement).not.toBe(clearCompleted);
  });

  it('shows the new todo optimistically and then matches the server response', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const created: Todo = {
      id: 'srv-99',
      text: 'buy milk',
      completed: false,
      createdAt: '2026-04-28T00:00:00.000Z',
    };
    server.use(
      http.post('/api/todos', async () => {
        await gate;
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithClient(<TodoApp />);

    expect(
      await screen.findByText(/no todos yet/i),
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('buy milk');
    // Story 4.2 AC3: input retains text until createTodo.isSuccess (preserves
    // user input on failure). Optimistic row visible while POST gated.
    expect(input.value).toBe('buy milk');

    release();
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(1),
    );
    // After server confirms, input clears.
    await waitFor(() => expect(input.value).toBe(''));
  });
});
