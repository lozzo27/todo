import type { APIRequestContext } from '@playwright/test';

export type SeedTodo = { text: string; completed?: boolean };

export type TodoRecord = {
  id: string;
  text: string;
  completed: boolean;
};

export async function clearTodos(
  request: APIRequestContext,
  apiUrl: string,
): Promise<void> {
  const res = await request.get(`${apiUrl}/api/todos`);
  if (!res.ok()) {
    throw new Error(
      `[a11y clearTodos] GET /api/todos failed: ${res.status()} ${res.statusText()}`,
    );
  }
  const todos = (await res.json()) as Array<{ id: string }>;
  for (const t of todos) {
    const del = await request.delete(`${apiUrl}/api/todos/${t.id}`);
    if (!del.ok() && del.status() !== 404) {
      throw new Error(
        `[a11y clearTodos] DELETE /api/todos/${t.id} failed: ${del.status()} ${del.statusText()}`,
      );
    }
  }
}

export async function seedTodos(
  request: APIRequestContext,
  apiUrl: string,
  items: SeedTodo[],
): Promise<TodoRecord[]> {
  const created: TodoRecord[] = [];
  for (const item of items) {
    const post = await request.post(`${apiUrl}/api/todos`, {
      data: { text: item.text },
    });
    if (!post.ok()) {
      throw new Error(
        `[a11y seedTodos] POST /api/todos failed: ${post.status()} ${post.statusText()}`,
      );
    }
    const todo = (await post.json()) as TodoRecord;
    if (item.completed) {
      const patch = await request.patch(`${apiUrl}/api/todos/${todo.id}`, {
        data: { completed: true },
      });
      if (!patch.ok()) {
        throw new Error(
          `[a11y seedTodos] PATCH /api/todos/${todo.id} failed: ${patch.status()} ${patch.statusText()}`,
        );
      }
      created.push((await patch.json()) as TodoRecord);
    } else {
      created.push(todo);
    }
  }
  return created;
}
