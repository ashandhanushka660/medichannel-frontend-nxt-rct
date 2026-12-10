"use client";

import { useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import { AdminMessage, AdminPanel } from "@/components/admin/admin-ui";
import styles from "@/components/admin/admin-ui.module.css";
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
      <div className={styles.stack}>
        <AdminPanel
          title="Audit log"
          description="Live append-only system and administrative audit trail."
          action={
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={beginLoad}
              disabled={loading}
            >
              {loading ? "Refreshing…" : "↻ Refresh"}
            </button>
          }
        >
          <div className={styles.stack}>
            <p className={styles.notice}>
              Append-only records; this page is read-only. Audit records must not contain
              passwords, authentication tokens, personal medical details, or consultation messages.
            </p>
            {loading && (
              <p className="text-sm text-slate-500">
                <LoadingIndicator label="Loading audit logs…" />
              </p>
            )}
            {error && <AdminMessage tone="error">{error}</AdminMessage>}
            {!loading && !error && (
              <DataStatus
                count={logs.length}
                noun={logs.length === 1 ? "audit event" : "audit events"}
                className="text-xs text-slate-500"
                emptyMessage="No audit events matched."
              />
            )}
            {!loading && !error && logs.length > 0 && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>User ID</th>
                      <th>Action</th>
                      <th>Details</th>
                      <th>IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap">
                          {formatDate(log.createdAt)}
                        </td>
                        <td>
                          <span className="font-mono">
                            {log.userId?.slice(0, 8) || "System"}
                          </span>
                          {log.userRole && (
                            <span className={`${styles.pill} ml-1`}>
                              {log.userRole}
                            </span>
                          )}
                          {log.appointmentId && (
                            <span className="mt-1 block text-slate-500">
                              Appointment {log.appointmentId}
                            </span>
                          )}
                        </td>
                        <td><strong>{log.action}</strong></td>
                        <td>{log.details || "—"}</td>
                        <td className="whitespace-nowrap font-mono">
                          {log.ipAddress || "—"}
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
          </div>
        </AdminPanel>

        <details className="card">
          <summary className="cursor-pointer text-sm font-bold text-slate-700">
            Filter audit activity
          </summary>
          <form
            onSubmit={applyFilters}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className={styles.fieldLabel}>
              Action
              <input
                placeholder="e.g. LOGIN_SUCCESS"
                value={filters.action}
                onChange={(event) =>
                  setFilters({ ...filters, action: event.target.value })
                }
              />
            </label>
            <label className={styles.fieldLabel}>
              User ID
              <input
                placeholder="UUID"
                value={filters.userId}
                onChange={(event) =>
                  setFilters({ ...filters, userId: event.target.value })
                }
              />
            </label>
            <label className={styles.fieldLabel}>
              User role
              <select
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
            <label className={styles.fieldLabel}>
              From
              <input
                type="datetime-local"
                value={filters.from}
                onChange={(event) =>
                  setFilters({ ...filters, from: event.target.value })
                }
              />
            </label>
            <label className={styles.fieldLabel}>
              To
              <input
                type="datetime-local"
                value={filters.to}
                onChange={(event) =>
                  setFilters({ ...filters, to: event.target.value })
                }
              />
            </label>
            <div className="flex items-end gap-2">
              <button className={styles.primaryButton} type="submit">
                Apply filters
              </button>
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={resetFilters}
              >
                Reset
              </button>
            </div>
          </form>
        </details>
      </div>
    </Workspace>
  );
}
