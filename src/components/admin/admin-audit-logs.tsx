"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";

type AuditLog = {
  id: string;
  createdAt: string;
  userId: string | null;
  userRole: string | null;
  appointmentId: string | null;
  action: string;
  details: string | null;
  ipAddress: string | null;
};

type AuditPage = {
  content: AuditLog[];
  page: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};

type AuditFilters = {
  action: string;
  userRole: string;
  from: string;
  to: string;
};

const pageSize = 25;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAuditPage(value: unknown): AuditPage {
  if (
    !isRecord(value) ||
    !Array.isArray(value.content) ||
    typeof value.page !== "number" ||
    typeof value.totalElements !== "number" ||
    typeof value.totalPages !== "number" ||
    typeof value.first !== "boolean" ||
    typeof value.last !== "boolean"
  ) {
    throw new Error("The backend returned invalid audit-log data.");
  }

  const content = value.content.map((item): AuditLog => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.createdAt !== "string" ||
      typeof item.action !== "string"
    ) {
      throw new Error("The backend returned an incomplete audit-log entry.");
    }
    return {
      id: item.id,
      createdAt: item.createdAt,
      userId: typeof item.userId === "string" ? item.userId : null,
      userRole: typeof item.userRole === "string" ? item.userRole : null,
      appointmentId:
        typeof item.appointmentId === "string" ? item.appointmentId : null,
      action: item.action,
      details: typeof item.details === "string" ? item.details : null,
      ipAddress: typeof item.ipAddress === "string" ? item.ipAddress : null,
    };
  });

  return {
    content,
    page: value.page,
    totalElements: value.totalElements,
    totalPages: value.totalPages,
    first: value.first,
    last: value.last,
  };
}

function toInstant(date: string, endOfDay: boolean) {
  const time = endOfDay ? "23:59:59.999" : "00:00:00";
  return new Date(`${date}T${time}+05:30`).toISOString();
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function AdminAuditLogs() {
  const [filters, setFilters] = useState<AuditFilters>({
    action: "",
    userRole: "",
    from: "",
    to: "",
  });
  const [draft, setDraft] = useState(filters);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchAuditLogs = useCallback(async (pageNumber: number, activeFilters: AuditFilters) => {
      const query = new URLSearchParams({
        page: String(pageNumber),
        size: String(pageSize),
      });
      if (activeFilters.action.trim()) query.set("action", activeFilters.action.trim());
      if (activeFilters.userRole) query.set("userRole", activeFilters.userRole);
      if (activeFilters.from) query.set("from", toInstant(activeFilters.from, false));
      if (activeFilters.to) query.set("to", toInstant(activeFilters.to, true));

      return parseAuditPage(await apiRequest<unknown>(`audit-logs?${query}`));
  }, []);

  useEffect(() => {
    let active = true;
    fetchAuditLogs(page, filters)
      .then((nextResult) => {
        if (active) {
          setResult(nextResult);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Unable to load audit history."
          );
          setResult(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchAuditLogs, filters, page, refreshKey]);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setLoading(true);
    setError("");
    setPage(0);
    setFilters({ ...draft });
  }

  return (
    <div className="space-y-5">
      <p className="text-sm leading-6 text-slate-600">
        Review administrative activity. Audit entries exclude passwords,
        authentication tokens, consultation messages, and medical notes.
      </p>

      <form className="card grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={submitFilters}>
        <label className="text-sm font-medium text-slate-700">
          Action
          <input
            className="field"
            value={draft.action}
            onChange={(event) => setDraft((current) => ({ ...current, action: event.target.value }))}
            maxLength={100}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          User role
          <select
            className="field"
            value={draft.userRole}
            onChange={(event) => setDraft((current) => ({ ...current, userRole: event.target.value }))}
          >
            <option value="">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="MANAGER">Manager</option>
            <option value="DOCTOR">Doctor</option>
            <option value="CUSTOMER">Patient</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          From
          <input
            className="field"
            type="date"
            value={draft.from}
            onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          To
          <input
            className="field"
            type="date"
            value={draft.to}
            onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
          />
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2 xl:col-span-4">
          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? "Loading…" : "Apply filters"}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={loading}
            onClick={() => {
              const cleared = { action: "", userRole: "", from: "", to: "" };
              setDraft(cleared);
              setLoading(true);
              setError("");
              setPage(0);
              setFilters(cleared);
            }}
          >
            Clear filters
          </button>
        </div>
      </form>

      {error && (
        <div className="card flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="text-sm text-red-800">{error}</p>
          <button
            className="secondary-button"
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setError("");
              setRefreshKey((current) => current + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">System audit history</h2>
          {result && (
            <span className="text-sm text-slate-500">
              {new Intl.NumberFormat("en-LK").format(result.totalElements)} records
            </span>
          )}
        </div>
        {loading && <p role="status" className="text-sm text-slate-500">Loading audit history…</p>}
        {!loading && result && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table audit-log-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Role</th>
                    <th>User ID</th>
                    <th>Appointment ID</th>
                    <th>Details</th>
                    <th>IP address</th>
                  </tr>
                </thead>
                <tbody>
                  {result.content.map((entry) => (
                    <tr key={entry.id}>
                      <td>{formatDateTime(entry.createdAt)}</td>
                      <td className="font-semibold">{entry.action}</td>
                      <td>{entry.userRole ?? "—"}</td>
                      <td className="audit-log-table__id">{entry.userId ?? "—"}</td>
                      <td className="audit-log-table__id">{entry.appointmentId ?? "—"}</td>
                      <td>{entry.details ?? "—"}</td>
                      <td>{entry.ipAddress ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.content.length === 0 && (
              <p className="workspace-empty">No audit entries match these filters.</p>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                className="secondary-button"
                type="button"
                disabled={loading || result.first}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => Math.max(0, current - 1));
                }}
              >
                Previous
              </button>
              <span className="text-sm text-slate-500">
                Page {result.totalPages === 0 ? 0 : result.page + 1} of {result.totalPages}
              </span>
              <button
                className="secondary-button"
                type="button"
                disabled={loading || result.last || result.totalPages === 0}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current + 1);
                }}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
