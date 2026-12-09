"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import StatCard from "@/components/common/stat-card";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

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

function formatQueue(session: ManagerSession) {
  const nowServing = session.nowServing;
  const next = session.nextNumber;
  if (nowServing != null) return `Now serving #${nowServing}`;
  if (next != null) return `Starts at #${next}`;
  return "—";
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

  const physical = formatCount(report?.physicalAppointments);
  const online = formatCount(report?.onlineAppointments);
  const typeSplit =
    report?.physicalAppointments == null || report?.onlineAppointments == null
      ? "—"
      : `${physical} / ${online}`;

  function retry() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  return (
    <Workspace
      role="manager"
      title="Manager Dashboard"
      description="Hospital channelling operations overview."
    >
      <div className="space-y-6">
        {loading && (
          <p className="card text-slate-500">
            <LoadingIndicator label="Loading dashboard figures..." />
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button mt-3 px-3 py-1.5 text-sm"
              onClick={retry}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Sessions this week"
                value={formatCount(report?.sessionsThisWeek)}
              />
              <StatCard
                title="Doctors scheduled today"
                value={formatCount(report?.doctorsToday)}
              />
              <StatCard
                title="Completed today"
                value={formatCount(report?.completedAppointments)}
              />
              <StatCard
                title="Cancelled today"
                value={formatCount(report?.cancelledAppointments)}
              />
              <StatCard
                title="Appointments"
                value={formatCount(report?.totalAppointments)}
              />
              <StatCard title="Physical / online" value={typeSplit} />
              <StatCard
                title="Revenue"
                value={formatMoney(report?.revenueLkr)}
              />
            </section>

            <section className="card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">
                    Today&apos;s active doctor sessions &amp; live queues
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Live queue status and current serving numbers
                  </p>
                </div>
                <Link
                  href="/manager/sessions"
                  className="text-sm font-semibold text-blue-700 hover:underline"
                >
                  Schedule or manage sessions →
                </Link>
              </div>

              <DataStatus
                count={sessions.length}
                noun={sessions.length === 1 ? "session" : "sessions"}
                className="mt-4 text-sm text-slate-500"
                emptyMessage="No sessions scheduled for today."
              />

              {sessions.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="mt-2 w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase text-slate-500">
                        <th className="py-2 pr-3">Doctor</th>
                        <th className="py-2 pr-3">Date &amp; Time</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Room</th>
                        <th className="py-2 pr-3">Current Queue #</th>
                        <th className="py-2 pr-3 text-right">Spots</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((session) => (
                        <tr
                          key={session.sessionId || session.id}
                          className="border-b last:border-0"
                        >
                          <td className="py-3 pr-3 font-semibold">
                            {session.doctorName
                              ? `Dr. ${session.doctorName}`
                              : "Doctor"}
                            <span className="block text-xs font-normal text-slate-500">
                              {session.specialisation || "General"}
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            {session.sessionDate || "—"}
                            <span className="block text-xs text-slate-500">
                              {formatTime(session.startTime)} –{" "}
                              {formatTime(session.endTime)}
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            {session.consultationType || "—"}
                          </td>
                          <td className="py-3 pr-3">
                            {session.roomNumber ||
                              (session.consultationType === "ONLINE"
                                ? "Online Room"
                                : "—")}
                          </td>
                          <td className="py-3 pr-3">{formatQueue(session)}</td>
                          <td className="py-3 pr-3 text-right">
                            {session.remainingAppointments ?? "—"} /{" "}
                            {session.maxAppointments ?? "—"}
                          </td>
                          <td className="py-3">{session.status || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
}
