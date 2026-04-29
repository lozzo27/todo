import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { z } from 'zod';
import { errorHandler } from './error-handler.js';

async function buildAppThatThrows(thrower: () => never): Promise<ReturnType<typeof Fastify>> {
  const app = Fastify({ logger: false });
  app.setErrorHandler(errorHandler);
  app.get('/test', thrower);
  await app.ready();
  return app;
}

describe('errorHandler', () => {
  it('returns 400 with Problem-Details errors array on ZodError', async () => {
    // Build a real ZodError via a real failing parse — keeps the test honest
    // if Zod ever changes its `ZodIssue` shape.
    const realParse = z.object({ field: z.string() }).safeParse({ field: 123 });
    expect(realParse.success).toBe(false);
    const realError = realParse.error!;

    const app = await buildAppThatThrows(() => {
      throw realError;
    });
    const res = await app.inject({ method: 'GET', url: '/test' });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.title).toBe('Validation failed');
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].path).toBe('field');
    expect(body.errors[0].message).toBeTruthy();
    await app.close();
  });

  it('returns 4xx Problem-Details for Fastify errors with a statusCode', async () => {
    const app = await buildAppThatThrows(() => {
      const err = new Error('Not authorized') as Error & { statusCode?: number };
      err.statusCode = 401;
      throw err;
    });
    const res = await app.inject({ method: 'GET', url: '/test' });
    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.title).toBe('Not authorized');
    // 4xx no longer duplicates message into both title and detail (CR Patch 9).
    expect(body.detail).toBeUndefined();
    await app.close();
  });

  it('treats non-Error throws as 500 with sanitized body', async () => {
    const app = await buildAppThatThrows((() => {
      // Throwing a non-Error value is intentional for this test; coerce to bypass TS.
      const thrown: unknown = 'plain string from a route';
      throw thrown;
    }) as () => never);
    const res = await app.inject({ method: 'GET', url: '/test' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.title).toBe('Internal Server Error');
    expect(JSON.stringify(body)).not.toContain('plain string from a route');
    await app.close();
  });

  it('returns 500 with sanitized body for uncaught errors (no stack leak)', async () => {
    const app = await buildAppThatThrows(() => {
      throw new Error('boom in business logic');
    });
    const res = await app.inject({ method: 'GET', url: '/test' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.title).toBe('Internal Server Error');
    expect(body.detail).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('boom in business logic');
    expect(JSON.stringify(body)).not.toContain('stack');
    await app.close();
  });
});
