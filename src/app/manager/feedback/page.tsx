"use client";

import { useEffect, useState } from "react";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type Feedback = {
  reviewId: string;
  appointmentId: string;
  doctorId: string;
  rating: number;
  comment: string | null;
  moderationStatus: "PENDING" | "APPROVED" | "HIDDEN";
  createdAt: string | null;
};

type DirectoryDoctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
};

type StatusFilter = "" | "PENDING" | "APPROVED" | "HIDDEN";

const PAGE_SIZE = 10;

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusClass(status: Feedback["moderationStatus"]) {
  if (status === "APPROVED") return "bg-green-100 text-green-800";
  if (status === "HIDDEN") return "bg-slate-200 text-slate-700";
  return "bg-amber-100 text-amber-800";
}

export default function ManagerFeedbackPage() {
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [doctors, setDoctors] = useState<Map<string, string>>(new Map());
  const [page, setPage] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionKey, setActionKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const filter = statusFilter ? `&status=${statusFilter}` : "";

    Promise.all([
      apiRequest<PagedResponse<Feedback>>(
        `reviews/manage?page=${page}&size=${PAGE_SIZE}${filter}`,
        { signal: controller.signal }
      ),
      apiRequest<DirectoryDoctor[]>("public/doctors", {
        signal: controller.signal,
      }),
    ])
      .then(([reviewPage, doctorRows]) => {
        if (controller.signal.aborted) return;
        setFeedback(Array.isArray(reviewPage.content) ? reviewPage.content : []);
        setTotalElements(reviewPage.totalElements ?? 0);
        setTotalPages(reviewPage.totalPages ?? 0);
        setDoctors(
          new Map(
            (Array.isArray(doctorRows) ? doctorRows : []).map((doctor) => [
              doctor.doctorId,
              `Dr. ${doctor.firstName} ${doctor.lastName}`,
            ])
          )
        );
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setFeedback([]);
        setError(
          cause instanceof Error
            ? `Could not load feedback: ${cause.message}`
            : "Could not load feedback."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, statusFilter, reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  function changeFilter(value: StatusFilter) {
    setStatusFilter(value);
    setPage(0);
    setLoading(true);
    setError("");
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    setPage(nextPage);
    setLoading(true);
    setError("");
  }

  async function moderate(item: Feedback, action: "approve" | "hide") {
    setActionKey(`${action}-${item.reviewId}`);
    setError("");
    setSuccess("");
    try {
      await apiRequest(`reviews/${item.reviewId}/${action}`, {
        method: "PATCH",
      });
      setSuccess(
        action === "approve"
          ? "Feedback approved and visible in public ratings."
          : "Feedback hidden from public view."
      );
      reload();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to change the feedback status."
      );
    } finally {
      setActionKey("");
    }
  }

  async function deleteFeedback(item: Feedback) {
    if (!window.confirm("Delete this feedback permanently?")) return;
    setActionKey(`delete-${item.reviewId}`);
    setError("");
    setSuccess("");
    try {
      await apiRequest(`reviews/${item.reviewId}`, { method: "DELETE" });
      setSuccess("Feedback deleted.");
      reload();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Unable to delete the feedback."
      );
    } finally {
      setActionKey("");
    }
  }

  return (
    <Workspace
      role="manager"
      title="Patient feedback"
      description="Approve, hide or delete patient feedback. Only approved feedback contributes to public doctor ratings."
    >
      <div className="space-y-6">
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
            {success}
          </p>
        )}

        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Feedback moderation</h2>
            <label className="text-sm font-medium">
              Status
              <select
                className="field mt-1"
                value={statusFilter}
                onChange={(event) =>
                  changeFilter(event.target.value as StatusFilter)
                }
              >
                <option value="">All</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending</option>
                <option value="HIDDEN">Hidden</option>
              </select>
            </label>
          </div>

          {loading ? (
            <p className="mt-4 text-slate-500">
              <LoadingIndicator label="Loading patient feedback…" />
            </p>
          ) : (
            <>
              <DataStatus
                count={feedback.length}
                noun="feedback entries"
                className="mt-3 text-sm text-slate-500"
                emptyMessage="No feedback matches this filter."
              />
              <ul className="mt-3 divide-y">
                {feedback.map((item) => (
                  <li key={item.reviewId} className="py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {doctors.get(item.doctorId) || "Doctor"}{" "}
                          <span
                            className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${statusClass(item.moderationStatus)}`}
                          >
                            {item.moderationStatus}
                          </span>
                        </p>
                        <p
                          className="mt-1 text-sm text-amber-600"
                          aria-label={`${item.rating} out of 5 stars`}
                        >
                          {"★".repeat(item.rating)}
                          <span className="text-slate-300">
                            {"★".repeat(5 - item.rating)}
                          </span>
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          {item.comment || "No comment supplied."}
                        </p>
                        <p className="mt-2 text-xs text-slate-500">
                          Appointment {item.appointmentId.slice(0, 8)} ·{" "}
                          {formatDate(item.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {item.moderationStatus !== "APPROVED" && (
                          <button
                            type="button"
                            className="secondary-button px-2 py-1 text-xs"
                            disabled={
                              actionKey === `approve-${item.reviewId}`
                            }
                            onClick={() => void moderate(item, "approve")}
                          >
                            Approve
                          </button>
                        )}
                        {item.moderationStatus !== "HIDDEN" && (
                          <button
                            type="button"
                            className="secondary-button px-2 py-1 text-xs"
                            disabled={actionKey === `hide-${item.reviewId}`}
                            onClick={() => void moderate(item, "hide")}
                          >
                            Hide
                          </button>
                        )}
                        <button
                          type="button"
                          className="secondary-button px-2 py-1 text-xs text-rose-700"
                          disabled={actionKey === `delete-${item.reviewId}`}
                          onClick={() => void deleteFeedback(item)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                totalElements={totalElements}
                totalPages={totalPages}
                onPageChange={changePage}
                label="feedback"
              />
            </>
          )}
        </section>
      </div>
    </Workspace>
  );
}
