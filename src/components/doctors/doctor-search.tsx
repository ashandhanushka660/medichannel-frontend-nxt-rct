"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest, ApiError } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import { colomboDateTime, dateKeyInColombo } from "@/lib/dates";
import { hasSessionHint } from "@/lib/session-cookie";
import { connectStompSubscriptions } from "@/lib/stomp-client";

type Doctor = {
  id: string;
  fullName: string;
  qualifications: string | null;
  specialisation: string;
  specialisationId: string;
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
  timeSlot: string;
  availability: string;
  consultationType: string;
};

const SLOT_TIMES = [
  ...Array.from({ length: 11 }, (_, index) => 7 * 60 + index * 30),
  ...Array.from({ length: 3 }, (_, index) => 13 * 60 + 30 + index * 30),
].map((minutes) => {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(
    minutes % 60
  ).padStart(2, "0")}`;
});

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
      specialisationId:
        optionalString(item.specialisationId) ?? "",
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
    session.status === "OPEN" &&
    session.remainingAppointments !== null &&
    session.remainingAppointments > 0 &&
    doctor?.available === true &&
    bookingClosesAt(session)?.closed === false
  );
}

function overlapsSelectedSlot(session: Session, startTime: string) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const slotStart = startHour * 60 + startMinute;
  const [sessionStartHour, sessionStartMinute] = session.startTime
    .slice(0, 5)
    .split(":")
    .map(Number);
  const [sessionEndHour, sessionEndMinute] = session.endTime
    .slice(0, 5)
    .split(":")
    .map(Number);
  const sessionStart = sessionStartHour * 60 + sessionStartMinute;
  const sessionEnd = sessionEndHour * 60 + sessionEndMinute;
  return sessionStart < slotStart + 30 && sessionEnd > slotStart;
}

function availabilityErrorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.status === 401 || cause.status === 403) {
      return "You are not authorized to check availability. Please sign in and try again.";
    }
    if (cause.status === 400 || cause.status === 422) {
      return "The selected date, time, or consultation type is invalid. Check your selections and try again.";
    }
    if (cause.status >= 500) {
      return "The hospital service is temporarily unavailable. Please try again shortly.";
    }
    return `Availability could not be checked (HTTP ${cause.status}). Please try again.`;
  }
  if (cause instanceof TypeError) {
    return "A network error prevented the availability check. Check your connection and try again.";
  }
  return "The hospital returned an invalid availability response. Please try again later.";
}

function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default function DoctorSearch() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialisations, setSpecialisations] = useState<string[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [searchedSessions, setSearchedSessions] = useState<Session[] | null>(null);
  const [availableDoctorIds, setAvailableDoctorIds] = useState<string[] | null>(
    null
  );
  const [today, setToday] = useState(dateKeyInColombo());
  const [viewerRole, setViewerRole] = useState<ViewerRole>("CHECKING");
  const [viewerError, setViewerError] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [specialisationFilter, setSpecialisationFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [timeSlotFilter, setTimeSlotFilter] = useState("09:00");
  const [availabilityFilter, setAvailabilityFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("PHYSICAL");
  const [selectedAvailableDoctorId, setSelectedAvailableDoctorId] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<SearchFilters>({
    doctor: "",
    specialisation: "",
    date: "",
    timeSlot: "09:00",
    availability: "",
    consultationType: "PHYSICAL",
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);
  const activeRef = useRef(false);
  const requestControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;

    // Guests have no session hint. Treat them as guests without calling the
    // API, which would otherwise return 401 and log a console error on every
    // visit.
    if (!hasSessionHint()) {
      Promise.resolve().then(() => {
        if (active) setViewerRole("GUEST");
      });
      return () => {
        active = false;
      };
    }

    fetch("/api/auth/me", {
      cache: "no-store",
      credentials: "same-origin",
    })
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
    requestControllerRef.current?.abort();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    if (showRefreshing) setRefreshing(true);
    setError("");
    try {
      const [doctorRows, specialisationRows, sessionRows] = await Promise.all([
        apiRequest<unknown>("doctors", { signal: controller.signal }),
        apiRequest<unknown>("specialisations", { signal: controller.signal }),
        apiRequest<unknown>("sessions", { signal: controller.signal }),
      ]);
      if (
        controller.signal.aborted ||
        !activeRef.current ||
        requestId !== requestIdRef.current
      ) {
        return;
      }
      setDoctors(parseDoctors(doctorRows));
      setSpecialisations(parseSpecialisations(specialisationRows));
      setSessions(parseSessions(sessionRows));
      setToday(dateKeyInColombo());
    } catch (cause) {
      if (
        controller.signal.aborted ||
        !activeRef.current ||
        requestId !== requestIdRef.current
      ) {
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load hospital doctors and sessions."
      );
    } finally {
      if (
        !controller.signal.aborted &&
        activeRef.current &&
        requestId === requestIdRef.current
      ) {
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
      requestControllerRef.current?.abort();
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
      .sort((a, b) => {
        const dateOrder = a.sessionDate.localeCompare(b.sessionDate);
        return dateOrder || a.startTime.localeCompare(b.startTime);
      });
  }, [appliedFilters, doctorById, sessions, today]);

  const matchingSelectedSlotSessions = useMemo(
    () =>
      matchingFutureSessions.filter((session) =>
        overlapsSelectedSlot(session, appliedFilters.timeSlot)
      ),
    [appliedFilters.timeSlot, matchingFutureSessions]
  );

  const bookableDoctorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of matchingSelectedSlotSessions) {
      const doctor = doctorById.get(session.doctorId);
      if (doctor && isBookable(session, doctor)) {
        ids.add(doctor.id);
      }
    }
    return ids;
  }, [doctorById, matchingSelectedSlotSessions]);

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
        const hasBookableSession =
          availableDoctorIds === null
            ? bookableDoctorIds.has(doctor.id)
            : availableDoctorIds.includes(doctor.id);
        if (appliedFilters.availability === "AVAILABLE") {
          return hasBookableSession;
        }
        if (appliedFilters.availability === "UNAVAILABLE") {
          return !hasBookableSession;
        }
        return true;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [appliedFilters, availableDoctorIds, bookableDoctorIds, doctors, today]);

  const doctorPage = usePagination(filteredDoctors, 12);

  const doctorSessions = useMemo(() => {
    const map = new Map<string, Session[]>();
    const sourceSessions =
      availableDoctorIds === null
        ? matchingFutureSessions
        : searchedSessions ?? [];
    for (const session of sourceSessions) {
      const key = session.doctorId;
      const list = map.get(key) ?? [];
      list.push(session);
      map.set(key, list);
    }
    return map;
  }, [availableDoctorIds, matchingFutureSessions, searchedSessions]);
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

  function invalidateAvailabilitySearch() {
    setAvailableDoctorIds(null);
    setSelectedAvailableDoctorId("");
  }

  async function applySearch() {
    const searchDate = dateFilter || today;
    if (
      !isValidDateKey(searchDate) ||
      searchDate < today ||
      !SLOT_TIMES.includes(timeSlotFilter)
    ) {
      setError("Choose a valid date today or later and a listed appointment time.");
      setAvailableDoctorIds([]);
      setSearchedSessions([]);
      return;
    }
    const filters = {
      doctor: doctorFilter,
      specialisation: specialisationFilter,
      date: searchDate,
      timeSlot: timeSlotFilter,
      availability: availabilityFilter,
      consultationType: typeFilter,
    };
    setAppliedFilters(filters);
    setError("");
    setRefreshing(true);
    try {
      const query = new URLSearchParams({
        date: searchDate,
      });
      if (typeFilter) query.set("consultationType", typeFilter);
      const specialisationId = doctors.find(
        (doctor) => doctor.specialisation === specialisationFilter
      )?.specialisationId;
      if (specialisationId) query.set("specialisationId", specialisationId);
      const result = parseSessions(
        await apiRequest<unknown>(`sessions?${query}`)
      );
      const doctorNameQuery = doctorFilter.trim().toLocaleLowerCase();
      const matching = result
        .filter((session) =>
          overlapsSelectedSlot(session, timeSlotFilter)
        )
        .filter((session) => {
          const doctor = doctorById.get(session.doctorId);
          return (
            !doctorNameQuery ||
            doctor?.fullName.toLocaleLowerCase().includes(doctorNameQuery)
          );
        });
      setSearchedSessions(matching);
      setAvailableDoctorIds(
        [...new Set(
          matching
            .filter((session) =>
              isBookable(session, doctorById.get(session.doctorId))
            )
            .map((session) => session.doctorId)
        )]
      );
      setSelectedAvailableDoctorId("");
    } catch (cause) {
      setAvailableDoctorIds([]);
      setSearchedSessions([]);
      setError(availabilityErrorMessage(cause));
    } finally {
      setRefreshing(false);
    }
  }

  function clearSearch() {
    setDoctorFilter("");
    setSpecialisationFilter("");
    setDateFilter("");
    setTimeSlotFilter("09:00");
    setAvailabilityFilter("");
    setTypeFilter("PHYSICAL");
    setAvailableDoctorIds(null);
    setSearchedSessions(null);
    setSelectedAvailableDoctorId("");
    setAppliedFilters({
      doctor: "",
      specialisation: "",
      date: "",
      timeSlot: "09:00",
      availability: "",
      consultationType: "PHYSICAL",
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
            Browse the complete doctor roster, filter by specialisation, and
            check availability for a selected date, time, and consultation
            type. Sign in to book a matching slot.
          </p>
          <Link className="guest-directory-intro__register" href="/register">
            Create an account
          </Link>
        </div>
      </section>

      <section className="guest-doctor-search" aria-label="Browse doctors">
        <header className="guest-doctor-search__heading">
          <h2>Browse doctors</h2>
          <p>Check doctor availability for a selected 30-minute slot.</p>
        </header>
        <div className="guest-doctor-search__filters">
          <label>
            Doctor name
            <input
              className="field"
              type="search"
              placeholder="e.g. Perera"
              value={doctorFilter}
              disabled={refreshing}
              onChange={(event) => {
                setDoctorFilter(event.target.value);
                invalidateAvailabilitySearch();
                setSearchedSessions(null);
              }}
            />
          </label>
          <label>
            Specialisation
            <select
              className="field"
              value={specialisationFilter}
              disabled={refreshing}
              onChange={(event) => {
                setSpecialisationFilter(event.target.value);
                invalidateAvailabilitySearch();
                setSearchedSessions(null);
              }}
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
              disabled={refreshing}
              onChange={(event) => {
                setDateFilter(event.target.value);
                invalidateAvailabilitySearch();
                setSearchedSessions(null);
              }}
            />
          </label>
          <label>
            Time
            <select
              className="field"
              value={timeSlotFilter}
              disabled={refreshing}
              onChange={(event) => {
                setTimeSlotFilter(event.target.value);
                invalidateAvailabilitySearch();
                setSearchedSessions(null);
              }}
            >
              {SLOT_TIMES.map((time) => (
                <option key={time} value={time}>
                  {time}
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
              <option value="AVAILABLE">Available at selected time</option>
              <option value="UNAVAILABLE">Not available at selected time</option>
            </select>
          </label>

          <label>
            Consultation type
            <select
              className="field"
              value={typeFilter}
              disabled={refreshing}
              onChange={(event) => {
                setTypeFilter(event.target.value);
                invalidateAvailabilitySearch();
                setSearchedSessions(null);
              }}
            >
              <option value="">All types</option>
              <option value="PHYSICAL">Physical</option>
              <option value="ONLINE">Online</option>
            </select>
          </label>
          <div className="guest-doctor-search__actions">
            <button
              className="secondary-button guest-doctor-search__reset"
              type="button"
              onClick={clearSearch}
              disabled={loading || refreshing}
            >
              Clear filters
            </button>
            <button
              className="primary-button guest-doctor-search__submit"
              type="button"
              onClick={() => void applySearch()}
              disabled={loading || refreshing}
            >
              {refreshing ? "Searching…" : "Search doctors"}
            </button>
          </div>
        </div>
      </section>

      {error && (
        <p className="workspace-inline-error" role="alert">
          {error}
        </p>
      )}

      {availableDoctorIds !== null && availableDoctorIds.length > 0 && (
        <p className="guest-doctor-search__result-summary" role="status">
          <strong>{availableDoctorIds.length} doctors</strong> match this
          availability check. Select one doctor below to continue.
        </p>
      )}

      {!loading &&
        !error &&
        availableDoctorIds !== null &&
        availableDoctorIds.length === 0 && (
          <p className="guest-doctor-search__notice" role="status">
            No bookable sessions match this date, time, and consultation type.
            Try another time or mode. Matching doctor profiles remain visible.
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
            const upcoming = doctorSessions.get(doctor.id) ?? [];
            const bookableSessions = upcoming.filter((session) =>
              isBookable(session, doctor)
            );
            const nextSession = bookableSessions[0];
            const appointmentsLeft = bookableSessions.reduce(
              (total, session) => total + (session.remainingAppointments ?? 0),
              0
            );
            const nextSessionLocation = nextSession
              ? nextSession.consultationType === "ONLINE"
                ? "Online"
                : nextSession.roomNumber
                  ? `Room ${nextSession.roomNumber}`
                  : "Location not provided"
              : "—";
            const hasBookableSession =
              availableDoctorIds?.includes(doctor.id) ?? false;
            const sessionStatus = !doctor.available
              ? "UNAVAILABLE"
              : hasBookableSession
                ? "AVAILABLE"
                : availableDoctorIds === null
                  ? "SELECT DATE AND TIME"
                  : "NOT AVAILABLE AT SELECTED TIME";
            const preferredSlotQuery = new URLSearchParams({
              date: appliedFilters.date || today,
              startTime: appliedFilters.timeSlot,
              consultationType: appliedFilters.consultationType,
              doctorId: doctor.id,
            });
            const preferredSlotHref = `/appointments?${preferredSlotQuery}`;
            const bookingHref =
              availableDoctorIds === null
                ? "/appointments"
                : preferredSlotHref;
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
                      <dt>Upcoming sessions</dt>
                      <dd>{bookableSessions.length}</dd>
                    </div>
                    <div>
                      <dt>Location</dt>
                      <dd>{nextSessionLocation}</dd>
                    </div>
                    <div>
                      <dt>Appointments left</dt>
                      <dd>{appointmentsLeft}</dd>
                    </div>
                    <div>
                      <dt>Next matching session</dt>
                      <dd>
                        {nextSession
                          ? `${formatSessionDate(nextSession.sessionDate)} · ${formatTime(nextSession.startTime)}`
                          : "No bookable session"}
                      </dd>
                    </div>
                  </dl>
                  {bookableSessions.length > 0 && (
                    <div className="guest-doctor-card__availability">
                      <h4>Available session times</h4>
                      <ul>
                        {bookableSessions.slice(0, 3).map((session) => (
                          <li key={session.sessionId}>
                            <span>
                              {formatSessionDate(session.sessionDate)}
                            </span>
                            <strong>
                              {formatTime(session.startTime)}
                              {session.endTime
                                ? `–${formatTime(session.endTime)}`
                                : ""}
                            </strong>
                            <span>
                              {session.consultationType === "ONLINE"
                                ? "Online"
                                : session.roomNumber
                                  ? `Room ${session.roomNumber}`
                                  : "In person"}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {bookableSessions.length > 3 && (
                        <p>
                          +{bookableSessions.length - 3} more upcoming sessions
                        </p>
                      )}
                    </div>
                  )}
                  {!nextSession && availableDoctorIds === null && (
                    <p className="guest-doctor-card__no-session">
                      No upcoming sessions published. You can still check
                      another date.
                    </p>
                  )}
                  {availableDoctorIds === null ? (
                    <Link
                      className="guest-doctor-card__action"
                      href={isGuest
                        ? `/login?returnTo=${encodeURIComponent(bookingHref)}`
                        : bookingHref}
                    >
                      Choose a time
                    </Link>
                  ) : hasBookableSession ? (
                    <label className="guest-doctor-card__select">
                      <input
                        type="radio"
                        name="available-doctor"
                        value={doctor.id}
                        checked={selectedAvailableDoctorId === doctor.id}
                        onChange={() =>
                          setSelectedAvailableDoctorId(doctor.id)
                        }
                      />
                      <span>
                        {selectedAvailableDoctorId === doctor.id
                          ? "Selected doctor"
                          : "Select this doctor"}
                      </span>
                    </label>
                  ) : (
                    <span className="guest-doctor-card__unavailable">
                      Not available for this time
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {availableDoctorIds !== null && (
          <div className="guest-doctor-list__selection">
            <p>
              {selectedAvailableDoctorId
                ? `Doctor selected: ${doctorById.get(selectedAvailableDoctorId)?.fullName ?? "Selected doctor"}`
                : "Choose an available doctor to continue."}
            </p>
            {selectedAvailableDoctorId && (
              <Link
                className="guest-doctor-list__continue"
                href={isGuest
                  ? `/login?returnTo=${encodeURIComponent(
                      `/appointments?${new URLSearchParams({
                        date: appliedFilters.date || today,
                        startTime: appliedFilters.timeSlot,
                        consultationType: appliedFilters.consultationType,
                        doctorId: selectedAvailableDoctorId,
                      })}`
                    )}`
                  : `/appointments?${new URLSearchParams({
                      date: appliedFilters.date || today,
                      startTime: appliedFilters.timeSlot,
                      consultationType: appliedFilters.consultationType,
                      doctorId: selectedAvailableDoctorId,
                    })}`}
              >
                Continue with selected doctor
              </Link>
            )}
          </div>
        )}
        <Pagination
          page={doctorPage.page}
          pageSize={doctorPage.pageSize}
          totalElements={doctorPage.total}
          totalPages={doctorPage.totalPages}
          onChange={doctorPage.setPage}
        />
      </section>

    </div>
  );
}
