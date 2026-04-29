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
  });
});
