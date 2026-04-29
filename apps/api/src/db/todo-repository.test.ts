import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from './connection.js';
import { applySchema } from './schema.js';
import { todoRepository } from './todo-repository.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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

  it('persists across DB close+reopen on the same file (simulates server restart)', () => {
    const dbPath = join(dir, 'test.db');
    const repoBefore = todoRepository(db);
    const a = repoBefore.create({ text: 'first' });
    const b = repoBefore.create({ text: 'second' });

    db.close();

    let reopened: Db | null = null;
    try {
      reopened = openDb(dbPath);
      applySchema(reopened);
      const repoAfter = todoRepository(reopened);
      const todos = repoAfter.list();

      expect(todos).toHaveLength(2);
      expect(todos[0]).toEqual(a);
      expect(todos[1]).toEqual(b);
    } finally {
      reopened?.close();
      // Re-open so the outer afterEach can close it cleanly even if the assertions above threw.
      db = openDb(dbPath);
    }
  });

  it('breaks created_at ties by id ASC (uuidv7 is monotonic, so this preserves insertion order)', () => {
    const repo = todoRepository(db);
    const sharedTimestamp = '2026-04-28T00:00:00.000Z';
    // Inject two rows with the SAME created_at, simulating a sub-millisecond collision.
    // uuidv7 ids are still monotonically increasing across the inserts.
    const a = repo.create({ text: 'a' });
    const b = repo.create({ text: 'b' });
    db.prepare(`UPDATE todos SET created_at = ? WHERE id IN (?, ?)`).run(
      sharedTimestamp,
      a.id,
      b.id,
    );

    const todos = repo.list();
    expect(todos).toHaveLength(2);
    // a.id < b.id because uuidv7 ids are time-ordered; the ORDER BY tiebreaker preserves that.
    expect(todos[0]?.id).toBe(a.id);
    expect(todos[1]?.id).toBe(b.id);
  });
});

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

    const updated = repo.update(created.id, {
      text: 'new',
      completed: true,
    });

    expect(updated!.text).toBe('new');
    expect(updated!.completed).toBe(true);
  });

  it('returns null when no row matches the id (and inserts/modifies nothing)', () => {
    const repo = todoRepository(db);
    repo.create({ text: 'existing' });
    const before = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };

    const result = repo.update('00000000-0000-7000-8000-000000000000', {
      completed: true,
    });

    expect(result).toBeNull();
    const after = db
      .prepare(`SELECT COUNT(*) AS n FROM todos`)
      .get() as { n: number };
    expect(after.n).toBe(before.n);
  });

  it('rejects empty text at the DB CHECK boundary (defense in depth)', () => {
    const repo = todoRepository(db);
    const created = repo.create({ text: 'old' });

    expect(() => repo.update(created.id, { text: '' })).toThrow();

    const row = db
      .prepare(`SELECT text FROM todos WHERE id = ?`)
      .get(created.id) as { text: string };
    expect(row.text).toBe('old');
  });
});

describe('todoRepository.list with filter', () => {
  function seedMixedRows(repo: ReturnType<typeof todoRepository>) {
    const a = repo.create({ text: 'active 1' });
    const b = repo.create({ text: 'active 2' });
    const c = repo.create({ text: 'completed 1' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id = ?`).run(c.id);
    return { a, b, c };
  }

  it('list("active") returns only completed=false rows in order', () => {
    const repo = todoRepository(db);
    const { a, b } = seedMixedRows(repo);

    const todos = repo.list('active');

    expect(todos).toHaveLength(2);
    expect(todos.map((t) => t.id)).toEqual([a.id, b.id]);
    expect(todos.every((t) => t.completed === false)).toBe(true);
  });

  it('list("completed") returns only completed=true rows in order', () => {
    const repo = todoRepository(db);
    const { c } = seedMixedRows(repo);

    const todos = repo.list('completed');

    expect(todos).toHaveLength(1);
    expect(todos[0]?.id).toBe(c.id);
    expect(todos[0]?.completed).toBe(true);
  });

  it('list("all") returns all rows (equivalent to list() with no arg)', () => {
    const repo = todoRepository(db);
    seedMixedRows(repo);

    expect(repo.list('all')).toEqual(repo.list());
    expect(repo.list('all')).toHaveLength(3);
  });

  it('list() with no arg defaults to all rows (regression preserved)', () => {
    const repo = todoRepository(db);
    seedMixedRows(repo);

    expect(repo.list()).toHaveLength(3);
  });
});

describe('todoRepository.clearCompleted', () => {
  it('returns 0 and modifies nothing on an empty DB', () => {
    const repo = todoRepository(db);

    expect(repo.clearCompleted()).toBe(0);
    expect(repo.list()).toEqual([]);
  });

  it('returns 0 when only active todos exist; active rows are untouched', () => {
    const repo = todoRepository(db);
    const a = repo.create({ text: 'a' });
    const b = repo.create({ text: 'b' });

    expect(repo.clearCompleted()).toBe(0);
    expect(repo.list().map((t) => t.id)).toEqual([a.id, b.id]);
  });

  it('removes only completed=1 rows; active rows survive (mixed seed)', () => {
    const repo = todoRepository(db);
    const a1 = repo.create({ text: 'active 1' });
    const c1 = repo.create({ text: 'completed 1' });
    const a2 = repo.create({ text: 'active 2' });
    const c2 = repo.create({ text: 'completed 2' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id IN (?, ?)`).run(c1.id, c2.id);

    expect(repo.clearCompleted()).toBe(2);

    const remaining = repo.list();
    expect(remaining).toHaveLength(2);
    expect(remaining.map((t) => t.id)).toEqual([a1.id, a2.id]);
    expect(remaining.every((t) => t.completed === false)).toBe(true);
  });

  it('removes all completed rows in a single call', () => {
    const repo = todoRepository(db);
    const c1 = repo.create({ text: 'c1' });
    const c2 = repo.create({ text: 'c2' });
    const c3 = repo.create({ text: 'c3' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id IN (?, ?, ?)`).run(
      c1.id,
      c2.id,
      c3.id,
    );

    expect(repo.clearCompleted()).toBe(3);
    expect(repo.list()).toEqual([]);
  });

  it('subsequent call after a successful clear returns 0 (data-state idempotency)', () => {
    const repo = todoRepository(db);
    const c1 = repo.create({ text: 'c1' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id = ?`).run(c1.id);

    expect(repo.clearCompleted()).toBe(1);
    expect(repo.clearCompleted()).toBe(0);
    expect(repo.list()).toEqual([]);
  });

  it('preserves order of remaining active rows after clearing completed-by-toggle rows', () => {
    const repo = todoRepository(db);
    const a1 = repo.create({ text: 'active1' });
    const c1 = repo.create({ text: 'completed1' });
    const a2 = repo.create({ text: 'active2' });
    db.prepare(`UPDATE todos SET completed = 1 WHERE id = ?`).run(c1.id);

    expect(repo.clearCompleted()).toBe(1);

    const remaining = repo.list();
    expect(remaining.map((t) => t.id)).toEqual([a1.id, a2.id]);
  });
});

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

  it('returns true on first delete then false on subsequent calls (data-state outcome, not HTTP idempotency)', () => {
    // Note on contract: this is data-state outcome — the row is gone after the first call.
    // It is NOT HTTP-level idempotency: the route translates `false` → 404, so a retried
    // DELETE after a lost-response surfaces as a client error. That trade-off is intentional —
    // the alternative ("return 204 always so retries are safe") would mask genuine bad-id
    // requests during normal operation. Documented in story 2.3 review findings.
    const repo = todoRepository(db);
    const created = repo.create({ text: 'gone' });

    expect(repo.delete(created.id)).toBe(true);
    expect(repo.delete(created.id)).toBe(false);
    expect(repo.list()).toEqual([]);
  });
});
