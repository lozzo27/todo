import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FilterBar } from './FilterBar';

describe('FilterBar', () => {
  it('renders three buttons labeled All, Active, Completed inside a toolbar', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);

    const toolbar = screen.getByRole('toolbar', { name: /filter todos/i });
    expect(toolbar).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Active' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Completed' })).toBeInTheDocument();
  });

  it('selected button has aria-pressed="true"; others have "false"', () => {
    render(<FilterBar selected="active" onChange={() => {}} />);

    expect(
      screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(
      screen.getByRole('button', { name: 'Active' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByRole('button', { name: 'Completed' }).getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('clicking each button calls onChange with the corresponding FilterValue', () => {
    const onChange = vi.fn();
    render(<FilterBar selected="all" onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));

    expect(onChange.mock.calls).toEqual([['active'], ['completed'], ['all']]);
  });

  it('selected button has the distinct selected style class', () => {
    render(<FilterBar selected="completed" onChange={() => {}} />);

    const completed = screen.getByRole('button', { name: 'Completed' });
    expect(completed.className).toContain('bg-neutral-700');
    expect(completed.className).toContain('text-white');

    const all = screen.getByRole('button', { name: 'All' });
    expect(all.className).toContain('bg-neutral-100');
    expect(all.className).not.toContain('bg-neutral-700');
  });

  it('every button exposes a focus-visible ring class (FR24 + WCAG 2.4.7)', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.className).toMatch(/focus-visible:ring-2/);
    }
  });

  it('clicking the already-selected button still fires onChange with the same value', () => {
    const onChange = vi.fn();
    render(<FilterBar selected="active" onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));

    expect(onChange).toHaveBeenCalledWith('active');
  });

  it('roving tabindex: only the selected button has tabIndex=0 on initial render', () => {
    render(<FilterBar selected="active" onChange={() => {}} />);

    expect(screen.getByRole('button', { name: 'All' }).tabIndex).toBe(-1);
    expect(screen.getByRole('button', { name: 'Active' }).tabIndex).toBe(0);
    expect(screen.getByRole('button', { name: 'Completed' }).tabIndex).toBe(-1);
  });

  it('ArrowRight moves focus to the next button (with wrap-around at the end)', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);
    const all = screen.getByRole('button', { name: 'All' });
    const active = screen.getByRole('button', { name: 'Active' });
    const completed = screen.getByRole('button', { name: 'Completed' });

    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowRight' });
    expect(active).toHaveFocus();
    expect(active.tabIndex).toBe(0);
    expect(all.tabIndex).toBe(-1);

    fireEvent.keyDown(active, { key: 'ArrowRight' });
    expect(completed).toHaveFocus();

    fireEvent.keyDown(completed, { key: 'ArrowRight' });
    expect(all).toHaveFocus();
  });

  it('ArrowLeft moves focus to the previous button (with wrap-around at the start)', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);
    const all = screen.getByRole('button', { name: 'All' });
    const completed = screen.getByRole('button', { name: 'Completed' });
    const active = screen.getByRole('button', { name: 'Active' });

    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowLeft' });
    expect(completed).toHaveFocus();

    fireEvent.keyDown(completed, { key: 'ArrowLeft' });
    expect(active).toHaveFocus();
  });

  it('Home and End jump focus to the first and last buttons', () => {
    render(<FilterBar selected="active" onChange={() => {}} />);
    const all = screen.getByRole('button', { name: 'All' });
    const active = screen.getByRole('button', { name: 'Active' });
    const completed = screen.getByRole('button', { name: 'Completed' });

    active.focus();
    fireEvent.keyDown(active, { key: 'End' });
    expect(completed).toHaveFocus();

    fireEvent.keyDown(completed, { key: 'Home' });
    expect(all).toHaveFocus();
  });

  it('arrow-key navigation moves focus only — selection still requires click/Enter', () => {
    const onChange = vi.fn();
    render(<FilterBar selected="all" onChange={onChange} />);
    const all = screen.getByRole('button', { name: 'All' });

    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Active' }), { key: 'ArrowRight' });

    expect(onChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });
});
