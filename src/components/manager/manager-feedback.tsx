"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Review = {
  reviewId: string;
  appointmentId: string;
  doctorId: string;
  rating: number;
  comment: string | null;
  moderationStatus: string;
  createdAt: string;
};
type Page = {
  content: Review[];
  page: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePage(value: unknown): Page {
  if (
    !isRecord(value) ||
    !Array.isArray(value.content) ||
    typeof value.page !== "number" ||
    typeof value.totalPages !== "number" ||
    typeof value.first !== "boolean" ||
    typeof value.last !== "boolean"
  ) {
    throw new Error("The backend returned invalid feedback data.");
  }
  const content = value.content.map((item): Review => {
    if (
      !isRecord(item) ||
      typeof item.reviewId !== "string" ||
      typeof item.appointmentId !== "string" ||
      typeof item.doctorId !== "string" ||
      typeof item.rating !== "number" ||
      item.rating < 1 ||
      item.rating > 5 ||
      typeof item.moderationStatus !== "string" ||
      typeof item.createdAt !== "string"
    ) {
      throw new Error("The backend returned an incomplete feedback record.");
    }
    return {
      reviewId: item.reviewId,
      appointmentId: item.appointmentId,
      doctorId: item.doctorId,
      rating: item.rating,
      comment: typeof item.comment === "string" ? item.comment : null,
      moderationStatus: item.moderationStatus,
      createdAt: item.createdAt,
    };
  });
  return {
    content,
    page: value.page,
    totalPages: value.totalPages,
    first: value.first,
    last: value.last,
  };
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function ManagerFeedback() {
  const [status, setStatus] = useState("");
  const [rating, setRating] = useState("");
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchReviews = useCallback(async () => {
    const query = new URLSearchParams({ page: String(page), size: "25" });
    if (status) query.set("status", status);
    if (rating) query.set("rating", rating);
    return parsePage(await apiRequest<unknown>(`reviews/manage?${query}`));
  }, [page, rating, status]);

  useEffect(() => {
    let active = true;
    fetchReviews()
      .then((nextResult) => {
        if (active) {
          setResult(nextResult);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setResult(null);
          setError(cause instanceof Error ? cause.message : "Unable to load feedback.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchReviews, refreshKey]);

  async function moderate(reviewId: string, action: "approve" | "hide") {
    setActingId(reviewId);
    setError("");
    setMessage("");
    try {
      await apiRequest<unknown>(
        `reviews/${encodeURIComponent(reviewId)}/${action}`,
        { method: "PATCH" }
      );
      setMessage(action === "approve" ? "Feedback approved for publication." : "Feedback hidden.");
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to moderate feedback.");
    } finally {
      setActingId("");
    }
  }

  async function deleteReview() {
    if (!deleteTarget) return;
    setActingId(deleteTarget.reviewId);
    setError("");
    setMessage("");
    try {
      await apiRequest<void>(`reviews/${encodeURIComponent(deleteTarget.reviewId)}`, {
        method: "DELETE",
      });
      setDeleteTarget(null);
      setMessage("Feedback removed.");
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove feedback.");
    } finally {
      setActingId("");
    }
  }

  function applyFilters(nextStatus: string, nextRating: string) {
    setLoading(true);
    setError("");
    setPage(0);
    setStatus(nextStatus);
    setRating(nextRating);
  }

  return (
    <div className="space-y-5">
      {deleteTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-feedback-title">
          <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="delete-feedback-title" className="text-xl font-bold">Remove feedback?</h2>
            <p className="text-sm text-slate-600">This permanently removes the selected review from the system.</p>
            <div className="flex justify-end gap-3">
              <button type="button" className="secondary-button" disabled={actingId === deleteTarget.reviewId} onClick={() => setDeleteTarget(null)}>Keep review</button>
              <button type="button" className="primary-button" disabled={actingId === deleteTarget.reviewId} onClick={() => void deleteReview()}>{actingId === deleteTarget.reviewId ? "Removing…" : "Remove review"}</button>
            </div>
          </div>
        </div>
      )}

      <section className="card">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Patient feedback</h2>
            <p className="mt-1 text-sm text-slate-500">Review comments and moderate publication. Patient identities are not included in this response.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">Status
              <select className="field" value={status} onChange={(event) => applyFilters(event.target.value, rating)}>
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="HIDDEN">Hidden</option>
              </select>
            </label>
            <label className="text-sm font-medium">Rating
              <select className="field" value={rating} onChange={(event) => applyFilters(status, event.target.value)}>
                <option value="">All ratings</option>
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
              </select>
            </label>
            <button type="button" className="secondary-button" disabled={loading} onClick={() => { setLoading(true); setRefreshKey((current) => current + 1); }}>Refresh</button>
          </div>
        </div>
        {error && <p className="mb-4 text-sm text-red-800" role="alert">{error}</p>}
        {message && <p className="mb-4 text-sm text-green-800" role="status">{message}</p>}
        {loading && <p role="status" className="text-sm text-slate-500">Loading feedback…</p>}
        {!loading && result && (
          <>
            <div className="space-y-3">
              {result.content.map((review) => (
                <article className="rounded-xl border border-slate-200 p-4" key={review.reviewId}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{review.rating} / 5 stars · {review.moderationStatus.replaceAll("_", " ")}</p>
                      <p className="mt-1 text-xs text-slate-500">Submitted {formatDate(review.createdAt)} · Doctor ID {review.doctorId} · Appointment {review.appointmentId}</p>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{review.comment || "No written comment."}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {review.moderationStatus !== "APPROVED" && <button type="button" className="secondary-button" disabled={actingId === review.reviewId} onClick={() => void moderate(review.reviewId, "approve")}>Approve</button>}
                      {review.moderationStatus !== "HIDDEN" && <button type="button" className="secondary-button" disabled={actingId === review.reviewId} onClick={() => void moderate(review.reviewId, "hide")}>Hide</button>}
                      <button type="button" className="secondary-button" disabled={actingId === review.reviewId} onClick={() => setDeleteTarget(review)}>Delete</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {result.content.length === 0 && <p className="workspace-empty">No feedback matches these filters.</p>}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className="secondary-button" disabled={loading || result.first} onClick={() => { setLoading(true); setPage((current) => Math.max(0, current - 1)); }}>Previous</button>
              <span className="text-sm text-slate-500">Page {result.totalPages === 0 ? 0 : result.page + 1} of {result.totalPages}</span>
              <button type="button" className="secondary-button" disabled={loading || result.last || result.totalPages === 0} onClick={() => { setLoading(true); setPage((current) => current + 1); }}>Next</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
