"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";

type Notice = {
  noticeId?: string;
  id?: string;
  title: string;
  body?: string | null;
  published?: boolean;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  createdByName?: string | null;
};

const pageSize = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNotice(value: unknown): value is Notice {
  return (
    isRecord(value) &&
    typeof value.title === "string" &&
    (value.body === undefined || value.body === null || typeof value.body === "string")
  );
}

function formatNoticeDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-LK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(date);
}

function isJunkNotice(notice: Notice) {
  return /([A-Za-z0-9])\1{29,}/.test(`${notice.title}\n${notice.body || ""}`);
}

async function fetchPublicNotices() {
  const response = await apiRequest<unknown>("notices");
  if (!Array.isArray(response) || !response.every(isNotice)) {
    throw new Error("The hospital returned invalid notice data.");
  }
  return response.filter(
    (notice) => notice.published !== false && !isJunkNotice(notice)
  );
}

export default function PublicNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNotices = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotices(await fetchPublicNotices());
      setPage(1);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load hospital notices."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchPublicNotices()
      .then((items) => {
        if (active) setNotices(items);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load hospital notices."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const pageCount = Math.max(1, Math.ceil(notices.length / pageSize));
  const visibleNotices = useMemo(
    () => notices.slice((page - 1) * pageSize, page * pageSize),
    [notices, page]
  );

  return (
    <section className="public-notices" aria-labelledby="public-notices-title">
      <div className="public-section-heading">
        <div>
          <p className="public-eyebrow">Hospital updates</p>
          <h2 id="public-notices-title">Notices &amp; announcements</h2>
          <p className="public-section-subtitle">Published by hospital administration for patients and visitors.</p>
        </div>
      </div>

      {loading && (
        <p className="public-status" role="status" aria-live="polite">
          Notices are loading…
        </p>
      )}
      {error && (
        <div className="public-error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => void loadNotices()}>
            Try again
          </button>
        </div>
      )}
      {!loading && !error && visibleNotices.length === 0 && (
        <p className="public-status" role="status">
          No notices have been published yet.
        </p>
      )}

      <div className="public-notice-list">
        {visibleNotices.map((notice, index) => {
          const publishedOn = formatNoticeDate(
            notice.publishedAt || notice.createdAt
          );
          const updatedOn = formatNoticeDate(notice.updatedAt);
          return (
            <article
              className="public-notice-card hover-card"
              key={notice.noticeId || notice.id || `${notice.title}-${index}`}
            >
              <div className="public-notice-card__dates">
                {publishedOn && <p>Published: {publishedOn}</p>}
                {updatedOn && updatedOn !== publishedOn && (
                  <p>Updated: {updatedOn}</p>
                )}
              </div>
              <h3>{notice.title || "Hospital notice"}</h3>
              {notice.body && <p className="public-notice-card__body">{notice.body}</p>}
              <div className="public-notice-card__footer">
                <div className="public-notice-card__tags">
                  <span>Hospital update</span>
                  <span>Patients &amp; visitors</span>
                </div>
                <p>By {notice.createdByName || "Hospital administration"}</p>
              </div>
            </article>
          );
        })}
      </div>

      {!loading && !error && notices.length > pageSize && (
        <nav className="public-notice-pages" aria-label="Hospital notice pages">
          <div className="notice-pagination-actions">
            <p>Page {page} of {pageCount}</p>
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
            >
              ← Prev
            </button>
          </div>
          <div>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map(
              (pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  aria-current={pageNumber === page ? "page" : undefined}
                  onClick={() => setPage(pageNumber)}
                  className={pageNumber === page ? 'active' : ''}
                >
                  {pageNumber}
                </button>
              )
            )}
            <div className="notice-pagination-next">
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                disabled={page === pageCount}
              >
                Next →
              </button>
            </div>
          </div>
        </nav>
      )}
    </section>
  );
}
