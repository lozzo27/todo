import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App', () => {
  it('renders the Todo main landmark', () => {
    render(<App />);
    expect(screen.getByRole('main', { name: 'Todo list' })).toBeInTheDocument();
  });

  it('renders the new-todo input', () => {
    render(<App />);
    expect(screen.getByLabelText(/add a todo/i)).toBeInTheDocument();
  });
});
