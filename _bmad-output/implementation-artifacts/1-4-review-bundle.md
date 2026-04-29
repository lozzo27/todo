# Story 1.4 Review Bundle

This is the complete review surface for Story 1.4 (`user-can-add-a-todo-and-see-it-in-the-list`). It contains the contents of every file the story created or materially modified. Files marked NEW did not exist before this story; files marked MODIFIED replace prior contents.

`package-lock.json` is omitted (lockfile noise).

---

## NEW: packages/shared/src/types.ts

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

export interface ProblemDetail {
  title: string;
  detail?: string;
  errors?: { path: string; message: string }[];
}
```

---

## NEW: packages/shared/src/schemas.ts

```ts
import { z } from 'zod';

export const TodoTextSchema = z
  .string()
  .min(1, 'Text cannot be empty')
  .refine((v) => v.trim().length > 0, {
    message: 'Text cannot be only whitespace',
  });

export const CreateTodoSchema = z.object({
  text: TodoTextSchema,
});

export type CreateTodoInput = z.infer<typeof CreateTodoSchema>;
```

---

## MODIFIED: packages/shared/src/index.ts

```ts
export * from './types.js';
export * from './schemas.js';
```

(Previously: `export {};` placeholder.)

---

## MODIFIED: packages/shared/package.json (added zod runtime dep)

```json
{
  "name": "@todo/shared",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "typecheck": "tsc --noEmit" },
  "devDependencies": { "typescript": "~6.0.2" },
  "dependencies": { "zod": "^3.25.76" }
}
```

---

## NEW: apps/api/src/db/todo-repository.ts

```ts
import { uuidv7 } from 'uuidv7';
import type { CreateTodoRequest, Todo } from '@todo/shared';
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
}

export function todoRepository(db: Db): TodoRepository {
  const insertStmt = db.prepare(
    `INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, 0, ?)`,
  );
  const listStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos ORDER BY created_at ASC`,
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
  };
}
```

---

## NEW: apps/api/src/db/todo-repository.test.ts

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from './connection.js';
import { applySchema } from './schema.js';
import { todoRepository } from './todo-repository.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'todo-repo-'));
  db = openDb(join(dir, 'test.db'));
  applySchema(db);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('todoRepository.create', () => {
  it('returns a Todo with API shape (UUID v7 id, ISO 8601 createdAt, completed=false)', () => {
    const repo = todoRepository(db);
    const todo = repo.create({ text: 'buy milk' });

    expect(todo.id).toMatch(UUID_V7);
    expect(todo.text).toBe('buy milk');
    expect(todo.completed).toBe(false);
    expect(todo.createdAt).toMatch(ISO_8601);
  });

  it('persists the row with snake_case + 0/1 booleans', () => {
    const repo = todoRepository(db);
    const todo = repo.create({ text: 'walk dog' });

    const row = db
      .prepare(`SELECT id, text, completed, created_at FROM todos WHERE id = ?`)
      .get(todo.id) as
      | { id: string; text: string; completed: number; created_at: string }
      | undefined;

    expect(row).toBeDefined();
    expect(row?.id).toBe(todo.id);
    expect(row?.text).toBe('walk dog');
    expect(row?.completed).toBe(0);
    expect(row?.created_at).toBe(todo.createdAt);
  });

  it('trims whitespace from text before storing (defense in depth)', () => {
    const repo = todoRepository(db);
    const todo = repo.create({ text: '  buy milk  ' });

    expect(todo.text).toBe('buy milk');

    const row = db
      .prepare(`SELECT text FROM todos WHERE id = ?`)
      .get(todo.id) as { text: string } | undefined;
    expect(row?.text).toBe('buy milk');
  });
});

describe('todoRepository.list', () => {
  it('returns an empty array when no rows exist', () => {
    const repo = todoRepository(db);
    expect(repo.list()).toEqual([]);
  });

  it('translates DB shape to API shape (0/1 → boolean, snake_case → camelCase)', () => {
    const repo = todoRepository(db);
    repo.create({ text: 'one' });

    const todos = repo.list();
    expect(todos).toHaveLength(1);
    const t = todos[0]!;
    expect(t.completed).toBe(false);
    expect(typeof t.completed).toBe('boolean');
    expect(t.createdAt).toMatch(ISO_8601);
    expect(Object.keys(t).sort()).toEqual(
      ['completed', 'createdAt', 'id', 'text'].sort(),
    );
  });

  it('orders results by created_at ascending', () => {
    const repo = todoRepository(db);
    const a = repo.create({ text: 'first' });
    const b = repo.create({ text: 'second' });
    const c = repo.create({ text: 'third' });

    const todos = repo.list();
    expect(todos.map((t) => t.id)).toEqual([a.id, b.id, c.id]);
  });

  it('round-trips a created todo through list', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'round trip' });

    const todos = repo.list();
    expect(todos).toHaveLength(1);
    expect(todos[0]).toEqual(created);
  });

  it('reflects completed=true when the row is updated to 1', () => {
    const repo = todoRepository(db);
    const todo = repo.create({ text: 'toggle me' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id = ?`).run(todo.id);

    const reloaded = repo.list()[0]!;
    expect(reloaded.completed).toBe(true);
  });
});
```

---

## NEW: apps/api/src/routes/todos.ts

```ts
import type { FastifyPluginAsync } from 'fastify';
import { CreateTodoSchema } from '@todo/shared';
import { todoRepository } from '../db/todo-repository.js';

export const todosRoute: FastifyPluginAsync = async (app) => {
  app.get('/todos', async () => todoRepository(app.db).list());

  app.post('/todos', async (request, reply) => {
    const parsed = CreateTodoSchema.parse(request.body);
    const todo = todoRepository(app.db).create(parsed);
    reply.status(201);
    return todo;
  });
};
```

---

## NEW: apps/api/src/routes/todos.test.ts

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { openDb, type Db } from '../db/connection.js';
import { applySchema } from '../db/schema.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

let dir: string;
let db: Db;
let app: FastifyInstance;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'todo-routes-'));
  db = openDb(join(dir, 'test.db'));
  applySchema(db);
  app = await buildApp({ db, logger: false });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('POST /todos', () => {
  it('creates a todo and returns 201 with the API shape', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text: 'buy milk' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(UUID_V7);
    expect(body.text).toBe('buy milk');
    expect(body.completed).toBe(false);
    expect(body.createdAt).toMatch(ISO_8601);
  });

  it('rejects empty text with 400 + Problem-Details', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text: '' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.title).toBeTruthy();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].path).toBe('text');
  });

  it('rejects whitespace-only text with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text: '   ' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.errors[0].path).toBe('text');
  });

  it('rejects malformed body (missing text) with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].path).toBe('text');
  });

  it('does not insert a row when validation fails', async () => {
    await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text: '' },
    });

    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });
});

describe('GET /todos', () => {
  it('returns an empty array on a fresh DB', async () => {
    const res = await app.inject({ method: 'GET', url: '/todos' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('returns the array of created todos after a POST', async () => {
    const post = await app.inject({
      method: 'POST',
      url: '/todos',
      payload: { text: 'buy milk' },
    });
    const created = post.json();

    const get = await app.inject({ method: 'GET', url: '/todos' });
    expect(get.statusCode).toBe(200);
    const list = get.json();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual(created);
  });
});
```

---

## MODIFIED: apps/api/src/app.ts (registers todosRoute)

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from './db/connection.js';
import { errorHandler, type ProblemDetail } from './error-handler.js';
import { healthRoute } from './routes/health.js';
import { todosRoute } from './routes/todos.js';

export interface BuildAppOptions {
  db: Db;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  app.decorate('db', options.db);
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((_request, reply) => {
    const body: ProblemDetail = { title: 'Not Found' };
    reply.status(404).send(body);
  });
  await app.register(healthRoute);
  await app.register(todosRoute);
  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
  }
}
```

---

## MODIFIED: apps/api/tsconfig.json (removed rootDir, added shared include)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022"],
    "types": ["node"],
    "noEmit": true,
    "module": "ES2022"
  },
  "include": ["src/**/*", "../../packages/shared/src/**/*"],
  "exclude": ["node_modules"]
}
```

(Previously had `"rootDir": "./src"` and `"include": ["src/**/*"]`.)

---

## MODIFIED: apps/api/package.json (added uuidv7, fastify-type-provider-zod)

```json
{
  "name": "@todo/api",
  "private": true,
  "type": "module",
  "main": "src/server.ts",
  "scripts": {
    "dev": "tsx --watch src/server.ts",
    "start": "tsx src/server.ts",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@todo/shared": "*",
    "better-sqlite3": "^11.3.0",
    "fastify": "^5.0.0",
    "fastify-type-provider-zod": "^4.0.2",
    "uuidv7": "^1.2.1",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.0",
    "@types/node": "^24.12.2",
    "tsx": "^4.19.0",
    "typescript": "~6.0.2",
    "vitest": "^4.1.5"
  }
}
```

---

## NEW: apps/web/src/api/client.ts

```ts
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly body: unknown,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...init, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const title =
      body && typeof body === 'object' && 'title' in body
        ? String((body as { title: unknown }).title)
        : `Request failed: ${res.status}`;
    throw new ApiError(res.status, body, title);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
```

---

## NEW: apps/web/src/api/client.test.ts

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiError, apiFetch } from './client';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeResponse(body: unknown, init: ResponseInit): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

describe('apiFetch', () => {
  it('prepends /api to the path before calling fetch', async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await apiFetch<{ ok: boolean }>('/todos');
    const call = fetchMock.mock.calls[0]!;
    expect(call[0]).toBe('/api/todos');
  });

  it('sets Content-Type: application/json on requests', async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await apiFetch<{ ok: boolean }>('/todos', { method: 'POST', body: '{}' });
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('parses JSON on a successful 2xx response', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse({ id: '1', text: 'a' }, { status: 200 }),
    );
    const data = await apiFetch<{ id: string; text: string }>('/todos/1');
    expect(data).toEqual({ id: '1', text: 'a' });
  });

  it('returns undefined on a 204 No Content response', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const data = await apiFetch<undefined>('/todos/1', { method: 'DELETE' });
    expect(data).toBeUndefined();
  });

  it('throws ApiError carrying statusCode, parsed body, and Problem-Details title', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse(
        { title: 'Validation failed', errors: [{ path: 'text', message: 'x' }] },
        { status: 400 },
      ),
    );
    await expect(apiFetch('/todos', { method: 'POST', body: '{}' }))
      .rejects.toMatchObject({
        statusCode: 400,
        message: 'Validation failed',
        body: {
          title: 'Validation failed',
          errors: [{ path: 'text', message: 'x' }],
        },
      });
  });

  it('thrown error is an instance of ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse({ title: 'Boom' }, { status: 500 }),
    );
    await expect(apiFetch('/todos')).rejects.toBeInstanceOf(ApiError);
  });

  it('falls back to a status-based message on malformed JSON in error response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('not-json', {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(apiFetch('/todos')).rejects.toMatchObject({
      statusCode: 500,
      message: 'Request failed: 500',
      body: null,
    });
  });
});
```

---

## NEW: apps/web/src/api/todos.ts

```ts
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { CreateTodoRequest, Todo } from '@todo/shared';
import { apiFetch } from './client';

export const todosQueryKey = ['todos'] as const;

export function useTodos() {
  return useQuery({
    queryKey: todosQueryKey,
    queryFn: () => apiFetch<Todo[]>('/todos'),
  });
}

interface CreateContext {
  previous: Todo[] | undefined;
  optimisticId: string;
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
      const optimisticId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimistic: Todo = {
        id: optimisticId,
        text: input.text,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) => [
        ...(current ?? []),
        optimistic,
      ]);
      return { previous, optimisticId };
    },
    onError: (_err, _input, context) => {
      if (context) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server, _input, context) => {
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) =>
          context && t.id === context.optimisticId ? server : t,
        ),
      );
    },
  });
}
```

---

## NEW: apps/web/src/api/todos.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { useCreateTodo, useTodos } from './todos';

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
    const { result } = renderHook(() => useTodos(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it('returns the array of todos when the server returns two', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'one', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'two', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));
    const client = makeClient();
    const { result } = renderHook(() => useTodos(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(todos);
  });
});

describe('useCreateTodo', () => {
  it('inserts an optimistic todo immediately, then replaces it with the server response', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(
      http.post('/api/todos', async ({ request }) => {
        const body = (await request.json()) as { text: string };
        await gate;
        return HttpResponse.json<Todo>(
          { id: `srv-${body.text}`, text: body.text, completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 201 },
        );
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], []);
    const { result } = renderHook(() => useCreateTodo(), { wrapper: wrapper(client) });
    act(() => { result.current.mutate({ text: 'buy milk' }); });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data).toHaveLength(1);
    });

    const optimistic = client.getQueryData<Todo[]>(['todos'])![0]!;
    expect(optimistic.text).toBe('buy milk');
    expect(optimistic.id.startsWith('temp-')).toBe(true);

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const final = client.getQueryData<Todo[]>(['todos'])!;
    expect(final).toHaveLength(1);
    expect(final[0]!.text).toBe('buy milk');
    expect(final[0]!.id).toBe('srv-buy milk');
  });

  it('rolls back to the prior cache on server error', async () => {
    server.use(
      http.post('/api/todos', () =>
        HttpResponse.json({ title: 'Validation failed' }, { status: 400 }),
      ),
    );
    const client = makeClient();
    const seed: Todo[] = [
      { id: 'a', text: 'pre-existing', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
    ];
    client.setQueryData<Todo[]>(['todos'], seed);
    const { result } = renderHook(() => useCreateTodo(), { wrapper: wrapper(client) });
    act(() => { result.current.mutate({ text: 'nope' }); });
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
    const { result } = renderHook(() => useCreateTodo(), { wrapper: wrapper(client) });
    act(() => { result.current.mutate({ text: 'x' }); });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });
});
```

---

## NEW: apps/web/src/components/NewTodoInput.tsx

```tsx
import { useState, type FormEvent } from 'react';
import { CreateTodoSchema } from '@todo/shared';
import { useCreateTodo } from '../api/todos';

const VALIDATION_HINT = 'Enter a task to add it.';

export function NewTodoInput() {
  const [text, setText] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const createTodo = useCreateTodo();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = CreateTodoSchema.safeParse({ text });
    if (!result.success) {
      setHint(VALIDATION_HINT);
      return;
    }
    createTodo.mutate({ text: result.data.text });
    setText('');
    setHint(null);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <label htmlFor="new-todo" className="sr-only">
        Add a todo
      </label>
      <input
        id="new-todo"
        type="text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (hint) setHint(null);
        }}
        placeholder="What needs doing?"
        autoComplete="off"
        className="w-full rounded-md border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 shadow-sm outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-400"
      />
      {hint && (
        <p role="status" className="mt-2 text-sm text-neutral-600">
          {hint}
        </p>
      )}
    </form>
  );
}
```

---

## NEW: apps/web/src/components/NewTodoInput.test.tsx

(Tests: submits + clears on Enter; empty input → no submit + role=status hint + focus stays; whitespace → same; hint clears on type. Uses MSW + fireEvent.)

```tsx
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { server } from '../test/msw/server';
import { NewTodoInput } from './NewTodoInput';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

describe('NewTodoInput', () => {
  it('submits a POST and clears the input on Enter', async () => {
    let posted: { text: string } | null = null;
    server.use(
      http.post('/api/todos', async ({ request }) => {
        posted = (await request.json()) as { text: string };
        return HttpResponse.json(
          { id: 'srv-1', text: posted.text, completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 201 },
        );
      }),
    );
    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.form!);
    await waitFor(() => expect(posted).toEqual({ text: 'buy milk' }));
    expect(input.value).toBe('');
  });

  it('does not submit and shows a validation hint on empty input', async () => {
    let posts = 0;
    server.use(http.post('/api/todos', () => { posts += 1; return HttpResponse.json({}, { status: 201 }); }));
    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    input.focus();
    fireEvent.submit(input.form!);
    expect(posts).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/enter a task/i);
    expect(document.activeElement).toBe(input);
  });

  it('does not submit and shows a validation hint on whitespace-only input', async () => {
    let posts = 0;
    server.use(http.post('/api/todos', () => { posts += 1; return HttpResponse.json({}, { status: 201 }); }));
    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.submit(input.form!);
    expect(posts).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/enter a task/i);
  });

  it('hides the validation hint once the user types', async () => {
    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.submit(input.form!);
    expect(await screen.findByRole('status')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'a' } });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });
});
```

---

## NEW: apps/web/src/components/TodoItem.tsx

```tsx
import type { Todo } from '@todo/shared';

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  return (
    <li className="border-b border-neutral-200 px-4 py-3 text-base text-neutral-900">
      {todo.text}
    </li>
  );
}
```

---

## NEW: apps/web/src/components/TodoItem.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Todo } from '@todo/shared';
import { TodoItem } from './TodoItem';

const todo: Todo = {
  id: '1',
  text: 'buy milk',
  completed: false,
  createdAt: '2026-04-28T00:00:00.000Z',
};

describe('TodoItem', () => {
  it('renders the todo text inside an <li>', () => {
    render(<ul><TodoItem todo={todo} /></ul>);
    const li = screen.getByRole('listitem');
    expect(li.textContent).toBe('buy milk');
  });

  it('exposes no interactive controls (purely presentational in 1.4)', () => {
    const { container } = render(<ul><TodoItem todo={todo} /></ul>);
    expect(container.querySelectorAll('button')).toHaveLength(0);
    expect(container.querySelectorAll('input')).toHaveLength(0);
  });
});
```

---

## NEW: apps/web/src/components/TodoList.tsx

```tsx
import { useTodos } from '../api/todos';
import { EmptyState } from './EmptyState';
import { TodoItem } from './TodoItem';

export function TodoList() {
  const { data, isLoading, isError } = useTodos();

  if (isLoading) return null;
  if (isError) return null;
  if (!data || data.length === 0) return <EmptyState />;

  return (
    <ul className="mt-6 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
      {data.map((todo) => (
        <TodoItem key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}
```

---

## NEW: apps/web/src/components/TodoList.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoList } from './TodoList';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('TodoList', () => {
  it('renders the EmptyState when the server returns an empty array', async () => {
    renderWithClient(<TodoList />);
    expect(await screen.findByText('No todos yet — add your first one.')).toBeInTheDocument();
  });

  it('renders one <li> per todo, in server order', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'first', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'second', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];
    server.use(http.get('/api/todos', () => HttpResponse.json(todos)));
    renderWithClient(<TodoList />);
    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]!.textContent).toBe('first');
      expect(items[1]!.textContent).toBe('second');
    });
  });

  it('renders nothing visible while loading (interim — Story 1.5 adds loading state)', () => {
    server.use(http.get('/api/todos', () => new Promise(() => {})));
    const { container } = renderWithClient(<TodoList />);
    expect(container.firstChild).toBeNull();
  });
});
```

---

## NEW: apps/web/src/components/TodoApp.tsx

```tsx
import { NewTodoInput } from './NewTodoInput';
import { TodoList } from './TodoList';

export function TodoApp() {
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
        <TodoList />
      </div>
    </main>
  );
}
```

---

## NEW: apps/web/src/components/TodoApp.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoApp } from './TodoApp';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('TodoApp', () => {
  it('exposes the <main> landmark with an accessible name', () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByRole('main', { name: 'Todo list' })).toBeInTheDocument();
  });

  it('renders the input and the empty-state copy on a fresh app', async () => {
    renderWithClient(<TodoApp />);
    expect(screen.getByLabelText(/add a todo/i)).toBeInTheDocument();
    expect(await screen.findByText('No todos yet — add your first one.')).toBeInTheDocument();
  });

  it('shows the new todo optimistically and then matches the server response', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const created: Todo = { id: 'srv-99', text: 'buy milk', completed: false, createdAt: '2026-04-28T00:00:00.000Z' };
    server.use(http.post('/api/todos', async () => { await gate; return HttpResponse.json(created, { status: 201 }); }));
    renderWithClient(<TodoApp />);
    expect(await screen.findByText('No todos yet — add your first one.')).toBeInTheDocument();
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.form!);
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toBe('buy milk');
    expect(input.value).toBe('');
    release();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
  });
});
```

---

## MODIFIED: apps/web/src/components/EmptyState.tsx (now leaf paragraph; <main> moved to TodoApp)

```tsx
export function EmptyState() {
  return (
    <p className="mt-8 max-w-md text-center text-lg text-neutral-700">
      No todos yet — add your first one.
    </p>
  );
}
```

---

## MODIFIED: apps/web/src/components/EmptyState.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders the documented copy', () => {
    render(<EmptyState />);
    expect(screen.getByText('No todos yet — add your first one.')).toBeInTheDocument();
  });

  it('uses semantic HTML (paragraph for the message text)', () => {
    const { container } = render(<EmptyState />);
    const para = container.querySelector('p');
    expect(para).not.toBeNull();
    expect(para?.textContent).toBe('No todos yet — add your first one.');
  });

  it('is a leaf component — does not render its own landmark', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelector('main')).toBeNull();
  });
});
```

---

## NEW: apps/web/src/test/msw/handlers.ts

```ts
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
```

---

## NEW: apps/web/src/test/msw/server.ts

```ts
import { setupServer } from 'msw/node';
import { handlers } from './handlers';

export const server = setupServer(...handlers);
```

---

## MODIFIED: apps/web/src/test/setup.ts

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './msw/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
```

(Previously: only `afterEach(() => cleanup())`.)

---

## MODIFIED: apps/web/src/App.tsx

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TodoApp } from './components/TodoApp';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 3 },
    mutations: { retry: false },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TodoApp />
    </QueryClientProvider>
  );
}
```

(Previously: `return <EmptyState />;`.)

---

## MODIFIED: apps/web/src/App.test.tsx

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App', () => {
  it('renders the Todo main landmark', () => {
    render(<App />);
    expect(screen.getByRole('main', { name: 'Todo list' })).toBeInTheDocument();
  });

  it('renders the new-todo input', () => {
    render(<App />);
    expect(screen.getByLabelText(/add a todo/i)).toBeInTheDocument();
  });
});
```

---

## MODIFIED: apps/web/package.json (added @tanstack/react-query runtime, msw dev)

```json
{
  "name": "@todo/web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "typecheck": "tsc -b --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@tanstack/react-query": "^5.100.5",
    "@todo/shared": "*",
    "react": "^19.2.5",
    "react-dom": "^19.2.5",
    "tailwindcss": "^4.0.0"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.5.0",
    "@testing-library/react": "^16.0.0",
    "@types/node": "^24.12.2",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "msw": "^2.13.6",
    "typescript": "~6.0.2",
    "vite": "^6.0.0",
    "vitest": "^4.1.5"
  }
}
```

---

## End of bundle.

The story spec (acceptance criteria, Dev Notes, architectural decisions) lives in `_bmad-output/implementation-artifacts/1-4-user-can-add-a-todo-and-see-it-in-the-list.md`.

Architecture / PRD references for context: `_bmad-output/planning-artifacts/architecture.md`, `_bmad-output/planning-artifacts/prd.md`, `_bmad-output/planning-artifacts/epics.md`.

Pre-existing files this story builds on (for reference, NOT under review here): `apps/api/src/db/connection.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/error-handler.ts`, `apps/api/src/routes/health.ts`.
