"use client";

import { useMemo, useState } from "react";

export type PagedResponse<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export type PaginationState<T> = {
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  pageItems: T[];
  total: number;
  pageSize: number;
};

export function usePagination<T>(
  items: T[],
  pageSize = 10
): PaginationState<T> {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  const pageItems = useMemo(
    () => items.slice((current - 1) * pageSize, current * pageSize),
    [items, current, pageSize]
  );

  return {
    page: current,
    setPage,
    totalPages,
    pageItems,
    total: items.length,
    pageSize,
  };
}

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
  pageSize = 10,
  totalElements = 0,
  totalPages,
  onPageChange,
  onChange,
  label = "results",
}: {
  page: number;
  pageSize?: number;
  totalElements?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  onChange?: (page: number) => void;
  label?: string;
}) {
  const resolvedTotalPages =
    totalPages ?? Math.ceil(totalElements / Math.max(pageSize, 1));

  if (onChange) {
    if (resolvedTotalPages <= 1) return null;
    const currentPage = Math.min(Math.max(page, 1), resolvedTotalPages);
    const firstItem = totalElements > 0
      ? (currentPage - 1) * pageSize + 1
      : null;
    const lastItem = totalElements > 0
      ? Math.min(currentPage * pageSize, totalElements)
      : null;
    return (
      <nav
        className="pagination"
        aria-label={`${label} pagination`}
      >
        <button
          type="button"
          className="secondary-button pagination__button"
          disabled={currentPage <= 1}
          onClick={() => onChange(Math.max(1, currentPage - 1))}
        >
          Previous
        </button>
        {firstItem !== null && lastItem !== null && (
          <span className="pagination__status">
            Showing {firstItem}–{lastItem} of {totalElements}
          </span>
        )}
        <div className="pagination__pages">
          {pageTokens(currentPage - 1, resolvedTotalPages).map((token) =>
            typeof token === "number" ? (
              <button
                key={token}
                type="button"
                className={`pagination__number${
                  token + 1 === currentPage ? " is-current" : ""
                }`}
                aria-current={token + 1 === currentPage ? "page" : undefined}
                aria-label={`Go to page ${token + 1}`}
                onClick={() => onChange(token + 1)}
              >
                {token + 1}
              </button>
            ) : (
              <span key={token} className="pagination__ellipsis" aria-hidden="true">
                …
              </span>
            )
          )}
        </div>
        <button
          type="button"
          className="secondary-button pagination__button"
          disabled={currentPage >= resolvedTotalPages}
          onClick={() =>
            onChange(Math.min(resolvedTotalPages, currentPage + 1))
          }
        >
          Next
        </button>
      </nav>
    );
  }

  if (!onPageChange) return null;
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
