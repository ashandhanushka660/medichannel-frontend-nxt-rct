"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import {
  CLINIC_SLOTS,
  sessionPeriod,
  type ClinicPeriod,
} from "@/lib/clinic-schedule";
import { colomboDateTime, dateKeyInColombo } from "@/lib/dates";
import { connectStompSubscriptions } from "@/lib/stomp-client";

type Doctor = {
  id: string;
  fullName: string;
  qualifications: string | null;
  specialisation: string;
  feeLkr: number | null;
  available: boolean;
};

type Session = {
  sessionId: string;
  doctorId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  minutesPerPatient: number | null;
  maxAppointments: number | null;
  remainingAppointments: number | null;
  feeLkr: number | null;
  status: string;
};

type SearchFilters = {
  doctor: string;
  specialisation: string;
  date: string;
  timeSlot: ClinicPeriod | "";
  availability: string;
  consultationType: string;
};

type ViewerRole =
  | "CUSTOMER"
  | "DOCTOR"
  | "MANAGER"
  | "ADMIN"
  | "GUEST"
  | "UNKNOWN"
  | "CHECKING";

type AuthenticatedRole = Exclude<
  ViewerRole,
  "GUEST" | "UNKNOWN" | "CHECKING"
>;

const dashboardByRole: Record<AuthenticatedRole, string> = {
  CUSTOMER: "/appointments",
  DOCTOR: "/doctor/dashboard",
  MANAGER: "/manager/dashboard",
  ADMIN: "/admin/dashboard",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAuthenticatedRole(value: unknown): value is AuthenticatedRole {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(dashboardByRole, value)
  );
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function optionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseDoctors(value: unknown): Doctor[] {
  if (!Array.isArray(value)) {
    throw new Error("The hospital returned invalid doctor data.");
  }
  return value.map((item) => {
    if (!isRecord(item) || typeof item.doctorId !== "string") {
      throw new Error("The hospital returned an incomplete doctor profile.");
    }
    return {
      id: item.doctorId,
      fullName: [item.firstName, item.lastName]
        .filter((name): name is string => typeof name === "string" && !!name)
        .join(" "),
      qualifications: optionalString(item.qualification),
      specialisation: optionalString(item.specialisation) ?? "General",
      feeLkr: optionalNumber(item.consultationFee),
      available: item.available === true,
    };
  });
}

function parseSpecialisations(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("The hospital returned invalid specialisation data.");
  }
  const names = value.map((item: unknown) => {
    if (!isRecord(item) || typeof item.name !== "string") {
      throw new Error("The hospital returned an incomplete specialisation.");
    }
    return item.name;
  });
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

function parseSessions(value: unknown): Session[] {
  if (!Array.isArray(value)) {
    throw new Error("The hospital returned invalid session data.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.sessionId !== "string" ||
      typeof item.doctorId !== "string" ||
      typeof item.sessionDate !== "string" ||
      typeof item.startTime !== "string" ||
      typeof item.status !== "string" ||
      (item.consultationType !== "ONLINE" &&
        item.consultationType !== "PHYSICAL")
    ) {
      throw new Error("The hospital returned an incomplete session.");
    }
    return {
      sessionId: item.sessionId,
      doctorId: item.doctorId,
      sessionDate: item.sessionDate,
      startTime: item.startTime,
      endTime: optionalString(item.endTime) ?? "",
      consultationType: item.consultationType,
      roomNumber: optionalString(item.roomNumber),
      minutesPerPatient: optionalNumber(item.minutesPerPatient),
      maxAppointments: optionalNumber(item.maxAppointments),
      remainingAppointments: optionalNumber(item.remainingAppointments),
      feeLkr: optionalNumber(item.feeLkr ?? item.consultationFeeLkr),
      status: item.status,
    };
  });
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

function formatMoney(value: number | null) {
  if (value === null) return "Fee not published";
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 2,
  }).format(value);
}

function doctorInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toLocaleUpperCase() || "MD"
  );
}

function bookingClosesAt(session: Session) {
  const start = colomboDateTime(session.sessionDate, session.startTime);
  if (!start) return null;
  const cutoffMinutes = session.consultationType === "PHYSICAL" ? 60 : 30;
  const closesAt = new Date(start.getTime() - cutoffMinutes * 60_000);
  return {
    time: new Intl.DateTimeFormat("en-LK", {
      timeZone: "Asia/Colombo",
      hour: "2-digit",
      minute: "2-digit",
    }).format(closesAt),
    cutoffMinutes,
    closed: Date.now() >= closesAt.getTime(),
  };
}

function isBookable(session: Session, doctor: Doctor | undefined) {
  return (
    sessionPeriod(session.startTime, session.endTime) !== null &&
    session.status === "OPEN" &&
    session.remainingAppointments !== null &&
    session.remainingAppointments > 0 &&
    doctor?.available !== false &&
    bookingClosesAt(session)?.closed === false
  );
}

export default function DoctorSearch() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialisations, setSpecialisations] = useState<string[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [today, setToday] = useState("");
  const [viewerRole, setViewerRole] = useState<ViewerRole>("CHECKING");
  const [viewerError, setViewerError] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [specialisationFilter, setSpecialisationFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [timeSlotFilter, setTimeSlotFilter] = useState<ClinicPeriod | "">("");
  const [availabilityFilter, setAvailabilityFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<SearchFilters>({
    doctor: "",
    specialisation: "",
    date: "",
    timeSlot: "",
    availability: "",
    consultationType: "",
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);
  const activeRef = useRef(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          if (active) setViewerRole("GUEST");
          return;
        }
        const data: unknown = await response.json();
        if (!response.ok) {
          throw new Error("Unable to verify your sign-in status.");
        }
        const user = isRecord(data) && isRecord(data.user) ? data.user : null;
        const role = user?.role;
        if (!isAuthenticatedRole(role)) {
          throw new Error("The session has an unsupported role.");
        }
        if (active) setViewerRole(role);
      })
      .catch(() => {
        if (active) {
          setViewerRole("UNKNOWN");
          setViewerError("Sign-in status could not be verified. Log in before booking.");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const loadDirectory = useCallback(async (showRefreshing = false) => {
    const requestId = ++requestIdRef.current;
    if (showRefreshing) setRefreshing(true);
    setError("");
    try {
      const [doctorRows, specialisationRows, sessionRows] = await Promise.all([
        apiRequest<unknown>("doctors"),
        apiRequest<unknown>("specialisations"),
        apiRequest<unknown>("sessions"),
      ]);
      if (!activeRef.current || requestId !== requestIdRef.current) return;
      setDoctors(parseDoctors(doctorRows));
      setSpecialisations(parseSpecialisations(specialisationRows));
      setSessions(parseSessions(sessionRows));
      setToday(dateKeyInColombo());
    } catch (cause) {
      if (!activeRef.current || requestId !== requestIdRef.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load hospital doctors and sessions."
      );
    } finally {
      if (activeRef.current && requestId === requestIdRef.current) {
        setLoading(false);
        if (showRefreshing) setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    const initialLoadTimer = window.setTimeout(() => {
      void loadDirectory();
    }, 0);
    const refreshTimer = window.setInterval(() => {
      void loadDirectory();
    }, 30_000);
    return () => {
      activeRef.current = false;
      requestIdRef.current += 1;
      window.clearTimeout(initialLoadTimer);
      window.clearInterval(refreshTimer);
    };
  }, [loadDirectory]);

  const doctorById = useMemo(
    () => new Map(doctors.map((doctor) => [doctor.id, doctor])),
    [doctors]
  );

  const matchingFutureSessions = useMemo(() => {
    if (!today) return [];
    const query = appliedFilters.doctor.trim().toLocaleLowerCase();
    return sessions
      .filter((session) =>
        appliedFilters.date
          ? session.sessionDate === appliedFilters.date
          : session.sessionDate >= today
      )
      .filter((session) => {
        const doctor = doctorById.get(session.doctorId);
        return !query || doctor?.fullName.toLocaleLowerCase().includes(query);
      })
      .filter((session) => {
        const doctor = doctorById.get(session.doctorId);
        return (
          !appliedFilters.specialisation ||
          doctor?.specialisation === appliedFilters.specialisation
        );
      })
      .filter(
        (session) =>
          !appliedFilters.consultationType ||
          session.consultationType === appliedFilters.consultationType
      )
      .filter(
        (session) =>
          !appliedFilters.timeSlot ||
          sessionPeriod(session.startTime, session.endTime) ===
            appliedFilters.timeSlot
      )
      .sort((a, b) => {
        const dateOrder = a.sessionDate.localeCompare(b.sessionDate);
        return dateOrder || a.startTime.localeCompare(b.startTime);
      });
  }, [appliedFilters, doctorById, sessions, today]);

  const bookableDoctorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of matchingFutureSessions) {
      const doctor = doctorById.get(session.doctorId);
      if (doctor && isBookable(session, doctor)) {
        ids.add(doctor.id);
      }
    }
    return ids;
  }, [doctorById, matchingFutureSessions]);

  const filteredDoctors = useMemo(() => {
    if (!today) return [];
    const query = appliedFilters.doctor.trim().toLocaleLowerCase();
    return doctors
      .filter(
        (doctor) =>
          !query || doctor.fullName.toLocaleLowerCase().includes(query)
      )
      .filter(
        (doctor) =>
          !appliedFilters.specialisation ||
          doctor.specialisation === appliedFilters.specialisation
      )
      .filter((doctor) => {
        const hasBookableSession = bookableDoctorIds.has(doctor.id);
        if (appliedFilters.availability === "AVAILABLE") {
          return hasBookableSession;
        }
        if (appliedFilters.availability === "UNAVAILABLE") {
          return !hasBookableSession;
        }
        return true;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [appliedFilters, bookableDoctorIds, doctors, today]);

  const doctorPage = usePagination(filteredDoctors, 12);

  const doctorSessions = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const session of matchingFutureSessions) {
      const key = session.doctorId;
      const list = map.get(key) ?? [];
      list.push(session);
      map.set(key, list);
    }
    return map;
  }, [matchingFutureSessions]);
  const isGuest =
    viewerRole === "GUEST" ||
    viewerRole === "UNKNOWN" ||
    viewerRole === "CHECKING";
  const welcomeHref = isGuest
    ? "/login?returnTo=%2Fappointments"
    : dashboardByRole[viewerRole];
  const welcomeAction =
    viewerRole === "CUSTOMER"
      ? "My appointments"
      : viewerRole === "DOCTOR" ||
          viewerRole === "MANAGER" ||
          viewerRole === "ADMIN"
        ? "Open dashboard"
        : "Log in to book";
  const welcomeMessage =
    viewerRole === "CUSTOMER"
      ? "Your patient account is ready to book a session."
      : isGuest
        ? "You’re browsing the hospital doctor directory. Log in to book a session."
        : "You’re signed in. Use your dashboard to manage your hospital work.";
  const welcomeDetail =
    viewerRole === "CUSTOMER"
      ? "View your appointments and follow the queue from your patient portal."
      : isGuest
        ? "Track your live queue and consult online from one place."
        : "Your role dashboard keeps your hospital work in one place.";

  useEffect(() => {
    if (isGuest) return;
    let active = true;
    const disconnect = connectStompSubscriptions([
      {
        destination: "/topic/sessions",
        onMessage: (frame) => {
          if (!active) return;
          try {
            const payload: unknown = JSON.parse(frame.body);
            if (!isRecord(payload) || typeof payload.sessionId !== "string") return;
            const remaining = optionalNumber(payload.remainingAppointments);
            const nextStatus = optionalString(payload.status);
            setSessions((current) =>
              current.map((session) =>
                session.sessionId === payload.sessionId
                  ? {
                      ...session,
                      remainingAppointments: remaining ?? session.remainingAppointments,
                      status: nextStatus ?? session.status,
                    }
                  : session
              )
            );
          } catch {
            // Polling fallback reconciles malformed updates.
          }
        },
      },
    ]);
    return () => {
      active = false;
      disconnect();
    };
  }, [isGuest]);

  function applySearch() {
    setAppliedFilters({
      doctor: doctorFilter,
      specialisation: specialisationFilter,
      date: dateFilter,
      timeSlot: timeSlotFilter,
      availability: availabilityFilter,
      consultationType: typeFilter,
    });
    void loadDirectory(true);
  }

  function clearSearch() {
    setDoctorFilter("");
    setSpecialisationFilter("");
    setDateFilter("");
    setTimeSlotFilter("");
    setAvailabilityFilter("");
    setTypeFilter("");
    setAppliedFilters({
      doctor: "",
      specialisation: "",
      date: "",
      timeSlot: "",
      availability: "",
      consultationType: "",
    });
    void loadDirectory(true);
  }

  return (
    <div className="guest-doctor-page">
      <section className="guest-welcome" aria-labelledby="guest-welcome-title">
        <div className="guest-welcome__icon" aria-hidden="true">♙</div>
        <div className="guest-welcome__copy">
          <p>
            LANKA CARE HOSPITAL ·{" "}
            {isGuest ? "VISITOR ACCESS" : "SECURE WORKSPACE"}
          </p>
          <h2 id="guest-welcome-title">
            {viewerRole === "GUEST"
              ? "Welcome Guest"
              : viewerRole === "CHECKING"
                ? "Welcome to Lanka Care Hospital"
                : "Welcome back"}
          </h2>
          <strong>{welcomeMessage}</strong>
          <span>{welcomeDetail}</span>
          {viewerError && (
            <span className="guest-welcome__session-error" role="status">
              {viewerError}
            </span>
          )}
        </div>
        <Link className="guest-welcome__action" href={welcomeHref}>
          {welcomeAction} <span aria-hidden="true">→</span>
        </Link>
      </section>

      <section className="guest-directory-intro">
        <p><span aria-hidden="true" /> LANKA CARE HOSPITAL · PUBLIC DIRECTORY</p>
        <h1>Hospital doctors</h1>
        <div className="guest-directory-intro__body">
          <p>
            See who is available, their specialisation, room, consultation fee,
            clinic hours and current capacity before you sign in. After signing
            in, use <strong>Book a session</strong> to choose a doctor and book
            as usual.
          </p>
          <Link className="guest-directory-intro__register" href="/register">
            Create an account
          </Link>
        </div>
      </section>

      <section className="guest-doctor-search" aria-label="Browse doctors">
        <header className="guest-doctor-search__heading">
          <h2>Browse doctors</h2>
          <p>All times Asia/Colombo · availability refreshes automatically</p>
        </header>
        <div className="guest-doctor-search__filters">
          <label>
            Doctor name
            <input
              className="field"
              type="search"
              placeholder="e.g. Perera"
              value={doctorFilter}
              onChange={(event) => setDoctorFilter(event.target.value)}
            />
          </label>
          <label>
            Specialisation
            <select
              className="field"
              value={specialisationFilter}
              onChange={(event) => setSpecialisationFilter(event.target.value)}
            >
              <option value="">All specialisations</option>
              {specialisations.map((specialisation) => (
                <option key={specialisation} value={specialisation}>
                  {specialisation}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              className="field"
              type="date"
              min={today || undefined}
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
            />
          </label>
          <label>
            Time slot
            <select
              className="field"
              value={timeSlotFilter}
              onChange={(event) => {
                const value = event.target.value;
                setTimeSlotFilter(
                  value === "MORNING" || value === "EVENING" ? value : ""
                );
              }}
            >
              <option value="">All slots</option>
              {CLINIC_SLOTS.map((slot) => (
                <option key={slot.key} value={slot.key}>
                  {slot.label} · {slot.start}–{slot.end}
                </option>
              ))}
            </select>
          </label>
          <label>
            Availability
            <select
              className="field"
              value={availabilityFilter}
              onChange={(event) => setAvailabilityFilter(event.target.value)}
            >
              <option value="">All doctors</option>
              <option value="AVAILABLE">Available to book</option>
              <option value="UNAVAILABLE">No bookable session</option>
            </select>
          </label>
          <label>
            Consultation type
            <select
              className="field"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">All types</option>
              <option value="PHYSICAL">Physical</option>
              <option value="ONLINE">Online</option>
            </select>
          </label>
          <button
            className="primary-button guest-doctor-search__submit"
            type="button"
            onClick={applySearch}
            disabled={loading || refreshing}
          >
            {refreshing ? "Searching…" : "Search doctors"}
          </button>
          <button
            className="secondary-button guest-doctor-search__reset"
            type="button"
            onClick={clearSearch}
            disabled={loading || refreshing}
          >
            Clear filters
          </button>
        </div>
      </section>

      {error && (
        <p className="workspace-inline-error" role="alert">
          {error}
        </p>
      )}

      {!loading &&
        !error &&
        filteredDoctors.length > 0 &&
        matchingFutureSessions.length === 0 &&
        (appliedFilters.date ||
          appliedFilters.timeSlot ||
          appliedFilters.consultationType) && (
          <p className="guest-doctor-search__notice" role="status">
            No sessions are published for these filters. Doctor profiles remain
            visible, but booking requires a matching scheduled session.
          </p>
        )}

      <section className="guest-doctor-list" aria-label="Hospital doctors">
        <div className="guest-doctor-list__heading">
          <div>
            <h2>Hospital doctors</h2>
            <p>Every published doctor, whether or not they have an upcoming session.</p>
          </div>
          <span>
            {loading
              ? "Loading doctors…"
              : `${filteredDoctors.length} of ${doctors.length} doctors`}
          </span>
        </div>
        {!loading && filteredDoctors.length === 0 && (
          <p className="guest-doctor-list__empty">
            No doctors match these filters. Try another name or specialisation.
          </p>
        )}
        <div className="guest-doctor-grid">
          {doctorPage.pageItems.map((doctor) => {
            const upcoming = doctorSessions.get(doctor.id);
            const nextSession = upcoming?.[0];
            const nextBookableSession = upcoming?.find((session) =>
              isBookable(session, doctor)
            );
            const hasBookableSession = Boolean(nextBookableSession);
            const sessionStatus = !doctor.available
              ? "UNAVAILABLE"
              : hasBookableSession
                ? "BOOKABLE"
                : upcoming?.length
                  ? "FULL OR CLOSED"
                  : "NO SESSION FOR FILTER";
            return (
              <article className="guest-doctor-card" key={doctor.id}>
                <header className="guest-doctor-card__header">
                  <div className="guest-doctor-card__identity">
                    <span
                      className="guest-doctor-card__avatar"
                      aria-hidden="true"
                    >
                      {doctorInitials(doctor.fullName)}
                    </span>
                    <div className="guest-doctor-card__identity-copy">
                      <h3>{doctor.fullName}</h3>
                      <p>{doctor.specialisation}</p>
                    </div>
                  </div>
                  <span
                    className={`guest-session-badge${
                      hasBookableSession
                        ? " guest-session-badge--available"
                        : " guest-session-badge--unavailable"
                    }`}
                  >
                    {sessionStatus}
                  </span>
                </header>
                <div className="guest-doctor-card__body">
                  {doctor.qualifications && (
                    <p className="guest-doctor-card__qualifications">
                      {doctor.qualifications}
                    </p>
                  )}
                  <dl className="guest-doctor-card__details">
                    <div>
                      <dt>Consultation fee</dt>
                      <dd>{formatMoney(doctor.feeLkr)}</dd>
                    </div>
                    <div>
                      <dt>Matching sessions</dt>
                      <dd>{upcoming?.length ?? 0}</dd>
                    </div>
                    <div>
                      <dt>Location</dt>
                      <dd>
                        {!nextSession
                          ? "Not scheduled"
                          : nextSession.consultationType === "ONLINE"
                            ? "Online"
                            : nextSession.roomNumber ?? "Room not assigned"}
                      </dd>
                    </div>
                    <div>
                      <dt>Appointments left</dt>
                      <dd>{nextSession?.remainingAppointments ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Next matching session</dt>
                      <dd>
                        {nextSession
                          ? `${formatSessionDate(nextSession.sessionDate)} · ${formatTime(nextSession.startTime)}`
                          : "No open session"}
                      </dd>
                    </div>
                  </dl>
                  {nextBookableSession ? (
                    <Link
                      className="guest-doctor-card__action"
                      href={
                        isGuest
                          ? `/login?returnTo=${encodeURIComponent(`/appointments?sessionId=${nextBookableSession.sessionId}`)}`
                          : `/appointments?sessionId=${encodeURIComponent(nextBookableSession.sessionId)}`
                      }
                    >
                      Book next session
                    </Link>
                  ) : (
                    <span className="guest-doctor-card__action guest-doctor-card__action--muted">
                      {nextSession
                        ? "No booking available"
                        : "No session for selected filters"}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <Pagination
          page={doctorPage.page}
          totalPages={doctorPage.totalPages}
          onChange={doctorPage.setPage}
        />
      </section>

    </div>
  );
}
