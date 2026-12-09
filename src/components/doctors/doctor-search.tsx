"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Pagination from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import { apiRequest } from "@/lib/api";
import { earliestBookableDateInColombo } from "@/lib/dates";
type DoctorResponse = {
  doctorId: string;
  firstName: string;
  lastName: string;
  qualification: string | null;
  biography: string | null;
  specialisation: string;
  consultationFee: number | null;
  available: boolean;
};

type Doctor = {
  id: string;
  fullName: string;
  qualifications: string | null;
  specialisation: string;
  specialisationId: string;
  feeLkr: number | null;
  available: boolean;
};

const PAGE_SIZE = 25;

export default function DoctorSearch() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);
  const activeRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<DoctorResponse[]>("doctors", { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setPage(0);
        setDoctors(
          rows.map((doctor) => ({
            id: doctor.doctorId,
            fullName: `${doctor.firstName} ${doctor.lastName}`,
            specialisation: doctor.specialisation,
            qualifications: doctor.qualification,
            fee: doctor.consultationFee,
            bio: doctor.biography,
            available: doctor.available,
          }))
        );
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Could not load doctors.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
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
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages - 1, 0));
  const visibleDoctors = filtered.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE
  );
  const bookingDate = earliestBookableDateInColombo("MORNING");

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

  function invalidateAvailabilitySearch() {
    setAvailableDoctorIds(null);
  }

  async function applySearch() {
    const searchDate = dateFilter || today;
    const filters = {
      doctor: doctorFilter,
      specialisation: specialisationFilter,
      date: searchDate,
      period: periodFilter,
      availability: availabilityFilter,
      consultationType: typeFilter,
    };
    setAppliedFilters(filters);
    setError("");
    setRefreshing(true);
    try {
      const query = new URLSearchParams({
        date: searchDate,
        period: periodFilter,
        consultationType: typeFilter,
      });
      const specialisationId = doctors.find(
        (doctor) => doctor.specialisation === specialisationFilter
      )?.specialisationId;
      if (specialisationId) query.set("specialisationId", specialisationId);
      const results = await apiRequest<
        Array<{ doctorId: string }>
      >(`sessions/available-doctors?${query}`);
      setAvailableDoctorIds(results.map((doctor) => doctor.doctorId));
    } catch (cause) {
      setAvailableDoctorIds([]);
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to check availability for the selected time."
      );
    } finally {
      setRefreshing(false);
    }
  }

  function clearSearch() {
    setDoctorFilter("");
    setSpecialisationFilter("");
    setDateFilter("");
    setPeriodFilter("MORNING");
    setAvailabilityFilter("");
    setTypeFilter("PHYSICAL");
    setAvailableDoctorIds(null);
    setAppliedFilters({
      doctor: "",
      specialisation: "",
      date: "",
      period: "MORNING",
      availability: "",
      consultationType: "PHYSICAL",
    });
    void loadDirectory(true);
  }

  return (
    <div>
      <input
        className="field mb-6"
        placeholder="Search doctor or specialisation..."
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(0);
        }}
      />

      {loading && (
        <p className="muted">
          <LoadingIndicator label="Loading doctors..." />
        </p>
      )}
      {error && <p className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}

      {!loading && !error && (
        <DataStatus
          count={filtered.length}
          noun={filtered.length === 1 ? "doctor" : "doctors"}
          className="card text-slate-500"
          emptyMessage="No doctors found."
        />
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {visibleDoctors.map((doctor) => (
          <article className="card" key={doctor.id}>
            <h2 className="text-lg font-bold">{doctor.fullName}</h2>
            <p className="mt-1 text-sm text-blue-700">
              {doctor.specialisation}
            </p>
            <p className="mt-3 text-sm text-slate-500">
              {doctor.qualifications || "Qualifications not provided"}
            </p>
            <p className="mt-4 font-bold">
              {doctor.fee === null
                ? "Consultation fee not set"
                : `LKR ${doctor.fee.toLocaleString()}`}
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {doctor.bio || ""}
            </p>
            {!doctor.available && (
              <p className="mt-2 text-sm font-medium text-amber-700">Not currently available</p>
            )}
            {doctor.available && (
              <Link
                className="primary-button mt-4 inline-flex"
                href={`/appointments?${new URLSearchParams({
                  date: bookingDate,
                  period: "MORNING",
                  consultationType: "PHYSICAL",
                  doctorId: doctor.id,
                })}`}
              >
                Make a booking
              </Link>
            )}
          </article>
        ))}
      </div>

      {!loading && !error && (
        <Pagination
          page={currentPage}
          pageSize={PAGE_SIZE}
          totalElements={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          label="doctors"
        />
      )}
    </div>
  );
}
