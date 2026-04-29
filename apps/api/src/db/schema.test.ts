import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from './connection.js';
import { applySchema } from './schema.js';

let dir: string;
let dbPath: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'todo-schema-'));
  dbPath = join(dir, 'test.db');
  db = openDb(dbPath);
  applySchema(db);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('applySchema', () => {
  it('creates the todos table with the expected columns', () => {
    const cols = db.pragma('table_info(todos)') as Array<{
      name: string;
      type: string;
      notnull: number;
      pk: number;
    }>;
    const colMap = Object.fromEntries(cols.map((c) => [c.name, c]));

    expect(Object.keys(colMap).sort()).toEqual(['completed', 'created_at', 'id', 'text']);
    expect(colMap.id?.pk).toBe(1);
    expect(colMap.id?.type).toBe('TEXT');
    expect(colMap.text?.notnull).toBe(1);
    expect(colMap.text?.type).toBe('TEXT');
    expect(colMap.completed?.notnull).toBe(1);
    expect(colMap.completed?.type).toBe('INTEGER');
    expect(colMap.created_at?.notnull).toBe(1);
    expect(colMap.created_at?.type).toBe('TEXT');
  });

  it('creates the idx_todos_completed index on completed', () => {
    const indexes = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'todos'`)
      .all() as Array<{ name: string }>;
    const names = indexes.map((i) => i.name);
    expect(names).toContain('idx_todos_completed');
  });

  it('is idempotent — running twice does not error', () => {
    expect(() => applySchema(db)).not.toThrow();
    expect(() => applySchema(db)).not.toThrow();
    // Schema unchanged
    const cols = db.pragma('table_info(todos)') as Array<{ name: string }>;
    expect(cols).toHaveLength(4);
  });

  it('rejects empty text via CHECK constraint', () => {
    expect(() =>
      db
        .prepare(`INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, ?, ?)`)
        .run('a', '', 0, '2026-04-28T00:00:00Z'),
    ).toThrow(/CHECK constraint/);
  });

  it('rejects whitespace-only text via CHECK constraint', () => {
    expect(() =>
      db
        .prepare(`INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, ?, ?)`)
        .run('a', '   ', 0, '2026-04-28T00:00:00Z'),
    ).toThrow(/CHECK constraint/);
  });

  it('rejects completed values outside {0, 1} via CHECK constraint', () => {
    expect(() =>
      db
        .prepare(`INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, ?, ?)`)
        .run('a', 'task', 2, '2026-04-28T00:00:00Z'),
    ).toThrow(/CHECK constraint/);
  });

  it('accepts a valid row', () => {
    expect(() =>
      db
        .prepare(`INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, ?, ?)`)
        .run('a', 'buy milk', 0, '2026-04-28T00:00:00Z'),
    ).not.toThrow();
    const row = db.prepare(`SELECT * FROM todos WHERE id = ?`).get('a');
    expect(row).toEqual({
      id: 'a',
      text: 'buy milk',
      completed: 0,
      created_at: '2026-04-28T00:00:00Z',
    });
  });
});
