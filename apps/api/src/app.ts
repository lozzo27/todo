import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from './db/connection.js';
import { errorHandler, type ProblemDetail } from './error-handler.js';
import { healthRoute } from './routes/health.js';
import { todosRoute } from './routes/todos.js';

export interface BuildAppOptions {
  db: Db;
  logger?: boolean;
}

/**
 * Build the Fastify app with the given database. Pure factory — does not
 * call `.listen()` and does not open the database. Production callers wire
 * a real DB; tests pass an in-memory or tempfile DB.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  // Decorate request/instance with the DB so future routes can grab it.
  app.decorate('db', options.db);

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((_request, reply) => {
    const body: ProblemDetail = { title: 'Not Found' };
    reply.status(404).send(body);
  });
  await app.register(healthRoute);
  await app.register(todosRoute);

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
  }
}
