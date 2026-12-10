"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import StatCard from "@/components/common/stat-card";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";
import styles from "./manager-dashboard.module.css";

type ReportOverview = {
  sessionsThisWeek?: number;
  doctorsToday?: number;
  completedAppointments?: number;
  cancelledAppointments?: number;
  totalAppointments?: number;
  physicalAppointments?: number;
  onlineAppointments?: number;
  revenueLkr?: number | string;
};

type ManagerSession = {
  sessionId?: string;
  id?: string;
  doctorName?: string | null;
  specialisation?: string | null;
  sessionDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  consultationType?: string | null;
  roomNumber?: string | null;
  nowServing?: number | null;
  nextNumber?: number | null;
  remainingAppointments?: number | null;
  maxAppointments?: number | null;
  delayMinutes?: number | null;
  status?: string | null;
};

type PagedSessions = {
  content?: ManagerSession[];
  totalPages?: number;
  totalElements?: number;
};

const countFormatter = new Intl.NumberFormat("en-LK");
const moneyFormatter = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  minimumFractionDigits: 2,
});

function clinicTodayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatCount(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? countFormatter.format(number) : "—";
}

function formatMoney(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? moneyFormatter.format(number) : "—";
}

function formatTime(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "—";
}

function statusClass(status: string | null | undefined) {
  switch (status) {
    case "OPEN":
      return styles.statusOpen;
    case "SCHEDULED":
      return styles.statusScheduled;
    case "IN_PROGRESS":
      return styles.statusProgress;
    case "COMPLETED":
      return styles.statusCompleted;
    case "CANCELLED":
      return styles.statusCancelled;
    default:
      return styles.statusDefault;
  }
}

function QueueStrip({ live }: { live: number }) {
  const start = Math.max(1, live - 3);
  const end = start + 6;
  const numbers = Array.from({ length: end - start + 1 }, (_, index) => start + index);

  return (
    <div
      className={styles.queueStrip}
      role="img"
      aria-label={`Live queue ${live}`}
    >
      {numbers.map((number) => (
        <span
          key={number}
          className={`${styles.queueCircle}${number === live ? ` ${styles.queueCircleLive}` : ""}`}
          aria-hidden="true"
        >
          {number}
        </span>
      ))}
    </div>
  );
}

function QueueCell({ session }: { session: ManagerSession }) {
  const nowServing = session.nowServing;
  const nextNumber = session.nextNumber;
  const live = nowServing ?? nextNumber;
  const strip =
    live != null && live > 0 ? <QueueStrip live={live} /> : null;

  if (nowServing != null) {
    return (
      <div className={styles.queue}>
        <span className={`${styles.queueBadge} ${styles.queueNow}`}>
          Now serving #{nowServing}
        </span>
        {strip}
      </div>
    );
  }

  if (session.status === "IN_PROGRESS") {
    return (
      <div className={styles.queue}>
        <span className={`${styles.queueBadge} ${styles.queueProgress}`}>
          In queue: #{nextNumber ?? 1}
        </span>
        {strip}
      </div>
    );
  }

  if (session.status === "OPEN" || session.status === "SCHEDULED") {
    return (
      <div className={styles.queue}>
        <span className={`${styles.queueBadge} ${styles.queueNext}`}>
          Starts at #{nextNumber ?? 1}
        </span>
        {strip}
      </div>
    );
  }

  if (session.status === "COMPLETED") {
    return <span className={styles.queueDone}>Completed</span>;
  }

  if (session.status === "CANCELLED") {
    return <span className={styles.queueCancelled}>Cancelled</span>;
  }

  return <span className={styles.queueDash}>—</span>;
}

export default function ManagerDashboard() {
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [sessions, setSessions] = useState<ManagerSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const today = clinicTodayISO();

    Promise.all([
      apiRequest<ReportOverview>(`reports/overview?from=${today}&to=${today}`, {
        signal: controller.signal,
      }),
      apiRequest<PagedSessions>(
        `sessions/manage?from=${today}&to=${today}&page=0&size=25`,
        { signal: controller.signal }
      ),
    ])
      .then(([overview, paged]) => {
        if (controller.signal.aborted) return;
        setReport(overview ?? null);
        setSessions(Array.isArray(paged?.content) ? paged.content : []);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setReport(null);
        setSessions([]);
        setError(
          cause instanceof Error
            ? `Could not load dashboard figures: ${cause.message}`
            : "Could not load dashboard figures."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const pending = loading && !report;
  const showCount = (value: unknown) => (pending ? "…" : formatCount(value));

  const typeSplit = pending
    ? "…"
    : report?.physicalAppointments == null || report?.onlineAppointments == null
      ? "—"
      : `${formatCount(report.physicalAppointments)} / ${formatCount(report.onlineAppointments)}`;

  function retry() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  return (
    <Workspace
      role="manager"
      title="Manager dashboard"
      description="Hospital channelling operations overview."
      showPageHeading={false}
    >
      <div className={styles.dashboard}>
        <header className={styles.pageHead}>
          <div>
            <h1>Today at Lanka Care Hospital</h1>
            <p>Live clinical operations and hospital channelling status</p>
          </div>
          <div className={styles.headActions}>
            <Link href="/manager/sessions" className={styles.primaryAction}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Schedule a session
            </Link>
            <Link href="/manager/reception" className={styles.walkInAction}>
              Book for walk-in patient
            </Link>
          </div>
        </header>

        {loading && !error && (
          <p role="status" className={styles.status}>
            <LoadingIndicator label="Loading dashboard figures..." />
          </p>
        )}

        {error && (
          <p role="alert" className={`${styles.status} ${styles.statusError}`}>
            {error}
            <button type="button" className={styles.retryButton} onClick={retry}>
              Retry
            </button>
          </p>
        )}

        <section className={styles.metrics} aria-label="Today's hospital metrics">
          <StatCard
            title="Sessions this week"
            value={showCount(report?.sessionsThisWeek)}
            className={styles.metric}
          />
          <StatCard
            title="Doctors scheduled today"
            value={showCount(report?.doctorsToday)}
            className={`${styles.metric} ${styles.metricAccentBrand} ${styles.metricBrand}`}
          />
          <StatCard
            title="Completed today"
            value={showCount(report?.completedAppointments)}
            className={`${styles.metric} ${styles.metricAccentSuccess} ${styles.metricSuccess}`}
          />
          <StatCard
            title="Cancelled today"
            value={showCount(report?.cancelledAppointments)}
            className={`${styles.metric} ${styles.metricAccentWarning} ${styles.metricWarning}`}
          />
          <StatCard
            title="Appointments"
            value={showCount(report?.totalAppointments)}
            className={styles.metric}
          />
          <StatCard
            title="Physical / online"
            value={typeSplit}
            className={`${styles.metric} ${styles.metricMuted}`}
          />
          <StatCard
            title="Revenue"
            value={pending ? "…" : formatMoney(report?.revenueLkr)}
            className={`${styles.metric} ${styles.metricRevenue}`}
          />
        </section>

        <p className={styles.note}>
          Sessions this week is the live Monday–Sunday roster count for
          Asia/Colombo. The remaining figures are calculated by the hospital
          backend for today. Appointments and physical / online totals include
          every booked appointment for today.
        </p>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2>Today&apos;s active doctor sessions &amp; live queues</h2>
              <p>Live queue status and current serving numbers</p>
            </div>
            <Link href="/manager/sessions" className={styles.sectionLink}>
              ➕ Schedule or manage sessions →
            </Link>
          </div>

          {!loading && !error && (
            <DataStatus
              count={sessions.length}
              noun={sessions.length === 1 ? "session" : "sessions"}
              className={styles.panelStatus}
              emptyMessage="No sessions scheduled for today."
            />
          )}

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Doctor</th>
                  <th>Date &amp; Time</th>
                  <th>Type</th>
                  <th>Room</th>
                  <th>Current Queue #</th>
                  <th className={styles.right}>Spots</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8}>
                      <LoadingIndicator label="Loading active sessions…" small />
                    </td>
                  </tr>
                ) : sessions.length > 0 ? (
                  sessions.map((session) => (
                    <tr key={session.sessionId || session.id}>
                      <td>
                        <span className={styles.doctorName}>
                          {session.doctorName
                            ? `Dr. ${session.doctorName}`
                            : "Doctor"}
                        </span>
                        <span className={styles.doctorMeta}>
                          {session.specialisation || "General"}
                        </span>
                      </td>
                      <td>
                        {session.sessionDate || "—"}
                        <span className={styles.timeMeta}>
                          {formatTime(session.startTime)} –{" "}
                          {formatTime(session.endTime)}
                          {session.delayMinutes ? (
                            <span className={styles.delay}>
                              {" "}
                              (+{session.delayMinutes}m delay)
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.typeBadge} ${
                            session.consultationType === "ONLINE"
                              ? styles.typeOnline
                              : styles.typePhysical
                          }`}
                        >
                          {session.consultationType || "PHYSICAL"}
                        </span>
                      </td>
                      <td>
                        {session.roomNumber ||
                          (session.consultationType === "ONLINE"
                            ? "Online Room"
                            : "—")}
                      </td>
                      <td>
                        <QueueCell session={session} />
                      </td>
                      <td className={styles.right}>
                        <span className={styles.spots}>
                          {session.remainingAppointments ?? "—"}
                        </span>
                        <span className={styles.spotsTotal}>
                          {" "}
                          / {session.maxAppointments ?? "—"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${statusClass(session.status)}`}
                        >
                          {session.status || "—"}
                        </span>
                      </td>
                      <td>
                        <Link
                          href="/manager/sessions"
                          className={styles.rowAction}
                        >
                          Manage →
                        </Link>
                      </td>
                    </tr>
                  ))
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </Workspace>
  );
}
