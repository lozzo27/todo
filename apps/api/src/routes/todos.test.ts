import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { openDb, type Db } from '../db/connection.js';
import { applySchema } from '../db/schema.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
      url: '/api/todos',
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
      url: '/api/todos',
      payload: { text: '' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.title).toBeTruthy();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('text');
  });

  it('rejects whitespace-only text with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: '   ' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('text');
  });

  it('rejects malformed body (missing text) with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('text');
  });

  it('does not insert a row when validation fails', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: '' },
    });

    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });
});

describe('GET /todos', () => {
  async function seedMixed(): Promise<{
    active1: { id: string; text: string };
    active2: { id: string; text: string };
    completed1: { id: string; text: string };
  }> {
    const a1 = (await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'active 1' },
    })).json();
    const a2 = (await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'active 2' },
    })).json();
    const c1 = (await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'completed 1' },
    })).json();
    await app.inject({
      method: 'PATCH',
      url: `/api/todos/${c1.id}`,
      payload: { completed: true },
    });
    return { active1: a1, active2: a2, completed1: c1 };
  }

  it('returns an empty array on a fresh DB', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/todos' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('?filter=active returns only completed=false rows', async () => {
    const { active1, active2 } = await seedMixed();

    const res = await app.inject({ method: 'GET', url: '/api/todos?filter=active' });

    expect(res.statusCode).toBe(200);
    const list = res.json() as { id: string; completed: boolean }[];
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.id)).toEqual([active1.id, active2.id]);
    expect(list.every((t) => t.completed === false)).toBe(true);
  });

  it('?filter=completed returns only completed=true rows', async () => {
    const { completed1 } = await seedMixed();

    const res = await app.inject({ method: 'GET', url: '/api/todos?filter=completed' });

    expect(res.statusCode).toBe(200);
    const list = res.json() as { id: string; completed: boolean }[];
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(completed1.id);
    expect(list[0]?.completed).toBe(true);
  });

  it('?filter=all returns all rows', async () => {
    await seedMixed();

    const res = await app.inject({ method: 'GET', url: '/api/todos?filter=all' });

    expect(res.statusCode).toBe(200);
    expect((res.json() as unknown[]).length).toBe(3);
  });

  it('no filter param returns all rows (defaults to all)', async () => {
    await seedMixed();

    const res = await app.inject({ method: 'GET', url: '/api/todos' });

    expect(res.statusCode).toBe(200);
    expect((res.json() as unknown[]).length).toBe(3);
  });

  it('?filter=foo returns 400 + Problem-Details with errors[0].path === "filter"', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/todos?filter=foo' });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('filter');
  });

  it('?filter= (empty value) returns 400 + Problem-Details with errors[0].path === "filter"', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/todos?filter=' });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('filter');
  });

  it('returns the array of created todos after a POST', async () => {
    const post = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'buy milk' },
    });
    const created = post.json();

    const get = await app.inject({ method: 'GET', url: '/api/todos' });
    expect(get.statusCode).toBe(200);
    const list = get.json();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual(created);
  });

  it('preserves created_at ASC ordering across multiple inserts', async () => {
    const texts = ['first', 'second', 'third'];
    for (const text of texts) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/todos',
        payload: { text },
      });
      expect(res.statusCode).toBe(201);
    }

    const get = await app.inject({ method: 'GET', url: '/api/todos' });
    expect(get.statusCode).toBe(200);
    const list = get.json() as { text: string }[];
    expect(list).toHaveLength(3);
    expect(list.map((t) => t.text)).toEqual(texts);
  });
});

describe('PATCH /todos/:id', () => {
  async function createTodo(text = 'task'): Promise<{ id: string; text: string; completed: boolean; createdAt: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text },
    });
    return res.json();
  }

  it('flips completed false → true and returns 200 with the updated Todo', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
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
    await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
      payload: { completed: true },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
      payload: { completed: false },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().completed).toBe(false);
  });

  it('updates text and preserves completed + createdAt', async () => {
    const created = await createTodo('old');
    await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
      payload: { completed: true },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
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
      url: '/api/todos/00000000-0000-7000-8000-000000000000',
      payload: { completed: true },
    });

    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.title).toBe('Todo not found');
  });

  it('returns 400 on empty patch body {}', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.title).toBeTruthy();
  });

  it('returns 400 + errors[0].path === "completed" when completed is wrong type', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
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
      url: `/api/todos/${created.id}`,
      payload: { text: '   ' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].path).toBe('text');
  });
});

describe(':id param validation (UUID v7) — PATCH and DELETE', () => {
  // A well-formed UUID v7 (passes schema; row may or may not exist).
  const VALID_UNKNOWN_V7 = '00000000-0000-7000-8000-000000000000';
  // Malformed candidates that must be rejected at the edge.
  const MALFORMED_IDS = [
    'not-a-uuid',
    // UUID v0 (all-zero) — version nibble = 0, fails the `7` requirement.
    '00000000-0000-0000-0000-000000000000',
    // UUID v1 — version nibble = 1, fails the `7` requirement.
    '01234567-89ab-1def-0123-456789abcdef',
    // UUID v4 — version nibble = 4, fails the `7` requirement.
    '12345678-1234-4234-8234-123456789abc',
    // Valid v7 hex but uppercase — schema is lowercase-only.
    '01890A5D-AC96-7A31-BC5A-C0E1D2F3A4B5',
    // Wrong length.
    'abc',
  ];

  for (const malformed of MALFORMED_IDS) {
    it(`PATCH /todos/${malformed} → 400 + errors[0].path === "id"`, async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/todos/${malformed}`,
        payload: { completed: true },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(Array.isArray(body.errors)).toBe(true);
      expect(body.errors.length).toBeGreaterThan(0);
      expect(body.errors[0].path).toBe('id');
    });

    it(`DELETE /todos/${malformed} → 400 + errors[0].path === "id"`, async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/todos/${malformed}`,
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(Array.isArray(body.errors)).toBe(true);
      expect(body.errors.length).toBeGreaterThan(0);
      expect(body.errors[0].path).toBe('id');
    });
  }

  it('PATCH on malformed id does NOT modify any row (no DB side effect)', async () => {
    // Seed a row so the DB has state to check.
    const created = (await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'keeper' },
    })).json();

    const before = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };

    const res = await app.inject({
      method: 'PATCH',
      url: '/api/todos/not-a-uuid',
      payload: { completed: true },
    });
    expect(res.statusCode).toBe(400);

    const after = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };
    expect(after.n).toBe(before.n);

    // The seeded row is unchanged (still active).
    const row = db
      .prepare(`SELECT completed FROM todos WHERE id = ?`)
      .get(created.id) as { completed: number };
    expect(row.completed).toBe(0);
  });

  it('DELETE on malformed id does NOT remove any row', async () => {
    const created = (await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'keeper' },
    })).json();

    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos/not-a-uuid',
    });
    expect(res.statusCode).toBe(400);

    const list = (await app.inject({ method: 'GET', url: '/api/todos' })).json() as { id: string }[];
    expect(list.map((t) => t.id)).toContain(created.id);
  });

  it('PATCH well-formed v7 but unknown id → 404 (existing semantics preserved)', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${VALID_UNKNOWN_V7}`,
      payload: { completed: true },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Todo not found');
  });

  it('DELETE well-formed v7 but unknown id → 404 (existing semantics preserved)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/todos/${VALID_UNKNOWN_V7}`,
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Todo not found');
  });
});

describe('DELETE /todos/:id', () => {
  async function createTodo(text = 'task'): Promise<{ id: string; text: string; completed: boolean; createdAt: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text },
    });
    return res.json();
  }

  it('removes the row and returns 204 with empty body', async () => {
    const created = await createTodo();

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/todos/${created.id}`,
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const get = await app.inject({ method: 'GET', url: '/api/todos' });
    expect(get.json()).toEqual([]);
  });

  it('returns 404 + Problem-Details on unknown id', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos/00000000-0000-7000-8000-000000000000',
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
      url: `/api/todos/${b.id}`,
    });
    expect(res.statusCode).toBe(204);

    const get = await app.inject({ method: 'GET', url: '/api/todos' });
    const list = get.json() as { id: string }[];
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.id)).toEqual([a.id, c.id]);
  });

  it('deletes a completed todo (regression: completed flag does not block deletion)', async () => {
    const created = await createTodo();
    await app.inject({
      method: 'PATCH',
      url: `/api/todos/${created.id}`,
      payload: { completed: true },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/todos/${created.id}`,
    });
    expect(res.statusCode).toBe(204);

    const get = await app.inject({ method: 'GET', url: '/api/todos' });
    expect(get.json()).toEqual([]);
  });
});

describe('DELETE /todos?completed=true', () => {
  async function createTodo(text: string): Promise<{ id: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text },
    });
    return res.json();
  }

  async function markCompleted(id: string): Promise<void> {
    await app.inject({
      method: 'PATCH',
      url: `/api/todos/${id}`,
      payload: { completed: true },
    });
  }

  it('with 2 completed + 2 active rows → 204 + empty body; only the active rows survive', async () => {
    const a1 = await createTodo('active 1');
    const c1 = await createTodo('completed 1');
    const a2 = await createTodo('active 2');
    const c2 = await createTodo('completed 2');
    await markCompleted(c1.id);
    await markCompleted(c2.id);

    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=true',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const remaining = (await app.inject({ method: 'GET', url: '/api/todos' })).json() as { id: string }[];
    expect(remaining.map((t) => t.id)).toEqual([a1.id, a2.id]);

    const completedFilter = (await app.inject({ method: 'GET', url: '/api/todos?filter=completed' })).json() as unknown[];
    expect(completedFilter).toEqual([]);
  });

  it('with zero completed rows seeded → 204 + empty body; active rows survive (idempotent server-side)', async () => {
    const a1 = await createTodo('active 1');
    const a2 = await createTodo('active 2');

    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=true',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const list = (await app.inject({ method: 'GET', url: '/api/todos' })).json() as { id: string }[];
    expect(list.map((t) => t.id)).toEqual([a1.id, a2.id]);
  });

  it('with an empty DB → 204 + empty body; list still returns []', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=true',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const list = (await app.inject({ method: 'GET', url: '/api/todos' })).json();
    expect(list).toEqual([]);
  });

  it('with ?completed=false → 400 + errors[0].path === "completed"', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=false',
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('completed');
  });

  it('with NO query param at all (DELETE /todos) → 400 + errors[0].path === "completed"', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos',
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('completed');
  });

  it('with ?completed=1 → 400 (literal is the string "true", not "1")', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=1',
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.errors[0].path).toBe('completed');
  });

  it('with ?completed=true&extra=foo → 204 (zod default strips unknown keys)', async () => {
    const c1 = await createTodo('completed 1');
    await markCompleted(c1.id);

    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=true&extra=foo',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });

  it('regression: DELETE /todos/:id (per-id) still works after the bulk handler is registered', async () => {
    const created = await createTodo('keeper');

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/todos/${created.id}`,
    });

    expect(res.statusCode).toBe(204);
    const list = (await app.inject({ method: 'GET', url: '/api/todos' })).json();
    expect(list).toEqual([]);
  });

  it('with repeated ?completed=true&completed=false → 400 + errors[0].path === "completed"', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos?completed=true&completed=false',
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0].path).toBe('completed');
  });

  it('DELETE /todos/ (trailing slash, empty :id) routes deterministically', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/todos/',
    });

    // After Story 5.1 AC6 (per-id UUID v7 validation), Fastify routes the
    // trailing slash to the per-id handler with an empty `:id`, which 400s on
    // the malformed id. Pin to 400+id so a router regression — e.g., a
    // Fastify upgrade that returns to body-validation-first or 404 — surfaces
    // explicitly rather than silently passing under a permissive OR-clause.
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].path).toBe('id');
  });
});
