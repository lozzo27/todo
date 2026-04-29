import type { Db } from './connection.js';

const SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS todos (
    id          TEXT PRIMARY KEY,
    text        TEXT NOT NULL,
    completed   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    CHECK (length(trim(text)) > 0),
    CHECK (completed IN (0, 1))
  );
  CREATE INDEX IF NOT EXISTS idx_todos_completed ON todos(completed);
`;

/**
 * Apply the canonical schema to an open database.
 * Idempotent — safe to call on every server start (NFR9, AR21).
 */
export function applySchema(db: Db): void {
  db.exec(SCHEMA_DDL);
}
