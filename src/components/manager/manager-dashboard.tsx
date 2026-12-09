"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import { colomboWeekRange, dateKeyInColombo } from "@/lib/dates";
import { connectStompSubscriptions } from "@/lib/stomp-client";

type ManagerSession = {
  sessionId: string;
  doctorName: string | null;
  specialisation: string | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  status: string;
  delayMinutes: number | null;
  remainingAppointments: number | null;
  maxAppointments: number | null;
  queue: { nowServing: number | null; nextNumber: number | null } | null;
};

type ManagerMetrics = {
  sessionsThisWeek: number | null;
  doctorsToday: number | null;
  completedToday: number | null;
  cancelledToday: number | null;
  appointmentsToday: number | null;
  physicalAppointments: number | null;
  onlineAppointments: number | null;
  revenueLkr: number | null;
};

const emptyMetrics: ManagerMetrics = {
  sessionsThisWeek: null,
  doctorsToday: null,
  completedToday: null,
  cancelledToday: null,
  appointmentsToday: null,
  physicalAppointments: null,
  onlineAppointments: null,
  revenueLkr: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numericValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function parseSessions(value: unknown): {
  sessions: ManagerSession[];
  totalPages: number;
} {
  if (
    !isRecord(value) ||
    !Array.isArray(value.content) ||
    typeof value.totalPages !== "number"
  ) {
    throw new Error("The backend returned invalid hospital session data.");
  }

  const sessions = value.content.map((item): ManagerSession => {
    if (!isRecord(item)) {
      throw new Error("The backend returned an incomplete hospital session.");
    }

    const consultationType: ManagerSession["consultationType"] | null =
      item.consultationType === "ONLINE"
        ? "ONLINE"
        : item.consultationType === "PHYSICAL"
          ? "PHYSICAL"
          : null;
    if (
      typeof item.sessionId !== "string" ||
      typeof item.sessionDate !== "string" ||
      typeof item.startTime !== "string" ||
      typeof item.endTime !== "string" ||
      typeof item.status !== "string" ||
      consultationType === null
    ) {
      throw new Error("The backend returned an incomplete hospital session.");
    }

    return {
      sessionId: item.sessionId,
      doctorName: typeof item.doctorName === "string" ? item.doctorName : null,
      specialisation:
        typeof item.specialisation === "string" ? item.specialisation : null,
      sessionDate: item.sessionDate,
      startTime: item.startTime,
      endTime: item.endTime,
      consultationType,
      roomNumber: typeof item.roomNumber === "string" ? item.roomNumber : null,
      status: item.status,
      delayMinutes: numericValue(item.delayMinutes),
      remainingAppointments: numericValue(item.remainingAppointments),
      maxAppointments: numericValue(item.maxAppointments),
      queue: null,
    };
  });
  return { sessions, totalPages: value.totalPages };
}

async function loadManagedSessions(today: string) {
  const query = new URLSearchParams({
    from: today,
    to: today,
    page: "0",
    size: "100",
  });
  const firstPage = parseSessions(
    await apiRequest<unknown>(`sessions/manage?${query}`)
  );
  const sessions = [...firstPage.sessions];

  for (let page = 1; page < firstPage.totalPages; page += 1) {
    query.set("page", String(page));
    const result = parseSessions(
      await apiRequest<unknown>(`sessions/manage?${query}`)
    );
    sessions.push(...result.sessions);
  }
  return sessions;
}

function reportMetrics(value: unknown): Omit<ManagerMetrics, "sessionsThisWeek" | "doctorsToday"> {
  if (!isRecord(value)) {
    throw new Error("The backend returned invalid manager report data.");
  }

  const todaySessions = Array.isArray(value.todaySessions)
    ? value.todaySessions.filter(isRecord)
    : null;
  const completedToday =
    todaySessions === null
      ? null
      : todaySessions.reduce<number | null>((total, session) => {
          const completed = numericValue(session.completed);
          return total === null || completed === null
            ? null
            : total + completed;
        }, 0);

  return {
    completedToday,
    cancelledToday: numericValue(value.cancelledAppointments),
    appointmentsToday: numericValue(value.totalAppointments),
    physicalAppointments: numericValue(value.physicalAppointments),
    onlineAppointments: numericValue(value.onlineAppointments),
    revenueLkr: numericValue(value.revenueLkr),
  };
}

function parseQueueSummary(value: unknown) {
  if (!isRecord(value)) {
    throw new Error("The backend returned invalid live queue data.");
  }
  return {
    nowServing: numericValue(value.nowServing),
    nextNumber: numericValue(value.nextNumber),
  };
}

function countDistinctDoctors(sessions: ManagerSession[]) {
  const names = new Set(
    sessions.map((session) => session.doctorName?.trim()).filter(Boolean)
  );
  return sessions.length > 0 && names.size === 0 ? null : names.size;
}

function formatCount(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("en-LK").format(value);
}

function formatLkr(value: number | null) {
  return value === null
    ? "—"
    : new Intl.NumberFormat("en-LK", {
        style: "currency",
        currency: "LKR",
        maximumFractionDigits: 2,
      }).format(value);
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatTime(value: string) {
  return value.slice(0, 5);
}

export default function ManagerDashboardContent() {
  const [metrics, setMetrics] = useState(emptyMetrics);
  const [sessions, setSessions] = useState<ManagerSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const sessionPage = usePagination(sessions, 10);

  const loadDashboard = useCallback(async () => {
    const today = dateKeyInColombo();
    const [reportResult, sessionsResult] = await Promise.allSettled([
      apiRequest<unknown>(
        `reports/overview?from=${encodeURIComponent(today)}&to=${encodeURIComponent(today)}`
      ),
      loadManagedSessions(today),
    ]);

    const errors: string[] = [];
    let nextMetrics = emptyMetrics;
    let todaySessions: ManagerSession[] = [];

    if (reportResult.status === "fulfilled") {
      try {
        nextMetrics = { ...nextMetrics, ...reportMetrics(reportResult.value) };
      } catch (cause) {
        errors.push(
          cause instanceof Error ? cause.message : "Unable to read today's report."
        );
      }
    } else {
      errors.push(
        reportResult.reason instanceof Error
          ? reportResult.reason.message
          : "Unable to load today's hospital report."
      );
    }

    if (sessionsResult.status === "fulfilled") {
      try {
        const rows = sessionsResult.value;
        const range = colomboWeekRange();
        const sessionsThisWeek = rows.filter(
          (session) =>
            session.sessionDate >= range.start && session.sessionDate <= range.end
        ).length;
        todaySessions = rows.filter(
          (session) =>
            session.sessionDate === today &&
            ["OPEN", "SCHEDULED", "IN_PROGRESS"].includes(session.status)
        );
        nextMetrics = {
          ...nextMetrics,
          sessionsThisWeek,
          doctorsToday: countDistinctDoctors(todaySessions),
        };

        const queueResults = await Promise.allSettled(
          todaySessions.map((session) =>
            apiRequest<unknown>(
              `sessions/${encodeURIComponent(session.sessionId)}/queue`
            )
          )
        );
        let queueFailures = 0;
        todaySessions = todaySessions.map((session, index) => {
          const queueResult = queueResults[index];
          if (!queueResult || queueResult.status === "rejected") {
            queueFailures += 1;
            return session;
          }
          try {
            return { ...session, queue: parseQueueSummary(queueResult.value) };
          } catch {
            queueFailures += 1;
            return session;
          }
        });
        if (queueFailures > 0) {
          errors.push(
            `Live queue details could not be loaded for ${queueFailures} session${queueFailures === 1 ? "" : "s"}.`
          );
        }
      } catch (cause) {
        errors.push(
          cause instanceof Error
            ? cause.message
            : "Unable to load the hospital session schedule."
        );
      }
    } else {
      errors.push(
        sessionsResult.reason instanceof Error
          ? sessionsResult.reason.message
          : "Unable to load the hospital session schedule."
      );
    }

    return {
      metrics: nextMetrics,
      sessions: todaySessions,
      error: errors.join(" "),
    };
  }, []);

  const refreshDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const result = await loadDashboard();
      setMetrics(result.metrics);
      setSessions(result.sessions);
      setError(result.error);
    } catch (cause) {
      setMetrics(emptyMetrics);
      setSessions([]);
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load the hospital dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [loadDashboard]);

  useEffect(() => {
    let active = true;

    async function fetchDashboard() {
      try {
        const result = await loadDashboard();
        if (!active) return;
        setMetrics(result.metrics);
        setSessions(result.sessions);
        setError(result.error);
      } catch (cause) {
        if (!active) return;
        setMetrics(emptyMetrics);
        setSessions([]);
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load the hospital dashboard."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchDashboard();

    const disconnect = connectStompSubscriptions([
      {
        destination: "/topic/sessions",
        onMessage: (frame) => {
          if (!active) return;
          try {
            const payload: unknown = JSON.parse(frame.body);
            if (!isRecord(payload) || typeof payload.sessionId !== "string") return;
            const summary = parseQueueSummary(payload);
            const remaining = numericValue(payload.remainingAppointments);
            const nextStatus = typeof payload.status === "string" ? payload.status : null;
            setSessions((current) =>
              current.map((session) =>
                session.sessionId === payload.sessionId
                  ? {
                      ...session,
                      queue: summary,
                      remainingAppointments: remaining ?? session.remainingAppointments,
                      status: nextStatus ?? session.status,
                    }
                  : session
              )
            );
          } catch {
            // Ignore malformed queue frames.
          }
        },
      },
    ]);

    return () => {
      active = false;
      disconnect();
    };
  }, [loadDashboard]);

  const cards = useMemo(
    () => [
      { label: "Sessions this week", value: formatCount(metrics.sessionsThisWeek), tone: "blue" },
      { label: "Doctors scheduled today", value: formatCount(metrics.doctorsToday), tone: "teal" },
      { label: "Completed today", value: formatCount(metrics.completedToday), tone: "green" },
      { label: "Cancelled today", value: formatCount(metrics.cancelledToday), tone: "amber" },
      { label: "Appointments", value: formatCount(metrics.appointmentsToday), tone: "blue" },
      {
        label: "Physical / online",
        value:
          metrics.physicalAppointments === null || metrics.onlineAppointments === null
            ? "—"
            : `${formatCount(metrics.physicalAppointments)} / ${formatCount(metrics.onlineAppointments)}`,
        tone: "teal",
      },
      { label: "Revenue", value: formatLkr(metrics.revenueLkr), tone: "green" },
    ],
    [metrics]
  );

  return (
    <div className="manager-dashboard">
      <div className="manager-dashboard__actions">
        <p>Live clinical operations and hospital channelling status.</p>
        <div>
          <Link className="primary-button" href="/manager/sessions">
            Schedule a session
          </Link>
          <Link className="secondary-button" href="/manager/reception">
            Walk-in reception
          </Link>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void refreshDashboard()}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {error && <p className="workspace-inline-error" role="alert">{error}</p>}

      <section className="workspace-metric-grid manager-dashboard__metrics" aria-label="Today's hospital metrics">
        {cards.map((card) => (
          <article
            className={`workspace-metric workspace-metric--${card.tone}${card.label === "Revenue" ? " manager-dashboard__revenue" : ""}`}
            key={card.label}
          >
            <p>{card.label}</p>
            <strong>{loading && card.value === "—" ? "…" : card.value}</strong>
          </article>
        ))}
      </section>

      <p className="manager-dashboard__note">
        Weekly sessions are counted from the hospital schedule. Today’s appointment,
        completion and revenue figures come from the backend report; unavailable
        values remain marked as —.
      </p>

      <section className="workspace-section manager-dashboard__sessions">
        <div className="workspace-section__head">
          <div>
            <h2>Today’s active doctor sessions &amp; live queues</h2>
            <p>Live queue status and current serving numbers.</p>
          </div>
          <Link href="/manager/sessions" className="manager-dashboard__section-link">
            Schedule or manage sessions →
          </Link>
        </div>
        <div className="workspace-table-wrap">
          <table className="workspace-table">
            <thead>
              <tr>
                <th>Doctor</th>
                <th>Date &amp; time</th>
                <th>Type</th>
                <th>Room</th>
                <th>Current queue</th>
                <th>Spots</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {sessionPage.pageItems.map((session) => (
                <tr key={session.sessionId}>
                  <td>
                    <span className="workspace-table__primary">
                      {session.doctorName
                        ? session.doctorName.startsWith("Dr.")
                          ? session.doctorName
                          : `Dr. ${session.doctorName}`
                        : "Doctor"}
                    </span>
                    {session.specialisation && (
                      <span className="manager-dashboard__specialisation">
                        {session.specialisation}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="workspace-table__primary">{formatDate(session.sessionDate)}</span>
                    <span className="manager-dashboard__time">
                      {formatTime(session.startTime)}–{formatTime(session.endTime)}
                      {session.delayMinutes ? ` (+${session.delayMinutes}m delay)` : ""}
                    </span>
                  </td>
                  <td>{session.consultationType}</td>
                  <td>{session.roomNumber || (session.consultationType === "ONLINE" ? "Online room" : "—")}</td>
                  <td>
                    {session.queue?.nowServing
                      ? `Now serving #${session.queue.nowServing}`
                      : session.queue?.nextNumber
                        ? `Starts at #${session.queue.nextNumber}`
                        : "—"}
                  </td>
                  <td>
                    {session.remainingAppointments !== null && session.maxAppointments !== null
                      ? `${formatCount(session.remainingAppointments)} / ${formatCount(session.maxAppointments)}`
                      : "—"}
                  </td>
                  <td>
                    <span className="workspace-status" data-status={session.status}>
                      {session.status.replaceAll("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && sessions.length === 0 && (
            <p className="workspace-empty">No active sessions are scheduled for today.</p>
          )}
          {loading && sessions.length === 0 && (
            <p className="workspace-empty" role="status">Loading today’s sessions…</p>
          )}
          <Pagination
            page={sessionPage.page}
            totalPages={sessionPage.totalPages}
            onChange={sessionPage.setPage}
          />
        </div>
      </section>
    </div>
  );
}
