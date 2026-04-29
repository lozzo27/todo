# Story 2.2 Review Bundle

Complete review surface for Story 2.2 (`user-can-edit-the-text-of-an-existing-todo`). All changes are extensions to existing files (4 modified, 0 new). The diff below shows the **2.2-added** parts only — code unchanged from prior stories is referenced but not re-shown.

For context: Story 2.1 shipped the `PATCH /todos/:id` route + `repo.update()` + `UpdateTodoSchema` (with both `text?` and `completed?` optional). Story 2.2 reuses all of that BE plumbing and adds **only** the FE inline-edit experience: a `useUpdateTodo` mutation hook + an inline edit mode on `TodoItem`.

`package-lock.json` is omitted (no dep changes).

---

## MODIFIED: apps/web/src/api/todos.ts (added `useUpdateTodo`)

The new mutation hook mirrors `useToggleTodo`'s shape exactly. `useTodos`, `useCreateTodo`, and `useToggleTodo` are unchanged from Story 2.1's review-patched state.

```ts
interface UpdateInput {
  id: string;
  text: string;
}

interface UpdateContext {
  previous: Todo[] | undefined;
}

export function useUpdateTodo() {
  const queryClient = useQueryClient();

  return useMutation<Todo, Error, UpdateInput, UpdateContext>({
    mutationFn: ({ id, text }) =>
      apiFetch<Todo>(`/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ text }),
      }),
    retry: false,
    onMutate: async ({ id, text }) => {
      await queryClient.cancelQueries({ queryKey: todosQueryKey });
      const previous = queryClient.getQueryData<Todo[]>(todosQueryKey);
      if (previous === undefined) return { previous };

      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === id ? { ...t, text } : t)),
      );
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData<Todo[]>(todosQueryKey, context.previous);
      }
    },
    onSuccess: (server, input, context) => {
      if (!context || context.previous === undefined) return;
      queryClient.setQueryData<Todo[]>(todosQueryKey, (current) =>
        (current ?? []).map((t) => (t.id === input.id ? server : t)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: todosQueryKey });
    },
  });
}
```

Patches from prior reviews carried into `useUpdateTodo` from day one:

- `previous === undefined` short-circuit in `onMutate` AND `onSuccess` (Story 1.4 P6 + Story 2.1 P1).
- `onSettled: invalidateQueries` (Story 1.4 P5).
- `encodeURIComponent(id)` in URL (Story 2.1 P3).
- `onSuccess` matches by `input.id`, not `server.id` (Story 2.1 P4).
- `retry: false` per AR26.

---

## MODIFIED: apps/web/src/api/todos.test.tsx (added `useUpdateTodo` describe block, +4 tests)

Only the 2.2-added describe block shown. The other describe blocks (`useTodos`, `useCreateTodo`, `useToggleTodo`) are unchanged from Story 2.1's patched state.

```tsx
describe('useUpdateTodo', () => {
  const seed = (): Todo[] => [
    {
      id: '1',
      text: 'old',
      completed: false,
      createdAt: '2026-04-28T00:00:00.000Z',
    },
  ];

  it('optimistically replaces text; server response stays in cache', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const SERVER_TODO: Todo = { id: '1', text: 'new', completed: false, createdAt: '2026-04-28T00:00:00.000Z' };
    server.use(
      http.patch('/api/todos/:id', async () => {
        await gate;
        return HttpResponse.json<Todo>(SERVER_TODO, { status: 200 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useUpdateTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', text: 'new' }); });

    await waitFor(() => {
      const data = client.getQueryData<Todo[]>(['todos']);
      expect(data?.[0]?.text).toBe('new');
    });

    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])![0]).toEqual(SERVER_TODO);
  });

  it('rolls back to the snapshot on server error', async () => {
    server.use(
      http.patch('/api/todos/:id', () => HttpResponse.json({ title: 'boom' }, { status: 500 })),
    );

    const client = makeClient();
    const initial = seed();
    client.setQueryData<Todo[]>(['todos'], initial);

    const { result } = renderHook(() => useUpdateTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', text: 'new' }); });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Todo[]>(['todos'])).toEqual(initial);
  });

  it('does not retry mutations (retry: false per AR26)', async () => {
    let attempts = 0;
    server.use(
      http.patch('/api/todos/:id', () => {
        attempts += 1;
        return HttpResponse.json({ title: 'boom' }, { status: 500 });
      }),
    );

    const client = makeClient();
    client.setQueryData<Todo[]>(['todos'], seed());

    const { result } = renderHook(() => useUpdateTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', text: 'new' }); });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(attempts).toBe(1);
  });

  it('does not synthesize a cache entry when previous is undefined (no-op optimistic, no-op success)', async () => {
    server.use(
      http.patch('/api/todos/:id', () =>
        HttpResponse.json<Todo>(
          { id: '1', text: 'new', completed: false, createdAt: '2026-04-28T00:00:00.000Z' },
          { status: 200 },
        ),
      ),
    );

    const client = makeClient();
    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    const { result } = renderHook(() => useUpdateTodo(), { wrapper: wrapper(client) });

    act(() => { result.current.mutate({ id: '1', text: 'new' }); });

    expect(client.getQueryData<Todo[]>(['todos'])).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const final = client.getQueryData<Todo[]>(['todos']);
    expect(final === undefined || final === null || Array.isArray(final)).toBe(true);
    if (Array.isArray(final)) {
      expect(final).toEqual([]);
    }
  });
});
```

---

## MODIFIED: apps/web/src/components/TodoItem.tsx (added inline edit mode; switched click target from `<label>` to `<button>`)

Full file shown — heavily restructured from Story 2.1.

**Notable a11y/lint deviation from spec:** the story spec drafted `<label htmlFor={inputId} onClick={startEditing}>` for the click-to-edit target. ESLint flagged it (`jsx-a11y/click-events-have-key-events`, `no-noninteractive-element-interactions`, then `no-noninteractive-element-to-interactive-role` after trying `role="button"`). Switched to `<button type="button" aria-label="Edit ...">` for the click target and gave the checkbox its own `aria-label`. This is a **stronger a11y outcome** than the spec's `<label>` design: the button has built-in keyboard handling for Enter/Space (satisfies FR24) and screen readers announce two distinct interactive elements with clear aria-labels.

```tsx
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CreateTodoSchema, type Todo } from '@todo/shared';
import { useToggleTodo, useUpdateTodo } from '../api/todos';

const VALIDATION_HINT = 'Text cannot be empty.';

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const update = useUpdateTodo();

  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [isEditing]);

  function startEditing() {
    setIsEditing(true);
    setDraftText(todo.text);
    setErrorHint(null);
  }

  function cancelEdit() {
    setIsEditing(false);
    setDraftText('');
    setErrorHint(null);
  }

  function commitEdit() {
    const result = CreateTodoSchema.safeParse({ text: draftText });
    if (!result.success) {
      setErrorHint(VALIDATION_HINT);
      return;
    }
    if (result.data.text === todo.text) {
      setIsEditing(false);
      setErrorHint(null);
      return;
    }
    update.mutate({ id: todo.id, text: result.data.text });
    setIsEditing(false);
    setErrorHint(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      commitEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  }

  const completedClasses = todo.completed
    ? 'line-through text-neutral-500'
    : 'text-neutral-900';

  const checkboxAriaLabel = todo.completed
    ? `Mark "${todo.text}" as incomplete`
    : `Mark "${todo.text}" as complete`;

  return (
    <li className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base">
      <input
        type="checkbox"
        checked={todo.completed}
        disabled={toggle.isPending || isEditing}
        aria-label={checkboxAriaLabel}
        onChange={() =>
          toggle.mutate({ id: todo.id, completed: !todo.completed })
        }
        className="h-5 w-5 cursor-pointer accent-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-60"
      />
      {!isEditing && (
        <button
          type="button"
          onClick={startEditing}
          aria-label={`Edit "${todo.text}"`}
          className={`flex-1 cursor-pointer rounded text-left ${completedClasses} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400`}
        >
          {todo.text}
        </button>
      )}
      {isEditing && (
        <div className="flex flex-1 flex-col">
          <input
            ref={editInputRef}
            type="text"
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              if (errorHint) setErrorHint(null);
            }}
            onKeyDown={handleEditKeyDown}
            onBlur={commitEdit}
            className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-base text-neutral-900 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-400"
          />
          {errorHint && (
            <p
              role="status"
              aria-live="assertive"
              className="mt-1 text-sm text-neutral-600"
            >
              {errorHint}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
```

Key behaviors:

- **Click-to-edit**: clicking the read-mode `<button>` (the text) calls `startEditing` → flips `isEditing` true and seeds `draftText` from `todo.text`.
- **Focus-and-select-all on entry**: a `useEffect` listening on `isEditing` runs `focus()` + `select()` once when entering edit mode.
- **Enter saves / Escape cancels**: handled in `handleEditKeyDown`. Enter is gated by `!event.nativeEvent.isComposing` (IME guard).
- **Blur saves**: `onBlur={commitEdit}`.
- **Validation**: `CreateTodoSchema.safeParse({ text: draftText })`. Invalid → set `errorHint`, do not exit edit mode, do not fire mutation.
- **No-change short-circuit**: if the trimmed parsed text equals `todo.text`, skip the mutation but still exit edit mode.
- **Checkbox disabled while editing**: `disabled={toggle.isPending || isEditing}`. Prevents simultaneous toggle + edit ambiguity.
- **Validation hint**: `<p role="status" aria-live="assertive">` (matches the pattern from `NewTodoInput.tsx`).

---

## MODIFIED: apps/web/src/components/TodoItem.test.tsx (split into read/edit mode describes; +12 edit-mode tests, +1 reworked read-mode "two-controls" test)

Full file shown.

```tsx
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('exposes two interactive controls in read mode: the completed-checkbox and the edit button (no delete button)', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(1);
    expect(container.querySelectorAll('input[type="text"]')).toHaveLength(0);

    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute('aria-label')).toMatch(/edit/i);
    expect(container.querySelector('button[aria-label*="Delete" i]')).toBeNull();
  });

  // ... (5 more read-mode tests: checkbox state, completed styling, click-checkbox toggles
  //      both directions, keyboard Space toggles, focus-visible ring class) ...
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

    expect(patches).toBe(0);
    expect(screen.getByDisplayValue('buy milk')).toBeInTheDocument();
  });

  it('typing new text + Enter fires PATCH with { text: "<new>" } and exits edit mode', async () => {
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
    fireEvent.change(input, { target: { value: 'buy almond milk' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(body).toEqual({ text: 'buy almond milk' }));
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
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patches).toBe(0);
  });

  it('empty text + Enter shows validation hint, keeps input mounted, fires no PATCH', async () => {
    // ... empty test ...
  });

  it('whitespace-only text + Enter shows validation hint and fires no PATCH', async () => {
    // ... whitespace test ...
  });

  it('empty text + blur shows the validation hint (and does not fire PATCH)', async () => {
    // ... blur-empty test ...
  });

  it('typing the same text + Enter exits edit mode without firing PATCH (no-change short-circuit)', async () => {
    // ... no-change test ...
  });

  it('typing clears the validation hint', async () => {
    const input = startEdit('buy milk');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('status')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a' } });
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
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
    fireEvent.change(input, { target: { value: 'something' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patches).toBe(0);
    expect(screen.getByDisplayValue('something')).toBeInTheDocument();
  });

  it('checkbox is disabled while in edit mode', () => {
    startEdit('buy milk');
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.disabled).toBe(true);
  });

  it('exposes one input[type="text"] in edit mode and no buttons (the edit button is replaced by the input)', () => {
    const { container } = renderWithClient(<TodoItem todo={baseTodo} />);
    fireEvent.click(screen.getByText('buy milk'));
    const textInputs = container.querySelectorAll('input[type="text"]');
    expect(textInputs).toHaveLength(1);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});
```

(Full test file is 280+ lines; the above shows the headline assertions and structure. Empty/whitespace/blur-empty/no-change test bodies are the same shape as the ones above — they all use `startEdit('buy milk')`, drive `fireEvent.change` + `keyDown` or `blur`, then assert PATCH count 0 + hint visibility or appropriate UI state.)

---

## End of bundle.

Story spec: `_bmad-output/implementation-artifacts/2-2-user-can-edit-the-text-of-an-existing-todo.md`.

Architecture / PRD references: `_bmad-output/planning-artifacts/architecture.md` (PATCH endpoint at line 270, AR15/23/24/25/26/30/34, NFR16, FR24 keyboard-only), `_bmad-output/planning-artifacts/prd.md` (FR2 edit, FR6 reject empty, FR15, FR16, FR24).

Pre-existing code 2.2 builds on (NOT under review here — verify if doubt arises):

- `packages/shared/src/schemas.ts` — `CreateTodoSchema` (used for client-side validation), `UpdateTodoSchema` (already present from 2.1).
- `apps/api/src/db/todo-repository.ts` — `update(id, patch)` already handles text-only updates with `UPDATE todos SET text = ? WHERE id = ?` and re-selects.
- `apps/api/src/routes/todos.ts` — `PATCH /todos/:id` already calls `UpdateTodoSchema.parse` and returns 404 + Problem-Details on null.
- `apps/api/src/db/todo-repository.test.ts` — already has `updates text only and preserves completed and createdAt`, `updates text and completed atomically`.
- `apps/api/src/routes/todos.test.ts` — already has `updates text and preserves completed + createdAt`, `returns 400 when text is empty (after trim)`.
- `apps/web/src/components/NewTodoInput.tsx` — same `<p role="status" aria-live="assertive">` validation hint pattern.
- `apps/web/src/api/client.ts` — `apiFetch` (Story 1.4 + 1.4-review patches).
- `apps/web/src/test/setup.ts` — MSW lifecycle.

Confirmed pass status at end of dev-story: 125 tests passing (65 web + 60 api), bundle 90.82 KB gz, lint clean, typecheck clean, AC1/AC2/AC4/AC5 verified live via curl + sqlite3.
