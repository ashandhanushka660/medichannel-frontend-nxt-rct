"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Workspace from "@/components/common/workspace";
import { ApiError, apiRequest } from "@/lib/api";
import { colomboDateTime, dateKeyInColombo } from "@/lib/dates";

type DoctorSession = {
  sessionId: string;
  doctorName: string;
  roomNumber: string | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  minutesPerPatient: number;
  delayMinutes: number;
  status: string;
};

type DoctorAppointment = {
  appointmentId: string;
  appointmentNumber: number | null;
  bookingReference: string;
  patientName: string;
  sessionDate: string;
  startTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
  acceptanceStatus: string;
  estimatedConsultationTime: string | null;
};

type SessionQueue = {
  sessionId: string;
  nowServing: number | null;
  nextNumber: number | null;
  remainingAppointments: number;
  availableSlots: number;
  maxAppointments: number;
  status: string;
  appointments: DoctorAppointment[];
};

type SessionWithQueue = {
  session: DoctorSession;
  queue: SessionQueue;
};

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

function beforeDoctorActionCutoff(session: DoctorSession) {
  const start = colomboDateTime(session.sessionDate, session.startTime);
  const minutes = session.consultationType === "PHYSICAL" ? 60 : 30;
  return start !== null && Date.now() <= start.getTime() - minutes * 60_000;
}

function earlierActiveNumber(
  appointments: DoctorAppointment[],
  appointment: DoctorAppointment
) {
  const appointmentNumber = appointment.appointmentNumber;
  if (appointmentNumber === null) return null;
  return appointments.reduce<number | null>((earliest, candidate) => {
    if (
      candidate.appointmentNumber === null ||
      candidate.appointmentNumber >= appointmentNumber ||
      !["BOOKED", "CHECKED_IN", "ARRIVED", "IN_CONSULTATION"].includes(
        candidate.status
      )
    ) {
      return earliest;
    }
    return earliest === null
      ? candidate.appointmentNumber
      : Math.min(earliest, candidate.appointmentNumber);
  }, null);
}

function canStartConsultation(appointment: DoctorAppointment) {
  if (
    appointment.acceptanceStatus !== "ACCEPTED" ||
    appointment.paymentStatus !== "PAID"
  ) {
    return false;
  }
  if (appointment.consultationType === "PHYSICAL") {
    return appointment.status === "ARRIVED";
  }
  return ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status);
}

export default function DoctorSessionWorkspace() {
  const [sessionDate, setSessionDate] = useState(dateKeyInColombo);
  const [sessions, setSessions] = useState<SessionWithQueue[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pageError, setPageError] = useState("");
  const [message, setMessage] = useState("");
  const [delayMinutes, setDelayMinutes] = useState<Record<string, string>>({});
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [cancelingSessionId, setCancelingSessionId] = useState<string | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState("");

  const fetchSessions = useCallback(async () => {
      const sessionRows = await apiRequest<DoctorSession[]>(
        `doctor/sessions?date=${encodeURIComponent(sessionDate)}`
      );
      const rows = await Promise.all(
        sessionRows.map(async (session) => ({
          session,
          queue: await apiRequest<SessionQueue>(
            `doctor/sessions/${session.sessionId}/queue`
          ),
        }))
      );
      return rows;
  }, [sessionDate]);

  const loadSessions = useCallback(async () => {
    setPageError("");
    setLoading(true);
    try {
      setSessions(await fetchSessions());
    } catch (cause) {
      setPageError(requestErrorMessage(cause, "Unable to load your sessions."));
    } finally {
      setLoading(false);
    }
  }, [fetchSessions]);

  useEffect(() => {
    let active = true;
    fetchSessions()
      .then((rows) => {
        if (active) setSessions(rows);
      })
      .catch((cause: unknown) => {
        if (active) {
          setPageError(
            requestErrorMessage(cause, "Unable to load your sessions.")
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchSessions]);

  async function runSessionAction(
    sessionId: string,
    action: string,
    body: object,
    successMessage: string
  ) {
    setBusyId(sessionId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`sessions/${sessionId}/${action}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setMessage(successMessage);
      if (action === "cancel") {
        setCancelingSessionId(null);
        setCancelReason("");
      }
      await loadSessions();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to update this session.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function runAppointmentAction(
    appointment: DoctorAppointment,
    action: string,
    body: object,
    successMessage: string
  ) {
    setBusyId(appointment.appointmentId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(
        `doctor/appointments/${appointment.appointmentId}/${action}`,
        { method: "PATCH", body: JSON.stringify(body) }
      );
      setMessage(successMessage);
      if (action === "decline") {
        setDecliningId(null);
        setDeclineReason("");
      }
      await loadSessions();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to update this appointment.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function declineAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decliningId) return;
    const reason = declineReason.trim();
    if (!reason) {
      setPageError("Enter a reason before declining the appointment.");
      return;
    }
    const appointment = sessions
      .flatMap(({ queue }) => queue.appointments)
      .find((row) => row.appointmentId === decliningId);
    if (!appointment) {
      setPageError("This appointment is no longer in the selected session queue.");
      return;
    }
    await runAppointmentAction(
      appointment,
      "decline",
      { reason },
      "Appointment declined. The patient has been notified."
    );
  }

  async function cancelSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelingSessionId) return;
    const reason = cancelReason.trim();
    if (!reason) {
      setPageError("Enter a reason before cancelling the session.");
      return;
    }
    await runSessionAction(
      cancelingSessionId,
      "cancel",
      { reason },
      "Session cancelled. Affected patients have been notified."
    );
  }

  return (
    <Workspace
      role="doctor"
      title="My Sessions"
      description="Manage scheduled sessions and work through each patient in queue-number order."
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <label className="text-sm font-semibold">
          Session date
          <input
            className="field mt-1"
            type="date"
            value={sessionDate}
            onChange={(event) => {
              setLoading(true);
              setSessionDate(event.target.value);
            }}
          />
        </label>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void loadSessions()}
          disabled={loading}
        >
          Refresh sessions
        </button>
      </div>

      {message && (
        <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </p>
      )}
      {pageError && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {pageError}
        </p>
      )}

      {loading ? (
        <p className="card text-sm text-slate-600">Loading sessions and queues…</p>
      ) : sessions.length === 0 ? (
        <p className="card text-sm text-slate-600">
          No sessions are scheduled for this date.
        </p>
      ) : (
        <div className="grid gap-5">
          {sessions.map(({ session, queue }) => {
            const beforeCutoff = beforeDoctorActionCutoff(session);
            const canCancelOrDelay =
              beforeCutoff && ["SCHEDULED", "OPEN"].includes(session.status);
            const activeCount = queue.appointments.filter((appointment) =>
              ["BOOKED", "CHECKED_IN", "ARRIVED", "IN_CONSULTATION"].includes(
                appointment.status
              )
            ).length;

            return (
              <section className="card space-y-4" key={session.sessionId}>
                <header className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">
                      {session.consultationType === "ONLINE"
                        ? "Online session"
                        : `Physical session${session.roomNumber ? ` · Room ${session.roomNumber}` : ""}`}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {session.sessionDate} · {session.startTime}–{session.endTime}
                      {" · "}
                      {session.status.replaceAll("_", " ")}
                      {session.delayMinutes > 0
                        ? ` · delayed ${session.delayMinutes} min`
                        : ""}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      Queue {queue.nowServing ?? "—"} in consultation ·{" "}
                      {activeCount} active appointments · {queue.availableSlots} slots
                      available
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {session.status === "SCHEDULED" && (
                      <button
                        className="primary-button"
                        type="button"
                        disabled={busyId === session.sessionId}
                        onClick={() =>
                          void runSessionAction(
                            session.sessionId,
                            "open",
                            {},
                            "Session opened for consultation bookings."
                          )
                        }
                      >
                        Open session
                      </button>
                    )}
                    {session.status === "OPEN" && (
                      <button
                        className="primary-button"
                        type="button"
                        disabled={busyId === session.sessionId}
                        onClick={() =>
                          void runSessionAction(
                            session.sessionId,
                            "start",
                            {},
                            "Session started. Follow the appointment queue."
                          )
                        }
                      >
                        Start session
                      </button>
                    )}
                    {session.status === "IN_PROGRESS" && activeCount === 0 && (
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={busyId === session.sessionId}
                        onClick={() =>
                          void runSessionAction(
                            session.sessionId,
                            "complete",
                            {},
                            "Session completed."
                          )
                        }
                      >
                        Complete session
                      </button>
                    )}
                    <Link className="secondary-button" href="/doctor/consultation">
                      Consultations
                    </Link>
                  </div>
                </header>

                {canCancelOrDelay ? (
                  <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                    <label className="text-sm font-medium">
                      Delay session by (minutes)
                      <input
                        className="field mt-1"
                        type="number"
                        min="0"
                        max="480"
                        value={delayMinutes[session.sessionId] ?? "15"}
                        onChange={(event) =>
                          setDelayMinutes((current) => ({
                            ...current,
                            [session.sessionId]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busyId === session.sessionId}
                      onClick={() => {
                        const value = Number(delayMinutes[session.sessionId] ?? "15");
                        if (!Number.isInteger(value) || value < 0) {
                          setPageError("Enter a valid non-negative delay in minutes.");
                          return;
                        }
                        void runSessionAction(
                          session.sessionId,
                          "delay",
                          { delayMinutes: value },
                          `Session delayed by ${value} minutes.`
                        );
                      }}
                    >
                      Apply delay
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busyId === session.sessionId}
                      onClick={() => {
                        setCancelingSessionId(session.sessionId);
                        setCancelReason("");
                      }}
                    >
                      Cancel session
                    </button>
                  </div>
                ) : (
                  ["SCHEDULED", "OPEN"].includes(session.status) && (
                    <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">
                      Session cancellation and delay close{" "}
                      {session.consultationType === "PHYSICAL" ? "60" : "30"} minutes
                      before the start time.
                    </p>
                  )
                )}

                {cancelingSessionId === session.sessionId && (
                  <form onSubmit={cancelSession} className="grid gap-3">
                    <label className="text-sm font-medium">
                      Reason for cancelling the session
                      <textarea
                        className="field mt-1 min-h-20"
                        maxLength={500}
                        value={cancelReason}
                        onChange={(event) => setCancelReason(event.target.value)}
                        required
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        className="primary-button"
                        type="submit"
                        disabled={busyId === session.sessionId}
                      >
                        Confirm cancellation
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setCancelingSessionId(null)}
                        disabled={busyId === session.sessionId}
                      >
                        Keep session
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid gap-3 border-t border-slate-200 pt-4">
                  <h3 className="font-semibold">Patient queue</h3>
                  {queue.appointments.length === 0 ? (
                    <p className="text-sm text-slate-600">
                      No appointments are booked in this session.
                    </p>
                  ) : (
                    queue.appointments.map((appointment) => {
                      const pendingDecision =
                        appointment.status === "BOOKED" &&
                        appointment.acceptanceStatus === "PENDING";
                      const paidAndAccepted =
                        appointment.paymentStatus === "PAID" &&
                        appointment.acceptanceStatus === "ACCEPTED";
                      const canMarkArrived =
                        paidAndAccepted &&
                        session.consultationType === "PHYSICAL" &&
                        ["BOOKED", "CHECKED_IN"].includes(appointment.status);
                      const canMarkNoShow =
                        paidAndAccepted &&
                        ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(
                          appointment.status
                        );
                      const earlierNumber = earlierActiveNumber(
                        queue.appointments,
                        appointment
                      );
                      const canStart =
                        ["OPEN", "IN_PROGRESS"].includes(session.status) &&
                        earlierNumber === null &&
                        canStartConsultation(appointment);

                      return (
                        <article
                          className="rounded-lg border border-slate-200 p-3"
                          key={appointment.appointmentId}
                        >
                          <div className="flex flex-wrap justify-between gap-2">
                            <div>
                              <p className="font-semibold">
                                #{appointment.appointmentNumber ?? "—"} · {appointment.patientName}
                              </p>
                              <p className="text-sm text-slate-600">
                                {appointment.estimatedConsultationTime
                                  ? `Estimated ${appointment.estimatedConsultationTime.replace("T", " ")} · `
                                  : ""}
                                {appointment.status.replaceAll("_", " ")}
                              </p>
                            </div>
                            <p className="text-sm">
                              {appointment.acceptanceStatus.replaceAll("_", " ")} ·{" "}
                              {appointment.paymentStatus.replaceAll("_", " ")}
                            </p>
                          </div>

                          {pendingDecision && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                className="primary-button"
                                type="button"
                                disabled={busyId === appointment.appointmentId}
                                onClick={() =>
                                  void runAppointmentAction(
                                    appointment,
                                    "accept",
                                    {},
                                    `Appointment #${appointment.appointmentNumber} accepted. Payment is now available.`
                                  )
                                }
                              >
                                Accept appointment
                              </button>
                              <button
                                className="secondary-button"
                                type="button"
                                disabled={busyId === appointment.appointmentId}
                                onClick={() => {
                                  setDecliningId(appointment.appointmentId);
                                  setDeclineReason("");
                                }}
                              >
                                Decline
                              </button>
                            </div>
                          )}

                          {decliningId === appointment.appointmentId && (
                            <form
                              onSubmit={declineAppointment}
                              className="mt-3 grid gap-2"
                            >
                              <label className="text-sm font-medium">
                                Reason for declining
                                <textarea
                                  className="field mt-1 min-h-16"
                                  maxLength={500}
                                  value={declineReason}
                                  onChange={(event) =>
                                    setDeclineReason(event.target.value)
                                  }
                                  required
                                />
                              </label>
                              <div className="flex gap-2">
                                <button
                                  className="primary-button"
                                  type="submit"
                                  disabled={busyId === appointment.appointmentId}
                                >
                                  Confirm decline
                                </button>
                                <button
                                  className="secondary-button"
                                  type="button"
                                  onClick={() => setDecliningId(null)}
                                  disabled={busyId === appointment.appointmentId}
                                >
                                  Keep appointment
                                </button>
                              </div>
                            </form>
                          )}

                          {canMarkArrived && (
                            <button
                              className="secondary-button mt-3"
                              type="button"
                              disabled={busyId === appointment.appointmentId}
                              onClick={() =>
                                void runAppointmentAction(
                                  appointment,
                                  "arrive",
                                  {},
                                  `Arrival recorded for appointment #${appointment.appointmentNumber}.`
                                )
                              }
                            >
                              Mark arrived
                            </button>
                          )}
                          {canMarkNoShow && (
                            <button
                              className="secondary-button mt-3"
                              type="button"
                              disabled={busyId === appointment.appointmentId}
                              onClick={() =>
                                void runAppointmentAction(
                                  appointment,
                                  "no-show",
                                  {},
                                  `Appointment #${appointment.appointmentNumber} marked as no-show.`
                                )
                              }
                            >
                              Mark no-show
                            </button>
                          )}
                          {canStart ? (
                            <Link
                              className="primary-button ml-2 mt-3"
                              href="/doctor/consultation"
                            >
                              Open consultation
                            </Link>
                          ) : (
                            ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(
                              appointment.status
                            ) &&
                            earlierNumber !== null && (
                              <p className="mt-2 text-sm text-slate-600">
                                Resolve appointment #{earlierNumber} first.
                              </p>
                            )
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Workspace>
  );
}
