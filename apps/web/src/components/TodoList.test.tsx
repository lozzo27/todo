import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoList } from './TodoList';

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
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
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

    renderWithClient(<TodoList filter="all" />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
  });

  it('replaces the LoadingState with todos once the query resolves', async () => {
    const todos: Todo[] = [
      {
        id: '1',
        text: 'first',
        completed: false,
        createdAt: '2026-04-28T00:00:00.000Z',
      },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));

    renderWithClient(<TodoList filter="all" />);

    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);

    await waitFor(() => {
      expect(screen.queryByRole('status')).toBeNull();
      const item = screen.getByRole('listitem');
      expect(item).toHaveTextContent('first');
    });
  });

  it('replaces the LoadingState with the EmptyState when the server returns an empty array', async () => {
    renderWithClient(<TodoList filter="all" />);

    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);

    expect(
      await screen.findByText(/no todos yet/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('renders one <li> per todo, in server order', async () => {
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
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));

    renderWithClient(<TodoList filter="all" />);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent('first');
      expect(items[1]).toHaveTextContent('second');
    });
  });

  it('forwards filter="active" to the GET /todos request', async () => {
    const captured: string[] = [];
    server.use(
      http.get('/api/todos', ({ request }) => {
        captured.push(new URL(request.url).search);
        return HttpResponse.json([]);
      }),
    );

    renderWithClient(<TodoList filter="active" />);

    await waitFor(() => {
      expect(captured).toContain('?filter=active');
    });
  });

  it('preserves the cached list when a refetch fails (does not blank the screen on transient error)', async () => {
    const initial: Todo[] = [
      {
        id: '1',
        text: 'first',
        completed: false,
        createdAt: '2026-04-28T00:00:00.000Z',
      },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(initial)));

    const { client } = renderWithClient(<TodoList filter="all" />);

    await waitFor(() => {
      expect(screen.getByRole('listitem')).toHaveTextContent('first');
    });

    // Now simulate a refetch that errors out; the cached data should remain rendered.
    server.use(
      http.get('/api/todos', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    await client.refetchQueries({ queryKey: ['todos'] });

    expect(screen.getByRole('listitem')).toHaveTextContent('first');
    // ErrorState must NOT render — stale-data fall-through (Story 4.3 AC4).
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders ErrorState on cold-load failure with Problem-Details message (4.3 AC1)', async () => {
    server.use(
      http.get('/api/todos', () =>
        HttpResponse.json({ title: 'Server is down' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoList filter="all" />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain("Couldn't load your todos");
    expect(alert.textContent).toContain('Server is down');
    expect(screen.getByRole('button', { name: /^retry$/i })).toBeInTheDocument();
  });

  it('renders ErrorState with generic network message on non-ApiError (4.3 AC1 + AC2)', async () => {
    server.use(http.get('/api/todos', () => HttpResponse.error()));

    renderWithClient(<TodoList filter="all" />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Network error — please retry');
  });

  it('clicking Retry re-runs the query and renders the list on success (4.3 AC3)', async () => {
    let attempts = 0;
    server.use(
      http.get('/api/todos', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo[]>([
          { id: '1', text: 'recovered', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
        ]);
      }),
    );

    renderWithClient(<TodoList filter="all" />);

    const retry = await screen.findByRole('button', { name: /^retry$/i });
    fireEvent.click(retry);

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('listitem')).toHaveTextContent('recovered');
    });
    expect(attempts).toBe(2);
  });
});
