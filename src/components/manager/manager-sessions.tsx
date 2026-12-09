"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import SearchableSelect from "@/components/common/searchable-select";
import { CLINIC_SLOTS, sessionPeriod } from "@/lib/clinic-schedule";
import { dateKeyInColombo } from "@/lib/dates";

type Doctor = { doctorId: string; firstName: string; lastName: string };
type Room = { id: string; roomNumber: string; name: string; active: boolean };
type ManagerSession = {
  sessionId: string;
  doctorId: string;
  doctorName: string;
  doctorAvailable: boolean;
  specialisation: string;
  roomId: string | null;
  roomNumber: string | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  maxAppointments: number;
  remainingAppointments: number;
  minutesPerPatient: number;
  feeLkr: number;
  delayMinutes: number;
  status: string;
  nowServing: number | null;
  nextNumber: number | null;
};
type Page<T> = {
  content: T[];
  page: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};
type SessionForm = {
  doctorId: string;
  roomId: string;
  sessionDate: string;
  coverage: "FULL_DAY" | "MORNING_ONLY" | "AFTERNOON_ONLY";
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  maxAppointments: string;
  minutesPerPatient: string;
  feeLkr: string;
};
type Filters = { from: string; to: string; status: string };

const emptyForm = (date: string): SessionForm => ({
  doctorId: "",
  roomId: "",
  sessionDate: date,
  coverage: "FULL_DAY",
  startTime: "07:00",
  endTime: "12:30",
  consultationType: "PHYSICAL",
  maxAppointments: "20",
  minutesPerPatient: "5",
  feeLkr: "0",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePage<T>(
  value: unknown,
  parseItem: (row: Record<string, unknown>) => T,
  label: string
): Page<T> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.content) ||
    typeof value.page !== "number" ||
    typeof value.totalPages !== "number" ||
    typeof value.first !== "boolean" ||
    typeof value.last !== "boolean"
  ) {
    throw new Error(`The backend returned invalid ${label} data.`);
  }
  return {
    content: value.content.map((item) => {
      if (!isRecord(item)) throw new Error(`The backend returned invalid ${label} data.`);
      return parseItem(item);
    }),
    page: value.page,
    totalPages: value.totalPages,
    first: value.first,
    last: value.last,
  };
}

function parseSession(row: Record<string, unknown>): ManagerSession {
  if (
    typeof row.sessionId !== "string" ||
    typeof row.doctorId !== "string" ||
    typeof row.sessionDate !== "string" ||
    typeof row.startTime !== "string" ||
    typeof row.endTime !== "string" ||
    typeof row.status !== "string" ||
    (row.consultationType !== "PHYSICAL" && row.consultationType !== "ONLINE") ||
    typeof row.maxAppointments !== "number" ||
    typeof row.remainingAppointments !== "number" ||
    typeof row.minutesPerPatient !== "number" ||
    typeof row.feeLkr !== "number" ||
    typeof row.delayMinutes !== "number"
  ) {
    throw new Error("The backend returned an incomplete session row.");
  }
  return {
    sessionId: row.sessionId,
    doctorId: row.doctorId,
    doctorName: typeof row.doctorName === "string" ? row.doctorName : "Doctor",
    doctorAvailable: row.doctorAvailable === true,
    specialisation: typeof row.specialisation === "string" ? row.specialisation : "",
    roomId: typeof row.roomId === "string" ? row.roomId : null,
    roomNumber: typeof row.roomNumber === "string" ? row.roomNumber : null,
    sessionDate: row.sessionDate,
    startTime: row.startTime,
    endTime: row.endTime,
    consultationType: row.consultationType,
    maxAppointments: row.maxAppointments,
    remainingAppointments: row.remainingAppointments,
    minutesPerPatient: row.minutesPerPatient,
    feeLkr: row.feeLkr,
    delayMinutes: row.delayMinutes,
    status: row.status,
    nowServing:
      typeof row.nowServing === "number" ? row.nowServing : null,
    nextNumber:
      typeof row.nextNumber === "number" ? row.nextNumber : null,
  };
}

function parseDoctors(value: unknown): Doctor[] {
  if (!Array.isArray(value)) throw new Error("The backend returned invalid doctor data.");
  return value.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.doctorId !== "string" ||
      typeof row.firstName !== "string" ||
      typeof row.lastName !== "string"
    ) {
      throw new Error("The backend returned an incomplete doctor row.");
    }
    return { doctorId: row.doctorId, firstName: row.firstName, lastName: row.lastName };
  });
}

function parseRooms(value: unknown): Room[] {
  if (!Array.isArray(value)) throw new Error("The backend returned invalid room data.");
  return value.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.id !== "string" ||
      typeof row.roomNumber !== "string" ||
      typeof row.name !== "string" ||
      typeof row.active !== "boolean"
    ) {
      throw new Error("The backend returned an incomplete room row.");
    }
    return { id: row.id, roomNumber: row.roomNumber, name: row.name, active: row.active };
  });
}

function sessionTime(value: string) {
  return value.slice(0, 5);
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default function ManagerSessionManagement() {
  const [initialDate] = useState(() => dateKeyInColombo());
  const [filters, setFilters] = useState<Filters>({
    from: initialDate,
    to: initialDate,
    status: "",
  });
  const [draftFilters, setDraftFilters] = useState(filters);
  const [rows, setRows] = useState<ManagerSession[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [first, setFirst] = useState(true);
  const [last, setLast] = useState(true);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [form, setForm] = useState<SessionForm>(() => emptyForm(initialDate));
  const [editingId, setEditingId] = useState("");
  const [cancelSessionId, setCancelSessionId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchSessions = useCallback(async (activeFilters: Filters, pageNumber: number) => {
    const query = new URLSearchParams({
      from: activeFilters.from,
      to: activeFilters.to,
      page: String(pageNumber),
      size: "25",
    });
    if (activeFilters.status) query.set("status", activeFilters.status);
    return parsePage(
      await apiRequest<unknown>(`sessions/manage?${query}`),
      parseSession,
      "session"
    );
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchSessions(filters, page);
      setRows(result.content);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setFirst(result.first);
      setLast(result.last);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load sessions.");
    } finally {
      setLoading(false);
    }
  }, [fetchSessions, filters, page]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<unknown>("doctors").then(parseDoctors),
      apiRequest<unknown>("rooms").then(parseRooms),
    ])
      .then(([doctorRows, roomRows]) => {
        if (active) {
          setDoctors(doctorRows);
          setRooms(roomRows);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load doctors and rooms.");
        }
      })
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchSessions(filters, page)
      .then((sessionPage) => {
        if (active) {
          setRows(sessionPage.content);
          setPage(sessionPage.page);
          setTotalPages(sessionPage.totalPages);
          setFirst(sessionPage.first);
          setLast(sessionPage.last);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load sessions.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSessions, filters, page]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftFilters.from || !draftFilters.to || draftFilters.from > draftFilters.to) {
      setError("Choose a valid date range; the start date must not follow the end date.");
      return;
    }
    setError("");
    setLoading(true);
    setPage(0);
    setFilters({ ...draftFilters });
  }

  function changeForm<K extends keyof SessionForm>(key: K, value: SessionForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!form.doctorId) {
      setError("Select a doctor for this session.");
      return;
    }
    if (editingId && !sessionPeriod(form.startTime, form.endTime)) {
      setError(
        "Choose one of the published clinic slots: 07:00–12:30 or 13:30–15:00. No numbers are issued during the 12:30–13:30 break."
      );
      return;
    }
    if (editingId && form.endTime <= form.startTime) {
      setError("The session end time must be after its start time.");
      return;
    }
    if (form.consultationType === "PHYSICAL" && !form.roomId) {
      setError("Select an active room for a physical session.");
      return;
    }
    const maximum = Number(form.maxAppointments);
    const minutesPerPatient = Number(form.minutesPerPatient);
    const fee = Number(form.feeLkr);
    if (!Number.isInteger(maximum) || maximum < 1 || maximum > 30 || !Number.isInteger(minutesPerPatient) || minutesPerPatient !== 5 || !Number.isFinite(fee) || fee < 0) {
      setError("Capacity must be 1–30 per slot, minutes per patient exactly 5, and fee must be non-negative.");
      return;
    }
    setSaving(true);
    try {
      const sessionDetails = {
            doctorId: form.doctorId,
            roomId: form.consultationType === "PHYSICAL" ? form.roomId : null,
            sessionDate: form.sessionDate,
            consultationType: form.consultationType,
            maxAppointments: maximum,
            minutesPerPatient,
            feeLkr: fee,
      };
      if (editingId) {
        await apiRequest<unknown>(`sessions/${encodeURIComponent(editingId)}`, {
          method: "PUT",
          body: JSON.stringify({
            ...sessionDetails,
            startTime: form.startTime,
            endTime: form.endTime,
          }),
        });
        setMessage("Session updated.");
      } else {
        await apiRequest<unknown>("sessions/day", {
          method: "POST",
          body: JSON.stringify({
            ...sessionDetails,
            coverage: form.coverage,
          }),
        });
        setMessage(
          form.coverage === "FULL_DAY"
            ? "Full-day schedule created with morning and afternoon slots."
            : `${form.coverage === "MORNING_ONLY" ? "Morning" : "Afternoon"} half-day schedule created.`
        );
      }
      setEditingId("");
      setForm(emptyForm(initialDate));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the session.");
    } finally {
      setSaving(false);
    }
  }

  async function updateSessionStatus(
    sessionId: string,
    action: "open" | "delay",
    delayMinutes?: number
  ) {
    const row = rows.find((item) => item.sessionId === sessionId);
    if (!row) return;
    setError("");
    setMessage("");
    try {
      if (action === "open") {
        await apiRequest<unknown>(`sessions/${encodeURIComponent(sessionId)}/open`, {
          method: "PATCH",
        });
        setMessage("Bookings are now open for this session.");
      } else {
        if (
          delayMinutes === undefined ||
          !Number.isInteger(delayMinutes) ||
          delayMinutes < 0
        ) {
          setError("Enter a non-negative whole-number delay.");
          return;
        }
        await apiRequest<unknown>(`sessions/${encodeURIComponent(sessionId)}/delay`, {
          method: "PATCH",
          body: JSON.stringify({ delayMinutes }),
        });
        setMessage("Session delay updated.");
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this session.");
    }
  }

  async function confirmCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelSessionId || !cancelReason.trim()) {
      setError("Enter a cancellation reason.");
      return;
    }
    setError("");
    setMessage("");
    try {
      await apiRequest<unknown>(
        `sessions/${encodeURIComponent(cancelSessionId)}/cancel`,
        {
          method: "PATCH",
          body: JSON.stringify({ reason: cancelReason.trim() }),
        }
      );
      setCancelSessionId("");
      setCancelReason("");
      setMessage("Session cancelled. Existing appointment history is retained.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to cancel this session.");
    }
  }

  function editSession(session: ManagerSession) {
    setEditingId(session.sessionId);
    setForm({
      doctorId: session.doctorId,
      roomId: session.roomId ?? "",
      sessionDate: session.sessionDate,
      startTime: sessionTime(session.startTime),
      endTime: sessionTime(session.endTime),
      coverage:
        sessionPeriod(session.startTime, session.endTime) === "EVENING"
          ? "AFTERNOON_ONLY"
          : "MORNING_ONLY",
      consultationType: session.consultationType,
      maxAppointments: String(session.maxAppointments),
      minutesPerPatient: String(session.minutesPerPatient),
      feeLkr: String(session.feeLkr),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-6">
      {cancelSessionId && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="cancel-session-title">
          <form className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl" onSubmit={confirmCancellation}>
            <h2 id="cancel-session-title" className="text-xl font-bold">Cancel session</h2>
            <p className="text-sm text-slate-600">Appointments and their history are retained. Enter the reason for cancellation.</p>
            <label className="block text-sm font-medium">
              Cancellation reason
              <textarea className="field min-h-28" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} maxLength={500} required />
            </label>
            <div className="flex justify-end gap-3">
              <button type="button" className="secondary-button" onClick={() => { setCancelSessionId(""); setCancelReason(""); }}>Keep session</button>
              <button type="submit" className="primary-button">Confirm cancellation</button>
            </div>
          </form>
        </div>
      )}

      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">{editingId ? "Update session" : "Schedule a session"}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Full-day schedules publish both clinic slots by default. Choose a half-day when the doctor is only working one slot; cancel any existing other-slot session first. Doctor-wide unavailability is managed from Doctors.
          </p>
        </div>
        <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={saveSession}>
          <SearchableSelect
            label="Doctor"
            value={form.doctorId}
            onChange={(next) => changeForm("doctorId", next)}
            placeholder="Select doctor"
            searchPlaceholder="Search doctors by name…"
            required
            options={doctors.map((doctor) => ({
              value: doctor.doctorId,
              label: `${doctor.firstName} ${doctor.lastName}`,
            }))}
          />
          <label className="text-sm font-medium">Consultation type
            <select className="field" value={form.consultationType} onChange={(event) => changeForm("consultationType", event.target.value === "ONLINE" ? "ONLINE" : "PHYSICAL")}>
              <option value="PHYSICAL">Physical</option>
              <option value="ONLINE">Online</option>
            </select>
          </label>
          {form.consultationType === "PHYSICAL" && (
            <SearchableSelect
              label="Room"
              value={form.roomId}
              onChange={(next) => changeForm("roomId", next)}
              placeholder="Select room"
              searchPlaceholder="Search rooms…"
              required
              options={rooms
                .filter((room) => room.active)
                .map((room) => ({
                  value: room.id,
                  label: `${room.roomNumber} · ${room.name}`,
                }))}
            />
          )}
          <label className="text-sm font-medium">Date
            <input className="field" type="date" value={form.sessionDate} min={initialDate} onChange={(event) => changeForm("sessionDate", event.target.value)} required />
          </label>
          {editingId ? (
            <label className="text-sm font-medium">Clinic slot
              <select
                className="field"
                value={
                  CLINIC_SLOTS.find(
                    (slot) =>
                      slot.start === form.startTime && slot.end === form.endTime
                  )?.key ?? ""
                }
                onChange={(event) => {
                  const slot = CLINIC_SLOTS.find(
                    (item) => item.key === event.target.value
                  );
                  if (!slot) return;
                  changeForm("startTime", slot.start);
                  changeForm("endTime", slot.end);
                }}
                required
              >
                <option value="" disabled>
                  Select a published slot
                </option>
                {CLINIC_SLOTS.map((slot) => (
                  <option key={slot.key} value={slot.key}>
                    {slot.label} · {slot.start}–{slot.end}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="text-sm font-medium">Doctor&apos;s hours
              <select
                className="field"
                value={form.coverage}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    value === "FULL_DAY" ||
                    value === "MORNING_ONLY" ||
                    value === "AFTERNOON_ONLY"
                  ) {
                    changeForm("coverage", value);
                  }
                }}
              >
                <option value="FULL_DAY">Full day · both slots</option>
                <option value="MORNING_ONLY">Morning only · half day</option>
                <option value="AFTERNOON_ONLY">Afternoon only · half day</option>
              </select>
            </label>
          )}
          <div className="clinic-slot-guide__inline">
            <span>
              <strong>Numbers issued</strong> 07:00–12:30 and 13:30–15:00
            </span>
            <span>
              <strong>Break</strong> 12:30–13:30 · no numbers
            </span>
          </div>
          <label className="text-sm font-medium">Maximum appointments per slot (1–30)
            <input className="field" type="number" min={1} max={30} step={1} value={form.maxAppointments} onChange={(event) => changeForm("maxAppointments", event.target.value)} required />
          </label>
          <label className="text-sm font-medium">Minutes per patient (5)
            <input className="field" type="number" min={5} max={5} step={1} value={form.minutesPerPatient} onChange={(event) => changeForm("minutesPerPatient", event.target.value)} required />
          </label>
          <label className="text-sm font-medium">Fee (LKR)
            <input className="field" type="number" min={0} step="0.01" value={form.feeLkr} onChange={(event) => changeForm("feeLkr", event.target.value)} required />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2 xl:col-span-3">
            <button type="submit" className="primary-button" disabled={saving || doctors.length === 0 || (form.consultationType === "PHYSICAL" && rooms.every((room) => !room.active))}>
              {saving ? "Saving…" : editingId ? "Save session changes" : "Create schedule"}
            </button>
            {editingId && <button type="button" className="secondary-button" onClick={() => { setEditingId(""); setForm(emptyForm(initialDate)); }}>Stop editing</button>}
          </div>
        </form>
      </section>

      <form className="card grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={applyFilters}>
        <label className="text-sm font-medium">From
          <input className="field" type="date" value={draftFilters.from} onChange={(event) => setDraftFilters((current) => ({ ...current, from: event.target.value }))} required />
        </label>
        <label className="text-sm font-medium">To
          <input className="field" type="date" value={draftFilters.to} onChange={(event) => setDraftFilters((current) => ({ ...current, to: event.target.value }))} required />
        </label>
        <label className="text-sm font-medium">Status
          <select className="field" value={draftFilters.status} onChange={(event) => setDraftFilters((current) => ({ ...current, status: event.target.value }))}>
            <option value="">All statuses</option>
            {["SCHEDULED", "OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <button className="primary-button self-end" type="submit" disabled={loading}>{loading ? "Loading…" : "Filter sessions"}</button>
      </form>

      {error && <p className="card text-sm text-red-800" role="alert">{error}</p>}
      {message && <p className="card text-sm text-green-800" role="status">{message}</p>}

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Scheduled sessions</h2>
          <button type="button" className="secondary-button" disabled={loading} onClick={() => void refresh()}>Refresh</button>
        </div>
        {loading && <p role="status" className="text-sm text-slate-500">Loading sessions…</p>}
        {!loading && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table">
                <thead><tr><th>Date &amp; time</th><th>Doctor</th><th>Type / room</th><th>Capacity</th><th>Queue</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {rows.map((session) => (
                    <tr key={session.sessionId}>
                      <td>{formatDate(session.sessionDate)} · {sessionTime(session.startTime)}–{sessionTime(session.endTime)}</td>
                      <td>{session.doctorName}<span className="block text-xs text-slate-500">{session.specialisation}</span></td>
                      <td>{session.consultationType}{session.roomNumber ? ` · ${session.roomNumber}` : ""}</td>
                      <td>{session.maxAppointments - session.remainingAppointments} / {session.maxAppointments} booked</td>
                      <td>{session.nowServing ? `Now serving #${session.nowServing}` : session.nextNumber ? `Next #${session.nextNumber}` : "—"}</td>
                      <td>{session.status.replaceAll("_", " ")}{session.delayMinutes > 0 ? ` · +${session.delayMinutes}m` : ""}</td>
                      <td>
                        <div className="flex min-w-56 flex-wrap gap-2">
                          <button type="button" className="secondary-button" onClick={() => editSession(session)} disabled={!["SCHEDULED", "OPEN"].includes(session.status)}>Edit</button>
                          {session.status === "SCHEDULED" && <button type="button" className="secondary-button" onClick={() => void updateSessionStatus(session.sessionId, "open")}>Open bookings</button>}
                          {["SCHEDULED", "OPEN", "IN_PROGRESS"].includes(session.status) && <button type="button" className="secondary-button" onClick={() => setCancelSessionId(session.sessionId)}>Cancel</button>}
                          {["OPEN", "IN_PROGRESS"].includes(session.status) && (
                            <form className="flex items-center gap-1" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); void updateSessionStatus(session.sessionId, "delay", Number(data.get("delayMinutes"))); }}>
                              <input className="field !mt-0 w-20" name="delayMinutes" type="number" min={0} step={1} defaultValue={session.delayMinutes} aria-label={`Delay minutes for ${session.doctorName}`} />
                              <button type="submit" className="secondary-button">Set delay</button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length === 0 && <p className="workspace-empty">No sessions match this date range and status.</p>}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className="secondary-button" disabled={loading || first} onClick={() => { setLoading(true); setPage((current) => Math.max(0, current - 1)); }}>Previous</button>
              <span className="text-sm text-slate-500">Page {totalPages === 0 ? 0 : page + 1} of {totalPages}</span>
              <button type="button" className="secondary-button" disabled={loading || last || totalPages === 0} onClick={() => { setLoading(true); setPage((current) => current + 1); }}>Next</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
