"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import { dateKeyInColombo } from "@/lib/dates";

type ReceptionAppointment = {
  appointmentId: string;
  bookingReference: string;
  appointmentNumber: number | null;
  sessionId: string;
  doctorName: string;
  patientName: string;
  sessionDate: string;
  startTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  feeLkr: number;
};
type WalkInSession = {
  sessionId: string;
  doctorName: string;
  specialisation: string;
  sessionDate: string;
  startTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  status: string;
  remainingAppointments: number;
  doctorAvailable: boolean;
  delayMinutes: number;
};
type RefundRequest = {
  refundId: string;
  appointmentId: string;
  bookingReference: string;
  appointmentNumber: number | null;
  patientName: string;
  doctorName: string;
  sessionDate: string;
  sessionStartTime: string;
  amount: number;
  status: string;
  reason: string;
};
type WalkInForm = {
  sessionId: string;
  firstName: string;
  lastName: string;
  phone: string;
  reason: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAppointments(value: unknown): ReceptionAppointment[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid appointment data.");
  }
  return value.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.appointmentId !== "string" ||
      typeof row.bookingReference !== "string" ||
      typeof row.sessionId !== "string" ||
      typeof row.sessionDate !== "string" ||
      typeof row.startTime !== "string" ||
      typeof row.status !== "string" ||
      typeof row.paymentStatus !== "string" ||
      (row.consultationType !== "PHYSICAL" && row.consultationType !== "ONLINE") ||
      typeof row.feeLkr !== "number"
    ) {
      throw new Error("The backend returned an incomplete appointment.");
    }
    return {
      appointmentId: row.appointmentId,
      bookingReference: row.bookingReference,
      appointmentNumber:
        typeof row.appointmentNumber === "number" ? row.appointmentNumber : null,
      sessionId: row.sessionId,
      doctorName: typeof row.doctorName === "string" ? row.doctorName : "Doctor",
      patientName: typeof row.patientName === "string" ? row.patientName : "Patient",
      sessionDate: row.sessionDate,
      startTime: row.startTime,
      consultationType: row.consultationType,
      status: row.status,
      paymentStatus: row.paymentStatus,
      paymentMethod: typeof row.paymentMethod === "string" ? row.paymentMethod : null,
      feeLkr: row.feeLkr,
    };
  });
}

function parseSessionPage(value: unknown): WalkInSession[] {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    throw new Error("The backend returned invalid session data.");
  }
  return value.content.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.sessionId !== "string" ||
      typeof row.sessionDate !== "string" ||
      typeof row.startTime !== "string" ||
      typeof row.status !== "string" ||
      typeof row.remainingAppointments !== "number" ||
      (row.consultationType !== "PHYSICAL" && row.consultationType !== "ONLINE")
    ) {
      throw new Error("The backend returned an incomplete session.");
    }
    return {
      sessionId: row.sessionId,
      doctorName: typeof row.doctorName === "string" ? row.doctorName : "Doctor",
      specialisation: typeof row.specialisation === "string" ? row.specialisation : "",
      sessionDate: row.sessionDate,
      startTime: row.startTime,
      consultationType: row.consultationType,
      roomNumber: typeof row.roomNumber === "string" ? row.roomNumber : null,
      status: row.status,
      remainingAppointments: row.remainingAppointments,
      doctorAvailable: row.doctorAvailable !== false,
      delayMinutes:
        typeof row.delayMinutes === "number" ? row.delayMinutes : 0,
    };
  });
}

function parseRefundRequests(value: unknown): RefundRequest[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid refund data.");
  }
  return value.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.refundId !== "string" ||
      typeof row.appointmentId !== "string" ||
      typeof row.bookingReference !== "string" ||
      typeof row.amount !== "number" ||
      typeof row.status !== "string"
    ) {
      throw new Error("The backend returned an incomplete refund request.");
    }
    return {
      refundId: row.refundId,
      appointmentId: row.appointmentId,
      bookingReference: row.bookingReference,
      appointmentNumber:
        typeof row.appointmentNumber === "number" ? row.appointmentNumber : null,
      patientName: typeof row.patientName === "string" ? row.patientName : "Patient",
      doctorName: typeof row.doctorName === "string" ? row.doctorName : "Doctor",
      sessionDate: typeof row.sessionDate === "string" ? row.sessionDate : "",
      sessionStartTime:
        typeof row.sessionStartTime === "string" ? row.sessionStartTime : "",
      amount: row.amount,
      status: row.status,
      reason: typeof row.reason === "string" ? row.reason : "",
    };
  });
}

function parseSettled<T>(
  result: PromiseSettledResult<unknown>,
  parser: (value: unknown) => T,
  fallback: string
) {
  if (result.status === "rejected") {
    return {
      value: null,
      error: result.reason instanceof Error ? result.reason.message : fallback,
    };
  }
  try {
    return { value: parser(result.value), error: "" };
  } catch (cause) {
    return {
      value: null,
      error: cause instanceof Error ? cause.message : fallback,
    };
  }
}

function formatTime(value: string) {
  return value.slice(0, 5);
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 2,
  }).format(value);
}

function bookingReference(value: string) {
  return value.replaceAll("-", "").slice(0, 8).toUpperCase();
}

export default function ManagerReception() {
  const [date, setDate] = useState(() => dateKeyInColombo());
  const [searchQuery, setSearchQuery] = useState("");
  const [appointments, setAppointments] = useState<ReceptionAppointment[]>([]);
  const [sessions, setSessions] = useState<WalkInSession[]>([]);
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [form, setForm] = useState<WalkInForm>({
    sessionId: "",
    firstName: "",
    lastName: "",
    phone: "",
    reason: "",
  });
  const [loading, setLoading] = useState(true);
  const [sessionLoadFailed, setSessionLoadFailed] = useState(false);
  const [sessionLoadError, setSessionLoadError] = useState("");
  const [refundLoadError, setRefundLoadError] = useState("");
  const [savingWalkIn, setSavingWalkIn] = useState(false);
  const [actingAppointmentId, setActingAppointmentId] = useState("");
  const [actingRefundId, setActingRefundId] = useState("");
  const [delayTarget, setDelayTarget] = useState<WalkInSession | null>(null);
  const [delayMinutes, setDelayMinutes] = useState("15");
  const [savingDelay, setSavingDelay] = useState(false);
  const [refundToComplete, setRefundToComplete] =
    useState<RefundRequest | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [walkInConfirmation, setWalkInConfirmation] = useState("");

  const fetchReceptionData = useCallback(async (selectedDate: string) => {
    const query = new URLSearchParams({
      from: selectedDate,
      to: selectedDate,
      page: "0",
      size: "100",
    });
    const [appointmentResult, sessionResult, refundResult] = await Promise.allSettled([
      apiRequest<unknown>(`admin/appointments?date=${encodeURIComponent(selectedDate)}`),
      apiRequest<unknown>(`sessions/manage?${query}`),
      apiRequest<unknown>("admin/refunds"),
    ]);
    const appointmentData = parseSettled(
      appointmentResult,
      parseAppointments,
      "Unable to read appointments."
    );
    const sessionData = parseSettled(
      sessionResult,
      parseSessionPage,
      "Unable to read sessions."
    );
    const refundData = parseSettled(
      refundResult,
      parseRefundRequests,
      "Unable to read refund requests."
    );
    return {
      appointments: appointmentData.value ?? [],
      sessions: sessionData.value ?? [],
      refunds: refundData.value ?? [],
      appointmentsError: appointmentData.error,
      sessionsError: sessionData.error,
      refundsError: refundData.error,
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchReceptionData(date)
      .then((result) => {
        if (active) {
          setAppointments(result.appointments);
          setSessions(result.sessions);
          setRefunds(result.refunds);
          setSessionLoadFailed(Boolean(result.sessionsError));
          setSessionLoadError(result.sessionsError);
          setRefundLoadError(result.refundsError);
          setError(result.appointmentsError);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setSessionLoadFailed(true);
          setError(cause instanceof Error ? cause.message : "Unable to load reception data.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, fetchReceptionData]);

  const openPhysicalSessions = useMemo(
    () =>
      sessions.filter(
        (session) =>
          session.sessionDate === date &&
          session.consultationType === "PHYSICAL" &&
          session.doctorAvailable &&
          session.status === "OPEN"
      ),
    [date, sessions]
  );
  const walkInSessions = useMemo(
    () => openPhysicalSessions.filter((session) => session.remainingAppointments > 0),
    [openPhysicalSessions]
  );

  const visibleAppointments = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return appointments;
    return appointments.filter((appointment) => {
      const ref = bookingReference(appointment.bookingReference);
      const num = appointment.appointmentNumber ? `#${appointment.appointmentNumber}` : "";
      return `${appointment.patientName} ${appointment.doctorName} ${ref} ${appointment.bookingReference} ${num} ${appointment.status}`
        .toLocaleLowerCase()
        .includes(query);
    });
  }, [appointments, searchQuery]);

  const appointmentPage = usePagination(visibleAppointments, 10);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const result = await fetchReceptionData(date);
      setAppointments(result.appointments);
      setSessions(result.sessions);
      setRefunds(result.refunds);
      setSessionLoadFailed(Boolean(result.sessionsError));
      setSessionLoadError(result.sessionsError);
      setRefundLoadError(result.refundsError);
      setError(result.appointmentsError);
    } catch (cause) {
      setSessionLoadFailed(true);
      setError(cause instanceof Error ? cause.message : "Unable to refresh reception data.");
    } finally {
      setLoading(false);
    }
  }

  function chooseDate(value: string) {
    setDate(value);
    setLoading(true);
    setError("");
  }

  async function submitWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setWalkInConfirmation("");
    if (!/^07\d{8}$/.test(form.phone.trim())) {
      setError("Enter a valid Sri Lankan mobile number in the 07XXXXXXXX format.");
      return;
    }
    if (!form.reason.trim()) {
      setError("Enter the patient's reason for the visit.");
      return;
    }
    setSavingWalkIn(true);
    try {
      const result = await apiRequest<unknown>("admin/appointments/walk-in", {
        method: "POST",
        body: JSON.stringify({
          sessionId: form.sessionId,
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          phone: form.phone.trim(),
          reason: form.reason.trim(),
        }),
      });
      if (!isRecord(result) || typeof result.bookingReference !== "string") {
        throw new Error("The backend returned an incomplete walk-in booking confirmation.");
      }
      setWalkInConfirmation(
        `Booking ${bookingReference(result.bookingReference)}${
          typeof result.appointmentNumber === "number"
            ? ` · queue #${result.appointmentNumber}`
            : ""
        }`
      );
      setMessage("Walk-in appointment created.");
      setForm({ sessionId: "", firstName: "", lastName: "", phone: "", reason: "" });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to book the walk-in patient.");
    } finally {
      setSavingWalkIn(false);
    }
  }

  async function recordPayment(appointment: ReceptionAppointment, method: "CASH" | "CARD") {
    setError("");
    setMessage("");
    setActingAppointmentId(appointment.appointmentId);
    try {
      await apiRequest<unknown>(
        `appointments/${encodeURIComponent(appointment.appointmentId)}/payments`,
        {
          method: "POST",
          body: JSON.stringify({ method }),
        }
      );
      setMessage(`${method} payment recorded for ${appointment.patientName}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record payment.");
    } finally {
      setActingAppointmentId("");
    }
  }

  async function markArrived(appointment: ReceptionAppointment) {
    setError("");
    setMessage("");
    setActingAppointmentId(appointment.appointmentId);
    try {
      await apiRequest<unknown>(
        `admin/appointments/${encodeURIComponent(appointment.appointmentId)}/arrive`,
        { method: "PATCH" }
      );
      setMessage(`${appointment.patientName} has been marked as arrived.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to check in this patient.");
    } finally {
      setActingAppointmentId("");
    }
  }

  async function saveSessionDelay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!delayTarget) return;
    const minutes = Number(delayMinutes);
    if (
      !Number.isSafeInteger(minutes) ||
      minutes < 0 ||
      minutes > 2_147_483_647
    ) {
      setError("Enter a whole-number delay from 0 to 2147483647 minutes.");
      return;
    }

    setSavingDelay(true);
    setError("");
    setMessage("");
    try {
      await apiRequest<unknown>(
        `sessions/${encodeURIComponent(delayTarget.sessionId)}/delay`,
        {
          method: "PATCH",
          body: JSON.stringify({ delayMinutes: minutes }),
        }
      );
      setDelayTarget(null);
      setMessage(
        minutes === 0
          ? "Session delay cleared."
          : `Session delay set to ${minutes} minutes.`
      );
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update session delay.");
    } finally {
      setSavingDelay(false);
    }
  }

  async function completeRefund(refund: RefundRequest) {
    setActingRefundId(refund.refundId);
    setError("");
    setMessage("");
    try {
      await apiRequest<unknown>(
        `admin/refunds/${encodeURIComponent(refund.refundId)}/complete`,
        { method: "PATCH" }
      );
      setRefundToComplete(null);
      setMessage("Refund marked as processed.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to process refund.");
    } finally {
      setActingRefundId("");
    }
  }

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">Register a walk-in patient</h2>
          <p className="mt-1 text-sm text-slate-500">Walk-ins can be booked into an open physical session with available capacity.</p>
        </div>
        {walkInConfirmation && <p className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-900" role="status">{walkInConfirmation}</p>}
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submitWalkIn}>
          <label className="text-sm font-medium sm:col-span-2">Open physical session
            <select className="field" value={form.sessionId} onChange={(event) => setForm((current) => ({ ...current, sessionId: event.target.value }))} disabled={loading || walkInSessions.length === 0} required>
              <option value="">
                {loading
                  ? "Loading available sessions…"
                  : sessionLoadFailed
                    ? "Unable to load sessions"
                    : walkInSessions.length === 0
                    ? "No open physical sessions available"
                    : "Select a session"}
              </option>
              {walkInSessions.map((session) => <option key={session.sessionId} value={session.sessionId}>{session.startTime.slice(0, 5)} · {session.doctorName} · {session.specialisation} · {session.remainingAppointments} spots left{session.delayMinutes > 0 ? ` · +${session.delayMinutes}m` : ""}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">First name
            <input className="field" maxLength={100} value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} required />
          </label>
          <label className="text-sm font-medium">Last name
            <input className="field" maxLength={100} value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} required />
          </label>
          <label className="text-sm font-medium">Mobile number
            <input className="field" type="tel" inputMode="numeric" pattern="07[0-9]{8}" maxLength={10} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} required />
          </label>
          <label className="text-sm font-medium sm:col-span-2">Reason for visit
            <textarea className="field min-h-24" maxLength={2000} value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} required />
          </label>
          <button type="submit" className="primary-button sm:col-span-2" disabled={savingWalkIn || walkInSessions.length === 0}>
            {savingWalkIn ? "Booking patient…" : "Create walk-in booking"}
          </button>
        </form>
        {loading && <p className="mt-3 text-sm text-slate-500" role="status">Loading available physical sessions…</p>}
        {!loading && sessionLoadFailed && (
          <p className="mt-3 text-sm text-red-800" role="alert">
            {sessionLoadError || "Unable to load sessions. Refresh and try again."}
          </p>
        )}
        {!loading && !sessionLoadFailed && walkInSessions.length === 0 && <p className="mt-3 text-sm text-amber-800">No open physical sessions with available capacity are scheduled for this date.</p>}
        {!loading && openPhysicalSessions.length > 0 && (
          <div className="mt-5 space-y-2" aria-label="Open physical sessions">
            <h3 className="text-sm font-semibold">Open physical sessions</h3>
            {openPhysicalSessions.map((session) => (
              <div
                key={session.sessionId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"
              >
                <span>
                  {formatTime(session.startTime)} · {session.doctorName} ·{" "}
                  {session.specialisation} · {session.remainingAppointments} spots
                  {session.delayMinutes > 0 ? ` · delayed ${session.delayMinutes}m` : ""}
                </span>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={Boolean(savingDelay)}
                  onClick={() => {
                    setDelayTarget(session);
                    setDelayMinutes("15");
                    setError("");
                  }}
                >
                  Delay session
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {delayTarget && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manager-session-delay-title"
        >
          <form
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
            onSubmit={saveSessionDelay}
          >
            <div>
              <h2 id="manager-session-delay-title" className="text-xl font-bold">
                Delay session
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {delayTarget.doctorName} · {formatTime(delayTarget.startTime)}.
                Enter the total delay in minutes (15 minutes is preselected).
              </p>
            </div>
            <label className="block text-sm font-medium">
              Delay in minutes
              <input
                className="field"
                type="number"
                min={0}
                max={2147483647}
                step={1}
                value={delayMinutes}
                onChange={(event) => setDelayMinutes(event.target.value)}
                required
              />
            </label>
            {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="secondary-button"
                disabled={savingDelay}
                onClick={() => setDelayTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="primary-button" disabled={savingDelay}>
                {savingDelay ? "Saving…" : "Save delay"}
              </button>
            </div>
          </form>
        </div>
      )}

      <section className="card">
        <div className="mb-4">
          <h2 className="text-lg font-bold">Refund requests</h2>
          <p className="mt-1 text-sm text-slate-500">
            Refunds are not sent by this app. Process them through the payment
            provider or reception, then record completion here.
          </p>
        </div>
        {refundLoadError && <p className="mb-3 text-sm text-red-800" role="alert">{refundLoadError}</p>}
        {!refundLoadError && refunds.length === 0 && (
          <p className="workspace-empty">No refund requests are waiting for staff.</p>
        )}
        {refunds.length > 0 && (
          <div className="overflow-x-auto">
            <table className="workspace-table">
              <thead>
                <tr>
                  <th>Patient / booking</th>
                  <th>Doctor</th>
                  <th>Session</th>
                  <th>Refund</th>
                  <th>Reason</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((refund) => (
                  <tr key={refund.refundId}>
                    <td>{refund.patientName} · {bookingReference(refund.bookingReference)}</td>
                    <td>{refund.doctorName}</td>
                    <td>{refund.sessionDate} · {formatTime(refund.sessionStartTime)}</td>
                    <td>{formatMoney(refund.amount)}</td>
                    <td>{refund.reason}</td>
                    <td>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={actingRefundId === refund.refundId}
                        onClick={() => setRefundToComplete(refund)}
                      >
                        {actingRefundId === refund.refundId ? "Updating…" : "Mark processed"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {refundToComplete && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="refund-confirm-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="refund-confirm-title" className="text-xl font-bold">
              Confirm refund processing
            </h2>
            <p className="text-sm leading-6 text-slate-600">
              Mark {formatMoney(refundToComplete.amount)} for{" "}
              {refundToComplete.patientName} as processed only after the money
              has been returned outside this app.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(actingRefundId)}
                onClick={() => setRefundToComplete(null)}
              >
                Go back
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={Boolean(actingRefundId)}
                onClick={() => void completeRefund(refundToComplete)}
              >
                {actingRefundId ? "Updating…" : "Confirm processed"}
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="card">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Reception appointments</h2>
            <p className="mt-1 text-sm text-slate-500">Review payment status and check in patients for the selected date.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">Search appointments
              <input
                className="field"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Patient, doctor, ref or #"
              />
            </label>
            <label className="text-sm font-medium">Session date
              <input className="field" type="date" value={date} onChange={(event) => chooseDate(event.target.value)} />
            </label>
            <button type="button" className="secondary-button" disabled={loading} onClick={() => void refresh()}>Refresh</button>
          </div>
        </div>
        {error && <p className="mb-4 text-sm text-red-800" role="alert">{error}</p>}
        {message && <p className="mb-4 text-sm text-green-800" role="status">{message}</p>}
        {loading && <p role="status" className="text-sm text-slate-500">Loading appointments…</p>}
        {!loading && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table">
                <thead><tr><th>Queue</th><th>Patient</th><th>Doctor</th><th>Time / type</th><th>Status</th><th>Payment</th><th>Fee</th><th>Actions</th></tr></thead>
                <tbody>
                  {appointmentPage.pageItems.map((appointment) => (
                    <tr key={appointment.appointmentId}>
                      <td>{appointment.appointmentNumber ? `#${appointment.appointmentNumber}` : bookingReference(appointment.bookingReference)}</td>
                      <td>{appointment.patientName}</td>
                      <td>{appointment.doctorName}</td>
                      <td>{formatTime(appointment.startTime)} · {appointment.consultationType}</td>
                      <td>{appointment.status.replaceAll("_", " ")}</td>
                      <td>{appointment.paymentStatus.replaceAll("_", " ")}{appointment.paymentMethod ? ` · ${appointment.paymentMethod}` : ""}</td>
                      <td>{formatMoney(appointment.feeLkr)}</td>
                      <td>
                        <div className="flex min-w-48 flex-wrap gap-2">
                          {appointment.paymentStatus === "PENDING" && ["BOOKED", "ARRIVED"].includes(appointment.status) && (
                            <>
                              <button type="button" className="secondary-button" disabled={actingAppointmentId === appointment.appointmentId} onClick={() => void recordPayment(appointment, "CASH")}>Cash</button>
                              <button type="button" className="secondary-button" disabled={actingAppointmentId === appointment.appointmentId} onClick={() => void recordPayment(appointment, "CARD")}>Card</button>
                            </>
                          )}
                          {appointment.consultationType === "PHYSICAL" && appointment.status === "BOOKED" && appointment.paymentStatus === "PAID" && (
                            <button type="button" className="secondary-button" disabled={actingAppointmentId === appointment.appointmentId} onClick={() => void markArrived(appointment)}>Mark arrived</button>
                          )}
                          {actingAppointmentId === appointment.appointmentId && <span role="status" className="text-xs text-slate-500">Updating…</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleAppointments.length === 0 && !error && (
              <p className="workspace-empty">
                {appointments.length === 0
                  ? "No appointments are scheduled for this date."
                  : "No appointments match your search."}
              </p>
            )}
            <Pagination
              page={appointmentPage.page}
              totalPages={appointmentPage.totalPages}
              onChange={appointmentPage.setPage}
            />
          </>
        )}
      </section>
    </div>
  );
}
