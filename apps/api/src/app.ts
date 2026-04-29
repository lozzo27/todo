import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Db } from './db/connection.js';
import { errorHandler, type ProblemDetail } from './error-handler.js';
import { healthRoute } from './routes/health.js';
import { todosRoute } from './routes/todos.js';

export interface BuildAppOptions {
  db: Db;
  logger?: boolean;
  webDistPath?: string;
}

const NOT_FOUND_BODY: ProblemDetail = { title: 'Not Found' };

/**
 * Build the Fastify app with the given database. Pure factory — does not
 * call `.listen()` and does not open the database. Production callers wire
 * a real DB; tests pass an in-memory or tempfile DB.
 *
 * When `webDistPath` is set, the app additionally serves the SPA bundle
 * from that directory and falls back to `index.html` for unknown GET routes
 * (single-port mode). Without `webDistPath`, only the `/api/*` routes are
 * served and unknown paths return Problem-Details JSON.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  app.decorate('db', options.db);
  app.setErrorHandler(errorHandler);

  await app.register(
    async (api) => {
      await api.register(healthRoute);
      await api.register(todosRoute);
    },
    { prefix: '/api' },
  );

  if (options.webDistPath) {
    if (!existsSync(options.webDistPath) || !statSync(options.webDistPath).isDirectory()) {
      throw new Error(
        `webDistPath does not exist or is not a directory: ${options.webDistPath}`,
      );
    }
    if (!existsSync(join(options.webDistPath, 'index.html'))) {
      throw new Error(
        `webDistPath missing index.html: ${join(options.webDistPath, 'index.html')}`,
      );
    }
    await app.register(fastifyStatic, {
      root: options.webDistPath,
      wildcard: false,
    });
    app.setNotFoundHandler((request, reply) => {
      const isApi =
        request.url === '/api' ||
        request.url.startsWith('/api/') ||
        request.url.startsWith('/api?');
      const isReadable = request.method === 'GET' || request.method === 'HEAD';
      if (isApi || !isReadable) {
        reply.status(404).send(NOT_FOUND_BODY);
        return;
      }
      reply.sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((_request, reply) => {
      reply.status(404).send(NOT_FOUND_BODY);
    });
  }

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
  }
}
