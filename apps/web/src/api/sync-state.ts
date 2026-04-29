import { useMutationState } from '@tanstack/react-query';

export type TodoSyncState = 'synced' | 'pending' | 'error';

interface MutationStateSnapshot {
  status: 'idle' | 'pending' | 'success' | 'error';
  submittedAt: number;
}

export function useTodoSyncState(id: string): TodoSyncState {
  // Per-mutation `mutationKey: ['todos', id]` cannot be set via mutate's options
  // arg (MutateOptions excludes mutationKey in TanStack Query v5). Hooks set
  // `mutationKey: ['todos']` at the hook level; the predicate filter narrows by
  // matching `variables.id` so each todo's sync state isolates per id.
  // Note: useCreateTodo variables is `{ text }` (no id), so create-in-flight
  // state does not surface here — by design (Story 4.2 owns new-todo sync).
  const states = useMutationState<MutationStateSnapshot>({
    filters: {
      mutationKey: ['todos'],
      predicate: (mutation) => {
        const vars = mutation.state.variables;
        return (
          typeof vars === 'object' &&
          vars !== null &&
          'id' in vars &&
          (vars as { id: unknown }).id === id
        );
      },
    },
    select: (mutation) => ({
      status: mutation.state.status,
      submittedAt: mutation.state.submittedAt,
    }),
  });

  if (states.some((s) => s.status === 'pending')) return 'pending';

  // Sort terminals by submittedAt descending so most-recent wins, regardless of
  // useMutationState's internal array order (insertion order is undocumented).
  const terminals = states
    .filter((s) => s.status === 'success' || s.status === 'error')
    .sort((a, b) => b.submittedAt - a.submittedAt);

  if (terminals.length === 0) return 'synced';
  return terminals[0]!.status === 'error' ? 'error' : 'synced';
}
