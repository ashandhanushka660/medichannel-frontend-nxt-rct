"use client";

import { useEffect, useState, type FormEvent } from "react";
import StatCard from "@/components/common/stat-card";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";
import styles from "./reports.module.css";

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
      <div className={styles.page}>
        <form onSubmit={applyRange} className={styles.rangeForm}>
          <div className={styles.rangeIntro}>
            <span className={styles.eyebrow}>Reporting period</span>
            <strong>Choose a date range</strong>
            <span>Review hospital performance for the selected dates.</span>
          </div>
          <label className={styles.dateField}>
            <span>From</span>
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              required
              className={styles.dateInput}
            />
          </label>
          <label className={styles.dateField}>
            <span>To</span>
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              required
              className={styles.dateInput}
            />
          </label>
          <button type="submit" className={`primary-button ${styles.applyButton}`} disabled={loading}>
            {loading ? "Loading…" : "Apply date range"}
          </button>
        </form>

        {loading && (
          <div className={styles.state}>
            <LoadingIndicator label="Loading hospital reports..." />
          </div>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}

        {!loading && !error && report && (
          <>
            <section className={styles.metrics} aria-label="Report summary">
              <StatCard title="Appointments" value={formatNumber(report.totalAppointments)} className={styles.metricCard} />
              <StatCard
                title="Physical / online"
                value={`${formatNumber(report.physicalAppointments)} / ${formatNumber(report.onlineAppointments)}`}
                className={styles.metricCard}
              />
              <StatCard title="No-show rate" value={formatPercent(report.noShowRate)} className={styles.metricCard} />
              <StatCard title="Revenue" value={formatMoney(report.revenueLkr)} className={`${styles.metricCard} ${styles.metricHighlight}`} />
              <StatCard title="Completed" value={formatNumber(report.completedAppointments)} className={styles.metricCard} />
              <StatCard title="Cancelled" value={formatNumber(report.cancelledAppointments)} className={styles.metricCard} />
              <StatCard title="Unpaid amount" value={formatMoney(report.unpaidAmountLkr)} className={styles.metricCard} />
              <StatCard title="Session occupancy" value={formatPercent(report.occupancyRate)} className={styles.metricCard} />
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <span className={styles.eyebrow}>Daily activity</span>
                  <h2>Appointments per day</h2>
                  <p>
                {report.from} – {report.to}
                  </p>
                </div>
                <span className={styles.panelBadge}>
                  {report.appointmentsPerDay.length} days
                </span>
              </div>
              <DataStatus
                count={report.appointmentsPerDay.length}
                noun="days"
                className={styles.dataStatus}
                emptyMessage="No appointment activity in this date range."
              />
              {report.appointmentsPerDay.length > 0 && (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th className="py-2 pr-4">Date</th>
                        <th className="py-2 text-right">Appointments</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.appointmentsPerDay.map((day) => (
                        <tr key={day.date}>
                          <td>{day.date}</td>
                          <td className={styles.numeric}>{formatNumber(day.appointments)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className={styles.detailGrid}>
              <div className={styles.panel}>
                <div className={styles.panelHeading}>
                  <div><span className={styles.eyebrow}>Doctor performance</span><h2>Top doctors by appointments</h2></div>
                  <span className={styles.panelBadge}>{report.topDoctors.length} doctors</span>
                </div>
                <DataStatus
                  count={report.topDoctors.length}
                  noun="doctors"
                  className={styles.dataStatus}
                  emptyMessage="No doctor performance data is available for this period."
                />
                {report.topDoctors.length > 0 && (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th className="py-2 pr-3">Doctor</th>
                          <th className="py-2 pr-3 text-right">Appointments</th>
                          <th className="py-2 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.topDoctors.map((doctor) => (
                          <tr key={doctor.doctorId}>
                            <td>Dr. {doctor.doctorName}</td>
                            <td className={styles.numeric}>{formatNumber(doctor.appointments)}</td>
                            <td className={styles.numeric}>{formatMoney(doctor.revenueLkr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className={styles.panel}>
                <div className={styles.panelHeading}>
                  <div><span className={styles.eyebrow}>Patient feedback</span><h2>Doctor ratings</h2></div>
                  <p className={styles.weightedRating}>
                    Weighted average: {averageRating == null ? "—" : `${averageRating.toFixed(2)} / 5`}
                  </p>
                </div>
                <DataStatus
                  count={report.doctorRatings.length}
                  noun="doctors"
                  className={styles.dataStatus}
                  emptyMessage="No doctor ratings are available for this period."
                />
                {report.doctorRatings.length > 0 && (
                    <ul className={styles.ratingList}>
                      {report.doctorRatings.map((doctor) => (
                        <li
                          key={doctor.doctorId}
                        >
                          <span>Dr. {doctor.doctorName}</span>
                          <span className={styles.ratingValue}>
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
