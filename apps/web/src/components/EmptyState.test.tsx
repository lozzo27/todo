import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders the documented copy', () => {
    render(<EmptyState />);
    expect(
      screen.getByText(/no todos yet/i),
    ).toBeInTheDocument();
  });

  it('uses semantic HTML (paragraph for the message text)', () => {
    const { container } = render(<EmptyState />);
    const para = container.querySelector('p');
    expect(para).not.toBeNull();
    expect(para?.textContent).toMatch(/no todos yet/i);
  });

  it('is a leaf component — does not render its own landmark', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelector('main')).toBeNull();
  });
});
