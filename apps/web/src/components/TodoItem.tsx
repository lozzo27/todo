import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { TodoTextSchema, type Todo } from '@todo/shared';
import { describeMutationError } from '../api/error-message';
import { useDeleteTodo, useToggleTodo, useUpdateTodo } from '../api/todos';
import { useTodoSyncState } from '../api/sync-state';
import { normalizeAriaLabel } from '../lib/normalize-aria-label';

const VALIDATION_HINT = 'Text cannot be empty.';

function focusableOrNull(button: HTMLButtonElement | null | undefined) {
  return button && !button.disabled ? button : null;
}

export interface TodoItemProps {
  todo: Todo;
}

export function TodoItem({ todo }: TodoItemProps) {
  const toggle = useToggleTodo();
  const update = useUpdateTodo();
  const deleteTodo = useDeleteTodo();
  const syncState = useTodoSyncState(todo.id);

  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [errorHint, setErrorHint] = useState<string | null>(null);
  // Captures the text submitted via commitEdit so the retry button can replay
  // the original submission deterministically (Story 4.2 AC4).
  const [lastSubmittedText, setLastSubmittedText] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // Tracks whether commitEdit/cancelEdit has already run for the current edit session,
  // so the blur-on-unmount event after Enter does not double-fire commitEdit (P1).
  const editFinalizedRef = useRef(false);
  // Tracks IME composition state via onCompositionStart/End handlers — more reliable
  // than reading event.nativeEvent.isComposing across browsers and jsdom (P8).
  const composingRef = useRef(false);
  // Set when cancelEdit runs so the post-render effect can restore focus to the
  // read-mode button (P6, FR24 keyboard-only).
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    } else if (!isEditing && restoreFocusRef.current && editButtonRef.current) {
      editButtonRef.current.focus();
      restoreFocusRef.current = false;
    }
  }, [isEditing]);

  // On successful update, exit edit mode and clear retry state.
  useEffect(() => {
    if (update.isSuccess && lastSubmittedText !== null) {
      setIsEditing(false);
      setDraftText('');
      setLastSubmittedText(null);
      update.reset();
    }
  }, [update.isSuccess, lastSubmittedText, update]);

  // On update error, re-enter (or stay in) edit mode so the user can retry or re-edit.
  // Also reset editFinalizedRef so a subsequent Escape / blur can cancel cleanly —
  // otherwise the ref stays true from the original commitEdit and cancelEdit early-returns.
  useEffect(() => {
    if (update.isError && lastSubmittedText !== null) {
      editFinalizedRef.current = false;
      if (!isEditing) {
        setIsEditing(true);
        setDraftText(lastSubmittedText);
      }
    }
  }, [update.isError, lastSubmittedText, isEditing]);

  function startEditing() {
    editFinalizedRef.current = false;
    setIsEditing(true);
    setDraftText(todo.text);
    setErrorHint(null);
    if (update.isError) update.reset();
  }

  function cancelEdit() {
    if (editFinalizedRef.current) return;
    editFinalizedRef.current = true;
    restoreFocusRef.current = true;
    setIsEditing(false);
    setDraftText('');
    setErrorHint(null);
    setLastSubmittedText(null);
    // Clear any errored update so syncState returns to 'synced'.
    if (update.isError) update.reset();
  }

  function commitEdit() {
    if (editFinalizedRef.current) return;
    const result = TodoTextSchema.safeParse(draftText);
    if (!result.success) {
      setErrorHint(VALIDATION_HINT);
      return;
    }
    editFinalizedRef.current = true;
    if (result.data === todo.text) {
      setIsEditing(false);
      setErrorHint(null);
      // Clear any prior errored update so the row doesn't keep its red border
      // for an edit the user has just dismissed by reverting to the original text.
      if (update.isError) update.reset();
      setLastSubmittedText(null);
      return;
    }
    setLastSubmittedText(result.data);
    if (update.isError) update.reset();
    update.mutate({ id: todo.id, text: result.data });
    // Stay in edit mode until update.isSuccess (handled by useEffect above).
    setErrorHint(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !composingRef.current) {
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

  const ariaText = normalizeAriaLabel(todo.text);
  const checkboxAriaLabel = todo.completed
    ? `Mark ${ariaText} as incomplete`
    : `Mark ${ariaText} as complete`;

  // WCAG 2.4.3: when the focused row is removed, move focus to a deterministic
  // surviving element BEFORE the optimistic unmount strands focus on <body>.
  // Order: next sibling's delete → previous sibling's delete → #new-todo.
  // Native <button> translates Enter → click, so this also covers keyboard
  // activation; no separate onKeyDown is needed.
  function handleDeleteClick(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const li = button.closest('li');
    // Skip disabled siblings — `focus()` on a disabled button silently no-ops,
    // stranding focus on <body>. Fall through to the next candidate instead.
    const nextDelete = focusableOrNull(
      li?.nextElementSibling?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Delete "]',
      ),
    );
    const prevDelete = focusableOrNull(
      li?.previousElementSibling?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Delete "]',
      ),
    );
    const fallback = document.getElementById('new-todo') as HTMLInputElement | null;
    (nextDelete ?? prevDelete ?? fallback)?.focus();
    deleteTodo.mutate({ id: todo.id });
  }

  function handleRetry() {
    // Retry every errored mutation independently; user intent on retry click
    // is "fix everything that's broken on this row" (Story 4.1 B1/E4 review).
    // For update, replay the originally-submitted text (lastSubmittedText)
    // rather than the current draft so retry semantics are deterministic
    // (Story 4.2 AC4).
    if (toggle.isError && toggle.variables) {
      toggle.mutate(toggle.variables);
    }
    if (update.isError && lastSubmittedText !== null) {
      update.mutate({ id: todo.id, text: lastSubmittedText });
    }
    if (deleteTodo.isError && deleteTodo.variables) {
      deleteTodo.mutate(deleteTodo.variables);
    }
  }

  const anyMutationPending =
    toggle.isPending || update.isPending || deleteTodo.isPending;

  // border-l-red-500 (side-specific) preserves border-b-neutral-200; bare
  // border-red-500 paints all sides red (B4 review).
  const liClassName = `flex min-w-0 items-center gap-3 border-b border-neutral-200 px-4 py-3 text-base ${
    syncState === 'error' ? 'border-l-2 border-l-red-500' : ''
  }`;

  // Pick the most-recent error among the three mutations; mirror sync-state's
  // submittedAt-descending logic so the announcement reflects the latest failure.
  const errorCandidates: Array<{ error: Error | null; submittedAt: number }> = [
    { error: toggle.isError ? toggle.error : null, submittedAt: toggle.submittedAt },
    { error: update.isError ? update.error : null, submittedAt: update.submittedAt },
    { error: deleteTodo.isError ? deleteTodo.error : null, submittedAt: deleteTodo.submittedAt },
  ];
  const mostRecentError = errorCandidates
    .filter((c) => c.error !== null)
    .sort((a, b) => b.submittedAt - a.submittedAt)[0]?.error ?? null;
  const errorMessage = mostRecentError ? describeMutationError(mostRecentError) : '';

  // When errorMessage is '' (e.g. AbortError suppression), skip the dangling
  // "Failed to save X: " announcement and stay silent — a cancelled mutation
  // shouldn't surface as a user-visible failure.
  const liveAnnouncement =
    syncState === 'pending'
      ? `Saving ${todo.text}`
      : syncState === 'error' && errorMessage.length > 0
        ? `Failed to save ${todo.text}: ${errorMessage}`
        : '';

  return (
    <li className={liClassName}>
      <input
        type="checkbox"
        checked={todo.completed}
        disabled={anyMutationPending || isEditing}
        aria-label={checkboxAriaLabel}
        onChange={() =>
          toggle.mutate({ id: todo.id, completed: !todo.completed })
        }
        className="h-5 w-5 cursor-pointer accent-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-60"
      />
      {syncState === 'pending' && (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-neutral-500 animate-pulse"
        />
      )}
      {!isEditing && (
        <>
          <button
            ref={editButtonRef}
            type="button"
            onClick={startEditing}
            disabled={deleteTodo.isPending}
            className={`min-w-0 flex-1 truncate rounded text-left ${completedClasses} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-60`}
          >
            {todo.text}
          </button>
          <button
            type="button"
            onClick={handleDeleteClick}
            disabled={deleteTodo.isPending}
            aria-label={`Delete ${ariaText}`}
            className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span aria-hidden="true">×</span>
          </button>
        </>
      )}
      {isEditing && (
        <div className="flex flex-1 flex-col">
          <input
            ref={editInputRef}
            type="text"
            value={draftText}
            // Gate disable on composition state so an in-flight update doesn't
            // cancel an active IME composition (CJK users mid-keystroke would
            // lose pre-edit characters). Once compositionend fires, the next
            // re-render picks up disabled=true.
            disabled={update.isPending && !composingRef.current}
            onChange={(e) => {
              setDraftText(e.target.value);
              if (errorHint) setErrorHint(null);
            }}
            onKeyDown={handleEditKeyDown}
            onBlur={commitEdit}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-base text-neutral-900 outline-none focus:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-500"
          />
          {errorHint && (
            <p
              role="status"
              aria-live="polite"
              className="mt-1 text-sm text-neutral-600"
              data-testid="edit-error-hint"
            >
              {errorHint}
            </p>
          )}
        </div>
      )}
      {syncState === 'error' && (
        <button
          type="button"
          onClick={handleRetry}
          disabled={anyMutationPending}
          aria-label={`Retry ${ariaText} (replays original submission)`}
          title="Retry original submission"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-red-600 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span aria-hidden="true">⟳</span>
        </button>
      )}
      <span
        aria-live="polite"
        aria-atomic="true"
        data-testid="sync-state-announcement"
        className="sr-only"
      >
        {liveAnnouncement}
      </span>
    </li>
  );
}
