import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FilterValue } from '@todo/shared';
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

  it('Story 5.1 AC4: ArrowRight from "Completed" wraps to "All"', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);
    const completed = screen.getByRole('button', { name: 'Completed' });
    completed.focus();
    fireEvent.keyDown(completed, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: 'All' })).toHaveFocus();
  });

  it('Story 5.1 AC4: ArrowLeft from "All" wraps to "Completed"', () => {
    render(<FilterBar selected="all" onChange={() => {}} />);
    const all = screen.getByRole('button', { name: 'All' });
    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Completed' })).toHaveFocus();
  });

  it('Story 5.1 AC4: single tab stop — Tab leaves the toolbar after one stop (APG)', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">before</button>
        <FilterBar selected="all" onChange={() => {}} />
        <button type="button">after</button>
      </>,
    );

    const before = screen.getByRole('button', { name: 'before' });
    const all = screen.getByRole('button', { name: 'All' });
    const after = screen.getByRole('button', { name: 'after' });

    before.focus();
    expect(document.activeElement).toBe(before);

    await user.tab();
    expect(document.activeElement).toBe(all);

    await user.tab();
    expect(document.activeElement).toBe(after);

    // None of the FilterBar buttons should hold focus past the single stop.
    expect(screen.getByRole('button', { name: 'Active' })).not.toHaveFocus();
    expect(screen.getByRole('button', { name: 'Completed' })).not.toHaveFocus();
  });

  it('Story 5.1 AC4: Enter on a focusable filter button selects it (aria-pressed flips)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Harness() {
      // Stateful wrapper so aria-pressed reflects the post-click selected state.
      const [selected, setSelected] = useState<FilterValue>('all');
      return (
        <FilterBar
          selected={selected}
          onChange={(v) => {
            onChange(v);
            setSelected(v);
          }}
        />
      );
    }
    render(<Harness />);

    const all = screen.getByRole('button', { name: 'All' });
    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowRight' });

    const active = screen.getByRole('button', { name: 'Active' });
    expect(active).toHaveFocus();
    // userEvent.keyboard('{Enter}') simulates the full keyboard activation
    // pipeline (keydown → keypress → click → keyup) on a focused <button>,
    // so a regression that prevents Enter activation (e.g. a stray
    // event.preventDefault on keyDown) actually surfaces here.
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith('active');
    expect(active.getAttribute('aria-pressed')).toBe('true');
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
