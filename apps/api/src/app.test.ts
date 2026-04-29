import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from './app.js';
import { openDb, type Db } from './db/connection.js';
import { applySchema } from './db/schema.js';
import type { FastifyInstance } from 'fastify';

const FIXTURE_HTML = '<!doctype html><title>fixture</title>';

describe('buildApp — dev mode (no webDistPath)', () => {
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

  it('GET /api/health responds 200 with { ok: true }', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('decorates the instance with the db', () => {
    expect(app.db).toBe(db);
    expect(app.db.open).toBe(true);
  });

  it('returns 404 with Problem-Details for unknown /api routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBeTruthy();
  });

  it('returns 404 JSON (no SPA fallback) for non-/api GETs', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBeTruthy();
  });

  it('schema is applied — todos table exists in the test db', () => {
    const row = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todos'`)
      .get();
    expect(row).toEqual({ name: 'todos' });
  });
});

describe('buildApp — single-port mode (webDistPath set)', () => {
  let dir: string;
  let webDir: string;
  let db: Db;
  let app: FastifyInstance;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'todo-app-'));
    webDir = mkdtempSync(join(tmpdir(), 'web-dist-'));
    writeFileSync(join(webDir, 'index.html'), FIXTURE_HTML);
    db = openDb(join(dir, 'test.db'));
    applySchema(db);
    app = await buildApp({ db, logger: false, webDistPath: webDir });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
    rmSync(webDir, { recursive: true, force: true });
  });

  it('GET /index.html serves the static fixture', async () => {
    const res = await app.inject({ method: 'GET', url: '/index.html' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<!doctype html>');
  });

  it('GET / falls back to the SPA index', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<!doctype html>');
  });

  it('GET /api/health still answers 200 { ok: true }', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('GET /api/nope returns Problem-Details 404, not SPA', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Not Found');
  });

  it('GET /missing-asset.js falls back to SPA index (no client router today, future-ready)', async () => {
    const res = await app.inject({ method: 'GET', url: '/missing-asset.js' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<!doctype html>');
  });

  it('POST /api/todos still creates a todo (existing happy path)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/todos',
      payload: { text: 'buy milk' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().text).toBe('buy milk');
  });

  it('POST /missing-route returns Problem-Details 404 (NOT SPA — method guard)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/missing-route',
      payload: {},
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Not Found');
  });
});
