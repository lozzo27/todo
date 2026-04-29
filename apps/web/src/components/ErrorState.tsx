export interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}

export function ErrorState({ message, onRetry, retrying = false }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="mt-6 flex flex-col gap-2 rounded-md border border-red-200 bg-white p-4"
    >
      <h2 className="font-semibold text-neutral-900">
        Couldn&apos;t load your todos
      </h2>
      {message.length > 0 && (
        <p className="text-sm text-red-700">{message}</p>
      )}
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-2 self-start rounded bg-neutral-100 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {retrying ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  );
}
