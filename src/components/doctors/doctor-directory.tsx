"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { apiRequest } from "@/lib/api";
import { hasSessionHint } from "@/lib/session-cookie";

type ConsultationType = "ONLINE" | "PHYSICAL";

type DirectoryDoctor = {
  doctorId: string;
  doctorName: string;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | null;
  available: boolean;
  roomNumber: string | null;
  roomName: string | null;
  startTime: string | null;
  endTime: string | null;
  consultationType: ConsultationType | null;
  consultationTypes: ConsultationType[];
  sessionStatus: string | null;
  nowServing: number | null;
  nextNumber: number | null;
  remainingAppointments: number | null;
};

type Specialisation = {
  id: string;
  name: string;
};

type ViewerRole =
  | "CUSTOMER"
  | "DOCTOR"
  | "MANAGER"
  | "ADMIN"
  | "GUEST"
  | "UNKNOWN"
  | "CHECKING";

type DirectoryFilters = {
  doctor: string;
  specialisationId: string;
  availability: string;
  consultationType: string;
};

const EMPTY_FILTERS: DirectoryFilters = {
  doctor: "",
  specialisationId: "",
  availability: "",
  consultationType: "",
};

const PAGE_SIZE = 20;

// The hospital-wide clinic window shown on the public directory. Individual
// session times come from the live directory entry.
const CLINIC_HOURS_LABEL =
  "07:00–11:00 or 13:00–15:00 · 5 min per patient";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function optionalNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isConsultationType(value: unknown): value is ConsultationType {
  return value === "ONLINE" || value === "PHYSICAL";
}

function parseDirectory(value: unknown): DirectoryDoctor[] {
  if (!Array.isArray(value)) {
    throw new TypeError("The hospital returned an invalid doctor directory.");
  }

  const rows = value.filter(isRecord);
  const parsed = rows
    .map((item): DirectoryDoctor | null => {
      if (typeof item.doctorId !== "string" || !item.doctorId) return null;

      const firstName = optionalString(item.firstName) ?? "";
      const lastName = optionalString(item.lastName) ?? "";
      const builtName = [firstName, lastName].filter(Boolean).join(" ");
      const rawName = optionalString(item.doctorName) ?? builtName;
      if (!rawName) return null;

      const consultationTypes = Array.isArray(item.consultationTypes)
        ? item.consultationTypes.filter(isConsultationType)
        : [];
      const primaryType = isConsultationType(item.consultationType)
        ? item.consultationType
        : null;
      if (primaryType && !consultationTypes.includes(primaryType)) {
        consultationTypes.push(primaryType);
      }

      return {
        doctorId: item.doctorId,
        doctorName: /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`,
        specialisation: optionalString(item.specialisation) ?? "General",
        specialisationId: optionalString(item.specialisationId) ?? "",
        consultationFee: optionalNumber(item.consultationFee),
        available: item.available === true,
        roomNumber: optionalString(item.roomNumber),
        roomName: optionalString(item.roomName),
        startTime: optionalString(item.startTime),
        endTime: optionalString(item.endTime),
        consultationType: primaryType,
        consultationTypes,
        sessionStatus: optionalString(item.sessionStatus),
        nowServing: optionalNumber(item.nowServing),
        nextNumber: optionalNumber(item.nextNumber),
        remainingAppointments: optionalNumber(item.remainingAppointments),
      };
    })
    .filter((doctor): doctor is DirectoryDoctor => doctor !== null);

  if (rows.length > 0 && parsed.length === 0) {
    throw new Error("The hospital returned an incomplete doctor directory.");
  }

  return parsed;
}

function parseSpecialisations(value: unknown): Specialisation[] {
  if (!Array.isArray(value)) {
    throw new TypeError("The hospital returned invalid specialisation data.");
  }

  const byId = new Map<string, Specialisation>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = optionalString(item.id);
    const name = optionalString(item.name);
    if (id && name) byId.set(id, { id, name });
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function formatMoney(value: number | null) {
  if (value === null) return "—";
  return `LKR ${value.toLocaleString("en-LK", {
    maximumFractionDigits: 2,
  })}`;
}

function formatTime(value: string | null) {
  return value ? value.slice(0, 5) : "";
}

function roomLabel(doctor: DirectoryDoctor) {
  if (!doctor.roomNumber) return "Allocated per session";
  return doctor.roomName
    ? `Room ${doctor.roomNumber} · ${doctor.roomName}`
    : `Room ${doctor.roomNumber}`;
}

function availabilityOf(doctor: DirectoryDoctor): [string, string] {
  if (!doctor.available) return ["Unavailable", "red"];
  if (doctor.sessionStatus === "IN_PROGRESS") return ["Attending now", "green"];
  if (doctor.sessionStatus === "OPEN") return ["Accepting bookings", "blue"];
  if (doctor.sessionStatus === "SCHEDULED") return ["Scheduled today", "blue"];
  return ["Available", "green"];
}

function attendanceOf(doctor: DirectoryDoctor) {
  if (!doctor.consultationType) return "Not attending right now";
  const mode = doctor.consultationType === "ONLINE" ? "Online" : "Physical";
  if (doctor.sessionStatus === "IN_PROGRESS") {
    return `${mode} · in consultation`;
  }
  if (doctor.sessionStatus === "OPEN") {
    return `${mode} · ready for patients`;
  }
  if (doctor.sessionStatus === "SCHEDULED") {
    return `${mode} · scheduled`;
  }
  return mode;
}

function pageWindow(page: number, totalPages: number) {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function DirectoryCard({
  doctor,
  isGuest,
  isCustomer,
}: Readonly<{
  doctor: DirectoryDoctor;
  isGuest: boolean;
  isCustomer: boolean;
}>) {
  const [badgeLabel, badgeTone] = availabilityOf(doctor);
  const appointmentHref = `/appointments?doctorId=${encodeURIComponent(
    doctor.doctorId
  )}`;
  const loginHref = `/login?returnTo=${encodeURIComponent(appointmentHref)}`;
  const nextSession =
    doctor.startTime && doctor.endTime
      ? ` · Next session ${formatTime(doctor.startTime)}–${formatTime(
          doctor.endTime
        )}`
      : "";

  let actions: ReactNode = null;
  if (isCustomer) {
    actions = (
      <Link className="hospital-directory__book" href={appointmentHref}>
        Book a session
      </Link>
    );
  } else if (isGuest) {
    actions = (
      <>
        <Link className="hospital-directory__login" href={loginHref}>
          Log in to book
        </Link>
        <Link className="hospital-directory__register" href="/register">
          Register
        </Link>
      </>
    );
  }

  return (
    <article className="hospital-directory__card">
      <header className="hospital-directory__card-head">
        <div>
          <h3>{doctor.doctorName}</h3>
          <p>{doctor.specialisation}</p>
        </div>
        <span
          className={`hospital-directory__badge hospital-directory__badge--${badgeTone}`}
        >
          {badgeLabel}
        </span>
      </header>

      <dl className="hospital-directory__facts">
        <div>
          <dt>Room</dt>
          <dd>{roomLabel(doctor)}</dd>
        </div>
        <div>
          <dt>Consultation fee</dt>
          <dd>{formatMoney(doctor.consultationFee)}</dd>
        </div>
        <div>
          <dt>Clinic hours</dt>
          <dd>{`${CLINIC_HOURS_LABEL}${nextSession}`}</dd>
        </div>
        <div>
          <dt>Attending</dt>
          <dd>{attendanceOf(doctor)}</dd>
        </div>
      </dl>

      <div className="hospital-directory__queue">
        <div>
          <span>Now serving</span>
          <strong>{doctor.nowServing ? `#${doctor.nowServing}` : "—"}</strong>
        </div>
        <div>
          <span>Next number</span>
          <strong>{doctor.nextNumber ? `#${doctor.nextNumber}` : "—"}</strong>
        </div>
        <div>
          <span>Spots left</span>
          <strong>
            {doctor.remainingAppointments !== null
              ? String(doctor.remainingAppointments)
              : "—"}
          </strong>
        </div>
      </div>

      <div className="hospital-directory__card-actions">{actions}</div>
    </article>
  );
}

export default function DoctorDirectory() {
  const [doctors, setDoctors] = useState<DirectoryDoctor[]>([]);
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [viewerRole, setViewerRole] = useState<ViewerRole>("CHECKING");
  const [draftFilters, setDraftFilters] =
    useState<DirectoryFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<DirectoryFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const mountedRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;

    // Guests have no session hint. Treat them as guests without calling the
    // API, which would otherwise return 401 on every public visit.
    if (!hasSessionHint()) {
      void Promise.resolve().then(() => {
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
        if (
          role !== "CUSTOMER" &&
          role !== "DOCTOR" &&
          role !== "MANAGER" &&
          role !== "ADMIN"
        ) {
          throw new Error("The session has an unsupported role.");
        }
        if (active) setViewerRole(role);
      })
      .catch(() => {
        if (active) setViewerRole("UNKNOWN");
      });

    return () => {
      active = false;
    };
  }, []);

  const loadDirectory = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    try {
      const [doctorRows, specialisationRows] = await Promise.all([
        apiRequest<unknown>("public/doctors", { signal: controller.signal }),
        apiRequest<unknown>("specialisations", {
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted || !mountedRef.current) return;

      setDoctors(parseDirectory(doctorRows));
      setSpecialisations(parseSpecialisations(specialisationRows));
      setError("");
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load the hospital doctor directory right now."
      );
    } finally {
      if (!controller.signal.aborted && mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const initialLoad = window.setTimeout(() => {
      void loadDirectory();
    }, 0);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadDirectory();
      }
    }, 15_000);

    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
      window.clearTimeout(initialLoad);
      window.clearInterval(poll);
    };
  }, [loadDirectory]);

  const filteredDoctors = useMemo(() => {
    const query = appliedFilters.doctor.trim().toLocaleLowerCase();

    return doctors.filter((doctor) => {
      if (
        query &&
        !doctor.doctorName.toLocaleLowerCase().includes(query) &&
        !doctor.specialisation.toLocaleLowerCase().includes(query)
      ) {
        return false;
      }

      if (
        appliedFilters.specialisationId &&
        doctor.specialisationId !== appliedFilters.specialisationId
      ) {
        return false;
      }

      if (appliedFilters.availability === "available" && !doctor.available) {
        return false;
      }
      if (appliedFilters.availability === "unavailable" && doctor.available) {
        return false;
      }

      if (
        appliedFilters.consultationType &&
        !doctor.consultationTypes.includes(
          appliedFilters.consultationType as ConsultationType
        )
      ) {
        return false;
      }

      return true;
    });
  }, [appliedFilters, doctors]);

  const totalPages = Math.max(1, Math.ceil(filteredDoctors.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(page, 1), totalPages);

  const visibleDoctors = useMemo(
    () =>
      filteredDoctors.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
      ),
    [filteredDoctors, currentPage]
  );

  const isGuest =
    viewerRole === "GUEST" ||
    viewerRole === "UNKNOWN" ||
    viewerRole === "CHECKING";
  const isCustomer = viewerRole === "CUSTOMER";

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedFilters({ ...draftFilters });
    setPage(1);
  }

  let statusText: string;
  if (loading) {
    statusText = "Loading hospital doctors…";
  } else if (error) {
    statusText = error;
  } else if (filteredDoctors.length > 0) {
    statusText = `Loaded ${filteredDoctors.length} ${
      filteredDoctors.length === 1 ? "doctor" : "doctors"
    }.`;
  } else if (doctors.length > 0) {
    statusText =
      "No data — No doctors match these filters. Try another name or specialisation.";
  } else {
    statusText =
      "No data — No doctors are published yet. Please check back shortly.";
  }

  return (
    <div className="hospital-directory">
      {isGuest && (
        <section
          className="hospital-directory__welcome"
          aria-labelledby="guest-welcome-title"
        >
          <span className="hospital-directory__welcome-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="30"
              height="30"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
              <path d="M19 5.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8.8-1.7z" />
            </svg>
          </span>
          <div className="hospital-directory__welcome-copy">
            <p>Lanka Care Hospital · Visitor access</p>
            <h2 id="guest-welcome-title">Welcome Guest</h2>
            <span>
              You’re browsing the hospital doctor directory. Log in to book a
              session.
            </span>
            <small>Track your live queue and consult online from one place.</small>
          </div>
          <Link
            className="hospital-directory__welcome-action"
            href="/login?returnTo=%2Fappointments"
          >
            Log in to book <span aria-hidden="true">→</span>
          </Link>
        </section>
      )}

      <section
        className="hospital-directory__hero"
        aria-labelledby="directory-heading"
      >
        <p className="hospital-directory__eyebrow">
          <span aria-hidden="true" />{" "}
          Lanka Care Hospital · public directory
        </p>
        <h1 id="directory-heading">Hospital doctors</h1>
        <p className="hospital-directory__hero-copy">
          See who is available, their specialisation, room, consultation fee,
          clinic hours and current queue before you sign in. After signing in,
          use <b>Book a session</b> to choose a doctor and book as usual.
        </p>
        <div className="hospital-directory__hero-actions">
          {isGuest && (
            <Link
              className="hospital-directory__hero-register"
              href="/register"
            >
              Create an account
            </Link>
          )}
          {isCustomer && (
            <Link className="hospital-directory__hero-find" href="/appointments">
              Find a session
            </Link>
          )}
        </div>
      </section>

      <form
        className="hospital-directory__filters"
        aria-label="Search doctors"
        onSubmit={applyFilters}
      >
        <div className="hospital-directory__filters-head">
          <div>
            <h2>Browse doctors</h2>
            <p>All times Asia/Colombo · live queue updates automatically</p>
          </div>
        </div>
        <label>
          <span>Doctor name</span>
          <input
            type="search"
            placeholder="e.g. Perera"
            value={draftFilters.doctor}
            onChange={(event) =>
              setDraftFilters({
                ...draftFilters,
                doctor: event.target.value,
              })
            }
          />
        </label>
        <label>
          <span>Specialisation</span>
          <select
            value={draftFilters.specialisationId}
            onChange={(event) =>
              setDraftFilters({
                ...draftFilters,
                specialisationId: event.target.value,
              })
            }
          >
            <option value="">All specialisations</option>
            {specialisations.map((specialisation) => (
              <option key={specialisation.id} value={specialisation.id}>
                {specialisation.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Availability</span>
          <select
            value={draftFilters.availability}
            onChange={(event) =>
              setDraftFilters({
                ...draftFilters,
                availability: event.target.value,
              })
            }
          >
            <option value="">All doctors</option>
            <option value="available">Available now</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </label>
        <label>
          <span>Consultation type</span>
          <select
            value={draftFilters.consultationType}
            onChange={(event) =>
              setDraftFilters({
                ...draftFilters,
                consultationType: event.target.value,
              })
            }
          >
            <option value="">All types</option>
            <option value="ONLINE">Online</option>
            <option value="PHYSICAL">Physical</option>
          </select>
        </label>
        <div className="hospital-directory__filter-action">
          <button type="submit">Search doctors</button>
        </div>
      </form>

      <p
        className={`hospital-directory__status${error ? " is-error" : ""}`}
        role="status"
        aria-live="polite"
      >
        {loading && !error && (
          <span className="mc-spinner" aria-hidden="true" />
        )}
        <span>{statusText}</span>
      </p>

      <div className="hospital-directory__grid" aria-label="Doctor directory">
        {!loading &&
          visibleDoctors.map((doctor) => (
            <DirectoryCard
              key={doctor.doctorId}
              doctor={doctor}
              isGuest={isGuest}
              isCustomer={isCustomer}
            />
          ))}
      </div>

      {!loading && filteredDoctors.length > PAGE_SIZE && (
        <nav className="hospital-directory__pagination" aria-label="Doctor pages">
          <p>
            Page {currentPage} of {totalPages}
          </p>
          <div>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </button>
            {pageWindow(currentPage, totalPages).map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                className={pageNumber === currentPage ? "is-current" : undefined}
                aria-current={pageNumber === currentPage ? "page" : undefined}
                aria-label={`Go to page ${pageNumber}`}
                onClick={() => setPage(pageNumber)}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
            >
              Next
            </button>
          </div>
        </nav>
      )}

      <p className="hospital-directory__note">
        Queue numbers are non-identifying and update as the clinic progresses.
        Booking and consultations continue in the session dashboard after login.
      </p>
    </div>
  );
}
