"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import StatCard from "@/components/common/stat-card";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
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
  return value.slice(0, 5);
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-LK").format(value);
}

export default function DoctorDashboard() {
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [sessions, setSessions] = useState<DoctorSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const date = clinicTodayISO();

    Promise.all([
      apiRequest<DoctorProfile>("doctor/profile", { signal: controller.signal }),
      apiRequest<DoctorAppointment[]>(`doctor/appointments?date=${date}`, {
        signal: controller.signal,
      }),
      apiRequest<DoctorSession[]>(`doctor/sessions?date=${date}`, {
        signal: controller.signal,
      }),
    ])
      .then(([doctor, appointmentRows, sessionRows]) => {
        if (controller.signal.aborted) return;
        setProfile(doctor);
        setAppointments(Array.isArray(appointmentRows) ? appointmentRows : []);
        setSessions(Array.isArray(sessionRows) ? sessionRows : []);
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
  }, [reloadKey]);

  const waiting = appointments.filter((appointment) =>
    ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status)
  ).length;
  const completed = appointments.filter(
    (appointment) => appointment.status === "COMPLETED"
  ).length;
  const activeSessions = sessions.filter((session) =>
    ["OPEN", "IN_PROGRESS"].includes(session.status)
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
    >
      <div className="space-y-6">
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
            <section className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  Dr. {profile?.firstName} {profile?.lastName}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {profile?.specialisation || "Doctor"} · {clinicTodayISO()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/doctor/sessions" className="primary-button">
                  Manage sessions
                </Link>
                <Link href="/doctor/consultation" className="secondary-button">
                  Open consultations
                </Link>
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Today's sessions" value={formatCount(sessions.length)} />
              <StatCard title="Active sessions" value={formatCount(activeSessions)} />
              <StatCard title="Patients waiting" value={formatCount(waiting)} />
              <StatCard title="Completed today" value={formatCount(completed)} />
            </section>

            <section className="card">
              <h2 className="text-lg font-bold">Today&apos;s schedule</h2>
              <DataStatus
                count={sessions.length}
                noun="sessions"
                className="mt-3 text-sm text-slate-500"
                emptyMessage="You have no sessions scheduled for today."
              />
              {sessions.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase text-slate-500">
                        <th className="py-2 pr-3">Time</th>
                        <th className="py-2 pr-3">Type / room</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Delay</th>
                        <th className="py-2">Queue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((session) => (
                        <tr className="border-b last:border-0" key={session.sessionId}>
                          <td className="py-3 pr-3">
                            {formatTime(session.startTime)}–{formatTime(session.endTime)}
                          </td>
                          <td className="py-3 pr-3">
                            {session.consultationType}
                            <span className="block text-xs text-slate-500">
                              {session.roomNumber || (session.consultationType === "ONLINE" ? "Online" : "Room not assigned")}
                            </span>
                          </td>
                          <td className="py-3 pr-3">{session.status.replaceAll("_", " ")}</td>
                          <td className="py-3 pr-3">
                            {session.delayMinutes > 0 ? `${session.delayMinutes} min` : "—"}
                          </td>
                          <td className="py-3">
                            <Link
                              className="font-semibold text-blue-700 hover:underline"
                              href="/doctor/sessions"
                            >
                              View session queues →
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card">
              <h2 className="text-lg font-bold">Today&apos;s appointments</h2>
              <DataStatus
                count={appointments.length}
                noun="appointments"
                className="mt-3 text-sm text-slate-500"
                emptyMessage="No appointments are scheduled for today."
              />
              {appointments.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase text-slate-500">
                        <th className="py-2 pr-3">Appointment</th>
                        <th className="py-2 pr-3">Patient</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {appointments.map((appointment) => (
                        <tr className="border-b last:border-0" key={appointment.appointmentId}>
                          <td className="py-3 pr-3">
                            #{appointment.appointmentNumber ?? "—"} · {formatTime(appointment.startTime)}
                          </td>
                          <td className="py-3 pr-3">{appointment.patientName}</td>
                          <td className="py-3 pr-3">{appointment.consultationType}</td>
                          <td className="py-3">{appointment.status.replaceAll("_", " ")}</td>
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
