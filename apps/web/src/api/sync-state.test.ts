import { describe, it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { useToggleTodo } from './todos';
import { useTodoSyncState } from './sync-state';

function makeClient() {
  return new QueryClient({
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
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

describe('useTodoSyncState', () => {
  it("returns 'synced' when no mutations exist for the id", () => {
    const client = makeClient();
    const { result } = renderHook(() => useTodoSyncState('1'), {
      wrapper: wrapper(client),
    });
    expect(result.current).toBe('synced');
  });

  it("returns 'pending' while a useToggleTodo mutation for this id is in-flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(
          { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], [
      { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result: toggle } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });
    const { result: syncState } = renderHook(() => useTodoSyncState('1'), {
      wrapper: wrapper(client),
    });

    expect(syncState.current).toBe('synced');

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(syncState.current).toBe('pending'));

    release();
    await waitFor(() => expect(toggle.current.isSuccess).toBe(true));
    await waitFor(() => expect(syncState.current).toBe('synced'));
  });

  it("returns 'error' after the latest mutation for this id settles with 500", async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], [
      { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result: toggle } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });
    const { result: syncState } = renderHook(() => useTodoSyncState('1'), {
      wrapper: wrapper(client),
    });

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(toggle.current.isError).toBe(true));
    await waitFor(() => expect(syncState.current).toBe('error'));
  });

  it("returns 'synced' after a failed mutation is followed by a successful retry", async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo>(
          { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], [
      { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result: toggle } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });
    const { result: syncState } = renderHook(() => useTodoSyncState('1'), {
      wrapper: wrapper(client),
    });

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });
    await waitFor(() => expect(syncState.current).toBe('error'));

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });
    await waitFor(() => expect(toggle.current.isSuccess).toBe(true));
    await waitFor(() => expect(syncState.current).toBe('synced'));
  });

  it("returns 'pending' even when a prior mutation for the same id errored (pending wins)", async () => {
    let attempts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        await gate;
        return HttpResponse.json<Todo>(
          { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        );
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], [
      { id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ]);

    const { result: toggle } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });
    const { result: syncState } = renderHook(() => useTodoSyncState('1'), {
      wrapper: wrapper(client),
    });

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });
    await waitFor(() => expect(syncState.current).toBe('error'));

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });
    await waitFor(() => expect(syncState.current).toBe('pending'));

    release();
    await waitFor(() => expect(toggle.current.isSuccess).toBe(true));
  });

  it('filter isolation: a mutation on a different id does not change this id state', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos', 'all'], [
      { id: '1', text: 'a', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'b', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ]);

    const { result: toggle } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });
    const { result: syncStateB } = renderHook(() => useTodoSyncState('2'), {
      wrapper: wrapper(client),
    });

    act(() => {
      toggle.current.mutate({ id: '1', completed: true });
    });

    await waitFor(() => expect(toggle.current.isError).toBe(true));

    expect(syncStateB.current).toBe('synced');
  });
});
