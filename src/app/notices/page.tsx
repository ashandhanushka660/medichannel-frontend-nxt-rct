"use client";

import { useEffect, useState } from "react";
import PublicLayout from "@/components/common/public-layout";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import { apiRequest } from "@/lib/api";
import styles from "./notices.module.css";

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
      <div className={styles.page}>
        <header className={styles.heading}>
          <span className={styles.eyebrow}>Hospital updates</span>
          <h1>Hospital notices</h1>
          <p>Published announcements and important updates from Lanka Care Hospital.</p>
        </header>

        {loading && (
          <div className={styles.state}>
            <LoadingIndicator label="Loading notices..." />
          </div>
        )}
        {error && (
          <p
            role="alert"
            className={styles.error}
          >
            {error}
          </p>
        )}
        {!loading && !error && (
          <DataStatus
            count={notices.length}
            noun={notices.length === 1 ? "notice" : "notices"}
            className={styles.count}
            emptyMessage="No published notices are available right now."
          />
        )}

        <section className={styles.list} aria-label="Published hospital notices">
          {notices.map((notice) => (
            <article className={styles.notice} key={notice.id}>
              <div className={styles.noticeMeta}>
                <span className={styles.noticeType}>Hospital announcement</span>
                <time
                  dateTime={notice.publishedAt ?? undefined}
                  className={styles.published}
                >
                  {notice.publishedAt
                    ? `Published ${formatDate(notice.publishedAt)}`
                    : "Publication date not available"}
                </time>
              </div>
              <h2>{notice.title}</h2>
              {notice.body && <p className={styles.body}>{notice.body}</p>}
              <footer className={styles.footer}>
                <span className={styles.bylineLabel}>Published by</span>
                <span>{notice.createdByName || "Hospital administration"}</span>
              </footer>
            </article>
          ))}
        </section>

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
