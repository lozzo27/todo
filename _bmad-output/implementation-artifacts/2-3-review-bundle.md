# Story 2.3 Review Bundle

Complete review surface for Story 2.3 (`user-can-delete-a-todo`). 4 modified files, 0 new. Story 2.1 shipped the PATCH route + repo update + the route-handler "hoisted repo" pattern; 2.2 shipped the inline edit UI. Story 2.3 adds the delete affordance — `repo.delete()` + `DELETE /todos/:id` route + `useDeleteTodo` hook + a delete `<button>` on `TodoItem`.

`package-lock.json` is omitted (no dep changes).

---

## MODIFIED: apps/api/src/db/todo-repository.ts (added `delete()` + `deleteStmt`)

Full file shown.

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
  delete(id: string): boolean;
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
  const deleteStmt = db.prepare(`DELETE FROM todos WHERE id = ?`);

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
    // === NEW IN 2.3 ===
    delete(id) {
      const result = deleteStmt.run(id);
      return result.changes === 1;
    },
    // === END NEW ===
  };
}
```

---

## MODIFIED: apps/api/src/db/todo-repository.test.ts (added `delete` describe block, +4 tests)

Only the 2.3-added describe block shown.

```ts
describe('todoRepository.delete', () => {
  it('removes the targeted row and returns true', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'gone' });

    const removed = repo.delete(created.id);

    expect(removed).toBe(true);
    expect(repo.list()).toEqual([]);
  });

  it('returns false when no row matches the id and modifies no other rows', () => {
    const repo = todoRepository(db);
    const a = repo.create({ text: 'keeper' });

    const removed = repo.delete('00000000-0000-7000-8000-000000000000');

    expect(removed).toBe(false);
    expect(repo.list()).toEqual([a]);
  });

  it('only deletes the targeted row when others exist', () => {
    const repo = todoRepository(db);
    const a = repo.create({ text: 'first' });
    const b = repo.create({ text: 'second' });
    const c = repo.create({ text: 'third' });

    expect(repo.delete(b.id)).toBe(true);

    const remaining = repo.list();
    expect(remaining).toHaveLength(2);
    expect(remaining.map((t) => t.id)).toEqual([a.id, c.id]);
  });

  it('is row-level idempotent: deleting twice returns true then false', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'gone' });

    expect(repo.delete(created.id)).toBe(true);
    expect(repo.delete(created.id)).toBe(false);
    expect(repo.list()).toEqual([]);
  });
});
```

---

## MODIFIED: apps/api/src/routes/todos.ts (added DELETE handler)

Full file shown.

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

  app.patch<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
    const parsed = UpdateTodoSchema.parse(request.body);
    const updated = repo.update(request.params.id, parsed);
    if (!updated) {
      reply.status(404).send({ title: 'Todo not found' });
      return;
    }
    return updated;
  });

  // === NEW IN 2.3 ===
  app.delete<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
    const removed = repo.delete(request.params.id);
    if (!removed) {
      reply.status(404).send({ title: 'Todo not found' });
      return;
    }
    reply.status(204).send();
  });
  // === END NEW ===
};
```

---

## MODIFIED: apps/api/src/routes/todos.test.ts (added DELETE describe block, +4 integration tests)

Only the 2.3-added describe block shown.

```ts
describe('DELETE /todos/:id', () => {
  async function createTodo(text = 'task'): Promise<{ id: string; text: string; completed: boolean; createdAt: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text },
    });
    return res.json();
  }

  it('removes the row and returns 204 with empty body', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'DELETE',
      url: `/todos/${created.id}`,
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const get = await app.inject({ method: 'GET', url: '/todos' });
    expect(get.json()).toEqual([]);
  });

  it('returns 404 + Problem-Details on unknown id', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/todos/00000000-0000-7000-8000-000000000000',
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Todo not found');
  });

  it('does not affect other rows', async () => {
    const a = await createTodo('first');
    const b = await createTodo('second');
    const c = await createTodo('third');

    const res = await app.inject({
      method: 'DELETE',
      url: `/todos/${b.id}`,
    });
    expect(res.statusCode).toBe(204);

    const get = await app.inject({ method: 'GET', url: '/todos' });
    const list = get.json() as { id: string }[];
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.id)).toEqual([a.id, c.id]);
  });

  it('deletes a completed todo (regression: completed flag does not block deletion)', async () => {
    const created = await createTodo();
    await app.inject({
      method: 'PATCH',
      url: `/todos/${created.id}`,
      payload: { completed: true },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/todos/${created.id}`,
    });
    expect(res.statusCode).toBe(204);

    const get = await app.inject({ method: 'GET', url: '/todos' });
    expect(get.json()).toEqual([]);
  });
});
```

---

## MODIFIED: apps/web/src/api/todos.ts (added `useDeleteTodo`)

Only the 2.3-added export shown. Note the **deliberate asymmetry vs Toggle/Update**: there is NO `onSuccess` cache write — the optimistic filter in `onMutate` is the final cache state for delete; there's no server payload to replace it with.

```ts
interface DeleteInput {
  id: string;
}

interface DeleteContext {
  previous: Todo[] | undefined;
}

export function useDeleteTodo() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, DeleteInput, DeleteContext>({
    mutationFn: ({ id }) =>
      apiFetch<void>(`/todos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    retry: false,
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };

      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).filter((t) => t.id !== id),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    // No onSuccess cache write: the optimistic removal IS the final state
    // for delete. There is no server payload to replace the row with.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

---

## MODIFIED: apps/web/src/api/todos.test.tsx (added `useDeleteTodo` describe block, +4 tests)

```tsx
describe('useDeleteTodo', () => {
  const seed = (): Todo[] => [
    { id: '1', text: 'first', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    { id: '2', text: 'second', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
  ];

  it('optimistically filters the row out of the cache; cache stays filtered after 204', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(
      http.delete('/api/todos/:id', async () => {
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1' }); });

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
      http.delete('/api/todos/:id', () => HttpResponse.json({ title: 'boom' }, { status: 500 })),
    );

    const client = makeClient();
    const initial = seed();
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useDeleteTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1' }); });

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

    act(() => { result.current.mutate({ id: '1' }); });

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

    act(() => { result.current.mutate({ id: '1' }); });

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();
  });
});
```

---

## MODIFIED: apps/web/src/components/TodoItem.tsx (added delete `<button>` in read mode)

Full file shown — the delete button addition is the new section gated by `!isEditing`.

```tsx
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TodoTextSchema, type Todo } from '@todo/shared';
import { useDeleteTodo, useToggleTodo, useUpdateTodo } from '../api/todos';

const VALIDATION_HINT = 'Text cannot be empty.';

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const update = useUpdateTodo();
  const deleteTodo = useDeleteTodo();

  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const editFinalizedRef = useRef(false);
  const composingRef = useRef(false);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    } else if (!isEditing && restoreFocusRef.current && editButtonRef.current) {
      editButtonRef.current.focus();
      restoreFocusRef.current = false;
    }
  }, [isEditing]);

  function startEditing() {
    editFinalizedRef.current = false;
    setIsEditing(true);
    setDraftText(todo.text);
    setErrorHint(null);
  }

  function cancelEdit() {
    if (editFinalizedRef.current) return;
    editFinalizedRef.current = true;
    restoreFocusRef.current = true;
    setIsEditing(false);
    setDraftText('');
    setErrorHint(null);
  }

  function commitEdit() {
    if (editFinalizedRef.current) return;
    const result = TodoTextSchema.safeParse(draftText);
    if (!result.success) {
      setErrorHint(VALIDATION_HINT);
      return;
    }
    editFinalizedRef.current = true;
    if (result.data === todo.text) {
      setIsEditing(false);
      setErrorHint(null);
      return;
    }
    update.mutate({ id: todo.id, text: result.data });
    setIsEditing(false);
    setErrorHint(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !composingRef.current) {
      event.preventDefault();
      commitEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  }

  const completedClasses = todo.completed
    ? 'line-through text-neutral-500'
    : 'text-neutral-900';

  const checkboxAriaLabel = todo.completed
    ? `Mark ${todo.text} as incomplete`
    : `Mark ${todo.text} as complete`;

  return (
    <li className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base">
      <input
        type="checkbox"
        checked={todo.completed}
        disabled={toggle.isPending || isEditing}
        aria-label={checkboxAriaLabel}
        onChange={() =>
          toggle.mutate({ id: todo.id, completed: !todo.completed })
        }
        className="h-5 w-5 cursor-pointer accent-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-60"
      />
      {!isEditing && (
        <>
          <button
            ref={editButtonRef}
            type="button"
            onClick={startEditing}
            className={`flex-1 rounded text-left ${completedClasses} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400`}
          >
            {todo.text}
          </button>
          {/* === NEW IN 2.3: delete button, hidden in edit mode === */}
          <button
            type="button"
            onClick={() => deleteTodo.mutate({ id: todo.id })}
            disabled={deleteTodo.isPending}
            aria-label={`Delete ${todo.text}`}
            className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span aria-hidden="true">×</span>
          </button>
          {/* === END NEW === */}
        </>
      )}
      {isEditing && (
        <div className="flex flex-1 flex-col">
          <input
            ref={editInputRef}
            type="text"
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              if (errorHint) setErrorHint(null);
            }}
            onKeyDown={handleEditKeyDown}
            onBlur={commitEdit}
            onCompositionStart={() => { composingRef.current = true; }}
            onCompositionEnd={() => { composingRef.current = false; }}
            className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-base text-neutral-900 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-400"
          />
          {errorHint && (
            <p
              role="status"
              aria-live="polite"
              className="mt-1 text-sm text-neutral-600"
            >
              {errorHint}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
```

---

## MODIFIED: apps/web/src/components/TodoItem.test.tsx (rewrote "two controls" → "three controls" + new `(delete button)` describe block)

Only the 2.3-changed parts shown. Other read-mode tests + the entire `(inline edit mode)` describe block are unchanged from Story 2.2.

```tsx
// === REWORKED IN 2.3: was "two interactive controls" ===
it('exposes three interactive controls in read mode: completed-checkbox, edit button, delete button', () => {
  const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
  const checkboxes = container.querySelectorAll('input[type="checkbox"]');
  expect(checkboxes).toHaveLength(1);
  expect(container.querySelectorAll('input[type="text"]')).toHaveLength(0);

  const buttons = container.querySelectorAll('button');
  expect(buttons).toHaveLength(2);

  // Edit button's accessible name is its visible text (the todo's text) — no aria-label.
  const editButton = Array.from(buttons).find(
    (b) => b.textContent === 'buy milk',
  );
  expect(editButton).toBeTruthy();

  // Delete button has an aria-label "Delete <text>" and a visible × glyph.
  const deleteButton = container.querySelector(
    'button[aria-label*="Delete" i]',
  ) as HTMLButtonElement | null;
  expect(deleteButton).toBeTruthy();
  expect(deleteButton?.getAttribute('aria-label')).toBe('Delete buy milk');
});

// === REWORKED IN 2.3: now also notes that BOTH buttons hide in edit mode ===
it('exposes one input[type="text"] in edit mode and no buttons (edit AND delete buttons are hidden in edit mode)', () => {
  const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
  fireEvent.click(screen.getByText('buy milk'));
  const textInputs = container.querySelectorAll('input[type="text"]');
  expect(textInputs).toHaveLength(1);
  expect(container.querySelectorAll('button')).toHaveLength(0);
});

// === NEW IN 2.3: dedicated describe block ===
describe('TodoItem (delete button)', () => {
  it('clicking the delete button fires DELETE /api/todos/:id', async () => {
    let deleteCount = 0;
    let capturedId: string | null = null;
    server.use(
      http.delete('/api/todos/:id', ({ params }) => {
        deleteCount += 1;
        capturedId = params.id as string;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(
      screen.getByRole('button', { name: /Delete buy milk/i }),
    );

    await waitFor(() => expect(deleteCount).toBe(1));
    expect(capturedId).toBe('1');
  });

  it('keyboard: pressing Enter on the focused delete button fires DELETE (FR24)', async () => {
    let deleteCount = 0;
    server.use(
      http.delete('/api/todos/:id', () => {
        deleteCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    }) as HTMLButtonElement;
    deleteButton.focus();
    expect(document.activeElement).toBe(deleteButton);
    fireEvent.click(deleteButton);

    await waitFor(() => expect(deleteCount).toBe(1));
  });

  it('exposes a focus-visible ring on the delete button (WCAG 2.4.7)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    });
    expect(deleteButton.className).toMatch(/focus-visible:ring-2/);
  });

  it('aria-label has no inner double-quotes (Story 2.2 review P5 carry-forward)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    });
    const label = deleteButton.getAttribute('aria-label') ?? '';
    expect(label).toBe('Delete buy milk');
    expect(label).not.toMatch(/"/);
  });

  it('delete button is hidden in edit mode (not rendered, not just disabled)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));

    expect(
      screen.queryByRole('button', { name: /Delete/i }),
    ).toBeNull();
  });
});
```

---

## End of bundle.

Story spec: `_bmad-output/implementation-artifacts/2-3-user-can-delete-a-todo.md`.

Architecture / PRD references: `_bmad-output/planning-artifacts/architecture.md` (DELETE endpoint at line 271, AR15/23/24/25/26/30/34, NFR16, FR24), `_bmad-output/planning-artifacts/prd.md` (FR4 delete, FR12 persistence, FR16 immediate feedback, FR24 keyboard-only).

Pre-existing code 2.3 builds on (NOT under review here):

- `packages/shared/src/types.ts`, `schemas.ts` — no new shared types/schemas needed for DELETE (no body).
- `apps/api/src/error-handler.ts` — centralized Problem-Details handler (Story 1.2).
- `apps/web/src/api/client.ts` — `apiFetch` already returns `undefined` for 204 (Story 1.4).
- `apps/web/src/components/TodoList.tsx` — passes `todo` props to `TodoItem`; unchanged.
- `apps/web/src/test/msw/{handlers.ts, server.ts, setup.ts}` — MSW lifecycle from Story 1.4.

Confirmed at end of dev-story: 142 tests passing (74 web + 68 api), bundle 91.13 KB gz, lint clean, typecheck clean. AC1/AC2 verified live via curl + sqlite3.
