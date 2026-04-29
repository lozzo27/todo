import type { ProblemDetail } from '@todo/shared';
import { ApiError } from './client';

const MAX_MESSAGE_LENGTH = 500;

function bound(text: string): string {
  return text.length > MAX_MESSAGE_LENGTH
    ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…`
    : text;
}

export function describeMutationError(error: unknown): string {
  // AbortError / cancellation surfaces as a DOMException — return empty so the
  // UI does not show a fake "retry" prompt for an action the user implicitly
  // cancelled (E5 review). Caller already gates the announcement region on
  // syncState === 'error', so an empty string short-circuits cleanly.
  if (
    error instanceof DOMException &&
    error.name === 'AbortError'
  ) {
    return '';
  }

  if (error instanceof ApiError) {
    const body = error.body;
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
      const pd = body as Partial<ProblemDetail>;
      if (typeof pd.detail === 'string' && pd.detail.trim().length > 0) {
        return bound(pd.detail);
      }
      if (typeof pd.title === 'string' && pd.title.trim().length > 0) {
        return bound(pd.title);
      }
    }
    return error.message;
  }
  return 'Network error — please retry';
}
