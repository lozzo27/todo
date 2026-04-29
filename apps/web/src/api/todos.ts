import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { CreateTodoRequest, FilterValue, Todo } from '@todo/shared';
import { ApiError, apiFetch } from './client';

interface ToggleInput {
  id: string;
  completed: boolean;
}

interface UpdateInput {
  id: string;
  text: string;
}

interface DeleteInput {
  id: string;
}

interface MultiCacheContext {
  previous: Array<[QueryKey, Todo[] | undefined]>;
  // Records the post-optimistic cache state per key; rollback skips a key
  // whose current state no longer matches (newer mutation wrote it; last-writer-wins).
  // Architecture: snapshot-with-skip-if-stale (resolved 2026-04-29).
  optimisticTarget: Map<string, Todo[] | undefined>;
}

interface CreateContext extends MultiCacheContext {
  optimisticId: string | null;
}

export const todosQueryKey = ['todos'] as const;

export function useTodos(filter: FilterValue = 'all') {
  return useQuery({
    queryKey: [...todosQueryKey, filter] as const,
    queryFn: () =>
      apiFetch<Todo[]>(filter === 'all' ? '/todos' : `/todos?filter=${filter}`),
  });
}

function snapshotTodosCaches(
  queryClient: ReturnType<typeof useQueryClient>,
): Array<[QueryKey, Todo[] | undefined]> {
  return queryClient.getQueriesData<Todo[]>({ queryKey: todosQueryKey });
}

function recordOptimisticTarget(
  queryClient: ReturnType<typeof useQueryClient>,
): Map<string, Todo[] | undefined> {
  const entries = queryClient.getQueriesData<Todo[]>({ queryKey: todosQueryKey });
  return new Map(entries.map(([key, data]) => [JSON.stringify(key), data]));
}

function restoreTodosCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  context: MultiCacheContext,
): void {
  for (const [key, snapshot] of context.previous) {
    const current = queryClient.getQueryData<Todo[]>(key);
    const target = context.optimisticTarget.get(JSON.stringify(key));
    if (current === target) {
      queryClient.setQueryData<Todo[]>(key, snapshot);
    }
    // else: a newer mutation has updated this cache; last-writer-wins.
  }
}

function hasAnySeededCache(
  previous: Array<[QueryKey, Todo[] | undefined]>,
): boolean {
  return previous.some(([, data]) => data !== undefined);
}

export function useCreateTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, CreateTodoRequest, CreateContext>({
    mutationKey: [...todosQueryKey],
    gcTime: 0,
    mutationFn: (input) =>
      apiFetch<Todo>('/todos', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    retry: false,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);

      // Skip optimistic insert when no list query has been started.
      // Otherwise we'd synthesize a cache from nothing and short-circuit
      // the first real fetch.
      if (!hasAnySeededCache(previous)) {
        return {
          previous,
          optimisticTarget: recordOptimisticTarget(queryClient),
          optimisticId: null,
        };
      }

      const optimisticId = `temp-${crypto.randomUUID()}`;
      const optimistic: Todo = {
        id: optimisticId,
        text: input.text,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? [...current, optimistic] : current),
      );
      return {
        previous,
        optimisticTarget: recordOptimisticTarget(queryClient),
        optimisticId,
      };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    onSuccess: (server, _input, context) => {
      if (!context || context.optimisticId === null) return;
      const optimisticId = context.optimisticId;
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) =>
          current
            ? current.map((t) => (t.id === optimisticId ? server : t))
            : current,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

export function useUpdateTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, UpdateInput, MultiCacheContext>({
    mutationKey: [...todosQueryKey],
    gcTime: 0,
    mutationFn: ({ id, text }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ text }),
      }),
    retry: false,
    onMutate: async ({ id, text }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);
      if (!hasAnySeededCache(previous)) {
        return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
      }

      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) =>
          current
            ? current.map((t) => (t.id === id ? { ...t, text } : t))
            : current,
      );
      return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    onSuccess: (server, input, context) => {
      if (!context || !hasAnySeededCache(context.previous)) return;
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) =>
          current
            ? current.map((t) => (t.id === input.id ? server : t))
            : current,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

export function useToggleTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, ToggleInput, MultiCacheContext>({
    mutationKey: [...todosQueryKey],
    gcTime: 0,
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
        return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
      }

      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) =>
          current
            ? current.map((t) => (t.id === id ? { ...t, completed } : t))
            : current,
      );
      return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    onSuccess: (server, input, context) => {
      if (!context || !hasAnySeededCache(context.previous)) return;
      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) =>
          current
            ? current.map((t) => (t.id === input.id ? server : t))
            : current,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

export function useDeleteTodo() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, DeleteInput, MultiCacheContext>({
    mutationKey: [...todosQueryKey],
    gcTime: 0,
    mutationFn: async ({ id }) => {
      try {
        await apiFetch<void>(`/todos/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 404) {
          // Idempotent: row already gone server-side (another tab, prior
          // successful retry). Treat as success so the row stays removed.
          return;
        }
        throw err;
      }
    },
    retry: false,
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);
      if (!hasAnySeededCache(previous)) {
        return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
      }

      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? current.filter((t) => t.id !== id) : current),
      );
      return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    // No onSuccess cache write: optimistic removal IS the final state for delete.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

export function useClearCompleted() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, void, MultiCacheContext>({
    mutationKey: [...todosQueryKey],
    gcTime: 0,
    mutationFn: () =>
      apiFetch<void>('/todos?completed=true', { method: 'DELETE' }),
    retry: false,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = snapshotTodosCaches(queryClient);
      if (!hasAnySeededCache(previous)) {
        return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
      }

      queryClient.setQueriesData<Todo[]>(
        { queryKey: todosQueryKey },
        (current) => (current ? current.filter((t) => !t.completed) : current),
      );
      return { previous, optimisticTarget: recordOptimisticTarget(queryClient) };
    },
    onError: (_err, _input, context) => {
      if (context) restoreTodosCaches(queryClient, context);
    },
    // No onSuccess cache write: optimistic removal IS the final state for bulk clear.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
