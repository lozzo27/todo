import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { server } from '../test/msw/server';
import { NewTodoInput } from './NewTodoInput';

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

describe('NewTodoInput', () => {
  it('submits a POST and clears the input on Enter', async () => {
    let posted: { text: string } | null = null;
    server.use(
      http.post('/api/todos', async ({ request }) => {
        posted = (await request.json()) as { text: string };
        return HttpResponse.json(
          {
            id: 'srv-1',
            text: posted.text,
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );

    renderWithClient(<NewTodoInput />);

    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => expect(posted).toEqual({ text: 'buy milk' }));
    expect(input.value).toBe('');
  });

  it('does not submit and shows a validation hint on empty input', async () => {
    let posts = 0;
    server.use(
      http.post('/api/todos', () => {
        posts += 1;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderWithClient(<NewTodoInput />);

    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    input.focus();
    fireEvent.submit(input.closest('form')!);

    expect(posts).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/enter a task/i);
    expect(document.activeElement).toBe(input);
  });

  it('does not submit and shows a validation hint on whitespace-only input', async () => {
    let posts = 0;
    server.use(
      http.post('/api/todos', () => {
        posts += 1;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderWithClient(<NewTodoInput />);

    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.submit(input.closest('form')!);

    expect(posts).toBe(0);
    const hint = await screen.findByRole('status');
    expect(hint.textContent).toMatch(/enter a task/i);
  });

  it('hides the validation hint once the user types', async () => {
    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;

    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('status')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a' } });
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument(),
    );
  });

  it('keeps typed text in the input on failed create (500 + Problem-Details)', async () => {
    server.use(
      http.post('/api/todos', () =>
        HttpResponse.json(
          { title: 'Validation failed', detail: 'Text cannot be empty.' },
          { status: 400 },
        ),
      ),
    );

    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    // Input retains the typed text after failure (no clear).
    await waitFor(() => {
      expect(screen.getByText(/text cannot be empty/i)).toBeInTheDocument();
    });
    expect(input.value).toBe('buy milk');

    // Inline retry button is rendered.
    expect(
      screen.getByRole('button', { name: /retry/i }),
    ).toBeInTheDocument();
  });

  it('retry replays the original payload and clears input on success', async () => {
    let attempts = 0;
    const captured: Array<{ text: string }> = [];
    server.use(
      http.post('/api/todos', async ({ request }) => {
        attempts += 1;
        const body = (await request.json()) as { text: string };
        captured.push(body);
        if (attempts === 1) {
          return HttpResponse.json({ title: 'boom' }, { status: 500 });
        }
        return HttpResponse.json(
          {
            id: 'srv-1',
            text: body.text,
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );

    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => expect(attempts).toBe(2));
    expect(captured).toEqual([{ text: 'buy milk' }, { text: 'buy milk' }]);

    // After retry success: input clears, retry button gone.
    await waitFor(() => expect(input.value).toBe(''));
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  it('shows generic network message when the server is unreachable', async () => {
    server.use(http.post('/api/todos', () => HttpResponse.error()));

    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'buy milk' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(
        screen.getByText(/network error — please retry/i),
      ).toBeInTheDocument();
    });
    expect(input.value).toBe('buy milk');
  });

  it('rapid double-submit fires exactly one POST (E24 regression)', async () => {
    let posts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('/api/todos', async () => {
        posts += 1;
        await gate;
        return HttpResponse.json(
          {
            id: 'srv-1',
            text: 'a',
            completed: false,
            createdAt: '2026-04-28T00:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );

    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'a' } });

    fireEvent.submit(input.closest('form')!);
    fireEvent.submit(input.closest('form')!);

    // Wait for the first POST to land on the handler deterministically.
    await waitFor(() => expect(posts).toBe(1));
    // Yield once more to let any racing second submit reach MSW.
    await Promise.resolve();
    expect(posts).toBe(1);

    release();
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('error message comes from body.title when no detail is present', async () => {
    server.use(
      http.post('/api/todos', () =>
        HttpResponse.json({ title: 'Service unavailable' }, { status: 503 }),
      ),
    );

    renderWithClient(<NewTodoInput />);
    const input = screen.getByLabelText(/add a todo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/service unavailable/i)).toBeInTheDocument();
    });
  });
});
