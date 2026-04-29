import type { ProblemDetail } from '@todo/shared';
import { ApiError } from './client';

export function describeMutationError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body;
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
      const pd = body as Partial<ProblemDetail>;
      if (typeof pd.detail === 'string' && pd.detail.length > 0) {
        return pd.detail;
      }
      if (typeof pd.title === 'string' && pd.title.length > 0) {
        return pd.title;
      }
    }
    return error.message;
  }
  return 'Network error — please retry';
}
