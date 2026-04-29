import type { FastifyInstance } from 'fastify';
import { loadConfig } from './config.js';
import { openDb, type Db } from './db/connection.js';
import { applySchema } from './db/schema.js';
import { buildApp } from './app.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

let shuttingDown = false;
let app: FastifyInstance | null = null;
let db: Db | null = null;

const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;

  console.error(`[server] received ${signal}, shutting down...`);

  const forceExit = setTimeout(() => {
    // eslint-disable-next-line no-console
    console.error('[server] shutdown timeout exceeded; forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    if (app) await app.close();
    if (db) db.close();
    clearTimeout(forceExit);
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExit);
    // eslint-disable-next-line no-console
    console.error('[server] error during shutdown:', err);
    process.exit(1);
  }
};

// Register handlers BEFORE any awaits — covers signal-during-startup.
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  const { PORT, HOST, DB_PATH, WEB_DIST_PATH } = loadConfig();
  db = openDb(DB_PATH);
  applySchema(db);
  app = await buildApp({ db, logger: true, webDistPath: WEB_DIST_PATH });
  await app.listen({ port: PORT, host: HOST });
  app.log.info(
    `api listening on http://${HOST}:${PORT}, db at ${db.name}` +
      (WEB_DIST_PATH ? `, web served from ${WEB_DIST_PATH}` : ''),
  );
} catch (err) {
  console.error('[server] failed to start:', err);
  if (db) {
    try {
      db.close();
    } catch {
      // best-effort
    }
  }
  process.exit(1);
}
