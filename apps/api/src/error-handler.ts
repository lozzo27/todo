import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import type { ProblemDetail } from '@todo/shared';
import { ZodError } from 'zod';

export type { ProblemDetail };

/**
 * Centralized Fastify error handler. Translates thrown errors into the
 * simplified Problem-Details JSON shape from architecture AR15.
 *
 * - ZodError → 400 with `errors` array.
 * - Non-Error throws (string, plain object, undefined) → 500 with sanitized
 *   body (cannot trust `statusCode` on arbitrary thrown values).
 * - Fastify errors with statusCode < 500 → that status with sanitized title.
 *   Stack and internal `detail` are NEVER leaked.
 * - 5xx → 500 with `Internal Server Error` and full stack logged via pino.
 */
export function errorHandler(
  error: FastifyError | ZodError | unknown,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof ZodError) {
    const body: ProblemDetail = {
      title: 'Validation failed',
      errors: error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    };
    reply.status(400).send(body);
    return;
  }

  if (!(error instanceof Error)) {
    request.log.error({ thrown: error }, 'non-Error thrown from route');
    const body: ProblemDetail = { title: 'Internal Server Error' };
    reply.status(500).send(body);
    return;
  }

  const fastifyError = error as FastifyError;
  const statusCode = fastifyError.statusCode ?? 500;

  if (statusCode >= 500) {
    request.log.error(error);
    const body: ProblemDetail = { title: 'Internal Server Error' };
    reply.status(500).send(body);
    return;
  }

  const body: ProblemDetail = {
    title: fastifyError.message || 'Request failed',
  };
  reply.status(statusCode).send(body);
}
