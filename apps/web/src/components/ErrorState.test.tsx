import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('renders the message inside an element with role="alert"', () => {
    render(<ErrorState message="Network error — please retry" onRetry={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).toContain('Network error — please retry');
  });

  it('locks the heading copy "Couldn\'t load your todos"', () => {
    render(<ErrorState message="boom" onRetry={() => {}} />);
    expect(screen.getByText(/couldn't load your todos/i)).toBeInTheDocument();
  });

  it('renders a Retry button that calls onRetry exactly once on click', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="boom" onRetry={onRetry} />);
    const button = screen.getByRole('button', { name: /retry/i });
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('disables the button and shows "Retrying…" when retrying={true}', () => {
    render(
      <ErrorState message="boom" onRetry={() => {}} retrying={true} />,
    );
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toMatch(/retrying/i);
  });

  it('button enabled with label "Retry" when retrying={false}', () => {
    render(<ErrorState message="boom" onRetry={() => {}} retrying={false} />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toMatch(/^retry$/i);
  });

  it('retry button has focus-visible:ring-2 (carry-forward Story 2.1 P6)', () => {
    render(<ErrorState message="boom" onRetry={() => {}} />);
    const button = screen.getByRole('button');
    expect(button.className).toMatch(/focus-visible:ring-2/);
  });

  it('alert root does NOT carry redundant aria-live or aria-atomic (role=alert implies both)', () => {
    render(<ErrorState message="boom" onRetry={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBeNull();
    expect(alert.getAttribute('aria-atomic')).toBeNull();
  });
});
