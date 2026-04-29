import { describe, it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import {
  useClearCompleted,
  useCreateTodo,
  useDeleteTodo,
  useToggleTodo,
  useTodos,
  useUpdateTodo,
} from './todos';

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe('useTodos', () => {
  it('returns the empty array from the default handler', async () => {
    const client = makeClient();
    const { result } = renderHook(() => useTodos(), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it('returns the array of todos when the server returns two', async () => {
    const todos: Todo[] = [
      {
        id: '1',
        text: 'one',
        completed: false,
        createdAt: '2026-04-28T00:00:00.000Z',
      },
      {
        id: '2',
        text: 'two',
        completed: false,
        createdAt: '2026-04-28T00:00:01.000Z',
      },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));

    const client = makeClient();
    const { result } = renderHook(() => useTodos(), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(todos);
  });

  it('useTodos() default fetches /todos with no filter param', async () => {
    let capturedUrl: string | null = null;
    server.use(
      http.get('/api/todos', ({ request }) => {
        capturedUrl = new URL(request.url).pathname + new URL(request.url).search;
        return HttpResponse.json([]);
      }),
    );

    const client = makeClient();
    const { result } = renderHook(() => useTodos(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(capturedUrl).toBe('/api/todos');
  });

  it('useTodos("active") fetches /todos?filter=active', async () => {
    let capturedUrl: string | null = null;
    server.use(
      http.get('/api/todos', ({ request }) => {
        capturedUrl = new URL(request.url).pathname + new URL(request.url).search;
        return HttpResponse.json([]);
      }),
    );

    const client = makeClient();
    const { result } = renderHook(() => useTodos('active'), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(capturedUrl).toBe('/api/todos?filter=active');
  });

  it('useTodos("completed") fetches /todos?filter=completed', async () => {
    let capturedUrl: string | null = null;
    server.use(
      http.get('/api/todos', ({ request }) => {
        capturedUrl = new URL(request.url).pathname + new URL(request.url).search;
        return HttpResponse.json([]);
      }),
    );

    const client = makeClient();
    const { result } = renderHook(() => useTodos('completed'), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(capturedUrl).toBe('/api/todos?filter=completed');
  });

  it('useTodos.refetch() recovers from initial 500 (4.3 query-layer)', async () => {
    let attempts = 0;
    server.use(
      http.get('/api/todos', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo[]>([
          { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
        ]);
      }),
    );

    const client = makeClient();
    const { result } = renderHook(() => useTodos(), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();

    await result.current.refetch();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);
    expect(attempts).toBe(2);
  });

  it('cache is keyed per filter — active and completed do not share a cache entry', async () => {
    server.use(http.get('/api/todos', () => HttpResponse.json([])));

    const client = makeClient();

    const { result: active } = renderHook(() => useTodos('active'), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(active.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual([]);
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toBeUndefined();

    const { result: completed } = renderHook(() => useTodos('completed'), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(completed.current.isSuccess).toBe(true));

    // Both filter caches now exist independently.
    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual([]);
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toEqual([]);
  });
});

describe('mutation cache propagation across filter-aware caches', () => {
  it('useToggleTodo optimistic write reaches multiple filter caches via setQueriesData', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          {
            id: '1',
            text: 'task',
            completed: true,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    // Seed both 'all' and 'active' caches with the same row.
    const seed: Todo[] = [
      { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], seed);
    client.setQueryData<Todo[]>(['todos', 'active'], seed);

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Both caches reflect the optimistic + server-replaced state.
    expect(client.getQueryData<Todo[]>(['todos', 'all'])![0]!.completed).toBe(true);
    expect(client.getQueryData<Todo[]>(['todos', 'active'])![0]!.completed).toBe(true);
  });

  it('useToggleTodo rollback restores BOTH filter caches independently', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const allSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'b', completed: true,  createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    const activeSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], allSeed);
    client.setQueryData<Todo[]>(['todos', 'active'], activeSeed);

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // Both caches restored to their independent pre-mutation snapshots.
    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toEqual(allSeed);
    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual(activeSeed);
  });

  it('useUpdateTodo optimistic write reaches multiple filter caches via setQueriesData', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          {
            id: '1',
            text: 'edited',
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    const seed: Todo[] = [
      { id: '1', text: 'old', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], seed);
    client.setQueryData<Todo[]>(['todos', 'active'], seed);

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'edited' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])![0]!.text).toBe('edited');
    expect(client.getQueryData<Todo[]>(['todos', 'active'])![0]!.text).toBe('edited');
  });

  it('useUpdateTodo rollback restores BOTH filter caches independently', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const allSeed: Todo[] = [
      { id: '1', text: 'old', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'other', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    const activeSeed: Todo[] = [
      { id: '1', text: 'old', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], allSeed);
    client.setQueryData<Todo[]>(['todos', 'active'], activeSeed);

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'edited' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toEqual(allSeed);
    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual(activeSeed);
  });

  it('useDeleteTodo optimistic removal reaches multiple filter caches via setQueriesData', async () => {
    server.use(
      http.delete('/api/todos/:id', () => new HttpResponse(null, { status: 204 })),
    );

    const client = makeClient();
    const allSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'b', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    const activeSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], allSeed);
    client.setQueryData<Todo[]>(['todos', 'active'], activeSeed);

    const { result } = renderHook(() => useDeleteTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])?.map((t) => t.id)).toEqual(['2']);
    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual([]);
  });

  it('snapshot-with-skip-if-stale: B failure after A success preserves A server state (no clobber)', async () => {
    // Concurrent updates on the same row: A's text-edit succeeds first with a server-modified
    // text; B's text-edit then fails. Without skip-if-stale, B's onError would restore B's
    // `previous` (post-A-OPTIMISTIC), overwriting A's server-confirmed text. With skip-if-stale,
    // B's rollback skips because the cache (now A's server state) !== B's optimisticTarget.
    let releaseA!: () => void;
    let releaseB!: () => void;
    const aGate = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const bGate = new Promise<void>((resolve) => {
      releaseB = resolve;
    });

    let bSettled = false;
    server.use(
      http.patch('/api/todos/:id', async ({ request }) => {
        const body = (await request.json()) as { text: string };
        if (body.text === 'A-optimistic') {
          await aGate;
          // Server returns text DIFFERENT from A's optimistic — simulates server-side
          // normalization or another tab's edit.
          return HttpResponse.json<Todo>(
            {
              id: '1',
              text: 'A-server-confirmed',
              completed: false,
              createdAt: '2026-04-28T00:00:00.000Z',
            },
            { status: 200 },
          );
        }
        // body.text === 'B-optimistic'
        await bGate;
        bSettled = true;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    const seed: Todo[] = [
      { id: '1', text: 'original', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], seed);

    const { result } = renderHook(() => useUpdateTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1', text: 'A-optimistic' });
    });
    act(() => {
      result.current.mutate({ id: '1', text: 'B-optimistic' });
    });

    // Release A first; wait for its onSuccess to land in the cache.
    releaseA();
    await waitFor(() => {
      const cache = client.getQueryData<Todo[]>(['todos', 'all'])!;
      expect(cache[0]!.text).toBe('A-server-confirmed');
    });

    // Now release B. Its onError must NOT clobber A's server state.
    releaseB();
    await waitFor(() => expect(bSettled).toBe(true));
    await new Promise((r) => setTimeout(r, 30));

    const final = client.getQueryData<Todo[]>(['todos', 'all'])!;
    // A's server-confirmed text wins. Without skip-if-stale, B would have restored
    // 'A-optimistic' (B's `previous` snapshot taken after A's optimistic write) and
    // clobbered the server response.
    expect(final[0]!.text).toBe('A-server-confirmed');
  });

  it('snapshot-with-skip-if-stale: concurrent failures on different rows leave last-writer-wins state (architectural trade-off)', async () => {
    // Two rapid toggles on different rows; both fail. Per architecture's last-writer-wins
    // policy: skip-if-stale leaves the LATER mutation's snapshot as the cache state.
    // B's snapshot was post-A-optimistic, so row 1 stays in A's optimistic state until
    // onSettled invalidate triggers refetch (refetch is a separate concern; tested elsewhere).
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const seed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'b', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], seed);

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });
    act(() => {
      result.current.mutate({ id: '2', completed: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await new Promise((r) => setTimeout(r, 30));

    // Per architecture last-writer-wins: B's rollback restores B's `previous` =
    // post-A-optimistic state. Row 1 stays toggled; row 2 reverts to seed state.
    // onSettled refetch (not exercised in this hook test) would converge to server truth.
    const final = client.getQueryData<Todo[]>(['todos', 'all'])!;
    expect(final[0]!.completed).toBe(true); // row 1: phantom from A's failed optimistic
    expect(final[1]!.completed).toBe(false); // row 2: B's rollback restored seed state for this row
  });

  it('useDeleteTodo rollback restores BOTH filter caches independently', async () => {
    server.use(
      http.delete('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const allSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'b', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    const activeSeed: Todo[] = [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos', 'all'], allSeed);
    client.setQueryData<Todo[]>(['todos', 'active'], activeSeed);

    const { result } = renderHook(() => useDeleteTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toEqual(allSeed);
    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual(activeSeed);
  });
});

describe('useCreateTodo', () => {
  it('inserts an optimistic todo immediately, then replaces it with the server response', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const SERVER_ID = 'srv-deadbeef-0000-7000-8000-000000000000';
    server.use(
      http.post('/api/todos', async ({ request }) => {
        const body = (await request.json()) as { text: string };
        await gate;
        return HttpResponse.json<Todo>(
          {
            id: SERVER_ID,
            text: body.text,
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], []);

    const { result } = renderHook(() => useCreateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ text: 'buy milk' });
    });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data).toHaveLength(1);
    });

    const optimistic = client.getQueryData<Todo[]>(['todos'])![0]!;
    expect(optimistic.text).toBe('buy milk');
    expect(optimistic.id.startsWith('temp-')).toBe(true);
    expect(optimistic.id).not.toBe(SERVER_ID);

    release();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const final = client.getQueryData<Todo[]>(['todos'])!;
    expect(final).toHaveLength(1);
    expect(final[0]!.text).toBe('buy milk');
    expect(final[0]!.id).toBe(SERVER_ID);
  });

  it('rolls back to the prior cache on server error', async () => {
    server.use(
      http.post('/api/todos', () =>
        HttpResponse.json(
          { title: 'Validation failed' },
          { status: 400 },
        ),
      ),
    );

    const client = makeClient();
    const seed: Todo[] = [
      {
        id: 'a',
        text: 'pre-existing',
        completed: false,
        createdAt: '2026-04-28T00:00:00.000Z',
      },
    ];
    client.setQueryData<Todo[]>(['todos'], seed);

    const { result } = renderHook(() => useCreateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ text: 'nope' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const after = client.getQueryData<Todo[]>(['todos'])!;
    expect(after).toEqual(seed);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.post('/api/todos', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], []);

    const { result } = renderHook(() => useCreateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ text: 'x' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });
});

describe('useToggleTodo', () => {
  const seed = (completed: boolean): Todo[] => [
    {
      id: '1',
      text: 'task',
      completed,
      createdAt: '2026-04-28T00:00:00.000Z',
    },
  ];

  it('optimistically flips false → true; server response replaces in-place', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const SERVER_TODO: Todo = {
      id: '1',
      text: 'task',
      completed: true,
      createdAt: '2026-04-28T00:00:00.000Z',
    };
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(SERVER_TODO, { status: 200 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed(false));

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data?.[0]?.completed).toBe(true);
    });

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const final = client.getQueryData<Todo[]>(['todos'])!;
    expect(final).toHaveLength(1);
    expect(final[0]).toEqual(SERVER_TODO);
  });

  it('optimistically flips true → false', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          {
            id: '1',
            text: 'task',
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed(true));

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: false });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryData<Todo[]>(['todos'])![0]!.completed).toBe(false);
  });

  it('rolls back to the snapshot on server error', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const initial = seed(false);
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toEqual(initial);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed(false));

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when previous is undefined (no-op optimistic, no-op success)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          {
            id: '1',
            text: 'task',
            completed: true,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    // Intentionally do NOT seed the cache.
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    const { result } = renderHook(() => useToggleTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', completed: true });
    });

    // Cache stays undefined during onMutate (no synthesis).
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Cache must NOT have been synthesized to [] by onSuccess either —
    // otherwise a TodoList rendered later would briefly flash EmptyState.
    // The only allowed terminal state is undefined (no list query started)
    // or the result of an `invalidateQueries`-triggered refetch.
    // No useTodos consumer is mounted in this hook test, so onSettled's
    // invalidateQueries does not trigger a refetch. The cache must therefore
    // remain undefined — onSuccess and onMutate are no-ops when previous is undefined.
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();
  });
});

describe('useUpdateTodo', () => {
  const seed = (): Todo[] => [
    {
      id: '1',
      text: 'old',
      completed: false,
      createdAt: '2026-04-28T00:00:00.000Z',
    },
  ];

  it('optimistically replaces text; server response stays in cache', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const SERVER_TODO: Todo = {
      id: '1',
      text: 'new',
      completed: false,
      createdAt: '2026-04-28T00:00:00.000Z',
    };
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(SERVER_TODO, { status: 200 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'new' });
    });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data?.[0]?.text).toBe('new');
    });

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])![0]).toEqual(SERVER_TODO);
  });

  it('rolls back to the snapshot on server error', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const initial = seed();
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'new' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toEqual(initial);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'new' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when previous is undefined (no-op optimistic, no-op success)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          {
            id: '1',
            text: 'new',
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    const { result } = renderHook(() => useUpdateTodo(), {
      wrapper: wrapper(client),
    });

    act(() => {
      result.current.mutate({ id: '1', text: 'new' });
    });

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Mirrors useToggleTodo's no-synthesis contract: cache must remain undefined
    // when neither onMutate nor onSuccess found a previously-seeded cache.
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();
  });
});

describe('useDeleteTodo', () => {
  const seed = (): Todo[] => [
    { id: '1', text: 'first', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    { id: '2', text: 'second', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
  ];

  it('optimistically filters the row out of the cache; cache stays filtered after 204', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.delete('/api/todos/:id', async () => {
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data).toHaveLength(1);
      expect(data?.[0]?.id).toBe('2');
    });

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const final = client.getQueryData<Todo[]>(['todos']);
    expect(final).toHaveLength(1);
    expect(final?.[0]?.id).toBe('2');
  });

  it('rolls back the snapshot on server error', async () => {
    server.use(
      http.delete('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const initial = seed();
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toEqual(initial);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.delete('/api/todos/:id', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when previous is undefined', async () => {
    server.use(
      http.delete('/api/todos/:id', () => new HttpResponse(null, { status: 204 })),
    );

    const client = makeClient();
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();
  });

  it('treats 404 as success (idempotent retry semantics)', async () => {
    server.use(
      http.delete('/api/todos/:id', () =>
        HttpResponse.json({ title: 'Todo not found' }, { status: 404 }),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], [
      { id: '1', text: 'gone', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isError).toBe(false);
  });

  it('500 still errors normally (regression: only 404 is idempotent)', async () => {
    server.use(
      http.delete('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('retry sequence: first 500 errors → second 404 succeeds (idempotent retry)', async () => {
    let attempts = 0;
    server.use(
      http.delete('/api/todos/:id', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json({ title: 'Todo not found' }, { status: 404 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate({ id: '1' });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    act(() => {
      result.current.mutate({ id: '1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(attempts).toBe(2);
  });
});

describe('useClearCompleted', () => {
  const mixedSeed = (): Todo[] => [
    { id: 'a1', text: 'active 1', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    { id: 'c1', text: 'completed 1', completed: true,  createdAt: '2026-04-28T00:00:01.000Z' },
    { id: 'a2', text: 'active 2', completed: false, createdAt: '2026-04-28T00:00:02.000Z' },
    { id: 'c2', text: 'completed 2', completed: true,  createdAt: '2026-04-28T00:00:03.000Z' },
  ];
  const completedOnlySeed = (): Todo[] => [
    { id: 'c1', text: 'completed 1', completed: true, createdAt: '2026-04-28T00:00:01.000Z' },
    { id: 'c2', text: 'completed 2', completed: true, createdAt: '2026-04-28T00:00:03.000Z' },
  ];
  const activeOnlySeed = (): Todo[] => [
    { id: 'a1', text: 'active 1', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    { id: 'a2', text: 'active 2', completed: false, createdAt: '2026-04-28T00:00:02.000Z' },
  ];

  it('optimistically removes completed rows across all and completed caches; both stay filtered after 204', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.delete('/api/todos', async () => {
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], mixedSeed());
    client.setQueryData<Todo[]>(['todos', 'completed'], completedOnlySeed());

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => {
      const all = client.getQueryData<Todo[]>(['todos', 'all']);
      expect(all?.map((t) => t.id)).toEqual(['a1', 'a2']);
    });
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toEqual([]);

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])?.map((t) => t.id)).toEqual([
      'a1',
      'a2',
    ]);
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toEqual([]);
  });

  it('optimistic write is a no-op on the active-only cache (filter has no completed rows)', async () => {
    server.use(
      http.delete('/api/todos', () => new HttpResponse(null, { status: 204 })),
    );

    const client = makeClient();
    const seed = activeOnlySeed();
    client.setQueryData<Todo[]>(['todos', 'active'], seed);

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'active'])).toEqual(seed);
  });

  it('rolls back BOTH caches independently on server error', async () => {
    server.use(
      http.delete('/api/todos', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    const allInit = mixedSeed();
    const completedInit = completedOnlySeed();
    client.setQueryData<Todo[]>(['todos', 'all'], allInit);
    client.setQueryData<Todo[]>(['todos', 'completed'], completedInit);

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toEqual(allInit);
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toEqual(completedInit);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.delete('/api/todos', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], mixedSeed());

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when no previous cache is seeded', async () => {
    server.use(
      http.delete('/api/todos', () => new HttpResponse(null, { status: 204 })),
    );

    const client = makeClient();
    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toBeUndefined();
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toBeUndefined();

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos', 'all'])).toBeUndefined();
    expect(client.getQueryData<Todo[]>(['todos', 'completed'])).toBeUndefined();
  });

  it('issues DELETE to /api/todos?completed=true exactly (URL fidelity)', async () => {
    let capturedUrl: string | null = null;
    server.use(
      http.delete('/api/todos', ({ request }) => {
        const url = new URL(request.url);
        capturedUrl = url.pathname + url.search;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], mixedSeed());

    const { result } = renderHook(() => useClearCompleted(), { wrapper: wrapper(client) });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(capturedUrl).toBe('/api/todos?completed=true');
  });
});
