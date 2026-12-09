"use client";

import { useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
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

type AuditFilters = {
  action: string;
  userId: string;
  userRole: string;
  from: string;
  to: string;
};

const EMPTY_FILTERS: AuditFilters = {
  action: "",
  userId: "",
  userRole: "",
  from: "",
  to: "",
};

const PAGE_SIZE = 25;

function buildQuery(filters: AuditFilters, page: number) {
  const params = new URLSearchParams({
    page: String(page),
    size: String(PAGE_SIZE),
  });

  if (filters.action.trim()) params.set("action", filters.action.trim());
  if (filters.userId.trim()) params.set("userId", filters.userId.trim());
  if (filters.userRole) params.set("userRole", filters.userRole);
  for (const key of ["from", "to"] as const) {
    const value = filters[key].trim();
    if (!value) continue;
    const timestamp = new Date(value);
    if (!Number.isNaN(timestamp.getTime())) {
      params.set(key, timestamp.toISOString());
    }
  }

  return params.toString();
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function AuditLogsPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [page, setPage] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  function beginLoad() {
    setLoading(true);
    setError("");
    setReloadToken((token) => token + 1);
  }

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<PagedResponse<AuditLog>>(
      `audit-logs?${buildQuery(appliedFilters, page)}`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setLogs(Array.isArray(response.content) ? response.content : []);
        setTotalElements(response.totalElements ?? 0);
        setTotalPages(response.totalPages ?? 0);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error ? cause.message : "Unable to load audit logs."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [appliedFilters, page, reloadToken]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    beginLoad();
    setAppliedFilters({ ...filters });
    setPage(0);
  }

  function resetFilters() {
    beginLoad();
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(0);
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    beginLoad();
    setPage(nextPage);
  }

  return (
    <Workspace
      role="admin"
      title="Audit Logs"
      description="Review read-only administrative and system activity."
    >
      <section className="card">
        <h2 className="text-lg font-bold">Filter activity</h2>
        <form onSubmit={applyFilters} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium">
            Action
            <input
              className="field"
              placeholder="e.g. LOGIN_SUCCESS"
              value={filters.action}
              onChange={(event) =>
                setFilters({ ...filters, action: event.target.value })
              }
            />
          </label>
          <label className="text-sm font-medium">
            User ID
            <input
              className="field"
              placeholder="UUID"
              value={filters.userId}
              onChange={(event) =>
                setFilters({ ...filters, userId: event.target.value })
              }
            />
          </label>
          <label className="text-sm font-medium">
            User role
            <select
              className="field"
              value={filters.userRole}
              onChange={(event) =>
                setFilters({ ...filters, userRole: event.target.value })
              }
            >
              <option value="">All roles</option>
              <option value="CUSTOMER">Customer</option>
              <option value="DOCTOR">Doctor</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            From
            <input
              className="field"
              type="datetime-local"
              value={filters.from}
              onChange={(event) =>
                setFilters({ ...filters, from: event.target.value })
              }
            />
          </label>
          <label className="text-sm font-medium">
            To
            <input
              className="field"
              type="datetime-local"
              value={filters.to}
              onChange={(event) =>
                setFilters({ ...filters, to: event.target.value })
              }
            />
          </label>
          <div className="flex items-end gap-3">
            <button className="primary-button" type="submit">
              Apply filters
            </button>
            <button className="secondary-button" type="button" onClick={resetFilters}>
              Reset
            </button>
          </div>
        </form>
      </section>

      <section className="card mt-6">
        <h2 className="text-lg font-bold">System Audit History</h2>
        <p className="mt-2 text-sm text-slate-500">
          Append-only records; this page is read-only.
        </p>
        <p className="mt-2 text-sm text-amber-800">
          Audit records must not contain passwords, authentication tokens,
          personal medical details or consultation messages.
        </p>

        {loading && (
          <p className="mt-4 text-slate-500">
            <LoadingIndicator label="Loading audit logs..." />
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {!loading && !error && (
          <DataStatus
            count={logs.length}
            noun={logs.length === 1 ? "audit event" : "audit events"}
            className="mt-4 text-slate-500"
            emptyMessage="No audit events matched."
          />
        )}

        {!loading && !error && logs.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-4">User</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Time</th>
                  <th className="py-2 pr-4">IP address</th>
                  <th className="py-2 pr-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 pr-4 align-top">
                      <span className="block font-mono text-xs">{log.userId || "—"}</span>
                      <span className="block text-xs text-slate-500">
                        {log.userRole || "Unknown role"}
                      </span>
                      {log.appointmentId && (
                        <span className="block text-xs text-slate-400">
                          Appointment {log.appointmentId}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 align-top font-semibold">{log.action}</td>
                    <td className="py-3 pr-4 align-top text-slate-600">
                      {formatDate(log.createdAt)}
                    </td>
                    <td className="py-3 pr-4 align-top font-mono text-xs">
                      {log.ipAddress || "—"}
                    </td>
                    <td className="py-3 pr-4 align-top text-slate-600">
                      {log.details || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!error && (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalElements={totalElements}
            totalPages={totalPages}
            onPageChange={changePage}
            label="audit logs"
          />
        )}
      </section>
    </Workspace>
  );
}
