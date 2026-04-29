import { useRef } from 'react';
import { useClearCompleted } from '../api/todos';

export interface ClearCompletedButtonProps {
  disabled: boolean;
}

export function ClearCompletedButton({ disabled }: ClearCompletedButtonProps) {
  const clear = useClearCompleted();
  const inFlightRef = useRef(false);
  const isDisabled = disabled || clear.isPending;

  return (
    <button
      type="button"
      aria-label="Clear completed todos"
      disabled={isDisabled}
      onClick={() => {
        if (isDisabled || inFlightRef.current) return;
        inFlightRef.current = true;
        clear.mutate(undefined, {
          onSettled: () => {
            inFlightRef.current = false;
          },
        });
      }}
      className="mt-4 w-full rounded bg-neutral-100 px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400"
    >
      Clear completed
    </button>
  );
}
