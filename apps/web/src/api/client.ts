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

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...init, headers });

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
    // Throw plain Error (NOT ApiError) so describeMutationError routes this
    // to the network-message path rather than surfacing the engine-style
    // "Response was not valid JSON" text. Story 4.2 AC2.
    throw new Error(`Response was not valid JSON (status ${res.status})`);
  }
}
