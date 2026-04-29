import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingState } from './LoadingState';

describe('LoadingState', () => {
  it('renders a role="status" element with an accessible name matching /loading/i', () => {
    render(<LoadingState />);
    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status.textContent).toMatch(/loading/i);
  });

  it('uses aria-live="polite" for non-intrusive announcement', () => {
    render(<LoadingState />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('is a leaf component — does not render its own landmark', () => {
    const { container } = render(<LoadingState />);
    expect(container.querySelector('main')).toBeNull();
  });

  it('exposes no interactive controls', () => {
    const { container } = render(<LoadingState />);
    expect(container.querySelectorAll('button')).toHaveLength(0);
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(container.querySelectorAll('a')).toHaveLength(0);
  });
});
