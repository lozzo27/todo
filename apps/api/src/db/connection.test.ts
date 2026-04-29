import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './connection.js';

const tempDirs: string[] = [];

function makeTempDb(): string {
  const dir = mkdtempSync(join(tmpdir(), 'todo-conn-'));
  tempDirs.push(dir);
  return join(dir, 'test.db');
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('openDb', () => {
  it('opens a SQLite database file at the given path', () => {
    const path = makeTempDb();
    const db = openDb(path);
    expect(db.open).toBe(true);
    db.close();
  });

  it('sets PRAGMA journal_mode=WAL', () => {
    const path = makeTempDb();
    const db = openDb(path);
    const mode = db.pragma('journal_mode', { simple: true });
    expect(mode).toBe('wal');
    db.close();
  });

  it('sets PRAGMA foreign_keys=ON', () => {
    const path = makeTempDb();
    const db = openDb(path);
    const fk = db.pragma('foreign_keys', { simple: true });
    expect(fk).toBe(1);
    db.close();
  });

  it('is reopenable on the same file (idempotent across processes)', () => {
    const path = makeTempDb();
    const a = openDb(path);
    a.close();
    const b = openDb(path);
    expect(b.open).toBe(true);
    expect(b.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(b.pragma('foreign_keys', { simple: true })).toBe(1);
    b.close();
  });

  it('passes integrity_check on a fresh DB', () => {
    const path = makeTempDb();
    const db = openDb(path);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    db.close();
  });
});
