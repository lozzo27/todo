export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly body: unknown,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function resolveApiBase(): string {
  const raw = import.meta.env.VITE_API_BASE as string | undefined;
  const value = raw && raw.length > 0 ? raw : '/api';
  return value.replace(/\/+$/, '');
}

const API_BASE: string = resolveApiBase();

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const title =
      body !== null &&
      typeof body === 'object' &&
      Object.prototype.hasOwnProperty.call(body, 'title')
        ? String((body as { title: unknown }).title)
        : `Request failed: ${res.status}`;
    throw new ApiError(res.status, body, title);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  try {
    return (await res.json()) as T;
  } catch {
    // Plain Error (NOT ApiError) so describeMutationError routes to the
    // network-message path rather than surfacing engine-style JSON text.
    // Story 4.2 AC2.
    throw new Error(`Response was not valid JSON (status ${res.status})`);
  }
}
