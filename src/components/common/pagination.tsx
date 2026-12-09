"use client";

export type PagedResponse<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

type PageToken = number | "ellipsis-start" | "ellipsis-end";

function pageTokens(currentPage: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index);
  }

  const start = Math.max(0, Math.min(currentPage - 2, totalPages - 5));
  const end = Math.min(totalPages, start + 5);
  const tokens: PageToken[] = [];

  if (start > 0) {
    tokens.push(0);
    if (start > 1) tokens.push("ellipsis-start");
  }
  for (let page = start; page < end; page += 1) tokens.push(page);
  if (end < totalPages) {
    if (end < totalPages - 1) tokens.push("ellipsis-end");
    tokens.push(totalPages - 1);
  }

  return tokens;
}

export default function Pagination({
  page,
  pageSize,
  totalElements,
  totalPages,
  onPageChange,
  label = "results",
}: {
  page: number;
  pageSize: number;
  totalElements: number;
  totalPages?: number;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  const resolvedTotalPages =
    totalPages ?? Math.ceil(totalElements / Math.max(pageSize, 1));
  if (totalElements === 0 || resolvedTotalPages <= 0) return null;

  const currentPage = Math.min(Math.max(page, 0), resolvedTotalPages - 1);
  const firstItem = currentPage * pageSize + 1;
  const lastItem = Math.min((currentPage + 1) * pageSize, totalElements);

  return (
    <nav
      className="mt-5 flex flex-wrap items-center justify-between gap-3"
      aria-label={`${label} pagination`}
    >
      <p className="text-sm text-slate-500">
        Showing {firstItem}-{lastItem} of {totalElements}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className="secondary-button px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 0}
        >
          Previous
        </button>
        {pageTokens(currentPage, resolvedTotalPages).map((token) =>
          typeof token === "number" ? (
            <button
              key={token}
              type="button"
              className={`min-w-[36px] rounded-lg border px-3 py-1.5 text-sm ${
                token === currentPage
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-blue-50"
              }`}
              aria-current={token === currentPage ? "page" : undefined}
              aria-label={`Go to page ${token + 1}`}
              onClick={() => onPageChange(token)}
            >
              {token + 1}
            </button>
          ) : (
            <span key={token} className="px-1 text-slate-400" aria-hidden="true">
              …
            </span>
          )
        )}
        <button
          type="button"
          className="secondary-button px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= resolvedTotalPages - 1}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
