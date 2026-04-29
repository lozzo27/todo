import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from './app.js';
import { openDb, type Db } from './db/connection.js';
import { applySchema } from './db/schema.js';
import type { FastifyInstance } from 'fastify';

let dir: string;
let db: Db;
let app: FastifyInstance;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'todo-app-'));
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

describe('buildApp', () => {
  it('GET /health responds 200 with { ok: true }', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('decorates the instance with the db', () => {
    expect(app.db).toBe(db);
    expect(app.db.open).toBe(true);
  });

  it('returns 404 with Problem-Details for unknown routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.title).toBeTruthy();
  });

  it('schema is applied — todos table exists in the test db', () => {
    const row = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todos'`)
      .get();
    expect(row).toEqual({ name: 'todos' });
  });
});
