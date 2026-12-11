"use client";

import { useEffect, useState, type FormEvent } from "react";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type ManagerSession = {
  sessionId?: string;
  id?: string;
  doctorId?: string | null;
  doctorName?: string | null;
  specialisation?: string | null;
  roomId?: string | null;
  sessionDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  consultationType?: string | null;
  roomNumber?: string | null;
  nowServing?: number | null;
  nextNumber?: number | null;
  remainingAppointments?: number | null;
  maxAppointments?: number | null;
  minutesPerPatient?: number | null;
  feeLkr?: number | string | null;
  delayMinutes?: number | null;
  status?: string | null;
};

type DoctorOption = {
  doctorId: string;
  firstName: string;
  lastName: string;
  available: boolean;
};

type RoomOption = {
  id: string;
  roomNumber: string;
  name: string;
  active: boolean;
  roomType: string;
};

type SessionForm = {
  doctorId: string;
  roomId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  maxAppointments: string;
  minutesPerPatient: string;
  feeLkr: string;
};

const PAGE_SIZE = 25;

function clinicTodayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatTime(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "—";
}

function QueueStrip({ live }: { live: number }) {
  const start = Math.max(1, live - 3);
  const end = start + 6;
  const numbers = Array.from({ length: end - start + 1 }, (_, index) => start + index);

  return (
    <div
      className="inline-flex flex-wrap items-center gap-2 mt-2 px-2 py-1.5 rounded-xl bg-sky-50 border border-sky-200 shadow-sm"
      role="img"
      aria-label={`Live queue ${live}`}
    >
      {numbers.map((value) => {
        const isLive = value === live;
        return (
          <span
            key={value}
            className={`inline-flex shrink-0 items-center justify-center rounded-full border ${
              isLive
                ? "h-9 w-9 text-[10px] font-extrabold border-red-600 bg-red-600 text-white shadow-sm"
                : "h-8 w-8 text-[11px] font-bold border-slate-200 bg-white text-slate-600 shadow-sm"
            }`}
            style={
              isLive
                ? {
                    backgroundColor: "#ff0000",
                    borderColor: "#ff0000",
                    color: "#fff",
                  }
                : undefined
            }
            aria-hidden="true"
          >
            {value}
          </span>
        );
      })}
    </div>
  );
}

function QueueCell({ session }: { session: ManagerSession }) {
  const nowServing = session.nowServing ?? null;
  const nextNumber = session.nextNumber ?? null;

  if (nowServing == null && nextNumber == null) {
    return <span className="text-xs font-medium text-slate-500">—</span>;
  }

  if (session.status === "COMPLETED") {
    return <span className="text-xs font-medium text-slate-500">Completed</span>;
  }

  if (session.status === "CANCELLED") {
    return <span className="text-xs font-medium text-rose-600">Cancelled</span>;
  }

  const live = nowServing ?? nextNumber ?? 1;
  const badge =
    nowServing != null ? (
      <span className="inline-flex w-fit items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-extrabold bg-amber-50 text-amber-900 border border-amber-300 shadow-sm">
        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
        Now serving #{nowServing}
      </span>
    ) : session.status === "IN_PROGRESS" ? (
      <span className="inline-flex w-fit items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-bold bg-purple-100 text-purple-800 border border-purple-200 shadow-sm">
        In queue: #{nextNumber ?? 1}
      </span>
    ) : (
      <span className="inline-flex w-fit items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-bold bg-sky-100 text-sky-800 border border-sky-200 shadow-sm">
        Starts at #{nextNumber ?? 1}
      </span>
    );

  return (
    <div className="grid gap-1">
      {badge}
      <QueueStrip live={live} />
    </div>
  );
}

const weekLabels: Record<number, string> = {
  1: "Next week",
  2: "2 weeks",
  3: "3 weeks",
  4: "4 weeks",
  5: "5 weeks",
  26: "6 months",
};

export default function ManagerSessions() {
  const [from, setFrom] = useState(clinicTodayISO);
  const [rangeWeeks, setRangeWeeks] = useState(1);
  const [page, setPage] = useState(0);
  const [sessions, setSessions] = useState<ManagerSession[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState("");
  const [sessionForm, setSessionForm] = useState<SessionForm>({
    doctorId: "",
    roomId: "",
    sessionDate: clinicTodayISO(),
    startTime: "09:00",
    endTime: "10:00",
    consultationType: "PHYSICAL",
    maxAppointments: "10",
    minutesPerPatient: "10",
    feeLkr: "0",
  });
  const [actionId, setActionId] = useState("");
  const [cancellingSession, setCancellingSession] = useState("");
  const [cancellationReason, setCancellationReason] = useState("");
  const [delayMinutes, setDelayMinutes] = useState<Record<string, string>>({});
  const [actionMessage, setActionMessage] = useState("");

  const to = addDays(from, rangeWeeks * 7 - 1);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiRequest<DoctorOption[]>("doctors", { signal: controller.signal }),
      apiRequest<RoomOption[]>("rooms", { signal: controller.signal }),
    ])
      .then(([doctorRows, roomRows]) => {
        if (controller.signal.aborted) return;
        setDoctors(Array.isArray(doctorRows) ? doctorRows : []);
        setRooms(Array.isArray(roomRows) ? roomRows : []);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogError(
          cause instanceof Error
            ? `Could not load doctors and rooms: ${cause.message}`
            : "Could not load doctors and rooms."
        );
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<PagedResponse<ManagerSession>>(
      `sessions/manage?from=${from}&to=${to}&page=${page}&size=${PAGE_SIZE}`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setSessions(Array.isArray(response?.content) ? response.content : []);
        setTotalElements(response?.totalElements ?? 0);
        setTotalPages(response?.totalPages ?? 0);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setSessions([]);
        setTotalElements(0);
        setTotalPages(0);
        setError(
          cause instanceof Error
            ? `Could not load sessions: ${cause.message}`
            : "Could not load sessions."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [from, to, page, reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  function changeFrom(value: string) {
    setLoading(true);
    setError("");
    setFrom(value || clinicTodayISO());
    setPage(0);
  }

  function changeRange(value: string) {
    setLoading(true);
    setError("");
    setRangeWeeks(Number(value) || 1);
    setPage(0);
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  function openCreateSession() {
    setEditingSessionId("");
    setSessionForm({
      doctorId: doctors.find((doctor) => doctor.available)?.doctorId ?? "",
      roomId: rooms.find((room) => room.active && room.roomType === "CONSULTATION")?.id ?? "",
      sessionDate: from,
      startTime: "09:00",
      endTime: "10:00",
      consultationType: "PHYSICAL",
      maxAppointments: "10",
      minutesPerPatient: "10",
      feeLkr: "0",
    });
    setShowSessionForm(true);
    setActionMessage("");
  }

  function editSession(session: ManagerSession) {
    const id = session.sessionId || session.id;
    if (!id) return;
    setEditingSessionId(id);
    setSessionForm({
      doctorId: session.doctorId ?? "",
      roomId: session.roomId ?? "",
      sessionDate: session.sessionDate ?? from,
      startTime: formatTime(session.startTime),
      endTime: formatTime(session.endTime),
      consultationType: session.consultationType === "ONLINE" ? "ONLINE" : "PHYSICAL",
      maxAppointments: String(session.maxAppointments ?? 10),
      minutesPerPatient: String(session.minutesPerPatient ?? 10),
      feeLkr: String(session.feeLkr ?? "0"),
    });
    setShowSessionForm(true);
    setActionMessage("");
  }

  async function saveSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sessionForm.startTime >= sessionForm.endTime) {
      setError("The session end time must be later than its start time.");
      return;
    }
    if (sessionForm.consultationType === "PHYSICAL" && !sessionForm.roomId) {
      setError("Select an active consultation room for a physical session.");
      return;
    }
    const maxAppointments = Number(sessionForm.maxAppointments);
    if (
      !Number.isInteger(maxAppointments) ||
      maxAppointments < 1 ||
      maxAppointments > 60
    ) {
      setError("Maximum patients must be a whole number between 1 and 60.");
      return;
    }
    const minutesPerPatient = Number(sessionForm.minutesPerPatient);
    if (
      !Number.isInteger(minutesPerPatient) ||
      minutesPerPatient < 5 ||
      minutesPerPatient > 30
    ) {
      setError("Minutes per patient must be a whole number between 5 and 30.");
      return;
    }
    const feeLkr = Number(sessionForm.feeLkr);
    if (!Number.isFinite(feeLkr) || feeLkr < 0) {
      setError("The consultation fee must be a number of 0 or more.");
      return;
    }

    setActionId("session");
    setError("");
    setActionMessage("");
    const payload = {
      doctorId: sessionForm.doctorId,
      roomId: sessionForm.consultationType === "PHYSICAL" ? sessionForm.roomId : null,
      sessionDate: sessionForm.sessionDate,
      startTime: sessionForm.startTime,
      endTime: sessionForm.endTime,
      consultationType: sessionForm.consultationType,
      maxAppointments,
      minutesPerPatient,
      feeLkr,
    };
    try {
      await apiRequest(
        editingSessionId ? `sessions/${editingSessionId}` : "sessions",
        {
          method: editingSessionId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );
      setActionMessage(editingSessionId ? "Session updated." : "Session scheduled.");
      setShowSessionForm(false);
      setEditingSessionId("");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to save the session.");
    } finally {
      setActionId("");
    }
  }

  async function cancelSession() {
    if (!cancellingSession || !cancellationReason.trim()) {
      setError("Enter a reason before cancelling the session.");
      return;
    }
    setActionId(cancellingSession);
    setError("");
    setActionMessage("");
    try {
      await apiRequest(`sessions/${cancellingSession}/cancel`, {
        method: "PATCH",
        body: JSON.stringify({ reason: cancellationReason.trim() }),
      });
      setActionMessage("Session cancelled.");
      setCancellingSession("");
      setCancellationReason("");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to cancel the session.");
    } finally {
      setActionId("");
    }
  }

  async function saveDelay(sessionId: string) {
    const minutes = Number(delayMinutes[sessionId] ?? "0");
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 480) {
      setError("Delay must be a whole number of minutes between 0 and 480.");
      return;
    }
    setActionId(sessionId);
    setError("");
    setActionMessage("");
    try {
      await apiRequest(`sessions/${sessionId}/delay`, {
        method: "PATCH",
        body: JSON.stringify({ delayMinutes: minutes }),
      });
      setActionMessage("Session delay updated.");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to update the session delay.");
    } finally {
      setActionId("");
    }
  }

  return (
    <Workspace
      role="manager"
      title="Manage Sessions"
      description="Create and manage hospital channelling sessions."
    >
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Scheduled and active sessions</h2>
            <p className="mt-1 text-xs text-slate-500">
              Live hospital sessions across the selected date range
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="primary-button px-3 py-1.5 text-sm"
              onClick={openCreateSession}
            >
              Schedule session
            </button>
            <button
              type="button"
              className="secondary-button px-3 py-1.5 text-sm"
              onClick={reload}
            >
              🔄 Refresh sessions
            </button>
          </div>
        </div>

        {catalogError && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {catalogError}
          </p>
        )}
        {actionMessage && (
          <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
            {actionMessage}
          </p>
        )}

        {showSessionForm && (
          <form onSubmit={saveSession} className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
            <h3 className="font-bold">
              {editingSessionId ? "Update session" : "Schedule a new session"}
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="grid gap-1 text-sm font-medium">
                Doctor
                <select
                  required
                  value={sessionForm.doctorId}
                  onChange={(event) => setSessionForm({ ...sessionForm, doctorId: event.target.value })}
                  className="field"
                >
                  <option value="">Select a doctor</option>
                  {doctors
                    .filter((doctor) => doctor.available || doctor.doctorId === sessionForm.doctorId)
                    .map((doctor) => (
                      <option key={doctor.doctorId} value={doctor.doctorId}>
                        Dr. {doctor.firstName} {doctor.lastName}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Session date
                <input
                  required
                  type="date"
                  min={clinicTodayISO()}
                  value={sessionForm.sessionDate}
                  onChange={(event) => setSessionForm({ ...sessionForm, sessionDate: event.target.value })}
                  className="field"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Consultation type
                <select
                  value={sessionForm.consultationType}
                  onChange={(event) => setSessionForm({
                    ...sessionForm,
                    consultationType: event.target.value as "PHYSICAL" | "ONLINE",
                    roomId: event.target.value === "ONLINE" ? "" : sessionForm.roomId,
                  })}
                  className="field"
                >
                  <option value="PHYSICAL">Physical</option>
                  <option value="ONLINE">Online</option>
                </select>
              </label>
              {sessionForm.consultationType === "PHYSICAL" && (
                <label className="grid gap-1 text-sm font-medium">
                  Consultation room
                  <select
                    required
                    value={sessionForm.roomId}
                    onChange={(event) => setSessionForm({ ...sessionForm, roomId: event.target.value })}
                    className="field"
                  >
                    <option value="">Select a room</option>
                    {rooms
                      .filter((room) => (room.active && room.roomType === "CONSULTATION") || room.id === sessionForm.roomId)
                      .map((room) => (
                        <option key={room.id} value={room.id}>
                          {room.roomNumber} · {room.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label className="grid gap-1 text-sm font-medium">
                Start time
                <input required type="time" value={sessionForm.startTime} onChange={(event) => setSessionForm({ ...sessionForm, startTime: event.target.value })} className="field" />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                End time
                <input required type="time" value={sessionForm.endTime} onChange={(event) => setSessionForm({ ...sessionForm, endTime: event.target.value })} className="field" />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Maximum appointments
                <input required type="number" min="1" max="60" step="1" value={sessionForm.maxAppointments} onChange={(event) => setSessionForm({ ...sessionForm, maxAppointments: event.target.value })} className="field" />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Minutes per patient
                <input required type="number" min="5" max="30" step="1" value={sessionForm.minutesPerPatient} onChange={(event) => setSessionForm({ ...sessionForm, minutesPerPatient: event.target.value })} className="field" />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Consultation fee (LKR)
                <input required type="number" min="0" step="0.01" value={sessionForm.feeLkr} onChange={(event) => setSessionForm({ ...sessionForm, feeLkr: event.target.value })} className="field" />
              </label>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" className="primary-button" disabled={actionId === "session" || doctors.length === 0 || (sessionForm.consultationType === "PHYSICAL" && rooms.length === 0)}>
                {actionId === "session" ? "Saving…" : editingSessionId ? "Save session" : "Schedule session"}
              </button>
              <button type="button" className="secondary-button" onClick={() => { setShowSessionForm(false); setEditingSessionId(""); }}>
                Close
              </button>
            </div>
          </form>
        )}

        {cancellingSession && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
            <h3 className="font-bold text-rose-900">Confirm session cancellation</h3>
            <label className="mt-3 block text-sm font-medium text-rose-900">
              Cancellation reason
              <textarea
                required
                maxLength={500}
                value={cancellationReason}
                onChange={(event) => setCancellationReason(event.target.value)}
                className="field mt-1 min-h-20"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <button type="button" className="primary-button bg-rose-700 hover:bg-rose-800" disabled={actionId === cancellingSession} onClick={() => void cancelSession()}>
                {actionId === cancellingSession ? "Cancelling…" : "Confirm cancellation"}
              </button>
              <button type="button" className="secondary-button" onClick={() => { setCancellingSession(""); setCancellationReason(""); }}>
                Keep session
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
            Sessions from
            <input
              type="date"
              value={from}
              onChange={(event) => changeFrom(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold uppercase text-slate-500">
            Sessions for
            <select
              value={rangeWeeks}
              onChange={(event) => changeRange(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              {Object.entries(weekLabels).map(([weeks, label]) => (
                <option key={weeks} value={weeks}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="pb-2 text-xs text-slate-500">
            {from} – {to}
          </p>
        </div>

        {loading && (
          <p className="mt-5 text-slate-500">
            <LoadingIndicator label="Loading hospital sessions..." />
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button mt-3 px-3 py-1.5 text-sm"
              onClick={reload}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <DataStatus
            count={sessions.length}
            noun={sessions.length === 1 ? "session" : "sessions"}
            className="mt-5 text-sm text-slate-500"
            emptyMessage="No sessions are scheduled in this range."
          />
        )}

        {!loading && !error && sessions.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="mt-2 w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">Date &amp; Time</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 pr-3">Current Queue #</th>
                  <th className="py-2 pr-3 text-right">Spots</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Manage</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <tr
                    key={session.sessionId || session.id}
                    className="border-b last:border-0"
                  >
                    <td className="py-3 pr-3 font-semibold">
                      {session.doctorName
                        ? `Dr. ${session.doctorName}`
                        : "Doctor"}
                      <span className="block text-xs font-normal text-slate-500">
                        {session.specialisation || "General"}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {session.sessionDate || "—"}
                      <span className="block text-xs text-slate-500">
                        {formatTime(session.startTime)} –{" "}
                        {formatTime(session.endTime)}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {session.consultationType || "—"}
                    </td>
                    <td className="py-3 pr-3">
                      {session.roomNumber ||
                        (session.consultationType === "ONLINE"
                          ? "Online Room"
                          : "—")}
                    </td>
                    <td className="py-3 pr-3">
                      <QueueCell session={session} />
                    </td>
                    <td className="py-3 pr-3 text-right">
                      {session.remainingAppointments ?? "—"} /{" "}
                      {session.maxAppointments ?? "—"}
                    </td>
                    <td className="py-3">{session.status || "—"}</td>
                    <td className="py-3">
                      <div className="flex min-w-44 flex-col items-start gap-2">
                        {["SCHEDULED", "OPEN"].includes(session.status ?? "") && (
                          <button
                            type="button"
                            className="secondary-button px-2 py-1 text-xs"
                            onClick={() => editSession(session)}
                          >
                            Edit
                          </button>
                        )}
                        {["SCHEDULED", "OPEN", "IN_PROGRESS"].includes(session.status ?? "") && (
                          <div className="flex items-center gap-1">
                            <input
                              aria-label={`Delay minutes for ${session.doctorName ?? "session"}`}
                              type="number"
                              min="0"
                              max="480"
                              step="1"
                              value={delayMinutes[session.sessionId || session.id || ""] ?? String(session.delayMinutes ?? 0)}
                              onChange={(event) => setDelayMinutes({
                                ...delayMinutes,
                                [session.sessionId || session.id || ""]: event.target.value,
                              })}
                              className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                            <button
                              type="button"
                              className="secondary-button px-2 py-1 text-xs"
                              disabled={actionId === (session.sessionId || session.id)}
                              onClick={() => {
                                const id = session.sessionId || session.id;
                                if (id) void saveDelay(id);
                              }}
                            >
                              Set delay
                            </button>
                          </div>
                        )}
                        {!["CANCELLED", "COMPLETED"].includes(session.status ?? "") && (
                          <button
                            type="button"
                            className="text-xs font-semibold text-rose-700 hover:underline"
                            onClick={() => {
                              const id = session.sessionId || session.id;
                              if (id) {
                                setCancellingSession(id);
                                setCancellationReason("");
                              }
                            }}
                          >
                            Cancel session
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!error && (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalElements={totalElements}
            totalPages={totalPages}
            onPageChange={changePage}
            label="sessions"
          />
        )}
      </section>
    </Workspace>
  );
}
