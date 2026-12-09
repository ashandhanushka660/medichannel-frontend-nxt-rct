"use client";

import { useMemo, useState } from "react";

export type PaginationState<T> = {
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  pageItems: T[];
  total: number;
  pageSize: number;
};

/**
 * Client-side pagination helper for already-loaded lists. When the list
 * shrinks (e.g. after a search) the page is clamped so the view never points
 * past the last available page.
 */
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

type PaginationProps = {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  className?: string;
};

export default function Pagination({
  page,
  totalPages,
  onChange,
  className = "",
}: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      className={`pagination ${className}`.trim()}
      aria-label="Pagination"
    >
      <button
        type="button"
        className="secondary-button pagination__button"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        Previous
      </button>
      <span className="pagination__status">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className="secondary-button pagination__button"
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
      >
        Next
      </button>
    </nav>
  );
}
