import { useState } from 'react';
import type { FilterValue } from '@todo/shared';
import { useTodos } from '../api/todos';
import { ClearCompletedButton } from './ClearCompletedButton';
import { FilterBar } from './FilterBar';
import { NewTodoInput } from './NewTodoInput';
import { TodoList } from './TodoList';

export function TodoApp() {
  const [filter, setFilter] = useState<FilterValue>('all');
  // The 'all' subscription drives ClearCompletedButton's disabled-state independently
  // of the visible filter. When filter === 'all', React Query dedupes with TodoList's
  // own subscription on the same key.
  const allTodos = useTodos('all');
  const hasCompleted = (allTodos.data ?? []).some((t) => t.completed);

  return (
    <main
      aria-label="Todo list"
      className="flex min-h-screen flex-col items-center bg-neutral-50 px-4 py-12"
    >
      <div className="w-full max-w-md">
        <h1 className="mb-6 text-center text-2xl font-semibold text-neutral-900">
          Todos
        </h1>
        <NewTodoInput />
        <FilterBar selected={filter} onChange={setFilter} />
        <TodoList filter={filter} />
        <ClearCompletedButton disabled={!hasCompleted} />
      </div>
    </main>
  );
}
