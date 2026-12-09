"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import Pagination, { usePagination } from "@/components/common/pagination";
import {
  CLINIC_BREAK,
  CLINIC_SLOTS,
  DOCTOR_DUTY,
  SAME_DAY_BOOKING_CUTOFF,
  type ClinicPeriod,
  periodLabel,
  periodRange,
  periodForStartTime,
  sessionPeriod,
} from "@/lib/clinic-schedule";
import PatientQueueTracker from "@/components/patient/patient-queue-tracker";
import { apiRequest } from "@/lib/api";
import {
  colomboDateTime,
  dateKeyInColombo,
  earliestBookableDateInColombo,
} from "@/lib/dates";

type Session = {
  sessionId: string;
  doctorId: string;
  doctorAvailable: boolean;
  doctorName: string;
  specialisation: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  remainingAppointments: number | null;
  maxAppointments: number | null;
  feeLkr: number;
  status: string;
};

type SessionSearchFilters = {
  doctor: string;
  specialisation: string;
  date: string;
  rangeDays: number;
  type: string;
  period: string;
};

type AvailableDoctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | null;
};

type SpecialisationOption = { id: string; name: string };

type Appointment = {
  appointmentId: string;
  bookingReference: string;
  doctorId?: string;
  sessionId: string;
  appointmentNumber: number;
  sessionDate: string;
  sessionStartTime: string;
  acceptanceStatus?: string;
  estimatedConsultationTime: string | null;
  status: string;
  paymentStatus: string;
  consultationFeeLkr: number;
  amountPaidLkr?: number;
  amountDueLkr?: number;
  refundAmountLkr?: number;
  refundStatus?: "PENDING" | "COMPLETED" | null;
  followUpForAppointmentId?: string | null;
  doctorName: string;
  specialisation: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  bookedAt?: string | null;
  checkedInAt?: string | null;
  arrivedAt?: string | null;
  consultationStartedAt?: string | null;
  consultationCompletedAt?: string | null;
  estimatedConsultationEndTime?: string | null;
  minutesPerPatient?: number | null;
  paymentMethod?: string | null;
};

function parseSpecialisations(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid specialisation data.");
  }
  const names = value.map((item: unknown) => {
    if (
      typeof item !== "object" ||
      item === null ||
      Array.isArray(item) ||
      !("name" in item) ||
      typeof item.name !== "string"
    ) {
      throw new Error("The backend returned an incomplete specialisation.");
    }
    return item.name;
  });
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

function parseSpecialisationOptions(value: unknown): SpecialisationOption[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid specialisation data.");
  }
  return value.flatMap((item) =>
    typeof item === "object" &&
    item !== null &&
    !Array.isArray(item) &&
    "id" in item &&
    typeof item.id === "string" &&
    "name" in item &&
    typeof item.name === "string"
      ? [{ id: item.id, name: item.name }]
      : []
  );
}

function addCalendarDays(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function isActiveAppointment(appointment: Appointment) {
  return ["BOOKED", "ARRIVED", "IN_CONSULTATION"].includes(appointment.status);
}

function canCancel(appointment: Appointment) {
  if (
    !appointment.sessionDate ||
    ["CANCELLED", "COMPLETED", "NO_SHOW"].includes(appointment.status)
  ) return false;
  const start = colomboDateTime(
    appointment.sessionDate,
    appointment.sessionStartTime || "00:00"
  );
  const cutoffMinutes =
    appointment.consultationType === "PHYSICAL" ? 60 : 30;
  return (
    start !== null &&
    Date.now() <= start.getTime() - cutoffMinutes * 60_000
  );
}

function cancellationCutoffMinutes(appointment: Appointment) {
  return appointment.consultationType === "PHYSICAL" ? 60 : 30;
}

function sessionDoctorKey(session: Session) {
  return session.doctorId || session.doctorName.toLocaleLowerCase();
}

function bookingWindow(session: Session): "open" | "closed" | "unknown" {
  const start = colomboDateTime(session.sessionDate, session.startTime);
  if (!start) return "unknown";
  const cutoffMinutes = session.consultationType === "PHYSICAL" ? 60 : 30;
  return Date.now() >= start.getTime() - cutoffMinutes * 60_000
    ? "closed"
    : "open";
}

function sessionBookingState(
  session: Session,
  activeAppointment: Appointment | undefined
) {
  if (session.doctorAvailable === false) {
    return { label: "Doctor unavailable", disabled: true };
  }
  if (activeAppointment) {
    return {
      label: `Booked · #${activeAppointment.appointmentNumber}`,
      disabled: true,
    };
  }
  if (session.status !== "OPEN") {
    return {
      label:
        session.status === "COMPLETED"
          ? "Session completed"
          : session.status === "CANCELLED"
            ? "Session cancelled"
            : "Not available",
      disabled: true,
    };
  }
  if (session.remainingAppointments === null) {
    return { label: "Availability unavailable", disabled: true };
  }
  if (session.remainingAppointments <= 0) {
    return { label: "No spots left", disabled: true };
  }
  const window = bookingWindow(session);
  if (window === "unknown") {
    return { label: "Schedule unavailable", disabled: true };
  }
  if (window === "closed") {
    return { label: "Booking closed", disabled: true };
  }
  return { label: "Book this session", disabled: false };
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

function formatEstimatedTime(value: string | null, fallback: string) {
  if (!value) return fallback;
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
      ? `${value}+05:30`
      : value
  );
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatTimestamp(value: string | null) {
  return value ? formatEstimatedTime(value, "Not recorded") : "Not recorded";
}

export default function PatientAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [specialisations, setSpecialisations] = useState<string[]>([]);
  const [specialisationOptions, setSpecialisationOptions] = useState<
    SpecialisationOption[]
  >([]);
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilityPeriod, setAvailabilityPeriod] =
    useState<ClinicPeriod>("MORNING");
  const [availabilityType, setAvailabilityType] = useState<
    "PHYSICAL" | "ONLINE"
  >("PHYSICAL");
  const [availabilitySpecialisation, setAvailabilitySpecialisation] =
    useState("");
  const [requestedAvailableDoctorId, setRequestedAvailableDoctorId] =
    useState("");
  const [availabilityDoctorName, setAvailabilityDoctorName] = useState("");
  const [availableDoctors, setAvailableDoctors] = useState<AvailableDoctor[]>(
    []
  );
  const [selectedAvailableDoctorId, setSelectedAvailableDoctorId] =
    useState("");
  const [availabilityReason, setAvailabilityReason] = useState("");
  const [availabilitySearching, setAvailabilitySearching] = useState(false);
  const [availabilitySearchCompleted, setAvailabilitySearchCompleted] =
    useState(false);
  const [availabilityBooking, setAvailabilityBooking] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [today, setToday] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState("");
  const [rangeDays, setRangeDays] = useState(7);
  const [typeFilter, setTypeFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [specialisationFilter, setSpecialisationFilter] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<SessionSearchFilters>({
    doctor: "",
    specialisation: "",
    date: "",
    rangeDays: 7,
    type: "",
    period: "",
  });
  const [lastBooked, setLastBooked] = useState<Appointment | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const [cancellationTarget, setCancellationTarget] =
    useState<Appointment | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [rescheduleTarget, setRescheduleTarget] =
    useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSessions, setRescheduleSessions] = useState<Session[]>([]);
  const [rescheduleSessionId, setRescheduleSessionId] = useState("");
  const [rescheduleLoading, setRescheduleLoading] = useState(false);
  const [rescheduleError, setRescheduleError] = useState("");
  const [paymentTarget, setPaymentTarget] = useState<Appointment | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD">("CARD");
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [refreshingSessions, setRefreshingSessions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actingAppointmentId, setActingAppointmentId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) {
      return;
    }

    let active = true;
    const query = new URLSearchParams({
      from: rescheduleDate,
      to: rescheduleDate,
      consultationType: rescheduleTarget.consultationType,
    });
    if (rescheduleTarget.doctorId) {
      query.set("doctorId", rescheduleTarget.doctorId);
    }
    apiRequest<Session[]>(`sessions?${query}`)
      .then((rows) => {
        if (!active) return;
        const oldStart = colomboDateTime(
          rescheduleTarget.sessionDate,
          rescheduleTarget.sessionStartTime
        );
        setRescheduleSessions(
          rows.filter((session) => {
            const start = colomboDateTime(session.sessionDate, session.startTime);
            const sameDoctor = rescheduleTarget.doctorId
              ? session.doctorId === rescheduleTarget.doctorId
              : session.doctorName === rescheduleTarget.doctorName;
            return (
              sameDoctor &&
              session.consultationType === rescheduleTarget.consultationType &&
              session.sessionDate === rescheduleDate &&
              session.status === "OPEN" &&
              session.doctorAvailable &&
              (session.remainingAppointments ?? 0) > 0 &&
              start !== null &&
              oldStart !== null &&
              start.getTime() > oldStart.getTime()
            );
          })
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setRescheduleError(
            cause instanceof Error
              ? cause.message
              : "Unable to load sessions for rescheduling."
          );
        }
      })
      .finally(() => {
        if (active) setRescheduleLoading(false);
      });

    return () => {
      active = false;
    };
  }, [rescheduleDate, rescheduleTarget]);

  const refreshData = useCallback(async () => {
    setError("");
    try {
      const [appointmentRows, sessionRows, specialisationRows] = await Promise.all([
        apiRequest<Appointment[]>("appointments/me"),
        apiRequest<Session[]>("sessions"),
        apiRequest<unknown>("specialisations"),
      ]);
      setAppointments(appointmentRows);
      setSessions(sessionRows);
      setSpecialisations(parseSpecialisations(specialisationRows));
      setSpecialisationOptions(
        parseSpecialisationOptions(specialisationRows)
      );
      setLastBooked((current) =>
        current
          ? appointmentRows.find(
              (appointment) =>
                appointment.appointmentId === current.appointmentId
            ) ?? current
          : null
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load appointments."
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<Appointment[]>("appointments/me"),
      apiRequest<Session[]>("sessions"),
      apiRequest<unknown>("specialisations"),
    ])
      .then(([appointmentRows, sessionRows, specialisationRows]) => {
        if (!active) return;
        const currentDate = dateKeyInColombo();
        setAppointments(appointmentRows);
        setSessions(sessionRows);
        setSpecialisations(parseSpecialisations(specialisationRows));
        setSpecialisationOptions(
          parseSpecialisationOptions(specialisationRows)
        );
        setToday(currentDate);
        setAvailabilityDate(
          (current) => current || earliestBookableDateInColombo()
        );
        setDateFilter((current) => current || currentDate);
        const requestedSession = new URLSearchParams(window.location.search).get(
          "sessionId"
        );
        const searchParams = new URLSearchParams(window.location.search);
        const requestedDate = searchParams.get("date");
        const requestedTime = searchParams.get("startTime");
        const requestedPeriod = searchParams.get("period");
        const requestedType = searchParams.get("consultationType");
        const requestedSpecialisation = searchParams.get("specialisationId");
        const requestedDoctor = searchParams.get("doctorId");
        if (requestedDate) setAvailabilityDate(requestedDate);
        if (requestedPeriod === "MORNING" || requestedPeriod === "EVENING") {
          setAvailabilityPeriod(requestedPeriod);
        } else if (
          requestedTime &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(requestedTime)
        ) {
          const legacyPeriod = periodForStartTime(requestedTime);
          if (legacyPeriod) setAvailabilityPeriod(legacyPeriod);
        }
        if (requestedType === "ONLINE" || requestedType === "PHYSICAL") {
          setAvailabilityType(requestedType);
        }
        if (requestedSpecialisation) {
          setAvailabilitySpecialisation(requestedSpecialisation);
        }
        if (requestedDoctor) {
          setRequestedAvailableDoctorId(requestedDoctor);
        }
        if (
          requestedSession &&
          sessionRows.some((s) => s.sessionId === requestedSession)
        ) {
          setSelectedSessionId(requestedSession);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Unable to load appointments."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleAppointments = useMemo(() => {
    if (
      lastBooked &&
      !appointments.some(
        (appointment) =>
          appointment.appointmentId === lastBooked.appointmentId
      )
    ) {
      return [lastBooked, ...appointments];
    }
    return appointments;
  }, [appointments, lastBooked]);

  const visibleAvailableDoctors = useMemo(() => {
    const query = availabilityDoctorName.trim().toLocaleLowerCase();
    return availableDoctors.filter((doctor) =>
      `${doctor.firstName} ${doctor.lastName}`
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [availabilityDoctorName, availableDoctors]);

  const selectedAvailableDoctor = availableDoctors.find(
    (doctor) => doctor.doctorId === selectedAvailableDoctorId
  );

  const filteredAppointments = useMemo(() => {
    const needle = historySearch.trim().toLocaleLowerCase();
    if (!needle) return visibleAppointments;
    return visibleAppointments.filter((appointment) =>
      `${appointment.doctorName} ${appointment.specialisation} ${appointment.status} ${appointment.bookingReference}`
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [historySearch, visibleAppointments]);

  const historyPage = usePagination(filteredAppointments, 10);

  const matchingSessions = useMemo(() => {
    if (!today) return [];
    const query = appliedFilters.doctor.trim().toLocaleLowerCase();
    const rangeStart = appliedFilters.date || today;
    const rangeEnd = addCalendarDays(rangeStart, appliedFilters.rangeDays - 1);
    return sessions
      .filter(
        (session) =>
          session.sessionDate >= rangeStart && session.sessionDate <= rangeEnd
      )
      .filter(
        (session) =>
          !appliedFilters.type ||
          session.consultationType === appliedFilters.type
      )
      .filter(
        (session) =>
          !appliedFilters.specialisation ||
          session.specialisation === appliedFilters.specialisation
      )
      .filter(
        (session) =>
          !query || session.doctorName.toLocaleLowerCase().includes(query)
      )
      .sort((a, b) => {
        const dateOrder = a.sessionDate.localeCompare(b.sessionDate);
        return dateOrder || a.startTime.localeCompare(b.startTime);
      });
  }, [
    appliedFilters,
    sessions,
    today,
  ]);

  const filteredSessions = useMemo(
    () =>
      matchingSessions.filter(
        (session) =>
          !appliedFilters.period ||
          sessionPeriod(session.startTime, session.endTime) ===
            appliedFilters.period
      ),
    [appliedFilters.period, matchingSessions]
  );

  const bookableSessions = useMemo(
    () =>
      matchingSessions.filter((session) => {
        const activeAppointment = visibleAppointments.find(
          (appointment) =>
            appointment.sessionId === session.sessionId &&
            isActiveAppointment(appointment)
        );
        return !sessionBookingState(session, activeAppointment).disabled;
      }),
    [matchingSessions, visibleAppointments]
  );

  const sessionPage = usePagination(filteredSessions, 10);

  const selectedSession = sessions.find(
    (session) => session.sessionId === selectedSessionId
  );
  const selectedDoctorKey = selectedSession
    ? sessionDoctorKey(selectedSession)
    : "";
  const selectedDoctorSessions = bookableSessions.filter(
    (session) => sessionDoctorKey(session) === selectedDoctorKey
  );
  const selectedDoctorDates = [
    ...new Set(selectedDoctorSessions.map((session) => session.sessionDate)),
  ].sort();
  const selectedSessionPeriod = selectedSession
    ? sessionPeriod(selectedSession.startTime, selectedSession.endTime)
    : null;
  const bookingDoctors = useMemo(
    () =>
      [...new Map(
        bookableSessions.map((session) => [
          sessionDoctorKey(session),
          { key: sessionDoctorKey(session), name: session.doctorName },
        ])
      ).values()].sort((a, b) => a.name.localeCompare(b.name)),
    [bookableSessions]
  );

  function chooseBookingSession(
    doctorKey: string,
    sessionDate: string,
    preferredPeriod: string | null
  ) {
    const nextSession =
      bookableSessions.find(
        (session) =>
          sessionDoctorKey(session) === doctorKey &&
          session.sessionDate === sessionDate &&
          sessionPeriod(session.startTime, session.endTime) === preferredPeriod
      ) ??
      bookableSessions.find(
        (session) =>
          sessionDoctorKey(session) === doctorKey &&
          session.sessionDate === sessionDate
      );
    if (nextSession) selectBookingSession(nextSession);
  }

  function selectBookingSession(session: Session) {
    setSelectedSessionId(session.sessionId);
    const period = sessionPeriod(session.startTime, session.endTime);
    if (!period) return;
    setPeriodFilter(period);
    setAppliedFilters((current) => ({ ...current, period }));
  }
  const completedCount = visibleAppointments.filter(
    (appointment) => appointment.status === "COMPLETED"
  ).length;
  const pendingPaymentCount = visibleAppointments.filter(
    (appointment) =>
      appointment.paymentStatus === "PENDING" &&
      isActiveAppointment(appointment)
  ).length;
  const queueAppointment = visibleAppointments
    .filter(
      (appointment) =>
        appointment.sessionDate === today &&
        appointment.appointmentNumber > 0 &&
        isActiveAppointment(appointment)
    )
    .sort((a, b) =>
      a.sessionStartTime.localeCompare(b.sessionStartTime)
    )[0];

  async function searchSessions() {
    setSearching(true);
    setAppliedFilters({
      doctor: doctorFilter,
      specialisation: specialisationFilter,
      date: dateFilter,
      rangeDays,
      type: typeFilter,
      period: periodFilter,
    });
    setSelectedSessionId("");
    await refreshData();
    setSearching(false);
  }

  function resetAvailableDoctorSearch() {
    setAvailableDoctors([]);
    setSelectedAvailableDoctorId("");
    setAvailabilitySearchCompleted(false);
  }

  async function searchAvailableDoctors() {
    setError("");
    setMessage("");
    setSelectedAvailableDoctorId("");
    setAvailabilitySearchCompleted(false);
    setAvailabilitySearching(true);
    try {
      const query = new URLSearchParams({
        date: availabilityDate,
        period: availabilityPeriod,
        consultationType: availabilityType,
      });
      if (availabilitySpecialisation) {
        query.set("specialisationId", availabilitySpecialisation);
      }
      const results = await apiRequest<AvailableDoctor[]>(
        `sessions/available-doctors?${query}`
      );
      setAvailableDoctors(results);
      setAvailabilitySearchCompleted(true);
      if (requestedAvailableDoctorId) {
        setSelectedAvailableDoctorId(
          results.some(
            (doctor) => doctor.doctorId === requestedAvailableDoctorId
          )
            ? requestedAvailableDoctorId
            : ""
        );
        setRequestedAvailableDoctorId("");
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to search doctors for this time."
      );
      setAvailableDoctors([]);
      setAvailabilitySearchCompleted(false);
    } finally {
      setAvailabilitySearching(false);
    }
  }

  async function bookAvailableDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!selectedAvailableDoctor) {
      setError("Choose an available doctor before confirming your booking.");
      return;
    }
    if (
      availabilityReason.trim().length < 5 ||
      availabilityReason.trim().length > 500
    ) {
      setError("Please enter a reason between 5 and 500 characters.");
      return;
    }

    setAvailabilityBooking(true);
    try {
      const created = await apiRequest<Appointment>(
        "appointments/preferred-slot",
        {
          method: "POST",
          body: JSON.stringify({
            doctorId: selectedAvailableDoctor.doctorId,
            sessionDate: availabilityDate,
            period: availabilityPeriod,
            consultationType: availabilityType,
            reason: availabilityReason.trim(),
          }),
        }
      );
      setLastBooked(created);
      setAppointments((current) => [
        created,
        ...current.filter(
          (appointment) =>
            appointment.appointmentId !== created.appointmentId
        ),
      ]);
      setAvailabilityReason("");
      setAvailableDoctors([]);
      setSelectedAvailableDoctorId("");
      setAvailabilitySearchCompleted(false);
      setMessage(`Appointment booked: ${created.bookingReference}`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to book this time slot."
      );
    } finally {
      setAvailabilityBooking(false);
    }
  }

  async function refreshSessions() {
    setRefreshingSessions(true);
    try {
      await refreshData();
    } finally {
      setRefreshingSessions(false);
    }
  }

  function clearSessionFilters() {
    const defaults: SessionSearchFilters = {
      doctor: "",
      specialisation: "",
      date: today ?? "",
      rangeDays: 7,
      type: "",
      period: "",
    };
    setDoctorFilter("");
    setSpecialisationFilter("");
    setDateFilter(today ?? "");
    setRangeDays(7);
    setTypeFilter("");
    setPeriodFilter("");
    setAppliedFilters(defaults);
    setSelectedSessionId("");
  }

  async function bookAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setReasonError("");
    setMessage("");

    if (!selectedSession || selectedSessionId === "") {
      setError("Choose an available session before confirming your booking.");
      return;
    }
    if (reason.trim().length < 5 || reason.trim().length > 500) {
      setReasonError("Please enter a reason between 5 and 500 characters.");
      return;
    }
    const existingAppointment = visibleAppointments.find(
      (appointment) =>
        appointment.sessionId === selectedSession.sessionId &&
        isActiveAppointment(appointment)
    );
    if (existingAppointment) {
      setError(
        `You already have an active appointment (#${existingAppointment.appointmentNumber}) in this session.`
      );
      return;
    }
    if (sessionBookingState(selectedSession, undefined).disabled) {
      setError("This session is no longer available for booking.");
      await refreshData();
      return;
    }
    setSaving(true);
    try {
      const created = await apiRequest<Appointment>("appointments", {
        method: "POST",
        body: JSON.stringify({
          sessionId: selectedSession.sessionId,
          reason: reason.trim(),
        }),
      });
      setLastBooked(created);
      setAppointments((current) => [
        created,
        ...current.filter(
          (appointment) =>
            appointment.appointmentId !== created.appointmentId
        ),
      ]);
      setMessage(`Appointment booked: ${created.bookingReference}`);
      setReason("");
      await refreshData();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to book appointment."
      );
    } finally {
      setSaving(false);
    }
  }

  async function payAppointment(appointmentId: string, method: "CASH" | "CARD") {
    setError("");
    setMessage("");
    setActingAppointmentId(appointmentId);
    try {
      await apiRequest(`appointments/${encodeURIComponent(appointmentId)}/payments`, {
        method: "POST",
        body: JSON.stringify({ method }),
      });
      setMessage(`${method === "CASH" ? "Cash" : "Card"} payment completed.`);
      setPaymentTarget(null);
      await refreshData();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to record payment."
      );
    } finally {
      setActingAppointmentId("");
    }
  }

  function openPayment(appointment: Appointment) {
    setError("");
    setMessage("");
    setPaymentMethod("CARD");
    setPaymentTarget(appointment);
  }

  async function confirmPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentTarget) return;
    await payAppointment(paymentTarget.appointmentId, paymentMethod);
  }

  async function updateAppointment(
    appointmentId: string,
    action: "cancel",
    reason?: string
  ): Promise<boolean> {
    setError("");
    setMessage("");
    setActingAppointmentId(appointmentId);
    try {
      const updated = await apiRequest<Appointment>(
        `appointments/${encodeURIComponent(appointmentId)}/${action}`,
        {
          method: "PATCH",
          ...(action === "cancel"
            ? { body: JSON.stringify({ reason }) }
            : {}),
        }
      );
      setMessage(
        updated.refundStatus === "PENDING"
          ? "Appointment cancelled. A refund request is waiting for clinic staff to process it manually."
          : "Appointment cancelled."
      );
      await refreshData();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to update appointment."
      );
      return false;
    } finally {
      setActingAppointmentId("");
    }
  }

  async function confirmCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = cancellationReason.trim();
    if (!cancellationTarget || !reason) {
      setError("Enter a reason for cancelling this appointment.");
      return;
    }
    if (
      await updateAppointment(
        cancellationTarget.appointmentId,
        "cancel",
        reason
      )
    ) {
      setCancellationTarget(null);
      setCancellationReason("");
    }
  }

  async function confirmReschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rescheduleTarget || !rescheduleSessionId) {
      setRescheduleError("Choose an available session.");
      return;
    }
    setRescheduleError("");
    setError("");
    setActingAppointmentId(rescheduleTarget.appointmentId);
    try {
      const updated = await apiRequest<Appointment>(
        `appointments/${encodeURIComponent(rescheduleTarget.appointmentId)}/reschedule`,
        {
          method: "PATCH",
          body: JSON.stringify({ sessionId: rescheduleSessionId }),
        }
      );
      setRescheduleTarget(null);
      setRescheduleSessionId("");
      setMessage(
        updated.refundStatus === "PENDING"
          ? "Appointment rescheduled. The fee difference is awaiting a manual refund."
          : (updated.amountDueLkr ?? 0) > 0
            ? `Appointment rescheduled. ${formatMoney(updated.amountDueLkr ?? 0)} remains due.`
            : "Appointment rescheduled."
      );
      await refreshData();
    } catch (cause) {
      setRescheduleError(
        cause instanceof Error ? cause.message : "Unable to reschedule this appointment."
      );
    } finally {
      setActingAppointmentId("");
    }
  }

  const activeCount = visibleAppointments.filter(isActiveAppointment).length;

  return (
    <Workspace
      role="patient"
      title="Book a session"
      description="Find a doctor, confirm your appointment, and follow your queue."
    >
      <section className="patient-overview" aria-label="Appointment overview">
        <article className="workspace-metric workspace-metric--plain">
          <span>My appointments</span>
          <strong>{visibleAppointments.length}</strong>
        </article>
        <article className="workspace-metric workspace-metric--plain">
          <span>Active visits</span>
          <strong>{activeCount}</strong>
        </article>
        <article className="workspace-metric workspace-metric--plain">
          <span>Completed</span>
          <strong>{completedCount}</strong>
        </article>
        <article className="workspace-metric workspace-metric--plain">
          <span>Pending payment</span>
          <strong>{pendingPaymentCount}</strong>
        </article>
      </section>

      {queueAppointment && (
        <PatientQueueTracker appointment={queueAppointment} />
      )}

      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appointment-payment-title"
        >
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
            onSubmit={confirmPayment}
          >
            <div>
              <h2
                id="appointment-payment-title"
                className="text-xl font-bold text-slate-900"
              >
                Confirm payment
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Appointment #{paymentTarget.appointmentNumber} ·{" "}
                {formatMoney(
                  paymentTarget.amountDueLkr ?? paymentTarget.consultationFeeLkr
                )}
              </p>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-700">
                Payment method
              </legend>
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <input
                  type="radio"
                  name="payment-method"
                  value="CASH"
                  checked={paymentMethod === "CASH"}
                  onChange={() => setPaymentMethod("CASH")}
                />
                <span>
                  <strong>Cash</strong>
                  <small className="block text-slate-500">Pay at the hospital reception</small>
                </span>
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <input
                  type="radio"
                  name="payment-method"
                  value="CARD"
                  checked={paymentMethod === "CARD"}
                  onChange={() => setPaymentMethod("CARD")}
                />
                <span>
                  <strong>Card</strong>
                  <small className="block text-slate-500">Record a card payment</small>
                </span>
              </label>
            </fieldset>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="secondary-button"
                type="button"
                disabled={actingAppointmentId === paymentTarget.appointmentId}
                onClick={() => {
                  setPaymentTarget(null);
                  setError("");
                }}
              >
                Cancel
              </button>
              <button
                className="primary-button disabled:cursor-wait disabled:opacity-60"
                type="submit"
                disabled={actingAppointmentId === paymentTarget.appointmentId}
              >
                {actingAppointmentId === paymentTarget.appointmentId
                  ? "Processing…"
                  : `Confirm ${paymentMethod.toLowerCase()} payment`}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancellationTarget && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appointment-cancellation-title"
        >
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
            onSubmit={confirmCancellation}
          >
            <div>
              <h2
                id="appointment-cancellation-title"
                className="text-xl font-bold text-slate-900"
              >
                Cancel appointment
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Please tell us why you are cancelling queue #
                {cancellationTarget.appointmentNumber}. This appointment will
                remain in your history.
              </p>
              {cancellationTarget.paymentStatus === "PAID" && (
                <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  A refund request will be sent to clinic staff. Refunds are
                  processed manually; cancelling here does not issue an
                  automatic payment refund.
                </p>
              )}
            </div>
            <label className="block text-sm font-medium text-slate-700">
              Reason for cancellation
              <textarea
                className="field min-h-28 resize-y"
                value={cancellationReason}
                onChange={(event) => setCancellationReason(event.target.value)}
                maxLength={500}
                required
                autoFocus
              />
            </label>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="secondary-button"
                type="button"
                disabled={actingAppointmentId === cancellationTarget.appointmentId}
                onClick={() => {
                  setCancellationTarget(null);
                  setCancellationReason("");
                  setError("");
                }}
              >
                Keep appointment
              </button>
              <button
                className="primary-button disabled:cursor-wait disabled:opacity-60"
                type="submit"
                disabled={
                  actingAppointmentId === cancellationTarget.appointmentId ||
                  !cancellationReason.trim()
                }
              >
                {actingAppointmentId === cancellationTarget.appointmentId
                  ? "Cancelling…"
                  : "Confirm cancellation"}
              </button>
            </div>
          </form>
        </div>
      )}

      {rescheduleTarget && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appointment-reschedule-title"
        >
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
            onSubmit={confirmReschedule}
          >
            <div>
              <h2
                id="appointment-reschedule-title"
                className="text-xl font-bold text-slate-900"
              >
                Reschedule appointment
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Choose a later open session with {rescheduleTarget.doctorName}.
                Any paid amount carries over; a remaining balance or refund is
                calculated from the new session fee.
              </p>
            </div>
            <label className="block text-sm font-medium text-slate-700">
              New session date
              <input
                className="field"
                type="date"
                min={rescheduleTarget.sessionDate}
                value={rescheduleDate}
                onChange={(event) => {
                  setRescheduleDate(event.target.value);
                  setRescheduleSessionId("");
                  setRescheduleSessions([]);
                  setRescheduleLoading(true);
                  setRescheduleError("");
                }}
                required
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Available session
              <select
                className="field"
                value={rescheduleSessionId}
                onChange={(event) => setRescheduleSessionId(event.target.value)}
                disabled={rescheduleLoading || rescheduleSessions.length === 0}
                required
              >
                <option value="">
                  {rescheduleLoading
                    ? "Loading available sessions…"
                    : rescheduleSessions.length === 0
                      ? "No later sessions available for this date"
                      : "Select a session"}
                </option>
                {rescheduleSessions.map((session) => (
                  <option key={session.sessionId} value={session.sessionId}>
                    {formatTime(session.startTime)} · {session.sessionDate} ·{" "}
                    {formatMoney(session.feeLkr)} · {session.remainingAppointments} spots
                  </option>
                ))}
              </select>
            </label>
            {rescheduleError && (
              <p className="text-sm text-red-700" role="alert">
                {rescheduleError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="secondary-button"
                type="button"
                disabled={actingAppointmentId === rescheduleTarget.appointmentId}
                onClick={() => {
                  setRescheduleTarget(null);
                  setRescheduleSessionId("");
                  setRescheduleSessions([]);
                  setRescheduleLoading(false);
                  setRescheduleError("");
                }}
              >
                Keep appointment
              </button>
              <button
                className="primary-button disabled:cursor-wait disabled:opacity-60"
                type="submit"
                disabled={
                  rescheduleLoading ||
                  !rescheduleSessionId ||
                  actingAppointmentId === rescheduleTarget.appointmentId
                }
              >
                {actingAppointmentId === rescheduleTarget.appointmentId
                  ? "Rescheduling…"
                  : "Confirm reschedule"}
              </button>
            </div>
          </form>
        </div>
      )}

      <section
        className="patient-session-search"
        aria-label="Search sessions"
        hidden
      >
        <div className="patient-session-search__heading">
          <div>
            <p className="workspace-page-head__eyebrow">LANKA CARE HOSPITAL · COLOMBO</p>
            <h2>Find a doctor</h2>
            <p>Choose an available session. All times are shown in Asia/Colombo.</p>
          </div>
          <span aria-hidden="true">✚</span>
        </div>
        <div className="patient-session-search__filters">
          <label>
            Doctor name
            <input
              className="field"
              type="search"
              placeholder="Search doctors"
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
              min={today ? earliestBookableDateInColombo() : undefined}
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
            />
          </label>
          <label>
            Sessions for
            <select
              className="field"
              value={rangeDays}
              onChange={(event) => setRangeDays(Number(event.target.value))}
            >
              <option value={7}>Next week</option>
              <option value={14}>Next two weeks</option>
              <option value={21}>Next three weeks</option>
              <option value={28}>Next month</option>
              <option value={35}>Next 5 weeks</option>
              <option value={42}>Next 6 weeks</option>
              <option value={49}>Next 7 weeks</option>
              <option value={56}>Next 8 weeks</option>
              <option value={63}>Next 9 weeks</option>
            </select>
          </label>
          <label>
            Time slot
            <select
              className="field"
              value={periodFilter}
              onChange={(event) => setPeriodFilter(event.target.value)}
            >
              <option value="">All slots</option>
              {CLINIC_SLOTS.map((slot) => (
                <option key={slot.key} value={slot.key}>
                  {slot.label} {slot.start}–{slot.end}
                </option>
              ))}
            </select>
          </label>
          <label>
            Session type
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
            className="primary-button patient-session-search__submit"
            type="button"
            onClick={() => void searchSessions()}
            disabled={loading || searching}
          >
            {searching ? "Searching…" : "Search sessions"}
          </button>
          <button
            className="secondary-button patient-session-search__reset"
            type="button"
            onClick={clearSessionFilters}
          >
            Clear filters
          </button>
        </div>
      </section>

      <section
        className="clinic-slot-guide"
        aria-label="Booking windows and number issuing periods"
      >
        <div>
          <h2>Clinic slots</h2>
          <p>
            Book online 24/7 for a future date. For same-day consultations,
            choose an open number-issuing period before it closes.
          </p>
        </div>
        <div className="clinic-slot-guide__slots">
          {CLINIC_SLOTS.map((slot) => (
            <span key={slot.key} className={`clinic-slot clinic-slot--${slot.key.toLowerCase()}`}>
              <strong>{slot.label}</strong>
              {slot.start}–{slot.end}
            </span>
          ))}
          <span className="clinic-slot clinic-slot--break">
            <strong>Break</strong>
            {CLINIC_BREAK.start}–{CLINIC_BREAK.end} · no numbers issued
          </span>
          <span className="clinic-slot clinic-slot--duty">
            <strong>Doctor duty</strong>
            {DOCTOR_DUTY.start}–{DOCTOR_DUTY.end} · 8 work hours + lunch
          </span>
        </div>
        <p className="clinic-slot-guide__note">
          Same-day number issuing closes at {SAME_DAY_BOOKING_CUTOFF}. After
          that, choose tomorrow or a later date. You may cancel before the
          appointment cutoff: 60 minutes before a physical session or 30
          minutes before an online session. Paid cancellations require manual
          clinic refund processing. Doctors remain on duty until 16:00 so they
          can finish the queue issued before 15:00.
        </p>
      </section>

      <section className="card space-y-5" aria-label="Book a preferred time">
        <div>
          <p className="workspace-page-head__eyebrow">
            LANKA CARE HOSPITAL · PATIENT BOOKING
          </p>
          <h2 className="text-xl font-bold">Find a doctor and choose a time</h2>
          <p className="mt-1 text-sm text-slate-600">
            Choose a date and a morning or afternoon queue. Each queue issues
            up to 30 numbers; doctors can see up to 60 patients per day.
            Times are shown in Asia/Colombo.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium">
            Appointment date
            <input
              className="field"
              type="date"
              min={today ? earliestBookableDateInColombo() : undefined}
              value={availabilityDate}
              onChange={(event) => {
                setAvailabilityDate(event.target.value);
                resetAvailableDoctorSearch();
              }}
              required
            />
          </label>
          <label className="text-sm font-medium">
            Number-issuing period
            <select
              className="field"
              value={availabilityPeriod}
              onChange={(event) => {
                setAvailabilityPeriod(event.target.value as ClinicPeriod);
                resetAvailableDoctorSearch();
              }}
            >
              {CLINIC_SLOTS.map((slot) => (
                <option key={slot.key} value={slot.key}>
                  {slot.label} · {slot.start}–{slot.end}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Consultation type
            <select
              className="field"
              value={availabilityType}
              onChange={(event) => {
                setAvailabilityType(
                  event.target.value as "PHYSICAL" | "ONLINE"
                );
                resetAvailableDoctorSearch();
              }}
            >
              <option value="PHYSICAL">Physical</option>
              <option value="ONLINE">Online</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Specialisation
            <select
              className="field"
              value={availabilitySpecialisation}
              onChange={(event) => {
                setAvailabilitySpecialisation(event.target.value);
                resetAvailableDoctorSearch();
              }}
            >
              <option value="">All specialisations</option>
              {specialisationOptions.map((specialisation) => (
                <option key={specialisation.id} value={specialisation.id}>
                  {specialisation.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Doctor name
            <input
              className="field"
              type="search"
              value={availabilityDoctorName}
              onChange={(event) => {
                setAvailabilityDoctorName(event.target.value);
                setSelectedAvailableDoctorId("");
              }}
              placeholder="Filter available doctors"
            />
          </label>
          <div className="flex items-end">
            <button
              className="primary-button w-full"
              type="button"
              onClick={() => void searchAvailableDoctors()}
              disabled={
                loading ||
                availabilitySearching ||
                !availabilityDate
              }
            >
              {availabilitySearching ? "Searching…" : "Search availability"}
            </button>
          </div>
        </div>

        {error && (
          <p className="workspace-inline-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="workspace-inline-success" role="status">
            {message}
          </p>
        )}

        {lastBooked && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="font-semibold text-emerald-900">
              Booking sent to the doctor · {lastBooked.bookingReference}
            </p>
            <p className="mt-1 text-sm text-emerald-900">
              Queue number <strong>#{lastBooked.appointmentNumber}</strong> ·{" "}
              {formatDate(lastBooked.sessionDate)} at{" "}
              {formatTime(lastBooked.sessionStartTime)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {lastBooked.paymentStatus !== "PAID" &&
                lastBooked.acceptanceStatus === "ACCEPTED" && (
                <button
                  className="primary-button"
                  type="button"
                  disabled={
                    actingAppointmentId === lastBooked.appointmentId
                  }
                  onClick={() => openPayment(lastBooked)}
                >
                  {actingAppointmentId === lastBooked.appointmentId
                    ? "Processing payment…"
                    : `Pay ${formatMoney(lastBooked.consultationFeeLkr)}`}
                </button>
              )}
              {lastBooked.acceptanceStatus !== "ACCEPTED" && (
                <p className="text-sm text-emerald-900">
                  Payment becomes available after the doctor accepts your
                  booking.
                </p>
              )}
              <Link className="secondary-button" href="#my-appointments">
                View my appointments
              </Link>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setLastBooked(null)}
              >
                Book another time
              </button>
            </div>
          </div>
        )}

        {availableDoctors.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            {visibleAvailableDoctors.map((doctor) => (
              <label
                key={doctor.doctorId}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  selectedAvailableDoctorId === doctor.doctorId
                    ? "border-teal-600 bg-teal-50 ring-2 ring-teal-100"
                    : "border-slate-200 hover:border-teal-300"
                }`}
              >
                <span className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="available-doctor"
                    value={doctor.doctorId}
                    checked={selectedAvailableDoctorId === doctor.doctorId}
                    onChange={() =>
                      setSelectedAvailableDoctorId(doctor.doctorId)
                    }
                    className="mt-1"
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="block">
                      Dr. {doctor.firstName} {doctor.lastName}
                    </strong>
                    <span className="block text-sm text-slate-600">
                      {doctor.specialisation}
                    </span>
                    <span className="mt-2 block text-sm font-semibold text-teal-800">
                      {doctor.consultationFee === null
                        ? "Fee not published"
                        : formatMoney(doctor.consultationFee)}
                    </span>
                  </span>
                </span>
              </label>
            ))}
            {visibleAvailableDoctors.length === 0 && (
              <p className="text-sm text-slate-600">
                No available doctors match that name. Try another search.
              </p>
            )}
          </div>
        )}
        {!availabilitySearching &&
          availabilitySearchCompleted &&
          availableDoctors.length === 0 && (
            <p className="text-sm text-slate-600" role="status">
              No doctors are available for this date, time, specialisation, and
              consultation type. Try another option.
            </p>
          )}
        {!availabilitySearching &&
          !availabilitySearchCompleted &&
          selectedAvailableDoctorId === "" && (
            <p className="text-sm text-slate-600" role="status">
              Search to see doctors available at your selected date and time.
            </p>
          )}

        {selectedAvailableDoctor && (
          <form
            className="space-y-4 rounded-xl bg-slate-50 p-4"
            onSubmit={bookAvailableDoctor}
          >
            <h3 className="font-semibold">
              Confirm {availabilityType === "ONLINE" ? "online" : "physical"}{" "}
              visit with Dr. {selectedAvailableDoctor.firstName}{" "}
              {selectedAvailableDoctor.lastName}
            </h3>
            <p className="text-sm text-slate-600">
              {formatDate(availabilityDate)} ·{" "}
              {periodLabel(availabilityPeriod)}{" "}
              ({periodRange(availabilityPeriod)})
            </p>
            <label className="block text-sm font-medium">
              Reason for visit
              <textarea
                className="field min-h-24"
                value={availabilityReason}
                onChange={(event) =>
                  setAvailabilityReason(event.target.value)
                }
                minLength={5}
                maxLength={500}
                required
              />
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={availabilityBooking}
            >
              {availabilityBooking ? "Booking…" : "Confirm booking"}
            </button>
          </form>
        )}
      </section>

      <div className="patient-booking-layout" hidden>
        <section className="patient-sessions" aria-label="Available sessions">
          <div className="patient-sessions__heading">
            <h2>Available sessions</h2>
            <div className="flex items-center gap-3">
              <span>
                {loading
                  ? "Loading sessions…"
                  : `${filteredSessions.length} session${filteredSessions.length === 1 ? "" : "s"}`}
              </span>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void refreshSessions()}
                disabled={loading || refreshingSessions || searching}
              >
                {refreshingSessions ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </div>

          {loading && <p className="workspace-empty" role="status">Loading available sessions…</p>}
          {!loading && !error && filteredSessions.length === 0 && (
            <div className="workspace-empty">
              <p>
                {matchingSessions.some(
                  (session) =>
                    sessionPeriod(session.startTime, session.endTime) === null
                )
                  ? "Some published sessions are outside the current number-issuing windows. No number can be booked until the schedule is updated."
                  : appliedFilters.period && matchingSessions.length > 0
                    ? `No sessions match this time slot. ${matchingSessions.length} session${matchingSessions.length === 1 ? " is" : "s are"} available at other times.`
                    : "No upcoming sessions match these filters. Try another date or clear the filters."}
              </p>
              {appliedFilters.period && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setPeriodFilter("");
                    setAppliedFilters((current) => ({
                      ...current,
                      period: "",
                    }));
                  }}
                >
                  Show all time slots
                </button>
              )}
            </div>
          )}

          <div className="patient-session-list">
            {sessionPage.pageItems.map((session) => {
              const activeAppointment = visibleAppointments.find(
                (appointment) =>
                  appointment.sessionId === session.sessionId &&
                  isActiveAppointment(appointment)
              );
              const button = sessionBookingState(session, activeAppointment);
              const selected = session.sessionId === selectedSessionId;

              return (
                <article
                  className={`patient-session-card${selected ? " is-selected" : ""}`}
                  key={session.sessionId}
                >
                  <div className="patient-session-card__heading">
                    <div>
                      <p className="patient-session-card__specialisation">
                        {session.specialisation || "General"}
                      </p>
                      <h3>{session.doctorName || "Doctor"}</h3>
                    </div>
                    <div className="patient-session-card__badges">
                      <span className={`patient-session-card__type patient-session-card__type--${session.consultationType.toLowerCase()}`}>
                        {session.consultationType === "ONLINE" ? "Online" : "Physical"}
                      </span>
                      <span className={`patient-session-card__slot patient-session-card__slot--${(sessionPeriod(session.startTime, session.endTime) ?? "outside").toLowerCase()}`}>
                        {periodLabel(sessionPeriod(session.startTime, session.endTime))}
                      </span>
                    </div>
                  </div>

                  <p className="patient-session-card__when">
                    {formatDate(session.sessionDate)} · {formatTime(session.startTime)}
                    {session.endTime ? `–${formatTime(session.endTime)}` : ""}
                    {session.roomNumber ? ` · Room ${session.roomNumber}` : ""}
                  </p>

                  <div className="patient-session-card__footer">
                    <div>
                      <strong>{formatMoney(session.feeLkr)}</strong>
                      <span>
                        {session.remainingAppointments === null
                          ? "Availability not reported"
                          : session.maxAppointments === null
                            ? `${session.remainingAppointments} spots left`
                            : `${session.remainingAppointments} of ${session.maxAppointments} spots left`}
                      </span>
                    </div>
                    <button
                      className={`primary-button patient-session-card__book${selected ? " is-selected" : ""}`}
                      type="button"
                      disabled={button.disabled || saving}
                      onClick={() => {
                        selectBookingSession(session);
                        setLastBooked(null);
                        setMessage("");
                        setError("");
                      }}
                    >
                      {selected && !button.disabled ? "Selected" : button.label}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination
            page={sessionPage.page}
            totalPages={sessionPage.totalPages}
            onChange={sessionPage.setPage}
          />
        </section>

        <aside className="patient-booking-panel" aria-label="Confirm booking">
          {lastBooked ? (
            <div className="patient-booking-success" role="status">
              <p className="patient-booking-success__eyebrow">BOOKING CONFIRMED</p>
              <h2>You&apos;re booked in!</h2>
              <p className="patient-booking-success__reference">
                Booking reference <strong>{lastBooked.bookingReference}</strong>
              </p>
              <div className="patient-booking-success__number">
                <span>Your no.</span>
                <strong>#{lastBooked.appointmentNumber}</strong>
              </div>
              <p>
                Estimated time:{" "}
                <strong>
                  {formatEstimatedTime(
                    lastBooked.estimatedConsultationTime,
                    formatTime(lastBooked.sessionStartTime)
                  )}
                </strong>
              </p>
              {lastBooked.consultationType === "PHYSICAL" && lastBooked.roomNumber && (
                <p>
                  Room: <strong>{lastBooked.roomNumber}</strong>
                </p>
              )}
              <p className="muted">
                Your queue number is allocated as soon as the booking is confirmed.
                The doctor must accept it before payment.
              </p>
              {lastBooked.paymentStatus !== "PAID" &&
                lastBooked.acceptanceStatus === "ACCEPTED" && (
                <button
                  className="primary-button"
                  type="button"
                  disabled={actingAppointmentId === lastBooked.appointmentId}
                  onClick={() => openPayment(lastBooked)}
                >
                  {actingAppointmentId === lastBooked.appointmentId
                    ? "Processing payment…"
                    : `Pay ${formatMoney(lastBooked.consultationFeeLkr)}`}
                </button>
              )}
              <Link className="secondary-button" href="#my-appointments">
                View my appointments
              </Link>
              <button
                className="patient-booking-success__another"
                type="button"
                onClick={() => {
                  setLastBooked(null);
                  setSelectedSessionId("");
                }}
              >
                Book another session
              </button>
            </div>
          ) : selectedSession ? (
            <>
              <div className="patient-booking-panel__heading">
                <p>CONFIRM YOUR VISIT</p>
                <h2>Book: {selectedSession.doctorName}</h2>
                <span>
                  {selectedSession.specialisation} · {formatDate(selectedSession.sessionDate)}
                </span>
                <span>
                  {formatTime(selectedSession.startTime)}–{formatTime(selectedSession.endTime)} ·{" "}
                  {selectedSession.consultationType === "ONLINE" ? "Online" : "Physical"} ·{" "}
                  {formatMoney(selectedSession.feeLkr)}
                </span>
                {sessionPeriod(selectedSession.startTime, selectedSession.endTime) && (
                  <span className="patient-booking-panel__period">
                    {periodLabel(sessionPeriod(selectedSession.startTime, selectedSession.endTime))} slot ·{" "}
                    {periodRange(sessionPeriod(selectedSession.startTime, selectedSession.endTime)!)}
                  </span>
                )}
              </div>
              <form className="patient-booking-form" onSubmit={bookAppointment}>
                <label htmlFor="patient-booking-doctor">Available doctor</label>
                <select
                  id="patient-booking-doctor"
                  className="field"
                  value={selectedDoctorKey}
                  onChange={(event) => {
                    const doctorSessions = bookableSessions.filter(
                      (session) =>
                        sessionDoctorKey(session) === event.target.value
                    );
                    const nextSession =
                      doctorSessions.find(
                        (session) =>
                          session.sessionDate === selectedSession.sessionDate &&
                          sessionPeriod(session.startTime, session.endTime) ===
                            selectedSessionPeriod
                      ) ?? doctorSessions[0];
                    if (nextSession) selectBookingSession(nextSession);
                  }}
                  disabled={saving}
                >
                  {bookingDoctors.map((doctor) => (
                    <option key={doctor.key} value={doctor.key}>
                      {doctor.name}
                    </option>
                  ))}
                </select>
                <label htmlFor="patient-booking-date">Appointment date</label>
                <select
                  id="patient-booking-date"
                  className="field"
                  value={selectedSession.sessionDate}
                  onChange={(event) =>
                    chooseBookingSession(
                      selectedDoctorKey,
                      event.target.value,
                      selectedSessionPeriod
                    )
                  }
                  disabled={saving}
                >
                  {selectedDoctorDates.map((date) => (
                    <option key={date} value={date}>
                      {formatDate(date)}
                    </option>
                  ))}
                </select>
                <label htmlFor="patient-booking-slot">Number-issuing time slot</label>
                <select
                  id="patient-booking-slot"
                  className="field"
                  value={selectedSessionPeriod ?? ""}
                  onChange={(event) => {
                    const slot = CLINIC_SLOTS.find(
                      (item) => item.key === event.target.value
                    );
                    if (!slot) return;
                    const nextSession = bookableSessions.find(
                      (session) =>
                        sessionDoctorKey(session) === selectedDoctorKey &&
                        session.sessionDate === selectedSession.sessionDate &&
                        sessionPeriod(session.startTime, session.endTime) ===
                          slot.key
                    );
                    if (!nextSession) return;
                    selectBookingSession(nextSession);
                  }}
                  disabled={saving}
                >
                  {CLINIC_SLOTS.map((slot) => {
                    const hasBookableSession = bookableSessions.some(
                      (session) =>
                        sessionDoctorKey(session) === selectedDoctorKey &&
                        session.sessionDate === selectedSession.sessionDate &&
                        sessionPeriod(session.startTime, session.endTime) ===
                          slot.key
                    );
                    return (
                      <option
                        key={slot.key}
                        value={slot.key}
                        disabled={!hasBookableSession}
                      >
                        {slot.label} · {slot.start}–{slot.end}
                        {!hasBookableSession ? " · unavailable" : ""}
                      </option>
                    );
                  })}
                </select>
                <p className="patient-booking-form__hint">
                  Only manager-opened sessions for doctors marked available can
                  be booked. No numbers are issued from 12:30 to 13:30.
                </p>
                <label htmlFor="patient-booking-reason">Reason for visit</label>
                <textarea
                  id="patient-booking-reason"
                  className="field"
                  rows={4}
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (reasonError) setReasonError("");
                  }}
                  aria-invalid={Boolean(reasonError) || undefined}
                  required
                />
                {reasonError && (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {reasonError}
                  </p>
                )}
                <p className="patient-booking-form__hint">
                  Your queue number is allocated as soon as you confirm.
                </p>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving ? "Confirming booking…" : "Confirm my booking"}
                </button>
                <button
                  className="patient-booking-form__cancel"
                  type="button"
                  onClick={() => {
                    setSelectedSessionId("");
                    setReason("");
                  }}
                  disabled={saving}
                >
                  Choose another session
                </button>
              </form>
            </>
          ) : (
            <div className="patient-booking-panel__empty">
              <span aria-hidden="true">✚</span>
              <h2>Choose a session</h2>
              <p>Select an available doctor session to review the details and book.</p>
            </div>
          )}
        </aside>
      </div>

      {message && <p role="status" className="workspace-inline-success">{message}</p>}
      {error && <p role="alert" className="workspace-inline-error">{error}</p>}

      <section id="my-appointments" className="patient-appointment-history">
        <div className="patient-appointment-history__heading">
          <div>
            <p className="workspace-page-head__eyebrow">YOUR VISITS</p>
            <h2>My appointments</h2>
          </div>
          <div className="patient-appointment-history__controls">
            <label className="patient-appointment-history__search">
              <span className="sr-only">Search appointments</span>
              <input
                className="field"
                type="search"
                placeholder="Search your appointments"
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
              />
            </label>
            <div className="patient-appointment-history__stats">
              <span>{visibleAppointments.length} total</span>
              <span>{completedCount} completed</span>
              <span>{pendingPaymentCount} pending payment</span>
            </div>
          </div>
        </div>

        {loading && <p role="status" className="muted">Loading appointments…</p>}
        {!loading && !error && visibleAppointments.length === 0 && (
          <p className="workspace-empty">Your bookings will appear here after you confirm a session.</p>
        )}
        {!loading && !error && visibleAppointments.length > 0 && filteredAppointments.length === 0 && (
          <p className="workspace-empty">No appointments match this search.</p>
        )}
        <div className="patient-appointment-list">
          {historyPage.pageItems.map((appointment) => (
            <article
              className="patient-appointment-card"
              data-status={appointment.status}
              data-type={appointment.consultationType}
              key={appointment.appointmentId}
            >
              <div className="patient-appointment-card__main">
                <div>
                  <p className="patient-appointment-card__specialisation">
                    {appointment.specialisation}
                  </p>
                  <h3>{appointment.doctorName}</h3>
                  <p>
                    {formatDate(appointment.sessionDate)} ·{" "}
                    {formatTime(appointment.sessionStartTime)}
                    {appointment.roomNumber
                      ? ` · Room ${appointment.roomNumber}`
                      : appointment.consultationType === "ONLINE"
                        ? " · Online"
                        : ""}
                  </p>
                </div>
                <div className="patient-appointment-card__reference">
                  <span>{appointment.bookingReference}</span>
                  <strong>Queue #{appointment.appointmentNumber}</strong>
                  <span>{formatMoney(appointment.consultationFeeLkr)}</span>
                  {appointment.amountDueLkr !== undefined &&
                    appointment.amountDueLkr > 0 && (
                      <span className="text-amber-700">
                        Due {formatMoney(appointment.amountDueLkr)}
                      </span>
                    )}
                  {appointment.refundStatus === "PENDING" && (
                    <span className="text-amber-700">Refund pending</span>
                  )}
                </div>
              </div>
              <div className="patient-appointment-card__status">
                <span className="workspace-status" data-status={appointment.status}>
                  {appointment.status.replaceAll("_", " ")}
                </span>
                <span className={`patient-appointment-card__type patient-appointment-card__type--${appointment.consultationType.toLowerCase()}`}>
                  {appointment.consultationType === "ONLINE" ? "Online" : "Physical"}
                </span>
                <span
                  className={`patient-appointment-card__payment${
                    appointment.paymentStatus === "PENDING"
                      ? " is-pending"
                      : appointment.paymentStatus === "PAID"
                        ? " is-paid"
                        : ""
                  }`}
                >
                  Payment: {appointment.paymentStatus.replaceAll("_", " ")}
                  {appointment.paymentMethod
                    ? ` · ${appointment.paymentMethod.replaceAll("_", " ")}`
                    : ""}
                </span>
                {appointment.acceptanceStatus === "PENDING" &&
                  appointment.status === "BOOKED" && (
                    <span className="text-xs text-amber-800">
                      Awaiting doctor acceptance
                    </span>
                  )}
              </div>
              <dl className="patient-appointment-card__details">
                <div>
                  <dt>Allocated slot</dt>
                  <dd>
                    {appointment.estimatedConsultationTime
                      ? formatEstimatedTime(
                          appointment.estimatedConsultationTime,
                          "Not allocated"
                        )
                      : "Not allocated"}
                    {appointment.estimatedConsultationEndTime
                      ? ` – ${formatEstimatedTime(
                          appointment.estimatedConsultationEndTime,
                          ""
                        )}`
                      : ""}
                  </dd>
                </div>
                {appointment.minutesPerPatient != null && (
                  <div>
                    <dt>Consultation length</dt>
                    <dd>{appointment.minutesPerPatient} minutes</dd>
                  </div>
                )}
                {appointment.bookedAt && (
                  <div>
                    <dt>Booked</dt>
                    <dd>{formatTimestamp(appointment.bookedAt)}</dd>
                  </div>
                )}
                {(appointment.checkedInAt || appointment.arrivedAt) && (
                  <div>
                    <dt>Checked in</dt>
                    <dd>
                      {formatTimestamp(
                        appointment.checkedInAt ?? appointment.arrivedAt ?? null
                      )}
                    </dd>
                  </div>
                )}
                {appointment.consultationStartedAt && (
                  <div>
                    <dt>Consultation started</dt>
                    <dd>{formatTimestamp(appointment.consultationStartedAt)}</dd>
                  </div>
                )}
                {appointment.consultationCompletedAt && (
                  <div>
                    <dt>Consultation completed</dt>
                    <dd>{formatTimestamp(appointment.consultationCompletedAt)}</dd>
                  </div>
                )}
              </dl>
              <div className="patient-appointment-card__actions">
                {appointment.paymentStatus === "PENDING" &&
                  appointment.acceptanceStatus === "ACCEPTED" &&
                  ["BOOKED", "ARRIVED"].includes(appointment.status) && (
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={actingAppointmentId === appointment.appointmentId}
                      onClick={() => openPayment(appointment)}
                    >
                      {actingAppointmentId === appointment.appointmentId
                        ? "Processing…"
                        : "Pay now"}
                    </button>
                  )}
                {appointment.status === "BOOKED" &&
                  canCancel(appointment) && (
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={actingAppointmentId === appointment.appointmentId}
                        onClick={() => {
                          setRescheduleTarget(appointment);
                          setRescheduleDate(addCalendarDays(appointment.sessionDate, 1));
                          setRescheduleSessionId("");
                          setRescheduleSessions([]);
                          setRescheduleLoading(true);
                          setRescheduleError("");
                        }}
                      >
                        Reschedule
                      </button>
                  )}
                {canCancel(appointment) && (
                  <button
                    className="patient-appointment-card__cancel"
                    type="button"
                    disabled={actingAppointmentId === appointment.appointmentId}
                    onClick={() => {
                      setCancellationTarget(appointment);
                      setCancellationReason("");
                    }}
                  >
                    Cancel appointment
                  </button>
                )}
                {!canCancel(appointment) &&
                  !["CANCELLED", "COMPLETED", "NO_SHOW"].includes(
                    appointment.status
                  ) && (
                    <span className="text-xs text-slate-500">
                      Cancellation closes{" "}
                      {cancellationCutoffMinutes(appointment)} minutes before
                      the session.
                    </span>
                  )}
                {appointment.refundStatus === "PENDING" && (
                    <span className="text-xs text-slate-500">
                      Refund pending · clinic staff will process it manually.
                    </span>
                  )}
                {(appointment.status === "IN_CONSULTATION" ||
                  appointment.status === "COMPLETED") && (
                  <Link
                    className="secondary-button"
                    href={`/consultation?appointmentId=${encodeURIComponent(appointment.appointmentId)}`}
                  >
                    {appointment.consultationType === "ONLINE" &&
                    appointment.status === "IN_CONSULTATION"
                      ? "Join online consultation"
                      : "Open consultation"}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
        <Pagination
          page={historyPage.page}
          totalPages={historyPage.totalPages}
          onChange={historyPage.setPage}
        />
      </section>
    </Workspace>
  );
}
