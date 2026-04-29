# Story 2.1 Review Bundle

Complete review surface for Story 2.1 (`user-can-mark-a-todo-complete-or-incomplete`). All 10 changes are extensions to existing files (no NEW files). The diff below shows full final contents for files where most of the body is new in 2.1, and just the 2.1-added sections for files where most of the body pre-existed.

For context: Story 1.4 wired the React Query stack and `useCreateTodo`. Story 1.5 added the loading state and persistence regression tests. Story 2.1's job is to add the **toggle complete/incomplete** flow end-to-end: a `PATCH /todos/:id` endpoint, a `useToggleTodo` hook mirroring 1.4's optimistic pattern, and a `TodoItem` that gains a checkbox + label association + completed styling.

`package-lock.json` is omitted (no dep changes in 2.1).

---

## MODIFIED: packages/shared/src/types.ts (added `UpdateTodoRequest`)

```ts
export interface Todo {
  id: string;
  text: string;
  completed: boolean;
  createdAt: string;
}

export interface CreateTodoRequest {
  text: string;
}

// === NEW IN 2.1 ===
export interface UpdateTodoRequest {
  text?: string;
  completed?: boolean;
}
// === END NEW ===

export interface ProblemDetail {
  title: string;
  detail?: string;
  errors?: { path: string; message: string }[];
}
```

---

## MODIFIED: packages/shared/src/schemas.ts (added `UpdateTodoSchema`)

```ts
import { z } from 'zod';

export const TodoTextSchema = z
  .string()
  .min(1, 'Text cannot be empty')
  .transform((v) => v.trim())
  .refine((v) => v.length > 0, {
    message: 'Text cannot be only whitespace',
  });

export const CreateTodoSchema = z.object({
  text: TodoTextSchema,
});

export type CreateTodoInput = z.infer<typeof CreateTodoSchema>;

// === NEW IN 2.1 ===
export const UpdateTodoSchema = z
  .object({
    text: TodoTextSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => v.text !== undefined || v.completed !== undefined, {
    message: 'At least one of text or completed must be provided',
  });

export type UpdateTodoInput = z.infer<typeof UpdateTodoSchema>;
// === END NEW ===
```

---

## MODIFIED: apps/api/src/db/todo-repository.ts (added `update(id, patch): Todo | null`)

Full file shown — the `update` implementation and the new prepared statements are the 2.1 additions; everything else is unchanged from 1.5.

```ts
import { uuidv7 } from 'uuidv7';
import type { CreateTodoRequest, Todo, UpdateTodoRequest } from '@todo/shared';
import type { Db } from './connection.js';

interface TodoRow {
  id: string;
  text: string;
  completed: 0 | 1;
  created_at: string;
}

const toApi = (row: TodoRow): Todo => ({
  id: row.id,
  text: row.text,
  completed: row.completed === 1,
  createdAt: row.created_at,
});

export interface TodoRepository {
  create(input: CreateTodoRequest): Todo;
  list(): Todo[];
  update(id: string, patch: UpdateTodoRequest): Todo | null;
}

export function todoRepository(db: Db): TodoRepository {
  const insertStmt = db.prepare(
    `INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, 0, ?)`,
  );
  const listStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos ORDER BY created_at ASC, id ASC`,
  );
  const selectStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos WHERE id = ?`,
  );
  const updateTextStmt = db.prepare(
    `UPDATE todos SET text = ? WHERE id = ?`,
  );
  const updateCompletedStmt = db.prepare(
    `UPDATE todos SET completed = ? WHERE id = ?`,
  );
  const updateBothStmt = db.prepare(
    `UPDATE todos SET text = ?, completed = ? WHERE id = ?`,
  );

  return {
    create(input) {
      const id = uuidv7();
      const text = input.text.trim();
      const createdAt = new Date().toISOString();
      insertStmt.run(id, text, createdAt);
      return { id, text, completed: false, createdAt };
    },
    list() {
      return (listStmt.all() as TodoRow[]).map(toApi);
    },
    // === NEW IN 2.1 ===
    update(id, patch) {
      const existing = selectStmt.get(id) as TodoRow | undefined;
      if (!existing) return null;

      const trimmedText = patch.text === undefined ? undefined : patch.text.trim();
      const completedFlag = patch.completed === undefined ? undefined : (patch.completed ? 1 : 0);

      if (trimmedText !== undefined && completedFlag !== undefined) {
        updateBothStmt.run(trimmedText, completedFlag, id);
      } else if (trimmedText !== undefined) {
        updateTextStmt.run(trimmedText, id);
      } else if (completedFlag !== undefined) {
        updateCompletedStmt.run(completedFlag, id);
      }

      const updated = selectStmt.get(id) as TodoRow;
      return toApi(updated);
    },
    // === END NEW ===
  };
}
```

---

## MODIFIED: apps/api/src/db/todo-repository.test.ts (added 7 `update` tests)

Only the 2.1-added describe block shown; everything in `describe('todoRepository.create')` and `describe('todoRepository.list')` is unchanged from 1.5.

```ts
describe('todoRepository.update', () => {
  it('flips completed false → true and returns the updated Todo', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'task' });
    expect(created.completed).toBe(false);

    const updated = repo.update(created.id, { completed: true });

    expect(updated).not.toBeNull();
    expect(updated!.id).toBe(created.id);
    expect(updated!.text).toBe('task');
    expect(updated!.completed).toBe(true);
    expect(updated!.createdAt).toBe(created.createdAt);
  });

  it('flips completed true → false', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'task' });
    repo.update(created.id, { completed: true });

    const updated = repo.update(created.id, { completed: false });
    expect(updated!.completed).toBe(false);
  });

  it('updates text only and preserves completed and createdAt', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'old' });
    repo.update(created.id, { completed: true });

    const updated = repo.update(created.id, { text: 'new' });

    expect(updated!.text).toBe('new');
    expect(updated!.completed).toBe(true);
    expect(updated!.createdAt).toBe(created.createdAt);
  });

  it('trims whitespace from text on update', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'old' });

    const updated = repo.update(created.id, { text: '  trimmed  ' });

    expect(updated!.text).toBe('trimmed');

    const row = db
      .prepare(`SELECT text FROM todos WHERE id = ?`)
      .get(created.id) as { text: string };
    expect(row.text).toBe('trimmed');
  });

  it('updates text and completed atomically when both are provided', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'old' });

    const updated = repo.update(created.id, { text: 'new', completed: true });

    expect(updated!.text).toBe('new');
    expect(updated!.completed).toBe(true);
  });

  it('returns null when no row matches the id (and inserts/modifies nothing)', () => {
    const repo = todoRepository(db);
    repo.create({ text: 'existing' });
    const before = db.prepare(`SELECT COUNT(*) AS n FROM todos`).get() as { n: number };

    const result = repo.update('00000000-0000-7000-8000-000000000000', { completed: true });

    expect(result).toBeNull();
    const after = db.prepare(`SELECT COUNT(*) AS n FROM todos`).get() as { n: number };
    expect(after.n).toBe(before.n);
  });

  it('rejects empty text at the DB CHECK boundary (defense in depth)', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'old' });

    expect(() => repo.update(created.id, { text: '' })).toThrow();

    const row = db.prepare(`SELECT text FROM todos WHERE id = ?`).get(created.id) as { text: string };
    expect(row.text).toBe('old');
  });
});
```

---

## MODIFIED: apps/api/src/routes/todos.ts (added `PATCH /todos/:id`)

Full file shown — short enough.

```ts
import type { FastifyPluginAsync } from 'fastify';
import { CreateTodoSchema, UpdateTodoSchema } from '@todo/shared';
import { todoRepository } from '../db/todo-repository.js';

export const todosRoute: FastifyPluginAsync = async (app) => {
  const repo = todoRepository(app.db);

  app.get('/todos', async () => repo.list());

  app.post('/todos', async (request, reply) => {
    const parsed = CreateTodoSchema.parse(request.body);
    const todo = repo.create(parsed);
    reply.status(201);
    return todo;
  });

  // === NEW IN 2.1 ===
  app.patch<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
    const parsed = UpdateTodoSchema.parse(request.body);
    const updated = repo.update(request.params.id, parsed);
    if (!updated) {
      reply.status(404).send({ title: 'Todo not found' });
      return;
    }
    return updated;
  });
  // === END NEW ===
};
```

---

## MODIFIED: apps/api/src/routes/todos.test.ts (added 7 PATCH integration tests)

Only the 2.1-added describe block shown.

```ts
describe('PATCH /todos/:id', () => {
  async function createTodo(text = 'task'): Promise<{ id: string; text: string; completed: boolean; createdAt: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text },
    });
    return res.json();
  }

  it('flips completed false → true and returns 200 with the updated Todo', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { completed: true },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.id).toBe(created.id);
    expect(body.text).toBe(created.text);
    expect(body.completed).toBe(true);
    expect(body.createdAt).toBe(created.createdAt);
  });

  it('flips completed true → false', async () => {
    const created = await createTodo();
    await app.inject({ method: 'PATCH', url: `/todos/${created.id}`, payload: { completed: true } });

    const res = await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { completed: false },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().completed).toBe(false);
  });

  it('updates text and preserves completed + createdAt', async () => {
    const created = await createTodo('old');
    await app.inject({ method: 'PATCH', url: `/todos/${created.id}`, payload: { completed: true } });

    const res = await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { text: 'edited' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.text).toBe('edited');
    expect(body.completed).toBe(true);
    expect(body.createdAt).toBe(created.createdAt);
  });

  it('returns 404 + Problem-Details on unknown id', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/todos/00000000-0000-7000-8000-000000000000',
      payload: { completed: true },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBeTruthy();
  });

  it('returns 400 on empty patch body {}', async () => {
    const created = await createTodo();

    const res = await app.inject({ method: 'PATCH', url: `/todos/${created.id}`, payload: {} });

    expect(res.statusCode).toBe(400);
    expect(res.json().title).toBeTruthy();
  });

  it('returns 400 + errors[0].path === "completed" when completed is wrong type', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { completed: 'yes' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('completed');
  });

  it('returns 400 when text is empty (after trim)', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { text: '   ' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].path).toBe('text');
  });
});
```

---

## MODIFIED: apps/web/src/api/todos.ts (added `useToggleTodo`)

Full file shown — `useTodos` and `useCreateTodo` are unchanged from 1.5; `useToggleTodo` is new.

```ts
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { CreateTodoRequest, Todo } from '@todo/shared';
import { apiFetch } from './client';

interface ToggleInput {
  id: string;
  completed: boolean;
}

interface ToggleContext {
  previous: Todo[] | undefined;
}

export const todosQueryKey = ['todos'] as const;

export function useTodos() {
  return useQuery({
    queryKey: todosQueryKey,
    queryFn: () => apiFetch<Todo[]>('/todos'),
  });
}

interface CreateContext {
  previous: Todo[] | undefined;
  optimisticId: string | null;
}

export function useCreateTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, CreateTodoRequest, CreateContext>({
    mutationFn: (input) =>
      apiFetch<Todo>('/todos', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    retry: false,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) {
        return { previous, optimisticId: null };
      }
      const optimisticId = `temp-${crypto.randomUUID()}`;
      const optimistic: Todo = {
        id: optimisticId,
        text: input.text,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      queryClient.setQueryData<Todo[]>(todosQueryKey, [...previous, optimistic]);
      return { previous, optimisticId };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server, _input, context) => {
      if (!context || context.optimisticId === null) return;
      const optimisticId = context.optimisticId;
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === optimisticId ? server : t)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}

// === NEW IN 2.1 ===
export function useToggleTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, ToggleInput, ToggleContext>({
    mutationFn: ({ id, completed }) =>
      apiFetch<Todo>(`/todos/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    retry: false,
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };

      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === id ? { ...t, completed } : t)),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server) => {
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === server.id ? server : t)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
// === END NEW ===
```

---

## MODIFIED: apps/web/src/api/todos.test.tsx (added 5 `useToggleTodo` tests)

Only the 2.1-added describe block shown.

```tsx
describe('useToggleTodo', () => {
  const seed = (completed: boolean): Todo[] => [
    { id: '1', text: 'task', completed, createdAt: '2026-04-28T00:00:00.000Z' },
  ];

  it('optimistically flips false → true; server response replaces in-place', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const SERVER_TODO: Todo = { id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' };
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(SERVER_TODO, { status: 200 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed(false));

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', completed: true }); });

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
        HttpResponse.json<Todo>({ id: '1', text: 'task', completed: false, createdAt: '2026-04-28T00:00:00.000Z' }, { status: 200 }),
      ),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed(true));

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', completed: false }); });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryData<Todo[]>(['todos'])![0]!.completed).toBe(false);
  });

  it('rolls back to the snapshot on server error', async () => {
    server.use(
      http.patch('/api/todos/:id', () => HttpResponse.json({ title: 'boom' }, { status: 500 })),
    );

    const client = makeClient();
    const initial = seed(false);
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', completed: true }); });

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

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', completed: true }); });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when previous is undefined (no-op optimistic)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>({ id: '1', text: 'task', completed: true, createdAt: '2026-04-28T00:00:00.000Z' }, { status: 200 }),
      ),
    );

    const client = makeClient();
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    const { result } = renderHook(() => useToggleTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', completed: true }); });

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
```

---

## MODIFIED: apps/web/src/components/TodoItem.tsx (rewrote — adds checkbox + label + completed styling)

Was a pure-presentational `<li>{todo.text}</li>` in 1.4. Story 2.1 makes it interactive.

```tsx
import type { Todo } from '@todo/shared';
import { useToggleTodo } from '../api/todos';

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const inputId = `todo-${todo.id}-completed`;

  const completedClasses = todo.completed
    ? 'line-through text-neutral-500'
    : 'text-neutral-900';

  return (
    <li className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base">
      <input
        id={inputId}
        type="checkbox"
        checked={todo.completed}
        onChange={() => toggle.mutate({ id: todo.id, completed: !todo.completed })}
        className="h-5 w-5 cursor-pointer accent-neutral-700"
      />
      <label
        htmlFor={inputId}
        className={`flex-1 cursor-pointer ${completedClasses}`}
      >
        {todo.text}
      </label>
    </li>
  );
}
```

Note on contrast: `text-neutral-500` (`#737373`) on `bg-white` measures **4.83:1**, which passes WCAG AA for normal text (needs 4.5:1). The initial draft used `text-neutral-400` but that's only ~2.85:1 — caught and corrected before completion.

---

## MODIFIED: apps/web/src/components/TodoItem.test.tsx (rewrote — covers new interactive surface)

Full file shown — completely rewritten from 1.4's purely-presentational test set.

```tsx
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoItem } from './TodoItem';

const baseTodo: Todo = {
  id: '1',
  text: 'buy milk',
  completed: false,
  createdAt: '2026-04-28T00:00:00.000Z',
};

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
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ul>{ui}</ul>
      </QueryClientProvider>,
    ),
  };
}

describe('TodoItem', () => {
  it('renders the todo text inside an <li>', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('buy milk');
  });

  it('exposes exactly one interactive control: the completed-checkbox (no buttons in 2.1)', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(1);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('renders an unchecked checkbox when completed is false', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
  });

  it('renders a checked checkbox when completed is true', () => {
    renderWithClient(<TodoItem todo={{ ...baseTodo, completed: true }} />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it('applies line-through and muted color when completed is true; absent when false', () => {
    const { rerender, client } = renderWithClient(<TodoItem todo={baseTodo} />);
    const labelActive = screen.getByText('buy milk');
    expect(labelActive.className).toContain('text-neutral-900');
    expect(labelActive.className).not.toContain('line-through');

    rerender(
      <QueryClientProvider client={client}>
        <ul>
          <TodoItem todo={{ ...baseTodo, completed: true }} />
        </ul>
      </QueryClientProvider>,
    );
    const labelDone = screen.getByText('buy milk');
    expect(labelDone.className).toContain('line-through');
    expect(labelDone.className).toContain('text-neutral-500');
  });

  it('clicking the unchecked checkbox triggers PATCH with { completed: true }', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? false },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(body).toEqual({ completed: true }));
  });

  it('clicking the checked checkbox triggers PATCH with { completed: false }', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? true },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={{ ...baseTodo, completed: true }} />);
    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(body).toEqual({ completed: false }));
  });

  it('clicking the label text also toggles the checkbox (label-for association)', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? false },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));

    await waitFor(() => expect(body).toEqual({ completed: true }));
  });
});
```

---

## End of bundle.

Story spec: `_bmad-output/implementation-artifacts/2-1-user-can-mark-a-todo-complete-or-incomplete.md`.

Architecture / PRD references: `_bmad-output/planning-artifacts/architecture.md` (PATCH endpoint at line 270, AR23 translation, AR24 React Query, AR25 onMutate/onError/onSuccess pattern, AR26 retry-disabled, "TodoItem self-contained" at line 703), `_bmad-output/planning-artifacts/prd.md` (FR3 toggle, FR11 visual distinction, FR16 immediate visual feedback).

Pre-existing files this story builds on (NOT under review here): `apps/web/src/components/TodoList.tsx` (consumes `TodoItem`), `apps/web/src/components/TodoApp.tsx`, `apps/api/src/db/connection.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/error-handler.ts`, `apps/web/src/api/client.ts`, `apps/web/src/test/msw/{handlers.ts,server.ts}`, `apps/web/src/test/setup.ts`.
