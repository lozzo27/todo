import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiError, apiFetch } from './client';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeResponse(body: unknown, init: ResponseInit): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

describe('apiFetch', () => {
  it('prepends /api to the path before calling fetch', async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await apiFetch<{ ok: boolean }>('/todos');

    const call = fetchMock.mock.calls[0]!;
    expect(call[0]).toBe('/api/todos');
  });

  it('sets Content-Type: application/json on requests', async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await apiFetch<{ ok: boolean }>('/todos', { method: 'POST', body: '{}' });

    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('parses JSON on a successful 2xx response', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse({ id: '1', text: 'a' }, { status: 200 }),
    );
    const data = await apiFetch<{ id: string; text: string }>('/todos/1');
    expect(data).toEqual({ id: '1', text: 'a' });
  });

  it('returns undefined on a 204 No Content response', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const data = await apiFetch<undefined>('/todos/1', { method: 'DELETE' });
    expect(data).toBeUndefined();
  });

  it('throws ApiError carrying statusCode, parsed body, and Problem-Details title', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse(
        { title: 'Validation failed', errors: [{ path: 'text', message: 'x' }] },
        { status: 400 },
      ),
    );

    await expect(apiFetch('/todos', { method: 'POST', body: '{}' }))
      .rejects.toMatchObject({
        statusCode: 400,
        message: 'Validation failed',
        body: {
          title: 'Validation failed',
          errors: [{ path: 'text', message: 'x' }],
        },
      });
  });

  it('thrown error is an instance of ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      makeResponse({ title: 'Boom' }, { status: 500 }),
    );
    await expect(apiFetch('/todos')).rejects.toBeInstanceOf(ApiError);
  });

  it('falls back to a status-based message on malformed JSON in error response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('not-json', {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(apiFetch('/todos')).rejects.toMatchObject({
      statusCode: 500,
      message: 'Request failed: 500',
      body: null,
    });
  });

  it('honours VITE_API_BASE override (forward-ready for split-host deployments)', async () => {
    vi.stubEnv('VITE_API_BASE', '/v2/api');
    vi.resetModules();
    const fresh = await import('./client');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await fresh.apiFetch<{ ok: boolean }>('/todos');
    expect(fetchMock.mock.calls[0]![0]).toBe('/v2/api/todos');
    vi.unstubAllEnvs();
  });

  it('strips trailing slashes from VITE_API_BASE override', async () => {
    vi.stubEnv('VITE_API_BASE', '/v2/api/');
    vi.resetModules();
    const fresh = await import('./client');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await fresh.apiFetch<{ ok: boolean }>('/todos');
    expect(fetchMock.mock.calls[0]![0]).toBe('/v2/api/todos');
    vi.unstubAllEnvs();
  });

  it('falls back to /api when VITE_API_BASE is the empty string', async () => {
    vi.stubEnv('VITE_API_BASE', '');
    vi.resetModules();
    const fresh = await import('./client');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));
    await fresh.apiFetch<{ ok: boolean }>('/todos');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/todos');
    vi.unstubAllEnvs();
  });
});
