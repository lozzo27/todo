import { http, HttpResponse } from 'msw';
import type { CreateTodoRequest, Todo } from '@todo/shared';

const ISO_FROZEN = '2026-04-28T00:00:00.000Z';

export const handlers = [
  http.get('/api/todos', () => HttpResponse.json<Todo[]>([])),

  http.post('/api/todos', async ({ request }) => {
    const body = (await request.json()) as CreateTodoRequest;
    const todo: Todo = {
      id: `srv-${Math.random().toString(36).slice(2, 10)}`,
      text: body.text,
      completed: false,
      createdAt: ISO_FROZEN,
    };
    return HttpResponse.json(todo, { status: 201 });
  }),
];
