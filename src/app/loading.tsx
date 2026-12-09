import { LoadingIndicator } from "@/components/common/loading-indicator";

/** Route-level fallback: every page transition starts with a turning wheel. */
export default function Loading() {
  return (
    <main
      className="grid min-h-[60vh] place-items-center p-8"
      aria-busy="true"
    >
      <LoadingIndicator label="Loading page…" />
    </main>
  );
}
