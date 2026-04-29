export function LoadingState() {
  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-8 max-w-md text-center text-lg text-neutral-500 motion-safe:animate-pulse"
    >
      Loading your todos…
    </p>
  );
}
