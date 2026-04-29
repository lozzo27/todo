import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { CreateTodoSchema } from '@todo/shared';
import { describeMutationError } from '../api/error-message';
import { useCreateTodo } from '../api/todos';

const VALIDATION_HINT = 'Enter a task to add it.';

export function NewTodoInput() {
  const [text, setText] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const hintKey = useRef(0);
  const createTodo = useCreateTodo();

  useEffect(() => {
    if (createTodo.isSuccess && pendingText !== null) {
      setText('');
      setPendingText(null);
      createTodo.reset();
    }
  }, [createTodo.isSuccess, pendingText, createTodo]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Guard against rapid double-submit (E24 review): two rapid Enter presses
    // would fire two POSTs because mutation status flips to pending only on
    // re-render after mutate() returns synchronously.
    if (createTodo.isPending) return;
    const result = CreateTodoSchema.safeParse({ text });
    if (!result.success) {
      hintKey.current += 1;
      setHint(VALIDATION_HINT);
      return;
    }
    setPendingText(result.data.text);
    if (createTodo.isError) createTodo.reset();
    createTodo.mutate({ text: result.data.text });
    setHint(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && event.nativeEvent.isComposing) {
      event.preventDefault();
    }
  }

  function handleRetry() {
    if (pendingText !== null && !createTodo.isPending) {
      createTodo.mutate({ text: pendingText });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <label htmlFor="new-todo" className="sr-only">
        Add a todo
      </label>
      <input
        id="new-todo"
        type="text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (hint) setHint(null);
        }}
        onKeyDown={handleKeyDown}
        placeholder="What needs doing?"
        autoComplete="off"
        className="w-full rounded-md border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 shadow-sm outline-none focus:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-700"
      />
      {hint && (
        <p
          key={hintKey.current}
          role="status"
          aria-live="assertive"
          className="mt-2 text-sm text-neutral-600"
        >
          {hint}
        </p>
      )}
      {createTodo.isError && (
        <div className="mt-2 flex items-start justify-between gap-3">
          <p
            role="status"
            aria-live="polite"
            className="text-sm text-red-700"
          >
            {describeMutationError(createTodo.error)}
          </p>
          <button
            type="button"
            onClick={handleRetry}
            disabled={createTodo.isPending}
            aria-label="Retry original submission"
            title="Retry original submission"
            className="shrink-0 rounded bg-neutral-100 px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}
    </form>
  );
}
