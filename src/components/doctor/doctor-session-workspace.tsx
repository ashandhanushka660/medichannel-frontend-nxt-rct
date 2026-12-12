"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import Workspace from "@/components/common/workspace";
import SearchableSelect from "@/components/common/searchable-select";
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

function beforeDoctorAppointmentCutoff(appointment: DoctorAppointment) {
  const start = colomboDateTime(appointment.sessionDate, appointment.startTime);
  const minutes = appointment.consultationType === "PHYSICAL" ? 60 : 30;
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

function formatTime(value: string) {
  return (value.includes("T") ? value.split("T")[1] : value).slice(0, 5);
}

export default function DoctorSessionWorkspace() {
  const [sessionDate, setSessionDate] = useState(dateKeyInColombo);
  const [sessions, setSessions] = useState<SessionWithQueue[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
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
  const [cancelingAppointmentId, setCancelingAppointmentId] = useState<
    string | null
  >(null);
  const [appointmentCancelReason, setAppointmentCancelReason] = useState("");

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

  const applySessionRows = useCallback((rows: SessionWithQueue[]) => {
    setSessions(rows);
    setSelectedSessionId((current) =>
      rows.some(({ session }) => session.sessionId === current)
        ? current
        : rows[0]?.session.sessionId ?? ""
    );
  }, []);

  const loadSessions = useCallback(async () => {
    setPageError("");
    setLoading(true);
    try {
      applySessionRows(await fetchSessions());
    } catch (cause) {
      setPageError(requestErrorMessage(cause, "Unable to load your sessions."));
    } finally {
      setLoading(false);
    }
  }, [applySessionRows, fetchSessions]);

  useEffect(() => {
    let active = true;
    fetchSessions()
      .then((rows) => {
        if (active) applySessionRows(rows);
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
  }, [applySessionRows, fetchSessions]);

  const selectedSession = sessions.find(
    ({ session }) => session.sessionId === selectedSessionId
  );
  const session = selectedSession?.session;
  const queue = selectedSession?.queue;
  const beforeCutoff = session ? beforeDoctorActionCutoff(session) : false;
  const canCancelOrDelay =
    Boolean(session) &&
    beforeCutoff &&
    ["SCHEDULED", "OPEN"].includes(session?.status ?? "");
  const activeCount =
    queue?.appointments.filter((appointment) =>
      ["BOOKED", "CHECKED_IN", "ARRIVED", "IN_CONSULTATION"].includes(
        appointment.status
      )
    ).length ?? 0;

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
      if (action === "cancel") {
        setCancelingAppointmentId(null);
        setAppointmentCancelReason("");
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

  async function cancelAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelingAppointmentId) return;
    const reason = appointmentCancelReason.trim();
    if (!reason) {
      setPageError("Enter a reason before cancelling the appointment.");
      return;
    }
    const appointment = sessions
      .flatMap(({ queue: queueRow }) => queueRow.appointments)
      .find((row) => row.appointmentId === cancelingAppointmentId);
    if (!appointment) {
      setPageError("This appointment is no longer in the selected session queue.");
      return;
    }
    await runAppointmentAction(
      appointment,
      "cancel",
      { reason },
      "Appointment cancelled. The patient has been notified."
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
      showPageHeading={false}
    >
      <div className="doctor-session-workspace space-y-5">
        <section className="doctor-console__hero workspace-section">
          <div className="doctor-console__hero-content">
            <div className="doctor-console__hero-copy">
              <p className="doctor-console__welcome">DOCTOR CONSOLE</p>
              <h2>Patient list</h2>
              <p>
                Review the selected session and work through the patient queue.
              </p>
            </div>
            <div className="doctor-console__hero-mark" aria-hidden="true">
              ≋
            </div>
          </div>
          <div className="doctor-console__selector">
            <label htmlFor="doctor-session-date">Session date</label>
            <input
              id="doctor-session-date"
              className="field"
              type="date"
              value={sessionDate}
              onChange={(event) => {
                if (!event.target.value) return;
                setLoading(true);
                setSelectedSessionId("");
                setSessionDate(event.target.value);
              }}
            />
            <label htmlFor="doctor-session-select">Session</label>
            <SearchableSelect
              id="doctor-session-select"
              value={selectedSessionId}
              onChange={setSelectedSessionId}
              disabled={sessions.length === 0}
              placeholder="Select a session"
              searchPlaceholder="Search sessions…"
              options={sessions.map(({ session: sessionRow }, index) => ({
                value: sessionRow.sessionId,
                label: `Session ${index + 1} · ${formatTime(sessionRow.startTime)}–${formatTime(sessionRow.endTime)} · ${sessionRow.consultationType}`,
              }))}
            />
          </div>
        </section>

        {message && (
          <p role="status" className="workspace-inline-success">
            {message}
          </p>
        )}
        {pageError && (
          <p role="alert" className="workspace-inline-error">
            {pageError}
          </p>
        )}

        {loading ? (
          <p className="workspace-section workspace-empty">
            Loading sessions and queues…
          </p>
        ) : !session || !queue ? (
          <section className="doctor-records">
            <header className="doctor-records__header">
              <div>
                <h2>Patients in this session</h2>
                <p>No sessions are scheduled for {sessionDate}.</p>
              </div>
            </header>
            <p className="workspace-empty">Choose another date to continue.</p>
          </section>
        ) : (
          <section className="doctor-records" id="patient-list">
            <header className="doctor-records__header">
              <div>
                <h2>
                  {session.consultationType === "ONLINE"
                    ? "Online session"
                    : `Physical session${session.roomNumber ? ` · Room ${session.roomNumber}` : ""}`}
                </h2>
                <p>
                  {session.sessionDate} · {formatTime(session.startTime)}–
                  {formatTime(session.endTime)} ·{" "}
                  {session.status.replaceAll("_", " ")}
                  {session.delayMinutes > 0
                    ? ` · delayed ${session.delayMinutes} min`
                    : ""}
                  {" · "}
                  Queue {queue.nowServing ?? "—"} in consultation
                </p>
              </div>
              <span>
                {activeCount} active · {queue.availableSlots} slots available
              </span>
            </header>

            <div className="doctor-console__toolbar">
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
              {canCancelOrDelay && (
                <>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    Delay by
                    <input
                      className="field w-24"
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
                    minutes
                  </label>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busyId === session.sessionId}
                    onClick={() => {
                      const value = Number(delayMinutes[session.sessionId] ?? "15");
                      if (!Number.isInteger(value) || value < 0 || value > 480) {
                        setPageError("Enter a delay in whole minutes between 0 and 480.");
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
                </>
              )}
              {["SCHEDULED", "OPEN"].includes(session.status) &&
                !canCancelOrDelay && (
                  <p className="text-sm text-slate-600">
                    Session cancellation and delay close{" "}
                    {session.consultationType === "PHYSICAL" ? "60" : "30"}{" "}
                    minutes before the start time.
                  </p>
                )}
              <button
                className="secondary-button"
                type="button"
                onClick={() => void loadSessions()}
                disabled={loading}
              >
                Refresh queue
              </button>
            </div>

            {cancelingSessionId === session.sessionId && (
              <form
                onSubmit={cancelSession}
                className="grid gap-3 border-t border-slate-200 p-4"
              >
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

            <div className="workspace-table-wrap">
              <table className="workspace-table doctor-records__table">
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>Patient</th>
                    <th>Type</th>
                    <th>Check-in</th>
                    <th>Status</th>
                    <th>Payment</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.appointments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="workspace-empty">
                        No appointments are booked in this session.
                      </td>
                    </tr>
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
                      const canCancelAppointment =
                        appointment.acceptanceStatus === "ACCEPTED" &&
                        ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(
                          appointment.status
                        );
                      const cancellationOpen =
                        canCancelAppointment &&
                        beforeDoctorAppointmentCutoff(appointment);

                      return (
                        <Fragment key={appointment.appointmentId}>
                          <tr>
                            <td>#{appointment.appointmentNumber ?? "—"}</td>
                            <td className="workspace-table__primary">
                              {appointment.patientName}
                            </td>
                            <td>{appointment.consultationType}</td>
                            <td>
                              {appointment.estimatedConsultationTime
                                ? formatTime(appointment.estimatedConsultationTime)
                                : appointment.status === "ARRIVED"
                                  ? "Arrived"
                                  : appointment.status === "CHECKED_IN"
                                    ? "Checked in"
                                    : "—"}
                            </td>
                            <td>
                              {pendingDecision
                                ? "Awaiting decision"
                                : appointment.status.replaceAll("_", " ")}
                            </td>
                            <td>
                              {appointment.paymentStatus.replaceAll("_", " ")}
                            </td>
                            <td>
                              <div className="flex flex-wrap gap-1">
                                 {pendingDecision && (
                                  <>
                                    <button
                                      className="primary-button doctor-records__action"
                                      type="button"
                                      disabled={busyId === appointment.appointmentId}
                                      onClick={() =>
                                        void runAppointmentAction(
                                          appointment,
                                          "accept",
                                          {},
                                          appointment.paymentStatus === "PAID"
                                            ? `Appointment #${appointment.appointmentNumber} accepted. Payment is already recorded.`
                                            : `Appointment #${appointment.appointmentNumber} accepted. Payment is now available.`
                                        )
                                      }
                                    >
                                      Accept
                                    </button>
                                    <button
                                      className="secondary-button doctor-records__action"
                                      type="button"
                                      disabled={busyId === appointment.appointmentId}
                                      onClick={() => {
                                        setDecliningId(appointment.appointmentId);
                                        setDeclineReason("");
                                      }}
                                    >
                                      Decline
                                    </button>
                                  </>
                                )}
                                {canCancelAppointment && (
                                  <button
                                    className="secondary-button doctor-records__action doctor-records__action--cancel"
                                    type="button"
                                    disabled={
                                      busyId === appointment.appointmentId ||
                                      !cancellationOpen
                                    }
                                    title={
                                      cancellationOpen
                                        ? "Cancel this appointment"
                                        : "Cancellation is closed before the session"
                                    }
                                    onClick={() => {
                                      setCancelingAppointmentId(
                                        appointment.appointmentId
                                      );
                                      setAppointmentCancelReason("");
                                    }}
                                  >
                                    Cancel appointment
                                  </button>
                                )}
                                {canMarkArrived && (
                                  <button
                                    className="secondary-button doctor-records__action"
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
                                    className="secondary-button doctor-records__action"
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
                                    No-show
                                  </button>
                                )}
                                {canStart && (
                                  <Link
                                    className="primary-button doctor-records__action"
                                    href="/doctor/consultation#consultation-window"
                                  >
                                    Open consultation
                                  </Link>
                                )}
                                {["BOOKED", "CHECKED_IN", "ARRIVED"].includes(
                                  appointment.status
                                ) &&
                                  earlierNumber !== null && (
                                    <span className="text-xs text-slate-600">
                                      Resolve #{earlierNumber} first.
                                    </span>
                                  )}
                              </div>
                            </td>
                          </tr>
                          {decliningId === appointment.appointmentId && (
                            <tr>
                              <td colSpan={7}>
                                <form
                                  onSubmit={declineAppointment}
                                  className="grid gap-2 p-2"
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
                              </td>
                            </tr>
                          )}
                          {cancelingAppointmentId === appointment.appointmentId && (
                            <tr>
                              <td colSpan={7}>
                                <form
                                  onSubmit={cancelAppointment}
                                  className="doctor-appointment-cancel-form"
                                >
                                  <label className="text-sm font-medium">
                                    Reason for cancelling this appointment
                                    <textarea
                                      className="field mt-1 min-h-16"
                                      maxLength={500}
                                      value={appointmentCancelReason}
                                      onChange={(event) =>
                                        setAppointmentCancelReason(
                                          event.target.value
                                        )
                                      }
                                      required
                                    />
                                  </label>
                                  <div className="flex gap-2">
                                    <button
                                      className="primary-button"
                                      type="submit"
                                      disabled={
                                        busyId === appointment.appointmentId
                                      }
                                    >
                                      Confirm cancellation
                                    </button>
                                    <button
                                      className="secondary-button"
                                      type="button"
                                      onClick={() =>
                                        setCancelingAppointmentId(null)
                                      }
                                      disabled={
                                        busyId === appointment.appointmentId
                                      }
                                    >
                                      Keep appointment
                                    </button>
                                  </div>
                                </form>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </Workspace>
  );
}
