"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { dateKeyInColombo } from "@/lib/dates";

type DailyCount = { date: string; appointments: number };
type DoctorPerformance = {
  doctorId: string;
  doctorName: string;
  appointments: number;
  revenueLkr: number;
};
type DoctorRating = {
  doctorId: string;
  doctorName: string;
  averageRating: number;
  reviewCount: number;
};
type Report = {
  from: string | null;
  to: string | null;
  appointmentsPerDay: DailyCount[];
  physicalAppointments: number | null;
  onlineAppointments: number | null;
  totalAppointments: number | null;
  noShows: number | null;
  cancelledAppointments: number | null;
  noShowRate: number | null;
  revenueLkr: number | null;
  completedPayments: number | null;
  topDoctors: DoctorPerformance[];
  doctorRatings: DoctorRating[];
  completedAppointments: number | null;
  bookedAppointments: number | null;
  checkedInAppointments: number | null;
  arrivedAppointments: number | null;
  inConsultationAppointments: number | null;
  unpaidAppointments: number | null;
  unpaidAmountLkr: number | null;
  doctorsToday: number | null;
  roomsToday: number | null;
  sessionsToday: number | null;
  activeSessionsToday: number | null;
  completedSessionsToday: number | null;
  cancelledSessionsToday: number | null;
  totalCapacity: number | null;
  bookedCapacity: number | null;
  occupancyRate: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function metric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function requiredMetric(record: Record<string, unknown>, key: string) {
  const value = metric(record[key]);
  if (value === null) {
    throw new Error(`The backend returned an invalid ${key} report value.`);
  }
  return value;
}

function parseReport(value: unknown): Report {
  if (!isRecord(value)) {
    throw new Error("The backend returned invalid report data.");
  }
  const parseRows = <T,>(
    key: string,
    parse: (row: Record<string, unknown>) => T
  ): T[] => {
    const rows = value[key];
    if (!Array.isArray(rows) || !rows.every(isRecord)) {
      throw new Error(`The backend returned invalid ${key} report data.`);
    }
    return rows.map(parse);
  };
  const parseDate = (row: Record<string, unknown>) => {
    if (typeof row.date !== "string") {
      throw new Error("The backend returned an invalid report date.");
    }
    return {
      date: row.date,
      appointments: requiredMetric(row, "appointments"),
    };
  };
  const parseDoctorPerformance = (row: Record<string, unknown>) => {
    if (
      typeof row.doctorId !== "string" ||
      typeof row.doctorName !== "string"
    ) {
      throw new Error("The backend returned an invalid doctor performance row.");
    }
    return {
      doctorId: row.doctorId,
      doctorName: row.doctorName,
      appointments: requiredMetric(row, "appointments"),
      revenueLkr: requiredMetric(row, "revenueLkr"),
    };
  };
  const parseDoctorRating = (row: Record<string, unknown>) => {
    if (
      typeof row.doctorId !== "string" ||
      typeof row.doctorName !== "string"
    ) {
      throw new Error("The backend returned an invalid doctor rating row.");
    }
    const averageRating = metric(row.averageRating);
    if (averageRating === null || averageRating > 5) {
      throw new Error("The backend returned an invalid doctor rating.");
    }
    return {
      doctorId: row.doctorId,
      doctorName: row.doctorName,
      averageRating,
      reviewCount: requiredMetric(row, "reviewCount"),
    };
  };
  const optionalMetric = (key: string) => metric(value[key]);

  return {
    from: typeof value.from === "string" ? value.from : null,
    to: typeof value.to === "string" ? value.to : null,
    appointmentsPerDay: parseRows("appointmentsPerDay", parseDate),
    physicalAppointments: optionalMetric("physicalAppointments"),
    onlineAppointments: optionalMetric("onlineAppointments"),
    totalAppointments: optionalMetric("totalAppointments"),
    noShows: optionalMetric("noShows"),
    cancelledAppointments: optionalMetric("cancelledAppointments"),
    noShowRate: optionalMetric("noShowRate"),
    revenueLkr: optionalMetric("revenueLkr"),
    completedPayments: optionalMetric("completedPayments"),
    topDoctors: parseRows("topDoctors", parseDoctorPerformance),
    doctorRatings: parseRows("doctorRatings", parseDoctorRating),
    completedAppointments: optionalMetric("completedAppointments"),
    bookedAppointments: optionalMetric("bookedAppointments"),
    checkedInAppointments: optionalMetric("checkedInAppointments"),
    arrivedAppointments: optionalMetric("arrivedAppointments"),
    inConsultationAppointments: optionalMetric("inConsultationAppointments"),
    unpaidAppointments: optionalMetric("unpaidAppointments"),
    unpaidAmountLkr: optionalMetric("unpaidAmountLkr"),
    doctorsToday: optionalMetric("doctorsToday"),
    roomsToday: optionalMetric("roomsToday"),
    sessionsToday: optionalMetric("sessionsToday"),
    activeSessionsToday: optionalMetric("activeSessionsToday"),
    completedSessionsToday: optionalMetric("completedSessionsToday"),
    cancelledSessionsToday: optionalMetric("cancelledSessionsToday"),
    totalCapacity: optionalMetric("totalCapacity"),
    bookedCapacity: optionalMetric("bookedCapacity"),
    occupancyRate: optionalMetric("occupancyRate"),
  };
}

function formatCount(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("en-LK").format(value);
}

function formatMoney(value: number | null) {
  return value === null
    ? "—"
    : new Intl.NumberFormat("en-LK", {
        style: "currency",
        currency: "LKR",
        maximumFractionDigits: 2,
      }).format(value);
}

function formatPercent(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)}%`;
}

function ReportMetric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <article className="card">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <strong className="mt-3 block text-2xl font-bold text-slate-950">
        {value}
      </strong>
    </article>
  );
}

export default function ManagerReports() {
  const [initialDate] = useState(() => dateKeyInColombo());
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchReport = useCallback(async (start: string, end: string) => {
      const query = new URLSearchParams({ from: start, to: end });
      return parseReport(await apiRequest<unknown>(`reports/overview?${query}`));
  }, []);

  useEffect(() => {
    let active = true;
    fetchReport(initialDate, initialDate)
      .then((nextReport) => {
        if (active) {
          setReport(nextReport);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Unable to load hospital reports."
          );
          setReport(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchReport, initialDate]);

  const runReport = useCallback(async (start: string, end: string) => {
    setLoading(true);
    setError("");
    try {
      setReport(await fetchReport(start, end));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load hospital reports."
      );
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [fetchReport]);

  function submitRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!from || !to) {
      setError("Choose both a start and end date.");
      return;
    }
    if (from > to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    void runReport(from, to);
  }

  const metrics = report
    ? [
        ["Appointments", formatCount(report.totalAppointments)],
        ["Physical", formatCount(report.physicalAppointments)],
        ["Online", formatCount(report.onlineAppointments)],
        ["No-show rate", formatPercent(report.noShowRate)],
        ["Cancelled", formatCount(report.cancelledAppointments)],
        ["Completed", formatCount(report.completedAppointments)],
        ["Paid revenue", formatMoney(report.revenueLkr)],
        ["Completed payments", formatCount(report.completedPayments)],
        ["Occupancy", formatPercent(report.occupancyRate)],
        ["Unpaid balance", formatMoney(report.unpaidAmountLkr)],
        ["Unpaid appointments", formatCount(report.unpaidAppointments)],
        ["Booked capacity", report.bookedCapacity === null || report.totalCapacity === null
          ? "—"
          : `${formatCount(report.bookedCapacity)} / ${formatCount(report.totalCapacity)}`],
      ]
    : [];

  return (
    <div className="space-y-6">
      <form className="card flex flex-wrap items-end gap-4" onSubmit={submitRange}>
        <label className="min-w-40 flex-1 text-sm font-medium text-slate-700">
          From
          <input
            className="field"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            required
          />
        </label>
        <label className="min-w-40 flex-1 text-sm font-medium text-slate-700">
          To
          <input
            className="field"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            required
          />
        </label>
        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? "Loading report…" : "Run report"}
        </button>
      </form>

      {error && (
        <div className="card flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="text-sm text-red-800">{error}</p>
          <button
            className="secondary-button"
            type="button"
            disabled={loading || !from || !to}
            onClick={() => void runReport(from, to)}
          >
            Try again
          </button>
        </div>
      )}
      {loading && !report && <p className="card" role="status">Loading report data…</p>}
      {!loading && !report && !error && (
        <p className="card text-sm text-slate-500">No report data is available for this range.</p>
      )}

      {report && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Report totals">
            {metrics.map(([label, value]) => (
              <ReportMetric key={label} label={label} value={value} />
            ))}
          </section>

          <section className="grid gap-6 xl:grid-cols-2">
            <article className="card">
              <h2 className="text-lg font-bold text-slate-900">Appointments per day</h2>
              <p className="mt-1 text-sm text-slate-500">
                Counts are aggregated by the backend for {report.from ?? from} to {report.to ?? to}.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="workspace-table">
                  <thead><tr><th>Date</th><th>Appointments</th></tr></thead>
                  <tbody>
                    {report.appointmentsPerDay.map((row) => (
                      <tr key={row.date}>
                        <td>{row.date}</td>
                        <td>{formatCount(row.appointments)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.appointmentsPerDay.length === 0 && (
                  <p className="workspace-empty">No appointments were recorded in this date range.</p>
                )}
              </div>
            </article>

            <article className="card">
              <h2 className="text-lg font-bold text-slate-900">Top doctors</h2>
              <p className="mt-1 text-sm text-slate-500">Appointments and completed-payment revenue.</p>
              <div className="mt-4 overflow-x-auto">
                <table className="workspace-table">
                  <thead><tr><th>Doctor</th><th>Appointments</th><th>Revenue</th></tr></thead>
                  <tbody>
                    {report.topDoctors.map((doctor) => (
                      <tr key={doctor.doctorId}>
                        <td>{doctor.doctorName}</td>
                        <td>{formatCount(doctor.appointments)}</td>
                        <td>{formatMoney(doctor.revenueLkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.topDoctors.length === 0 && (
                  <p className="workspace-empty">No doctor performance data is available.</p>
                )}
              </div>
            </article>
          </section>

          <article className="card">
            <h2 className="text-lg font-bold text-slate-900">Doctor ratings</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="workspace-table">
                <thead><tr><th>Doctor</th><th>Average rating</th><th>Reviews</th></tr></thead>
                <tbody>
                  {report.doctorRatings.map((doctor) => (
                    <tr key={doctor.doctorId}>
                      <td>{doctor.doctorName}</td>
                      <td>{doctor.averageRating.toFixed(2)} / 5</td>
                      <td>{formatCount(doctor.reviewCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.doctorRatings.length === 0 && (
                <p className="workspace-empty">No approved doctor ratings are available.</p>
              )}
            </div>
          </article>
        </>
      )}
    </div>
  );
}
