"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type AdminAppointment = {
  appointmentId: string;
  appointmentNumber: number | null;
  patientName: string;
  doctorName: string;
  sessionDate: string;
  startTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  feeLkr: number | string;
};

type ReceptionSession = {
  sessionId: string;
  doctorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  remainingAppointments: number;
  maxAppointments: number;
  status: string;
  feeLkr: number | string;
};

type WalkInResponse = {
  appointmentNumber?: number;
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

export default function ReceptionPage() {
  const [date, setDate] = useState(clinicTodayISO);
  const [appointments, setAppointments] = useState<AdminAppointment[]>([]);
  const [sessions, setSessions] = useState<ReceptionSession[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [actionId, setActionId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [paymentMethods, setPaymentMethods] = useState<Record<string, "CASH" | "CARD">>({});
  const [sessionId, setSessionId] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiRequest<AdminAppointment[]>(`admin/appointments?date=${date}`, {
        signal: controller.signal,
      }),
      apiRequest<{ content?: ReceptionSession[] }>(
        `sessions/manage?from=${date}&to=${date}&page=0&size=100`,
        { signal: controller.signal }
      ),
    ])
      .then(([appointmentsResponse, sessionsResponse]) => {
        if (controller.signal.aborted) return;
        setAppointments(Array.isArray(appointmentsResponse) ? appointmentsResponse : []);
        setSessions(
          Array.isArray(sessionsResponse?.content) ? sessionsResponse.content : []
        );
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setAppointments([]);
        setSessions([]);
        setError(
          cause instanceof Error
            ? `Could not load reception data: ${cause.message}`
            : "Could not load reception data."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [date, reloadKey]);

  const visibleAppointments = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return appointments;
    return appointments.filter((appointment) =>
      [
        appointment.patientName,
        appointment.doctorName,
        appointment.appointmentNumber,
        appointment.status,
        appointment.paymentStatus,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [appointments, search]);

  const walkInSessions = sessions.filter(
    (session) =>
      session.status === "OPEN" &&
      session.remainingAppointments > 0
  );

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  function changeDate(value: string) {
    setDate(value || clinicTodayISO());
    setSessionId("");
    setLoading(true);
    setError("");
  }

  async function recordPayment(appointment: AdminAppointment) {
    setActionId(appointment.appointmentId);
    setError("");
    setSuccess("");
    try {
      const method = paymentMethods[appointment.appointmentId] ?? "CASH";
      await apiRequest(
        `appointments/${appointment.appointmentId}/payments`,
        {
          method: "POST",
          body: JSON.stringify({ method }),
        }
      );
      setSuccess(`Payment recorded for ${appointment.patientName}.`);
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to record payment.");
    } finally {
      setActionId("");
    }
  }

  async function markArrived(appointment: AdminAppointment) {
    setActionId(appointment.appointmentId);
    setError("");
    setSuccess("");
    try {
      await apiRequest(
        `admin/appointments/${appointment.appointmentId}/arrive`,
        { method: "PATCH" }
      );
      setSuccess(`${appointment.patientName} has been marked as arrived.`);
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to mark the patient as arrived.");
    } finally {
      setActionId("");
    }
  }

  async function bookWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setActionId("walk-in");
    try {
      const booking = await apiRequest<WalkInResponse>(
        "admin/appointments/walk-in",
        {
          method: "POST",
          body: JSON.stringify({
            sessionId,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: phone.trim(),
            reason: reason.trim(),
          }),
        }
      );
      setSuccess(
        booking.appointmentNumber == null
          ? "Walk-in appointment registered."
          : `Walk-in appointment registered as #${booking.appointmentNumber}.`
      );
      setFirstName("");
      setLastName("");
      setPhone("");
      setReason("");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to register the walk-in appointment.");
    } finally {
      setActionId("");
    }
  }

  return (
    <Workspace
      role="manager"
      title="Reception"
      description="Search today's appointments, manage check-ins and payments, and register walk-in patients."
    >
      <div className="space-y-6">
        <div className="card flex flex-wrap items-end justify-between gap-3">
          <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
            Appointment date
            <input
              type="date"
              value={date}
              onChange={(event) => changeDate(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <button type="button" className="secondary-button" onClick={reload}>
            Refresh reception data
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
            {success}
          </p>
        )}
        {loading && (
          <p className="card text-slate-500">
            <LoadingIndicator label="Loading reception appointments..." />
          </p>
        )}

        {!loading && !error && (
          <section className="card">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Appointments</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Record payment before marking an appointment as arrived.
                </p>
              </div>
              <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
                Search
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Patient, doctor, number or status"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case text-slate-700"
                />
              </label>
            </div>
            <DataStatus
              count={visibleAppointments.length}
              noun="appointments"
              className="mt-4 text-sm text-slate-500"
              emptyMessage="No appointments match this date and search."
            />
            {visibleAppointments.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-slate-500">
                      <th className="py-2 pr-3">Patient</th>
                      <th className="py-2 pr-3">Doctor / time</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Payment</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAppointments.map((appointment) => {
                      const busy = actionId === appointment.appointmentId;
                      return (
                        <tr className="border-b align-top last:border-0" key={appointment.appointmentId}>
                          <td className="py-3 pr-3 font-semibold">
                            {appointment.patientName || "Patient"}
                            <span className="block text-xs font-normal text-slate-500">
                              Appointment #{appointment.appointmentNumber ?? "—"}
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            Dr. {appointment.doctorName}
                            <span className="block text-xs text-slate-500">
                              {formatTime(appointment.startTime)}
                            </span>
                          </td>
                          <td className="py-3 pr-3">{appointment.consultationType}</td>
                          <td className="py-3 pr-3">{appointment.status.replaceAll("_", " ")}</td>
                          <td className="py-3 pr-3">
                            <span className="block">{appointment.paymentStatus}</span>
                            <span className="text-xs text-slate-500">
                              {appointment.paymentMethod ?? "—"}
                            </span>
                          </td>
                          <td className="py-3">
                            <div className="flex min-w-48 flex-col items-start gap-2">
                              {appointment.status === "BOOKED" &&
                                appointment.paymentStatus === "PENDING" && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      aria-label={`Payment method for ${appointment.patientName}`}
                                      value={paymentMethods[appointment.appointmentId] ?? "CASH"}
                                      onChange={(event) =>
                                        setPaymentMethods((current) => ({
                                          ...current,
                                          [appointment.appointmentId]: event.target.value as "CASH" | "CARD",
                                        }))
                                      }
                                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                    >
                                      <option value="CASH">Cash</option>
                                      <option value="CARD">Card</option>
                                    </select>
                                    <button
                                      type="button"
                                      className="secondary-button px-2 py-1 text-xs"
                                      disabled={busy}
                                      onClick={() => void recordPayment(appointment)}
                                    >
                                      {busy ? "Saving…" : "Record payment"}
                                    </button>
                                  </div>
                                )}
                              {appointment.consultationType === "PHYSICAL" &&
                                appointment.status === "BOOKED" &&
                                appointment.paymentStatus === "PAID" && (
                                  <button
                                    type="button"
                                    className="primary-button px-2 py-1 text-xs"
                                    disabled={busy}
                                    onClick={() => void markArrived(appointment)}
                                  >
                                    {busy ? "Saving…" : "Mark arrived"}
                                  </button>
                                )}
                              {appointment.status !== "BOOKED" && (
                                <span className="text-xs text-slate-500">No reception action available</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <section className="card">
          <h2 className="text-lg font-bold">Register a walk-in patient</h2>
          <p className="mt-1 text-sm text-slate-500">
            Choose an open session with remaining capacity. The backend validates the phone number and booking rules.
          </p>
          <form onSubmit={bookWalkIn} className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium">
              Open session
              <select
                required
                value={sessionId}
                onChange={(event) => setSessionId(event.target.value)}
                className="field mt-1"
              >
                <option value="">Select a session</option>
                {walkInSessions.map((session) => (
                  <option key={session.sessionId} value={session.sessionId}>
                    Dr. {session.doctorName} · {formatTime(session.startTime)}–{formatTime(session.endTime)} · {session.consultationType} · {session.remainingAppointments} spots
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Patient mobile
              <input
                required
                type="tel"
                inputMode="tel"
                maxLength={10}
                pattern="07[0-9]{8}"
                title="Use the local 07XXXXXXXX format."
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="field mt-1"
                placeholder="07XXXXXXXX"
              />
            </label>
            <label className="text-sm font-medium">
              First name
              <input required maxLength={100} value={firstName} onChange={(event) => setFirstName(event.target.value)} className="field mt-1" />
            </label>
            <label className="text-sm font-medium">
              Last name
              <input required maxLength={100} value={lastName} onChange={(event) => setLastName(event.target.value)} className="field mt-1" />
            </label>
            <label className="text-sm font-medium md:col-span-2">
              Consultation reason
              <textarea required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} className="field mt-1 min-h-20" />
            </label>
            <button
              type="submit"
              className="primary-button w-fit"
              disabled={actionId === "walk-in" || walkInSessions.length === 0}
            >
              {actionId === "walk-in" ? "Registering…" : "Register walk-in"}
            </button>
            {!loading && walkInSessions.length === 0 && (
              <p className="self-center text-sm text-amber-700">
                No open sessions with available capacity for this date.
              </p>
            )}
          </form>
        </section>
      </div>
    </Workspace>
  );
}
