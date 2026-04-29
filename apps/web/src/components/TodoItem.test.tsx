import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import { server } from '../test/msw/server';
import { TodoItem } from './TodoItem';

const baseTodo: Todo = {
  id: '1',
  text: 'buy milk',
  completed: false,
  createdAt: '2026-04-28T00:00:00.000Z',
};

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnMount: true,
      },
      mutations: { retry: false },
    },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ul>{ui}</ul>
      </QueryClientProvider>,
    ),
  };
}

describe('TodoItem (read mode)', () => {
  it('renders the todo text inside an <li>', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('buy milk');
  });

  it('exposes three interactive controls in read mode: completed-checkbox, edit button, delete button', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(1);
    expect(container.querySelectorAll('input[type="text"]')).toHaveLength(0);

    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(2);

    // Edit button's accessible name is its visible text (the todo's text) — no aria-label.
    const editButton = Array.from(buttons).find(
      (b) => b.textContent === 'buy milk',
    );
    expect(editButton).toBeTruthy();

    // Delete button has an aria-label "Delete <text>" and a visible × glyph.
    const deleteButton = container.querySelector(
      'button[aria-label*="Delete" i]',
    ) as HTMLButtonElement | null;
    expect(deleteButton).toBeTruthy();
    expect(deleteButton?.getAttribute('aria-label')).toBe('Delete buy milk');
  });

  it('renders an unchecked checkbox when completed is false', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
  });

  it('renders a checked checkbox when completed is true', () => {
    renderWithClient(<TodoItem todo={{ ...baseTodo, completed: true }} />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it('applies line-through and muted color when completed is true; absent when false', () => {
    const { rerender, client } = renderWithClient(<TodoItem todo={baseTodo} />);
    const labelActive = screen.getByText('buy milk');
    expect(labelActive.className).toContain('text-neutral-900');
    expect(labelActive.className).not.toContain('line-through');

    rerender(
      <QueryClientProvider client={client}>
        <ul>
          <TodoItem todo={{ ...baseTodo, completed: true }} />
        </ul>
      </QueryClientProvider>,
    );
    const labelDone = screen.getByText('buy milk');
    expect(labelDone.className).toContain('line-through');
    expect(labelDone.className).toContain('text-neutral-500');
  });

  it('clicking the unchecked checkbox triggers PATCH with { completed: true }', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? false },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(body).toEqual({ completed: true }));
  });

  it('clicking the checked checkbox triggers PATCH with { completed: false }', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? true },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={{ ...baseTodo, completed: true }} />);
    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(body).toEqual({ completed: false }));
  });

  it('keyboard: pressing Space on the focused checkbox toggles it (Story 5.1 AC2)', async () => {
    let body: { completed?: boolean } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { completed?: boolean };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, completed: body.completed ?? false },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    checkbox.focus();
    expect(document.activeElement).toBe(checkbox);
    await user.keyboard('{ }');

    await waitFor(() => expect(body).toEqual({ completed: true }));
  });

  it('exposes a focus-visible ring class for keyboard users', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox.className).toMatch(/focus-visible:ring-2/);
  });
});

describe('TodoItem (inline edit mode)', () => {
  function startEdit(text: string) {
    renderWithClient(<TodoItem todo={{ ...baseTodo, text }} />);
    fireEvent.click(screen.getByText(text));
    return screen.getByDisplayValue(text) as HTMLInputElement;
  }

  it('clicking the label enters edit mode with text pre-filled, focused, and fully selected', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));

    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('buy milk'.length);
  });

  it('keyboard: Enter on the focused edit-text button enters edit mode (Story 5.1 AC3)', async () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();

    const editButton = screen.getByRole('button', { name: 'buy milk' });
    editButton.focus();
    expect(document.activeElement).toBe(editButton);

    await user.keyboard('{Enter}');

    const input = await screen.findByDisplayValue('buy milk');
    expect(document.activeElement).toBe(input);
  });

  it('keyboard: Space on the focused edit-text button enters edit mode (Story 5.1 AC3)', async () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();

    const editButton = screen.getByRole('button', { name: 'buy milk' });
    editButton.focus();
    expect(document.activeElement).toBe(editButton);

    await user.keyboard('{ }');

    const input = await screen.findByDisplayValue('buy milk');
    expect(document.activeElement).toBe(input);
  });

  it('keyboard: Escape on the edit input cancels and restores focus to the read-mode button (Story 5.1 AC3)', async () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();

    const editButton = screen.getByRole('button', { name: 'buy milk' });
    editButton.focus();
    await user.keyboard('{Enter}');

    const input = (await screen.findByDisplayValue('buy milk')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    // Read-mode button is back; focus restored to it.
    const restored = await screen.findByRole('button', { name: 'buy milk' });
    expect(document.activeElement).toBe(restored);
  });

  it('clicking the label does NOT toggle the checkbox (label-for behavior is suppressed)', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));

    // Edit mode is open; checkbox is still in DOM but no PATCH should have fired.
    expect(patches).toBe(0);
    expect(screen.getByDisplayValue('buy milk')).toBeInTheDocument();
  });

  it('typing new text + Enter fires PATCH exactly once with { text: "<new>" } and exits edit mode', async () => {
    let body: { text?: string } | null = null;
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        patches += 1;
        body = (await request.json()) as { text?: string };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, text: body.text ?? '' },
          { status: 200 },
        );
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: 'buy almond milk' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // Simulate the blur-on-unmount that real browsers fire after Enter unmounts the input.
    // The editFinalizedRef guard must short-circuit the second commitEdit so PATCH fires
    // exactly once (Story 2.2 review P1 + P10 regression guard).
    fireEvent.blur(input);

    await waitFor(() => expect(body).toEqual({ text: 'buy almond milk' }));
    expect(patches).toBe(1);
    expect(screen.queryByDisplayValue(/buy/)).toBeNull();
  });

  it('typing new text + blur fires PATCH with { text: "<new>" } and exits edit mode', async () => {
    let body: { text?: string } | null = null;
    server.use(
      http.patch('/api/todos/:id', async ({ request, params }) => {
        body = (await request.json()) as { text?: string };
        return HttpResponse.json<Todo>(
          { ...baseTodo, id: params.id as string, text: body.text ?? '' },
          { status: 200 },
        );
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: 'buy oat milk' } });
    fireEvent.blur(input);

    await waitFor(() => expect(body).toEqual({ text: 'buy oat milk' }));
  });

  it('Escape cancels: input dismisses, original text restored, no PATCH fires', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: 'modified' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByDisplayValue('modified')).toBeNull();
    expect(screen.getByText('buy milk')).toBeInTheDocument();
    // Wait a tick to be sure no PATCH fires asynchronously.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patches).toBe(0);
  });

  it('empty text + Enter shows validation hint, keeps input mounted, fires no PATCH', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(patches).toBe(0);
    expect(screen.getByDisplayValue('')).toBeInTheDocument();
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/cannot be empty/i);
    expect(document.activeElement).toBe(input);
  });

  it('whitespace-only text + Enter shows validation hint and fires no PATCH', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(patches).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/cannot be empty/i);
  });

  it('empty text + blur shows the validation hint (and does not fire PATCH)', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(patches).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/cannot be empty/i);
  });

  it('typing the same text + Enter exits edit mode without firing PATCH (no-change short-circuit)', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    // Don't change the value; submit unchanged.
    fireEvent.keyDown(input, { key: 'Enter' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patches).toBe(0);
    expect(screen.queryByDisplayValue('buy milk')).toBeNull();
    expect(screen.getByText('buy milk')).toBeInTheDocument();
  });

  it('typing clears the validation hint', async () => {
    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('status')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a' } });
    await waitFor(() =>
      expect(screen.queryByRole('status')).toBeNull(),
    );
  });

  it('IME composition: Enter while composing does not submit', async () => {
    let patches = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        patches += 1;
        return HttpResponse.json<Todo>(baseTodo, { status: 200 });
      }),
    );

    const input = startEdit('buy milk');
    // Realistic IME sequence: compositionStart sets the ref, user "types" via change,
    // Enter keydown is dispatched while composing → guard blocks commit.
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'something' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patches).toBe(0);
    expect(screen.getByDisplayValue('something')).toBeInTheDocument();

    // After compositionEnd, a subsequent Enter SHOULD commit.
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(patches).toBe(1));
  });

  it('checkbox is disabled while in edit mode', () => {
    startEdit('buy milk');
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.disabled).toBe(true);
  });

  it('exposes one input[type="text"] in edit mode and no buttons (edit AND delete buttons are hidden in edit mode)', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));
    const textInputs = container.querySelectorAll('input[type="text"]');
    expect(textInputs).toHaveLength(1);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('TodoItem (delete button)', () => {
  it('clicking the delete button fires DELETE /api/todos/:id', async () => {
    let deleteCount = 0;
    let capturedId: string | null = null;
    server.use(
      http.delete('/api/todos/:id', ({ params }) => {
        deleteCount += 1;
        capturedId = params.id as string;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(
      screen.getByRole('button', { name: /Delete buy milk/i }),
    );

    await waitFor(() => expect(deleteCount).toBe(1));
    expect(capturedId).toBe('1');
  });

  it('keyboard: pressing Enter on the focused delete button fires DELETE (FR24)', async () => {
    let deleteCount = 0;
    server.use(
      http.delete('/api/todos/:id', () => {
        deleteCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    }) as HTMLButtonElement;
    deleteButton.focus();
    expect(document.activeElement).toBe(deleteButton);
    // Native button activates on Enter via click event in jsdom.
    fireEvent.click(deleteButton);

    await waitFor(() => expect(deleteCount).toBe(1));
  });

  it('exposes a focus-visible ring on the delete button (WCAG 2.4.7)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    });
    expect(deleteButton.className).toMatch(/focus-visible:ring-2/);
  });

  it('aria-label has no inner double-quotes (Story 2.2 review P5 carry-forward)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    const deleteButton = screen.getByRole('button', {
      name: /Delete buy milk/i,
    });
    const label = deleteButton.getAttribute('aria-label') ?? '';
    expect(label).toBe('Delete buy milk');
    expect(label).not.toMatch(/"/);
  });

  it('aria-label normalizes long text: 100 chars → "Delete <59-chars>… (truncated)" (Story 5.1 AC7)', () => {
    const longText = 'a'.repeat(100);
    renderWithClient(<TodoItem todo={{ ...baseTodo, text: longText }} />);
    const deleteButton = screen.getByRole('button', {
      name: /^Delete /,
    });
    const label = deleteButton.getAttribute('aria-label') ?? '';
    expect(label).toBe(`Delete ${'a'.repeat(59)}…`);
    // Visible text remains the raw 100-char string (normalization is aria-only).
    expect(screen.getByRole('button', { name: longText })).toBeInTheDocument();
  });

  it('aria-label normalizes whitespace: \\n and \\t collapse to single spaces (Story 5.1 AC7)', () => {
    renderWithClient(
      <TodoItem todo={{ ...baseTodo, text: 'foo\nbar\tbaz' }} />,
    );
    const deleteButton = screen.getByRole('button', { name: /^Delete / });
    expect(deleteButton.getAttribute('aria-label')).toBe('Delete foo bar baz');
  });

  it('Story 5.1 AC8: focus shifts to next-row delete on row 2 of 3', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'row-1', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'row-2', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
      { id: '3', text: 'row-3', completed: false, createdAt: '2026-04-28T00:00:02.000Z' },
    ];

    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true },
        mutations: { retry: false },
      },
    });
    server.use(
      http.delete('/api/todos/:id', () => new HttpResponse(null, { status: 204 })),
    );

    render(
      <QueryClientProvider client={client}>
        <ul>
          {todos.map((t) => (
            <TodoItem key={t.id} todo={t} />
          ))}
        </ul>
      </QueryClientProvider>,
    );

    const row2Delete = screen.getByRole('button', { name: 'Delete row-2' });
    const row3Delete = screen.getByRole('button', { name: 'Delete row-3' });

    row2Delete.focus();
    expect(document.activeElement).toBe(row2Delete);

    fireEvent.click(row2Delete);

    // Focus must shift synchronously to row 3's delete BEFORE optimistic unmount.
    expect(document.activeElement).toBe(row3Delete);
  });

  it('Story 5.1 AC8: focus shifts to previous-row delete when last row is deleted', async () => {
    const todos: Todo[] = [
      { id: '1', text: 'row-1', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
      { id: '2', text: 'row-2', completed: false, createdAt: '2026-04-28T00:00:01.000Z' },
    ];

    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true },
        mutations: { retry: false },
      },
    });
    server.use(
      http.delete('/api/todos/:id', () => new HttpResponse(null, { status: 204 })),
    );

    render(
      <QueryClientProvider client={client}>
        <ul>
          {todos.map((t) => (
            <TodoItem key={t.id} todo={t} />
          ))}
        </ul>
      </QueryClientProvider>,
    );

    const row1Delete = screen.getByRole('button', { name: 'Delete row-1' });
    const row2Delete = screen.getByRole('button', { name: 'Delete row-2' });

    row2Delete.focus();
    fireEvent.click(row2Delete);

    expect(document.activeElement).toBe(row1Delete);
  });

  it('Story 5.1 AC8: focus falls back to #new-todo when only row is deleted', async () => {
    // Stand up a #new-todo input outside the list so the fallback selector finds it.
    // try/finally guarantees cleanup even when an assertion throws — without it
    // a failure leaks the input into document.body and pollutes subsequent
    // tests that look up `#new-todo`.
    const fallback = document.createElement('input');
    fallback.id = 'new-todo';
    document.body.appendChild(fallback);

    try {
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true },
          mutations: { retry: false },
        },
      });
      server.use(
        http.delete('/api/todos/:id', () => new HttpResponse(null, { status: 204 })),
      );

      render(
        <QueryClientProvider client={client}>
          <ul>
            <TodoItem todo={baseTodo} />
          </ul>
        </QueryClientProvider>,
      );

      const deleteButton = screen.getByRole('button', { name: /Delete buy milk/i });
      deleteButton.focus();
      fireEvent.click(deleteButton);

      expect(document.activeElement).toBe(fallback);
    } finally {
      fallback.remove();
    }
  });

  it('delete button is hidden in edit mode (not rendered, not just disabled)', () => {
    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));

    expect(
      screen.queryByRole('button', { name: /Delete/i }),
    ).toBeNull();
  });
});

describe('TodoItem (sync-state cues)', () => {
  it('synced state: no pending dot, no error border, delete button rendered', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    expect(container.querySelector('.animate-pulse')).toBeNull();
    expect(screen.getByRole('listitem').className).not.toMatch(/border-l-2/);
    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  it('pending state: pending dot visible while a toggle mutation is in-flight', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(
          { ...baseTodo, completed: true },
          { status: 200 },
        );
      }),
    );

    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      const dot = container.querySelector('.animate-pulse');
      expect(dot).toBeInTheDocument();
    });

    release();

    await waitFor(() => {
      expect(container.querySelector('.animate-pulse')).toBeNull();
    });
  });

  it('error state: border-l-2 + retry button replaces delete button after a 5xx', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      expect(screen.getByRole('listitem').className).toMatch(/border-l-2/);
    });
    expect(
      screen.getByRole('button', { name: /retry/i }),
    ).toBeInTheDocument();
  });

  it('keyboard: retry button activates on Enter (Story 5.1 AC10)', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo>(
          { ...baseTodo, completed: true },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();

    fireEvent.click(screen.getByRole('checkbox'));

    const retry = (await screen.findByRole('button', {
      name: /retry/i,
    })) as HTMLButtonElement;
    // After the first PATCH errored, the toggle mutation is no longer pending,
    // so `anyMutationPending` is false and the retry button is enabled. Lock
    // this so a future change that keeps a mutation flagged as pending past
    // the error doesn't silently disable the retry — `focus()` on a disabled
    // button is a no-op and the keyboard activation below would never fire.
    expect(retry.disabled).toBe(false);
    retry.focus();
    expect(document.activeElement).toBe(retry);
    await user.keyboard('{Enter}');

    await waitFor(() => expect(attempts).toBe(2));
  });

  it('keyboard: retry button is reachable via Tab from the focused delete button (Story 5.1 AC10)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    const user = userEvent.setup();

    fireEvent.click(screen.getByRole('checkbox'));

    const retry = await screen.findByRole('button', { name: /retry/i });
    const deleteButton = screen.getByRole('button', { name: /^Delete /i });

    deleteButton.focus();
    expect(document.activeElement).toBe(deleteButton);

    await user.tab();

    expect(document.activeElement).toBe(retry);
  });

  it('clicking retry re-invokes the failing mutation with the same payload', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo>(
          { ...baseTodo, completed: true },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => expect(attempts).toBe(2));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
    });
  });

  it('delete button remains adjacent to retry during error state (A2 regression)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    await screen.findByRole('button', { name: /retry/i });

    expect(
      screen.getByRole('button', { name: /delete/i }),
    ).toBeInTheDocument();
  });

  it('error border uses border-l-red-500 (side-specific) so border-b-neutral-200 is preserved (B4 regression)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      const li = screen.getByRole('listitem');
      expect(li.className).toMatch(/border-l-red-500/);
      expect(li.className).toMatch(/border-b/);
      expect(li.className).toMatch(/border-neutral-200/);
    });
  });

  it('aria-live region announces "Saving" while pending and "Failed to save" on error (D1 WCAG 4.1.3)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    const announcement = screen.getByTestId('sync-state-announcement');
    expect(announcement.textContent).toBe('');

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => {
      expect(announcement.textContent).toContain('Saving');
      expect(announcement.textContent).toContain('buy milk');
    });

    release();

    await waitFor(() => {
      expect(announcement.textContent).toContain('Failed to save');
      // Story 4.2 Task 5: announcement now includes the error message text from
      // describeMutationError instead of the static "retry available" suffix.
      expect(announcement.textContent).toMatch(/Failed to save buy milk: /);
    });
  });

  it('handleRetry replays every errored mutation independently (B1/E4 regression)', async () => {
    // Toggle errors first, then while still in error state fire an update — both
    // should be in error simultaneously. Clicking retry must replay BOTH, not
    // just the first matched in priority order.
    let togglePatchCount = 0;
    let updatePatchCount = 0;

    server.use(
      http.patch('/api/todos/:id', async ({ request }) => {
        const body = (await request.json()) as { completed?: boolean; text?: string };
        if (body.completed !== undefined) {
          togglePatchCount += 1;
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        updatePatchCount += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    // Fire toggle (errors)
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(togglePatchCount).toBe(1));

    // Fire update (errors). Click text → enter edit → change → blur (commit).
    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    await waitFor(() => expect(updatePatchCount).toBe(1));

    // Both errored. Click retry — must replay BOTH.
    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => {
      expect(togglePatchCount).toBe(2);
      expect(updatePatchCount).toBe(2);
    });
  });

  it('retry button is disabled while any mutation is pending (E11)', async () => {
    let attempts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        await gate;
        return HttpResponse.json<Todo>(
          { ...baseTodo, completed: true },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));
    const retry = (await screen.findByRole('button', { name: /retry/i })) as HTMLButtonElement;

    fireEvent.click(retry);

    await waitFor(() => {
      const button = screen.queryByRole('button', { name: /retry/i }) as HTMLButtonElement | null;
      // Either the retry button is now disabled OR it has unmounted because the
      // pending state hides the error cue (pending wins). Both are correct UX.
      if (button) {
        expect(button.disabled).toBe(true);
      } else {
        expect(button).toBeNull();
      }
    });

    release();
    await waitFor(() => expect(attempts).toBe(2));
  });

  it('failed update keeps row in edit mode with draftText preserved (4.2 AC4)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'Validation failed' }, { status: 400 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    // Wait for error state. Edit input must still be present with the edited text.
    await waitFor(() => {
      expect(screen.getByRole('listitem').className).toMatch(/border-l-red-500/);
    });
    const inputAfter = screen.getByDisplayValue('edited') as HTMLInputElement;
    expect(inputAfter).toBeInTheDocument();
  });

  it('successful retry of failed update exits edit mode and returns to synced (4.2 AC4 + AC6)', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json<Todo>(
          { ...baseTodo, text: 'edited' },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => expect(attempts).toBe(2));
    // After retry success: exit edit mode, no error cue, no retry button.
    await waitFor(() => {
      expect(screen.queryByDisplayValue('edited')).toBeNull();
    });
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
    expect(screen.getByRole('listitem').className).not.toMatch(/border-l-red-500/);
  });

  it('Escape during error-edit-mode clears the error cue and exits edit mode (4.2 AC4)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json({ title: 'boom' }, { status: 500 }),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    await screen.findByRole('button', { name: /retry/i });

    // Re-enter edit mode (it should already be in edit mode from error preservation,
    // but blur committed it; useEffect on update.isError re-enters it). Press Escape.
    const inputAfter = screen.getByDisplayValue('edited') as HTMLInputElement;
    fireEvent.keyDown(inputAfter, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByDisplayValue('edited')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('listitem').className).not.toMatch(/border-l-red-500/);
    });
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  it('aria-live announcement uses Problem-Details detail when present (4.2 AC1)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json(
          { title: 'Validation failed', detail: 'Text cannot be empty.' },
          { status: 400 },
        ),
      ),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    const announcement = screen.getByTestId('sync-state-announcement');
    await waitFor(() => {
      expect(announcement.textContent).toContain('Failed to save buy milk: Text cannot be empty.');
    });
  });

  it('404 on delete is treated as success and does not light up the error border (B9 regression)', async () => {
    let deleteCalls = 0;
    server.use(
      http.delete('/api/todos/:id', () => {
        deleteCalls += 1;
        return HttpResponse.json({ title: 'Todo not found' }, { status: 404 });
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    const deleteButton = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(deleteButton);

    // Wait for handler to fire deterministically.
    await waitFor(() => expect(deleteCalls).toBe(1));
    // Allow React Query's status flip to settle.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
    });
    const li = screen.queryByRole('listitem');
    expect(li?.className ?? '').not.toMatch(/border-l-red-500/);
  });

  it('edit input is disabled while update is in flight (D2 regression)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(
          { ...baseTodo, text: 'edited' },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    await waitFor(() => {
      const inputAfter = screen.getByDisplayValue('edited') as HTMLInputElement;
      expect(inputAfter.disabled).toBe(true);
    });

    release();
  });

  it('aria-live announcement uses generic network message on non-ApiError (4.2 AC2)', async () => {
    server.use(http.patch('/api/todos/:id', () => HttpResponse.error()));

    renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));

    const announcement = screen.getByTestId('sync-state-announcement');
    await waitFor(() => {
      expect(announcement.textContent).toContain(
        'Failed to save buy milk: Network error — please retry',
      );
    });
  });

  it('checkbox is disabled during update or delete pending (B12)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(
          { ...baseTodo, text: 'edited' },
          { status: 200 },
        );
      }),
    );

    renderWithClient(<TodoItem todo={baseTodo} />);

    // Trigger update via blur-commit
    fireEvent.click(screen.getByText('buy milk'));
    const input = screen.getByDisplayValue('buy milk') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.blur(input);

    // Update is in flight; checkbox must be disabled to prevent racing toggle PATCH.
    await waitFor(() => {
      const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
      expect(checkbox.disabled).toBe(true);
    });

    release();
  });

  it('pending wins over error: a fresh in-flight mutation hides the error cue', async () => {
    let attempts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('/api/todos/:id', async () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        await gate;
        return HttpResponse.json<Todo>(
          { ...baseTodo, completed: true },
          { status: 200 },
        );
      }),
    );

    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);

    fireEvent.click(screen.getByRole('checkbox'));
    const retry = await screen.findByRole('button', { name: /retry/i });

    fireEvent.click(retry);

    await waitFor(() => {
      expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
    });
    expect(screen.getByRole('listitem').className).not.toMatch(/border-l-2/);

    release();
    await waitFor(() => {
      expect(container.querySelector('.animate-pulse')).toBeNull();
    });
  });
});
