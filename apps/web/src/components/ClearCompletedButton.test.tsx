import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { server } from '../test/msw/server';
import { ClearCompletedButton } from './ClearCompletedButton';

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
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe('<ClearCompletedButton />', () => {
  it('renders a single button with accessible name "Clear completed todos"', () => {
    renderWithClient(<ClearCompletedButton disabled={false} />);
    const button = screen.getByRole('button', { name: /clear completed/i });
    expect(button.tagName).toBe('BUTTON');
  });

  it('exposes aria-label matching /clear completed/i', () => {
    renderWithClient(<ClearCompletedButton disabled={false} />);
    const button = screen.getByRole('button', { name: /clear completed/i });
    expect(button.getAttribute('aria-label')).toMatch(/clear completed/i);
  });

  it('has focus-visible:ring-2 class for AC6 keyboard focus indicator', () => {
    renderWithClient(<ClearCompletedButton disabled={false} />);
    const button = screen.getByRole('button', { name: /clear completed/i });
    expect(button.className).toMatch(/focus-visible:ring-2/);
  });

  it('renders disabled when disabled={true}; clicking fires no DELETE request', async () => {
    const captured: string[] = [];
    server.use(
      http.delete('/api/todos', ({ request }) => {
        const url = new URL(request.url);
        captured.push(url.pathname + url.search);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={true} />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 20));
    expect(captured).toEqual([]);
  });

  it('renders enabled when disabled={false}; clicking fires DELETE /api/todos?completed=true exactly', async () => {
    const captured: string[] = [];
    server.use(
      http.delete('/api/todos', ({ request }) => {
        const url = new URL(request.url);
        captured.push(url.pathname + url.search);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    await waitFor(() => expect(captured).toHaveLength(1));
    expect(captured[0]).toBe('/api/todos?completed=true');
  });

  it('disables itself while a clear-in-flight mutation is pending (in-flight self-disable)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.delete('/api/todos', async () => {
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    await waitFor(() => expect(button.disabled).toBe(true));

    release();
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it('synchronous double-click fires exactly one DELETE (onClick guard prevents double-mutate)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let deleteCalls = 0;
    server.use(
      http.delete('/api/todos', async () => {
        deleteCalls += 1;
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;

    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(button.disabled).toBe(true));

    release();
    await waitFor(() => expect(button.disabled).toBe(false));

    expect(deleteCalls).toBe(1);
  });

  it('Story 5.1 AC10: Enter activates when enabled', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;
    server.use(
      http.delete('/api/todos', () => {
        deleteCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', {
      name: /clear completed/i,
    }) as HTMLButtonElement;
    button.focus();
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');

    await waitFor(() => expect(deleteCalls).toBe(1));
  });

  it('Story 5.1 AC10: Space activates when enabled', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;
    server.use(
      http.delete('/api/todos', () => {
        deleteCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', {
      name: /clear completed/i,
    }) as HTMLButtonElement;
    button.focus();
    await user.keyboard('{ }');

    await waitFor(() => expect(deleteCalls).toBe(1));
  });

  it('Story 5.1 AC10: disabled removes the button from tab sequence (native HTML behavior)', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: {
              queries: { retry: false },
              mutations: { retry: false },
            },
          })
        }
      >
        <button type="button">before</button>
        <ClearCompletedButton disabled={true} />
        <button type="button">after</button>
      </QueryClientProvider>,
    );

    const before = screen.getByRole('button', { name: 'before' });
    const after = screen.getByRole('button', { name: 'after' });
    const clear = screen.getByRole('button', { name: /clear completed/i });

    before.focus();
    await user.tab();

    // Disabled button is NOT focusable; Tab skips it.
    expect(document.activeElement).toBe(after);
    expect(document.activeElement).not.toBe(clear);
  });

  it('re-enables and accepts a follow-up click after a 5xx error', async () => {
    let attempts = 0;
    let firstAttemptShouldFail = true;
    server.use(
      http.delete('/api/todos', () => {
        attempts += 1;
        if (firstAttemptShouldFail) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithClient(<ClearCompletedButton disabled={false} />);

    const button = screen.getByRole('button', { name: /clear completed/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    await waitFor(() => expect(attempts).toBe(1));
    await waitFor(() => expect(button.disabled).toBe(false));

    firstAttemptShouldFail = false;
    fireEvent.click(button);

    await waitFor(() => expect(attempts).toBe(2));
  });
});
