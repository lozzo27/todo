import { describe, it, expect } from 'vitest';
import { ApiError } from './client';
import { describeMutationError } from './error-message';

describe('describeMutationError', () => {
  it('returns body.detail when ApiError body has detail', () => {
    const err = new ApiError(
      400,
      { title: 'Validation failed', detail: 'Text cannot be empty.' },
      'Validation failed',
    );
    expect(describeMutationError(err)).toBe('Text cannot be empty.');
  });

  it('returns body.title when ApiError body has title only', () => {
    const err = new ApiError(
      404,
      { title: 'Todo not found' },
      'Todo not found',
    );
    expect(describeMutationError(err)).toBe('Todo not found');
  });

  it('returns error.message when ApiError body is null', () => {
    const err = new ApiError(500, null, 'Request failed: 500');
    expect(describeMutationError(err)).toBe('Request failed: 500');
  });

  it('returns network message for plain Error (not ApiError)', () => {
    expect(describeMutationError(new Error('boom'))).toBe(
      'Network error — please retry',
    );
  });

  it('returns network message for TypeError (fetch reject)', () => {
    expect(describeMutationError(new TypeError('Failed to fetch'))).toBe(
      'Network error — please retry',
    );
  });

  it('returns network message for non-Error thrown values', () => {
    expect(describeMutationError('string')).toBe(
      'Network error — please retry',
    );
    expect(describeMutationError(null)).toBe('Network error — please retry');
    expect(describeMutationError(undefined)).toBe(
      'Network error — please retry',
    );
  });

  it('falls back to message when body is non-object (e.g., array)', () => {
    const err = new ApiError(400, ['malformed'], 'Request failed: 400');
    expect(describeMutationError(err)).toBe('Request failed: 400');
  });

  it('truncates long detail at 500 chars with ellipsis (E1)', () => {
    const longDetail = 'a'.repeat(2000);
    const err = new ApiError(
      400,
      { title: 'Validation failed', detail: longDetail },
      'Validation failed',
    );
    const result = describeMutationError(err);
    expect(result.length).toBeLessThanOrEqual(501); // 500 + ellipsis
    expect(result.endsWith('…')).toBe(true);
  });

  it('truncates long title when no detail present (E1)', () => {
    const longTitle = 'b'.repeat(2000);
    const err = new ApiError(400, { title: longTitle }, longTitle);
    const result = describeMutationError(err);
    expect(result.length).toBeLessThanOrEqual(501);
    expect(result.endsWith('…')).toBe(true);
  });

  it('returns empty string for AbortError DOMException (E5)', () => {
    const err = new DOMException('aborted', 'AbortError');
    expect(describeMutationError(err)).toBe('');
  });

  it('returns network message for non-AbortError DOMException', () => {
    const err = new DOMException('something else', 'NotAllowedError');
    expect(describeMutationError(err)).toBe('Network error — please retry');
  });
});
