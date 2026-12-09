"use client";

import { useEffect, useState } from "react";
import PublicLayout from "@/components/common/public-layout";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import { apiRequest } from "@/lib/api";

type Notice = {
  id: string;
  title: string;
  body: string;
  published: boolean;
  publishedAt: string | null;
  createdByName: string | null;
  createdAt: string | null;
};

const PAGE_SIZE = 25;

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function NoticesPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [page, setPage] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<PagedResponse<Notice>>(
      `notices/paged?page=${page}&size=${PAGE_SIZE}`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setNotices(Array.isArray(response.content) ? response.content : []);
        setTotalElements(response.totalElements ?? 0);
        setTotalPages(response.totalPages ?? 0);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Unable to load notices.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page]);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl">
        <h1 className="page-title">Hospital Notices</h1>
        <p className="mb-7 mt-2 text-sm text-slate-500">
          Published announcements from Lanka Care Hospital.
        </p>

        {loading && (
          <p className="card text-slate-500">
            <LoadingIndicator label="Loading notices..." />
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {!loading && !error && (
          <DataStatus
            count={notices.length}
            noun={notices.length === 1 ? "notice" : "notices"}
            className="card text-slate-500"
            emptyMessage="No published notices are available right now."
          />
        )}

        <div className="grid gap-4">
          {notices.map((notice) => (
            <article className="card" key={notice.id}>
              <h2 className="text-lg font-bold">{notice.title}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">
                {notice.body}
              </p>
              <p className="mt-4 text-xs text-slate-500">
                {notice.publishedAt
                  ? `Published ${formatDate(notice.publishedAt)}`
                  : "Publication date not available"}
                {notice.createdByName ? ` · ${notice.createdByName}` : ""}
              </p>
            </article>
          ))}
        </div>

        {!error && (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalElements={totalElements}
            totalPages={totalPages}
            onPageChange={changePage}
            label="notices"
          />
        )}
      </div>
    </PublicLayout>
  );
}
