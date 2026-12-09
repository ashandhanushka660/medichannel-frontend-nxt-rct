"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Workspace from "@/components/common/workspace";
import Pagination, { usePagination } from "@/components/common/pagination";
import { dateKeyInColombo } from "@/lib/dates";
import { apiRequest } from "@/lib/api";
import { connectStompSubscriptions } from "@/lib/stomp-client";

type DoctorSession = {
  sessionId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  minutesPerPatient: number | null;
  doctorName: string | null;
  specialisation: string | null;
  status: string;
};

type DoctorAppointment = {
  appointmentId: string;
  appointmentNumber: number;
  patientName: string;
  consultationType: "PHYSICAL" | "ONLINE";
  arrivedAt: string | null;
  status: string;
  paymentStatus: string;
  acceptanceStatus: string | null;
};

type DoctorQueue = {
  status: string;
  nowServing: number | null;
  appointments: DoctorAppointment[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSessions(value: unknown): DoctorSession[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid doctor session data.");
  }

  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.sessionId !== "string" ||
      typeof item.sessionDate !== "string" ||
      typeof item.startTime !== "string" ||
      typeof item.endTime !== "string" ||
      typeof item.status !== "string" ||
      (item.consultationType !== "ONLINE" &&
        item.consultationType !== "PHYSICAL")
    ) {
      throw new Error("The backend returned an incomplete doctor session.");
    }

    return {
      sessionId: item.sessionId,
      sessionDate: item.sessionDate,
      startTime: item.startTime,
      endTime: item.endTime,
      consultationType: item.consultationType,
      roomNumber: typeof item.roomNumber === "string" ? item.roomNumber : null,
      minutesPerPatient:
        typeof item.minutesPerPatient === "number" &&
        Number.isFinite(item.minutesPerPatient)
          ? item.minutesPerPatient
          : null,
      doctorName: typeof item.doctorName === "string" ? item.doctorName : null,
      specialisation:
        typeof item.specialisation === "string" ? item.specialisation : null,
      status: item.status,
    };
  });
}

function parseQueue(value: unknown): DoctorQueue {
  if (
    !isRecord(value) ||
    typeof value.status !== "string" ||
    !Array.isArray(value.appointments)
  ) {
    throw new Error("The backend returned invalid queue data.");
  }

  const appointments = value.appointments.map((item) => {
    const consultationType: DoctorAppointment["consultationType"] | null =
      isRecord(item) && item.consultationType === "ONLINE"
        ? "ONLINE"
        : isRecord(item) && item.consultationType === "PHYSICAL"
          ? "PHYSICAL"
          : null;
    if (
      !isRecord(item) ||
      typeof item.appointmentId !== "string" ||
      typeof item.appointmentNumber !== "number" ||
      !Number.isSafeInteger(item.appointmentNumber) ||
      typeof item.status !== "string" ||
      typeof item.paymentStatus !== "string" ||
      consultationType === null
    ) {
      throw new Error("The backend returned an incomplete queue appointment.");
    }

    return {
      appointmentId: item.appointmentId,
      appointmentNumber: item.appointmentNumber,
      patientName: typeof item.patientName === "string" ? item.patientName : "Patient",
      consultationType,
      arrivedAt: typeof item.arrivedAt === "string" ? item.arrivedAt : null,
      status: item.status,
      paymentStatus: item.paymentStatus,
      acceptanceStatus:
        typeof item.acceptanceStatus === "string" ? item.acceptanceStatus : null,
    };
  });

  return {
    status: value.status,
    nowServing:
      typeof value.nowServing === "number" && Number.isSafeInteger(value.nowServing)
        ? value.nowServing
        : null,
    appointments,
  };
}

function formatSessionDate(value: string) {
  const date = new Date(`${value}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatTime(value: string) {
  return value.slice(0, 5);
}

function formatArrival(value: string | null) {
  if (!value) return "Not checked in";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Checked in";
  return `Checked in ${new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)}`;
}

export default function DoctorConsole() {
  const [sessions, setSessions] = useState<DoctorSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [queueResult, setQueueResult] = useState<{
    sessionId: string;
    queue: DoctorQueue | null;
    error: string;
  } | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [refreshingSessionId, setRefreshingSessionId] = useState("");
  const [actingKey, setActingKey] = useState("");
  const [sessionsError, setSessionsError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchSessions() {
      try {
        const rows = parseSessions(await apiRequest<unknown>("doctor/sessions"));
        const today = dateKeyInColombo();
        rows.sort((a, b) => {
          const aUpcoming = a.sessionDate >= today;
          const bUpcoming = b.sessionDate >= today;
          if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
          const dateOrder = a.sessionDate.localeCompare(b.sessionDate);
          return dateOrder || a.startTime.localeCompare(b.startTime);
        });
        if (!active) return;
        setSessions(rows);
        setSelectedSessionId((current) => {
          if (rows.some((session) => session.sessionId === current)) return current;
          return (
            rows.find((session) => session.sessionDate === today)?.sessionId ??
            rows.find((session) => session.sessionDate >= today)?.sessionId ??
            rows[0]?.sessionId ??
            ""
          );
        });
      } catch (cause) {
        if (!active) return;
        setSessionsError(
          cause instanceof Error ? cause.message : "Unable to load your sessions."
        );
        setSessions([]);
        setSelectedSessionId("");
      } finally {
        if (active) setSessionsLoading(false);
      }
    }

    void fetchSessions();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSessionId) return;
    let active = true;

    async function fetchQueue() {
      try {
        const nextQueue = parseQueue(
          await apiRequest<unknown>(
            `doctor/sessions/${encodeURIComponent(selectedSessionId)}/queue`
          )
        );
        if (active) {
          setQueueResult({
            sessionId: selectedSessionId,
            queue: nextQueue,
            error: "",
          });
        }
      } catch (cause) {
        if (active) {
          setQueueResult({
            sessionId: selectedSessionId,
            queue: null,
            error:
              cause instanceof Error
                ? cause.message
                : "Unable to load this session's queue.",
          });
        }
      }
    }

    void fetchQueue();
    return () => {
      active = false;
    };
  }, [selectedSessionId]);

  const queue =
    queueResult?.sessionId === selectedSessionId ? queueResult.queue : null;
  const queuePage = usePagination(queue?.appointments ?? [], 10);

  useEffect(() => {
    queuePage.setPage(1);
    // Reset to the first page whenever a different session's queue is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSessionId]);
  const queueError =
    queueResult?.sessionId === selectedSessionId ? queueResult.error : "";
  const queueLoading =
    Boolean(selectedSessionId) &&
    (queueResult?.sessionId !== selectedSessionId ||
      refreshingSessionId === selectedSessionId);

  const refreshQueue = useCallback(() => {
    const sessionId = selectedSessionId;
    if (!sessionId) return;
    setRefreshingSessionId(sessionId);
    void apiRequest<unknown>(
      `doctor/sessions/${encodeURIComponent(sessionId)}/queue`
    )
      .then((response) =>
        setQueueResult({ sessionId, queue: parseQueue(response), error: "" })
      )
      .catch((cause: unknown) =>
        setQueueResult({
          sessionId,
          queue: null,
          error:
            cause instanceof Error
              ? cause.message
              : "Unable to load this session's queue.",
        })
      )
      .finally(() =>
        setRefreshingSessionId((current) =>
          current === sessionId ? "" : current
        )
      );
  }, [selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    let active = true;

    const pollTimer = window.setInterval(() => {
      if (active) refreshQueue();
    }, 20_000);

    const disconnect = connectStompSubscriptions([
      {
        destination: `/topic/sessions/${encodeURIComponent(selectedSessionId)}/queue`,
        onMessage: () => {
          if (active) refreshQueue();
        },
      },
    ]);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      disconnect();
    };
  }, [refreshQueue, selectedSessionId]);

  async function runSessionAction(action: "start" | "complete") {
    if (!selectedSessionId) return;
    setActingKey(`session:${action}`);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest<unknown>(
        `sessions/${encodeURIComponent(selectedSessionId)}/${action}`,
        { method: "PATCH" }
      );
      setActionMessage(
        action === "start" ? "Session started." : "Session completed."
      );
      setSessions((current) =>
        current.map((s) =>
          s.sessionId === selectedSessionId
            ? { ...s, status: action === "start" ? "IN_PROGRESS" : "COMPLETED" }
            : s
        )
      );
      refreshQueue();
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Unable to update session."
      );
    } finally {
      setActingKey("");
    }
  }

  async function runAppointmentAction(
    appointmentId: string,
    action: "accept" | "decline" | "arrive" | "start" | "complete" | "complete-and-advance" | "no-show"
  ) {
    setActingKey(`${appointmentId}:${action}`);
    setActionError("");
    setActionMessage("");
    try {
      const result = await apiRequest<unknown>(
        `doctor/appointments/${encodeURIComponent(appointmentId)}/${action}`,
        { method: "PATCH" }
      );
      if (action === "complete-and-advance" && isRecord(result)) {
        setActionMessage(
          isRecord(result.next)
            ? "Consultation completed and the next patient was called."
            : result.paymentRequired === true
              ? "Consultation completed. Next patient requires payment before starting."
              : "Consultation completed."
        );
      } else {
        const labels: Record<typeof action, string> = {
          accept: "Appointment accepted.",
          decline: "Appointment declined.",
          arrive: "Patient marked arrived.",
          start: "Consultation started.",
          complete: "Consultation completed.",
          "complete-and-advance": "Consultation completed.",
          "no-show": "Appointment marked as no-show.",
        };
        setActionMessage(labels[action]);
      }
      refreshQueue();
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Unable to update appointment."
      );
    } finally {
      setActingKey("");
    }
  }

  const selectedSession = sessions.find(
    (session) => session.sessionId === selectedSessionId
  );
  const completedCount =
    queue?.appointments.filter((appointment) => appointment.status === "COMPLETED")
      .length ?? null;
  const waitingCount =
    queue?.appointments.filter((appointment) =>
      ["BOOKED", "ARRIVED"].includes(appointment.status)
    ).length ?? null;
  const doctorName = selectedSession?.doctorName;
  const displayName = doctorName
    ? doctorName.startsWith("Dr.")
      ? doctorName
      : `Dr. ${doctorName}`
    : "Your session";

  const sessionOptions = useMemo(
    () =>
      sessions.map((session) => ({
        ...session,
        label: `${formatSessionDate(session.sessionDate)} · ${formatTime(session.startTime)}–${formatTime(session.endTime)} · ${session.consultationType === "ONLINE" ? "Online" : "Physical"}`,
      })),
    [sessions]
  );

  return (
    <Workspace
      role="doctor"
      title="Doctor console"
      description="Review today’s sessions and manage your patient queue."
    >
      <section className="workspace-section doctor-console" id="patient-list">
        <div className="doctor-console__hero">
          <div>
            <p className="doctor-console__welcome">TODAY’S SESSIONS</p>
            <h2>{displayName}{selectedSession?.specialisation ? ` · ${selectedSession.specialisation}` : ""}</h2>
            <p>
              {selectedSession
                ? `${formatSessionDate(selectedSession.sessionDate)} · ${formatTime(selectedSession.startTime)}–${formatTime(selectedSession.endTime)} · ${selectedSession.consultationType === "ONLINE" ? "Online" : selectedSession.roomNumber ? `Room ${selectedSession.roomNumber}` : "Physical"}${selectedSession.minutesPerPatient ? ` · ${selectedSession.minutesPerPatient} min per patient` : ""}`
                : "Choose a session to open its live queue."}
            </p>
          </div>
          <label className="doctor-console__selector">
            Session
            <select
              className="field"
              value={selectedSessionId}
              onChange={(event) => setSelectedSessionId(event.target.value)}
              disabled={sessionsLoading || sessions.length === 0}
            >
              <option value="">
                {sessionsLoading ? "Loading sessions…" : "Select a session"}
              </option>
              {sessionOptions.map((session) => (
                <option key={session.sessionId} value={session.sessionId}>
                  {session.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="workspace-metric-grid doctor-console__metrics">
          <article className="workspace-metric">
            <p>Booked</p>
            <strong>{queue ? queue.appointments.length : "—"}</strong>
          </article>
          <article className="workspace-metric">
            <p>Completed</p>
            <strong>{completedCount ?? "—"}</strong>
          </article>
          <article className="workspace-metric">
            <p>In consultation</p>
            <strong>{queue?.nowServing ? `#${queue.nowServing}` : "—"}</strong>
          </article>
          <article className="workspace-metric">
            <p>Waiting</p>
            <strong>{waitingCount ?? "—"}</strong>
          </article>
        </div>

        <div className="doctor-console__toolbar">
          <button
            className="primary-button"
            type="button"
            onClick={refreshQueue}
            disabled={!selectedSessionId || queueLoading}
          >
            {queueLoading ? "Refreshing…" : "Refresh queue"}
          </button>
          {queue?.status === "OPEN" && (
            <button
              className="secondary-button"
              type="button"
              disabled={Boolean(actingKey)}
              onClick={() => void runSessionAction("start")}
            >
              {actingKey === "session:start" ? "Starting…" : "Start session"}
            </button>
          )}
          {queue?.status === "IN_PROGRESS" && (
            <button
              className="secondary-button"
              type="button"
              disabled={Boolean(actingKey)}
              onClick={() => void runSessionAction("complete")}
            >
              {actingKey === "session:complete" ? "Ending…" : "End session"}
            </button>
          )}
          {queue && (
            <span className="workspace-status" data-status={queue.status}>
              {queue.status.replaceAll("_", " ")}
            </span>
          )}
          {queueLoading && (
            <span role="status" className="muted">Loading queue…</span>
          )}
        </div>

        {actionError && <p className="workspace-inline-error" role="alert">{actionError}</p>}
        {actionMessage && <p className="workspace-inline-success" role="status">{actionMessage}</p>}
        {sessionsError && <p className="workspace-inline-error" role="alert">{sessionsError}</p>}
        {queueError && <p className="workspace-inline-error" role="alert">{queueError}</p>}
        {!sessionsLoading && !sessionsError && sessions.length === 0 && (
          <p className="workspace-empty">You have no sessions scheduled.</p>
        )}

        {queue && (
          <div className="workspace-table-wrap">
            <table className="workspace-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Patient</th>
                  <th>Type</th>
                  <th>Check-in</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Consultation</th>
                </tr>
              </thead>
              <tbody>
                {queuePage.pageItems.map((appointment) => (
                  <tr key={appointment.appointmentId}>
                    <td className="workspace-table__primary">#{appointment.appointmentNumber}</td>
                    <td className="workspace-table__primary">{appointment.patientName}</td>
                    <td>{appointment.consultationType === "ONLINE" ? "Online" : "Physical"}</td>
                    <td>{formatArrival(appointment.arrivedAt)}</td>
                    <td>
                      <span className="workspace-status" data-status={appointment.status}>
                        {appointment.status.replaceAll("_", " ")}
                      </span>
                      {appointment.acceptanceStatus === "ACCEPTED" && (
                        <span className="workspace-status workspace-status--accepted">Accepted</span>
                      )}
                    </td>
                    <td>{appointment.paymentStatus.replaceAll("_", " ")}</td>
                    <td>
                      <div className="flex flex-wrap gap-2">
                        {["BOOKED", "ARRIVED"].includes(appointment.status) &&
                          appointment.acceptanceStatus === "PENDING" && (
                            <>
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={Boolean(actingKey)}
                                onClick={() => void runAppointmentAction(appointment.appointmentId, "accept")}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={Boolean(actingKey)}
                                onClick={() => void runAppointmentAction(appointment.appointmentId, "decline")}
                              >
                                Decline
                              </button>
                            </>
                          )}
                        {appointment.consultationType === "PHYSICAL" &&
                          appointment.status === "BOOKED" && (
                            <button
                              type="button"
                              className="secondary-button"
                              disabled={Boolean(actingKey)}
                              onClick={() => void runAppointmentAction(appointment.appointmentId, "arrive")}
                            >
                              Arrived
                            </button>
                          )}
                        {appointment.paymentStatus === "PAID" &&
                          (appointment.consultationType === "ONLINE"
                            ? appointment.status === "BOOKED"
                            : appointment.status === "ARRIVED") && (
                            <button
                              type="button"
                              className="primary-button"
                              disabled={Boolean(actingKey)}
                              onClick={() => void runAppointmentAction(appointment.appointmentId, "start")}
                            >
                              Start
                            </button>
                          )}
                        {appointment.status === "IN_CONSULTATION" && (
                          <>
                            <button
                              type="button"
                              className="primary-button"
                              disabled={Boolean(actingKey)}
                              onClick={() => void runAppointmentAction(appointment.appointmentId, "complete-and-advance")}
                            >
                              Complete &amp; next
                            </button>
                            <button
                              type="button"
                              className="secondary-button"
                              disabled={Boolean(actingKey)}
                              onClick={() => void runAppointmentAction(appointment.appointmentId, "complete")}
                            >
                              Complete
                            </button>
                          </>
                        )}
                        {["BOOKED", "ARRIVED"].includes(appointment.status) && (
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={Boolean(actingKey)}
                            onClick={() => void runAppointmentAction(appointment.appointmentId, "no-show")}
                          >
                            No-show
                          </button>
                        )}
                        <Link
                          className="secondary-button"
                          href={`/doctor/consultation?appointmentId=${encodeURIComponent(appointment.appointmentId)}`}
                        >
                          Open room
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {queue.appointments.length === 0 && (
              <p className="workspace-empty">No patients have booked this session yet.</p>
            )}
            <Pagination
              page={queuePage.page}
              totalPages={queuePage.totalPages}
              onChange={queuePage.setPage}
            />
          </div>
        )}
      </section>
    </Workspace>
  );
}
