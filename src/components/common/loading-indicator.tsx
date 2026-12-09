"use client";

/** Rotating circular loading wheel. Purely decorative; pair it with text. */
export function Spinner({ small = false }: { small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={small ? "mc-spinner mc-spinner-sm" : "mc-spinner"}
    />
  );
}

/** Loading message with a visible turning wheel, not text alone. */
export function LoadingIndicator({
  label,
  className = "",
  small = false,
}: {
  label: string;
  className?: string;
  small?: boolean;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <Spinner small={small} />
      <span>{label}</span>
    </span>
  );
}

/** Post-load status: "Loaded N ..." with data, "No data" only when empty. */
export function DataStatus({
  count,
  noun,
  className = "",
  emptyMessage,
}: {
  count: number;
  noun: string;
  className?: string;
  emptyMessage?: string;
}) {
  if (count > 0) {
    return (
      <p role="status" aria-live="polite" className={className}>
        Loaded {count} {noun}.
      </p>
    );
  }

  return (
    <p role="status" aria-live="polite" className={className}>
      No data{emptyMessage ? ` — ${emptyMessage}` : " to load"}.
    </p>
  );
}
