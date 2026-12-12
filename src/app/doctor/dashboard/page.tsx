"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import SearchableSelect from "@/components/common/searchable-select";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type DoctorProfile = {
  firstName: string;
  lastName: string;
  specialisation: string;
};

type DoctorAppointment = {
  appointmentId: string;
  appointmentNumber: number | null;
  patientName: string;
  sessionDate: string;
  startTime: string;
  consultationType: string;
  status: string;
  acceptanceStatus?: string | null;
  paymentStatus?: string | null;
  sessionId?: string;
  estimatedConsultationTime?: string | null;
};

type DoctorSession = {
  sessionId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: string;
  roomNumber: string | null;
  status: string;
  delayMinutes: number;
};

function clinicTodayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatTime(value: string) {
  return (value.includes("T") ? value.split("T")[1] : value).slice(0, 5);
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-LK").format(value);
}

export default function DoctorDashboard() {
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [sessions, setSessions] = useState<DoctorSession[]>([]);
  const [selectedDate, setSelectedDate] = useState(clinicTodayISO);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiRequest<DoctorProfile>("doctor/profile", { signal: controller.signal }),
      apiRequest<DoctorAppointment[]>(
        `doctor/appointments?date=${encodeURIComponent(selectedDate)}`,
        { signal: controller.signal }
      ),
      apiRequest<DoctorSession[]>(
        `doctor/sessions?date=${encodeURIComponent(selectedDate)}`,
        { signal: controller.signal }
      ),
    ])
      .then(([doctor, appointmentRows, sessionRows]) => {
        if (controller.signal.aborted) return;
        setProfile(doctor);
        setAppointments(Array.isArray(appointmentRows) ? appointmentRows : []);
        const nextSessions = Array.isArray(sessionRows) ? sessionRows : [];
        setSessions(nextSessions);
        setSelectedSessionId((current) =>
          nextSessions.some((session) => session.sessionId === current)
            ? current
            : nextSessions[0]?.sessionId ?? ""
        );
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setProfile(null);
        setAppointments([]);
        setSessions([]);
        setError(
          cause instanceof Error
            ? `Could not load your doctor dashboard: ${cause.message}`
            : "Could not load your doctor dashboard."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey, selectedDate]);

  const selectedSession = sessions.find(
    (session) => session.sessionId === selectedSessionId
  );
  const hasSessionReferences = appointments.every(
    (appointment) => Boolean(appointment.sessionId)
  );
  const visibleAppointments =
    selectedSessionId && hasSessionReferences
      ? appointments.filter(
          (appointment) => appointment.sessionId === selectedSessionId
        )
      : appointments;
  const booked = visibleAppointments.filter(
    (appointment) => appointment.status === "BOOKED"
  ).length;
  const waiting = visibleAppointments.filter((appointment) =>
    ["CHECKED_IN", "ARRIVED"].includes(appointment.status)
  ).length;
  const inConsultation = visibleAppointments.filter(
    (appointment) => appointment.status === "IN_CONSULTATION"
  ).length;
  const completed = visibleAppointments.filter(
    (appointment) => appointment.status === "COMPLETED"
  ).length;

  function retry() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  return (
    <Workspace
      role="doctor"
      title="Doctor Dashboard"
      description="Your schedule, queue, and appointments for today."
      showPageHeading={false}
    >
      <div className="doctor-dashboard space-y-5">
        {loading && (
          <p className="card text-slate-500">
            <LoadingIndicator label="Loading your schedule..." />
          </p>
        )}
        {error && (
          <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button mt-3"
              onClick={retry}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            <section className="doctor-console__hero workspace-section">
              <div className="doctor-console__hero-content">
                <div className="doctor-console__hero-copy">
                  <p className="doctor-console__welcome">DOCTOR CONSOLE</p>
                  <span className="doctor-console__live-pill">
                    <span aria-hidden="true" />
                    Live schedule
                  </span>
                  <h2>Today&apos;s sessions</h2>
                  <p>
                    Welcome, Dr. {profile?.firstName} {profile?.lastName}
                    {profile?.specialisation
                      ? ` · ${profile.specialisation}`
                      : ""}
                  </p>
                </div>
                <div className="doctor-console__hero-mark" aria-hidden="true">
                  ✦
                </div>
              </div>
              <div className="doctor-console__selector">
                <label htmlFor="doctor-session-date">Session date</label>
                <input
                  id="doctor-session-date"
                  className="field"
                  type="date"
                  value={selectedDate}
                  onChange={(event) => {
                    setLoading(true);
                    setSelectedSessionId("");
                    setSelectedDate(event.target.value);
                  }}
                />
                <label htmlFor="doctor-session-select">Session</label>
                <SearchableSelect
                  id="doctor-session-select"
                  value={selectedSessionId}
                  onChange={setSelectedSessionId}
                  placeholder="No sessions available"
                  searchPlaceholder="Search sessions…"
                  options={sessions.map((session, index) => ({
                    value: session.sessionId,
                    label: `Session ${index + 1} · ${formatTime(session.startTime)}–${formatTime(session.endTime)} · ${session.consultationType}`,
                  }))}
                />
              </div>
            </section>

            <section className="workspace-section doctor-console__metrics grid grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Booked", value: booked, icon: "◷", tone: "blue" },
                { label: "Completed", value: completed, icon: "✓", tone: "green" },
                { label: "In consultation", value: inConsultation, icon: "✦", tone: "violet" },
                { label: "Waiting", value: waiting, icon: "→", tone: "orange" },
              ].map((metric) => (
                <div
                  className={`workspace-metric doctor-console__metric doctor-console__metric--${metric.tone}`}
                  key={metric.label}
                >
                  <span className="doctor-console__metric-icon" aria-hidden="true">
                    {metric.icon}
                  </span>
                  <div>
                    <p>{metric.label}</p>
                    <strong>{formatCount(metric.value)}</strong>
                  </div>
                </div>
              ))}
            </section>

            <section className="doctor-records" id="patient-list">
              <header className="doctor-records__header">
                <div>
                  <p className="doctor-records__eyebrow">Queue overview</p>
                  <h2>Patients in this session</h2>
                  <p>
                    {selectedSession
                      ? `${selectedSession.sessionDate} · ${formatTime(selectedSession.startTime)}–${formatTime(selectedSession.endTime)} · ${selectedSession.consultationType === "ONLINE" ? "Online" : selectedSession.roomNumber ? `Room ${selectedSession.roomNumber}` : "Physical"}`
                      : `No sessions are scheduled for ${selectedDate}.`}
                  </p>
                </div>
                <div className="doctor-records__header-actions">
                  <span>{formatCount(visibleAppointments.length)} patients</span>
                  <div className="doctor-console__toolbar">
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={retry}
                    >
                      Refresh schedule
                    </button>
                    <Link
                      className="primary-button"
                      href="/doctor/sessions#patient-list"
                    >
                      Manage patient list
                    </Link>
                  </div>
                </div>
              </header>
              <div className="workspace-table-wrap">
                <table className="workspace-table doctor-records__table">
                  <thead>
                    <tr>
                      <th>No.</th>
                      <th>Patient</th>
                      <th>Time</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAppointments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="workspace-empty">
                          No appointments are scheduled for this session.
                        </td>
                      </tr>
                    ) : (
                      visibleAppointments.map((appointment) => (
                        <tr key={appointment.appointmentId}>
                          <td>#{appointment.appointmentNumber ?? "—"}</td>
                          <td className="workspace-table__primary">
                            {appointment.patientName}
                          </td>
                          <td>
                            {appointment.estimatedConsultationTime
                              ? formatTime(appointment.estimatedConsultationTime)
                              : formatTime(appointment.startTime)}
                          </td>
                          <td>{appointment.consultationType}</td>
                          <td>
                            {appointment.acceptanceStatus === "PENDING" &&
                            appointment.status === "BOOKED"
                              ? "Awaiting decision"
                              : appointment.status.replaceAll("_", " ")}
                          </td>
                          <td>
                            {appointment.paymentStatus?.replaceAll("_", " ") ?? "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
}
