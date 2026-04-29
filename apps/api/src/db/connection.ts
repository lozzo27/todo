import Database from 'better-sqlite3';

export type Db = Database.Database;

/**
 * Open a SQLite database file with hardened defaults:
 *
 * - `busy_timeout = 5000` — wait up to 5s for a lock instead of throwing
 *   `SQLITE_BUSY` immediately on rapid restarts.
 * - `journal_mode = WAL` — survives `kill -9` mid-write (NFR5-7, FR14).
 *   Throws if the filesystem refuses WAL (some network mounts).
 * - `foreign_keys = ON` — standard practice; no FKs in v1 but free.
 * - `integrity_check` — catches truncated/corrupt files that better-sqlite3
 *   would otherwise silently treat as a fresh empty DB on next write.
 *
 * Caller is responsible for closing via `db.close()`.
 */
export function openDb(path: string): Db {
  const db = new Database(path);

  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = WAL');

  const mode = db.pragma('journal_mode', { simple: true });
  if (mode !== 'wal') {
    db.close();
    throw new Error(
      `Failed to set WAL mode (got '${String(mode)}'). The filesystem at '${path}' may not support WAL.`,
    );
  }

  db.pragma('foreign_keys = ON');

  const integrity = db.pragma('integrity_check', { simple: true });
  if (integrity !== 'ok') {
    db.close();
    throw new Error(
      `Database integrity check failed at '${path}': ${String(integrity)}. The database file may be corrupted.`,
    );
  }

  return db;
}
