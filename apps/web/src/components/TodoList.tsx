import type { FilterValue } from '@todo/shared';
import { useTodos } from '../api/todos';
import { EmptyState } from './EmptyState';
import { LoadingState } from './LoadingState';
import { TodoItem } from './TodoItem';

export interface TodoListProps {
  filter: FilterValue;
}

export function TodoList({ filter }: TodoListProps) {
  const { data, isLoading, isError } = useTodos(filter);

  if (isLoading) return <LoadingState />;
  if (isError && !data) return null;
  if (!data || data.length === 0) return <EmptyState />;

  return (
    <ul className="mt-6 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
      {data.map((todo) => (
        <TodoItem key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}
