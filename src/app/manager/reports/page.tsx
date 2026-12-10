"use client";

import { useEffect, useState, type FormEvent } from "react";
import StatCard from "@/components/common/stat-card";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type ReportOverview = {
  from: string;
  to: string;
  sessionsWeekFrom: string;
  sessionsWeekTo: string;
  sessionsThisWeek: number;
  appointmentsPerDay: { date: string; appointments: number }[];
  physicalAppointments: number;
  onlineAppointments: number;
  totalAppointments: number;
  noShows: number;
  cancelledAppointments: number;
  noShowRate: number;
  revenueLkr: number | string;
  completedPayments: number;
  topDoctors: {
    doctorId: string;
    doctorName: string;
    appointments: number;
    revenueLkr: number | string;
  }[];
  doctorRatings: {
    doctorId: string;
    doctorName: string;
    averageRating: number;
    reviewCount: number;
  }[];
  completedAppointments: number;
  bookedAppointments: number;
  checkedInAppointments: number;
  arrivedAppointments: number;
  inConsultationAppointments: number;
  unpaidAppointments: number;
  unpaidAmountLkr: number | string;
  occupancyRate: number;
};

function clinicTodayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function daysBefore(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function formatNumber(value: unknown) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat("en-LK").format(number)
    : "—";
}

function formatMoney(value: unknown) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat("en-LK", {
        style: "currency",
        currency: "LKR",
        minimumFractionDigits: 2,
      }).format(number)
    : "—";
}

function formatPercent(value: unknown) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)}%` : "—";
}

export default function ManagerReports() {
  const today = clinicTodayISO();
  const [from, setFrom] = useState(() => daysBefore(today, 29));
  const [to, setTo] = useState(today);
  const [appliedRange, setAppliedRange] = useState({ from, to });
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<ReportOverview>(
      `reports/overview?from=${appliedRange.from}&to=${appliedRange.to}`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (!controller.signal.aborted) setReport(response);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setReport(null);
        setError(
          cause instanceof Error
            ? `Could not load reports: ${cause.message}`
            : "Could not load reports."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [appliedRange]);

  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from > to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setError("");
    setLoading(true);
    setAppliedRange({ from, to });
  }

  const averageRatingCount =
    report?.doctorRatings.reduce((sum, doctor) => sum + doctor.reviewCount, 0) ??
    0;
  const weightedRating = report
    ? report.doctorRatings.reduce(
          (sum, doctor) => sum + doctor.averageRating * doctor.reviewCount,
          0
        )
    : null;
  const averageRating =
    weightedRating != null && averageRatingCount > 0
      ? weightedRating / averageRatingCount
      : null;

  return (
    <Workspace
      role="manager"
      title="Reports"
      description="Review appointment, revenue, capacity, and doctor performance for a selected period."
    >
      <div className="space-y-6">
        <form onSubmit={applyRange} className="card flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
            From
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
            To
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <button type="submit" className="primary-button" disabled={loading}>
            {loading ? "Loading…" : "Apply date range"}
          </button>
        </form>

        {loading && (
          <p className="card text-slate-500">
            <LoadingIndicator label="Loading hospital reports..." />
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}

        {!loading && !error && report && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Appointments" value={formatNumber(report.totalAppointments)} />
              <StatCard
                title="Physical / online"
                value={`${formatNumber(report.physicalAppointments)} / ${formatNumber(report.onlineAppointments)}`}
              />
              <StatCard title="No-show rate" value={formatPercent(report.noShowRate)} />
              <StatCard title="Revenue" value={formatMoney(report.revenueLkr)} />
              <StatCard title="Completed" value={formatNumber(report.completedAppointments)} />
              <StatCard title="Cancelled" value={formatNumber(report.cancelledAppointments)} />
              <StatCard title="Unpaid amount" value={formatMoney(report.unpaidAmountLkr)} />
              <StatCard title="Session occupancy" value={formatPercent(report.occupancyRate)} />
            </section>

            <section className="card">
              <h2 className="text-lg font-bold">Appointments per day</h2>
              <p className="mt-1 text-xs text-slate-500">
                {report.from} – {report.to}
              </p>
              <DataStatus
                count={report.appointmentsPerDay.length}
                noun="days"
                className="mt-4 text-sm text-slate-500"
                emptyMessage="No appointment activity in this date range."
              />
              {report.appointmentsPerDay.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase text-slate-500">
                        <th className="py-2 pr-4">Date</th>
                        <th className="py-2 text-right">Appointments</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.appointmentsPerDay.map((day) => (
                        <tr className="border-b last:border-0" key={day.date}>
                          <td className="py-3 pr-4">{day.date}</td>
                          <td className="py-3 text-right">{formatNumber(day.appointments)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="grid gap-6 xl:grid-cols-2">
              <div className="card">
                <h2 className="text-lg font-bold">Top doctors by appointments</h2>
                <DataStatus
                  count={report.topDoctors.length}
                  noun="doctors"
                  className="mt-4 text-sm text-slate-500"
                  emptyMessage="No doctor performance data is available for this period."
                />
                {report.topDoctors.length > 0 && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs uppercase text-slate-500">
                          <th className="py-2 pr-3">Doctor</th>
                          <th className="py-2 pr-3 text-right">Appointments</th>
                          <th className="py-2 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.topDoctors.map((doctor) => (
                          <tr className="border-b last:border-0" key={doctor.doctorId}>
                            <td className="py-3 pr-3">Dr. {doctor.doctorName}</td>
                            <td className="py-3 pr-3 text-right">{formatNumber(doctor.appointments)}</td>
                            <td className="py-3 text-right">{formatMoney(doctor.revenueLkr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold">Doctor ratings</h2>
                  <p className="text-sm text-slate-500">
                    Weighted average: {averageRating == null ? "—" : `${averageRating.toFixed(2)} / 5`}
                  </p>
                </div>
                <DataStatus
                  count={report.doctorRatings.length}
                  noun="doctors"
                  className="mt-4 text-sm text-slate-500"
                  emptyMessage="No doctor ratings are available for this period."
                />
                {report.doctorRatings.length > 0 && (
                  <ul className="mt-3 divide-y">
                    {report.doctorRatings.map((doctor) => (
                      <li
                        key={doctor.doctorId}
                        className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                      >
                        <span>Dr. {doctor.doctorName}</span>
                        <span className="text-slate-600">
                          {doctor.averageRating.toFixed(2)} / 5 · {formatNumber(doctor.reviewCount)} reviews
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
}
