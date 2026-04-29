import { uuidv7 } from 'uuidv7';
import type {
  CreateTodoRequest,
  FilterValue,
  Todo,
  UpdateTodoRequest,
} from '@todo/shared';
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
  list(filter?: FilterValue): Todo[];
  update(id: string, patch: UpdateTodoRequest): Todo | null;
  delete(id: string): boolean;
  clearCompleted(): number;
}

export function todoRepository(db: Db): TodoRepository {
  const insertStmt = db.prepare(
    `INSERT INTO todos (id, text, completed, created_at) VALUES (?, ?, 0, ?)`,
  );
  const listAllStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos ORDER BY created_at ASC, id ASC`,
  );
  const listActiveStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos WHERE completed = 0 ORDER BY created_at ASC, id ASC`,
  );
  const listCompletedStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos WHERE completed = 1 ORDER BY created_at ASC, id ASC`,
  );
  const selectStmt = db.prepare(
    `SELECT id, text, completed, created_at FROM todos WHERE id = ?`,
  );
  const updateTextStmt = db.prepare(
    `UPDATE todos SET text = ? WHERE id = ?`,
  );
  const updateCompletedStmt = db.prepare(
    `UPDATE todos SET completed = ? WHERE id = ?`,
  );
  const updateBothStmt = db.prepare(
    `UPDATE todos SET text = ?, completed = ? WHERE id = ?`,
  );
  const deleteStmt = db.prepare(`DELETE FROM todos WHERE id = ?`);
  const clearCompletedStmt = db.prepare(`DELETE FROM todos WHERE completed = 1`);

  return {
    create(input) {
      const id = uuidv7();
      const text = input.text.trim();
      const createdAt = new Date().toISOString();
      insertStmt.run(id, text, createdAt);
      return { id, text, completed: false, createdAt };
    },
    list(filter) {
      const stmt =
        filter === 'active'
          ? listActiveStmt
          : filter === 'completed'
            ? listCompletedStmt
            : listAllStmt;
      return (stmt.all() as TodoRow[]).map(toApi);
    },
    update(id, patch) {
      const existing = selectStmt.get(id) as TodoRow | undefined;
      if (!existing) return null;

      const trimmedText = patch.text === undefined ? undefined : patch.text.trim();
      const completedFlag = patch.completed === undefined ? undefined : (patch.completed ? 1 : 0);

      if (trimmedText !== undefined && completedFlag !== undefined) {
        updateBothStmt.run(trimmedText, completedFlag, id);
      } else if (trimmedText !== undefined) {
        updateTextStmt.run(trimmedText, id);
      } else if (completedFlag !== undefined) {
        updateCompletedStmt.run(completedFlag, id);
      }

      const updated = selectStmt.get(id) as TodoRow;
      return toApi(updated);
    },
    delete(id) {
      // `>= 1` rather than `=== 1` so a hypothetical future schema change that
      // relaxes the PRIMARY KEY constraint doesn't silently turn deletions into 404s.
      // Today the PK guarantees changes is 0 or 1.
      const result = deleteStmt.run(id);
      return result.changes >= 1;
    },
    clearCompleted() {
      const result = clearCompletedStmt.run();
      return result.changes;
    },
  };
}
