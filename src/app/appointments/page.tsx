"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Workspace from "@/components/common/workspace";
import Pagination from "@/components/common/pagination";
import SearchableSelect from "@/components/common/searchable-select";
import PaymentDialog from "@/components/common/payment-dialog";
import {
  DataStatus,
  LoadingIndicator,
} from "@/components/common/loading-indicator";
import BookingConfirmation from "@/components/appointments/booking-confirmation";
import {
  CLINIC_BREAK,
  CLINIC_SLOTS,
  DOCTOR_DUTY,
  type ClinicPeriod,
} from "@/lib/clinic-schedule";
import {
  colomboDateTime,
  earliestBookableDateInColombo,
} from "@/lib/dates";
import { ApiError, apiRequest } from "@/lib/api";
import styles from "./appointments.module.css";

type Appointment = {
  appointmentId: string;
  bookingReference: string;
  sessionId: string;
  appointmentNumber: number;
  sessionDate: string;
  sessionStartTime: string;
  acceptanceStatus?: string;
  estimatedConsultationTime: string | null;
  status: string;
  paymentStatus: string;
  consultationFeeLkr: number;
  doctorName: string;
  specialisation: string;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  bookedAt?: string | null;
  checkedInAt?: string | null;
  arrivedAt?: string | null;
  consultationStartedAt?: string | null;
  consultationCompletedAt?: string | null;
  paymentMethod?: string | null;
  acceptanceStatusDetail?: string | null;
};

type Doctor = {
  doctorId: string;
  specialisation: string;
  specialisationId: string;
};

type AvailableDoctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | null;
};

type SessionQueue = {
  nowServing?: number | null;
  nextNumber?: number | null;
  maxAppointments?: number | null;
  remainingAppointments?: number | null;
  status?: string;
};

type QueueRequestState = {
  appointmentId: string;
  summary: SessionQueue | null;
  error: string;
  loading: boolean;
};

const APPOINTMENT_PAGE_SIZE = 10;

// BR-07 as specified by the product owner: a patient may cancel an
// appointment until 60 minutes before a physical session starts and until
// 30 minutes before an online session starts. Payment status never affects
// the right to cancel - only this time rule applies.
const PHYSICAL_CANCELLATION_CUTOFF_MINUTES = 60;
const ONLINE_CANCELLATION_CUTOFF_MINUTES = 30;

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    const details = [
      `HTTP ${cause.status}`,
      cause.errorCode,
      cause.referenceId ? `Reference ${cause.referenceId}` : null,
    ].filter(Boolean);
    return `${cause.message} (${details.join(" · ")})`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

type PagedResponse<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};

type PatientReviewSummary = {
  reviewId: string;
  appointmentId: string;
  rating: number;
  comment: string | null;
  moderationStatus: string;
  createdAt: string;
};

function cancellationCutoffMinutes(appointment: Appointment) {
  return appointment.consultationType === "ONLINE"
    ? ONLINE_CANCELLATION_CUTOFF_MINUTES
    : PHYSICAL_CANCELLATION_CUTOFF_MINUTES;
}

function canCancel(appointment: Appointment) {
  if (!appointment.sessionDate) return false;
  if (
    ["CANCELLED", "COMPLETED", "NO_SHOW", "IN_CONSULTATION"].includes(
      appointment.status
    )
  ) {
    return false;
  }
  const start = colomboDateTime(
    appointment.sessionDate,
    appointment.sessionStartTime || "00:00"
  );
  return (
    start !== null &&
    Date.now() <=
      start.getTime() - cancellationCutoffMinutes(appointment) * 60_000
  );
}

function matchesAppointmentSearch(appointment: Appointment, search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return true;

  return [
    appointment.doctorName,
    appointment.specialisation,
    appointment.appointmentId,
    appointment.bookingReference,
    appointment.appointmentNumber,
    appointment.sessionDate,
    appointment.sessionStartTime,
    appointment.status,
    appointment.paymentStatus,
    appointment.consultationType,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function currentDateInColombo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatSessionDateTime(appointment: Appointment) {
  const time = appointment.sessionStartTime || "00:00";
  const timestamp = new Date(
    `${appointment.sessionDate}T${time}${time.length === 5 ? ":00" : ""}+05:30`
  );
  if (Number.isNaN(timestamp.getTime())) {
    return `${appointment.sessionDate} · ${time}`;
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function formatClock(value: string) {
  return value?.slice(0, 5) || "—";
}

function addMinutesToClock(value: string, minutes: number) {
  const [hour, minute] = formatClock(value).split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return "—";
  const total = hour * 60 + minute + minutes;
  const nextHour = Math.floor((total % (24 * 60)) / 60);
  const nextMinute = total % 60;
  return `${String(nextHour).padStart(2, "0")}:${String(nextMinute).padStart(2, "0")}`;
}

function formatTimestamp(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function availabilityQuery(
  date: string,
  period: ClinicPeriod,
  consultationType: "PHYSICAL" | "ONLINE",
  specialisationId: string
) {
  const query = new URLSearchParams({ date, period, consultationType });
  if (specialisationId) query.set("specialisationId", specialisationId);
  return query;
}

function AppointmentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedPeriod = searchParams.get("period");
  const initialPeriod: ClinicPeriod =
    requestedPeriod === "EVENING" ? "EVENING" : "MORNING";
  const requestedDate = searchParams.get("date");
  const minimumDate = earliestBookableDateInColombo(initialPeriod);
  const [activeAppointments, setActiveAppointments] = useState<Appointment[]>([]);
  const [historyAppointments, setHistoryAppointments] = useState<Appointment[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [historyTotalElements, setHistoryTotalElements] = useState(0);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [availabilityDate, setAvailabilityDate] = useState(() =>
    requestedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    requestedDate >= minimumDate
      ? requestedDate
      : minimumDate
  );
  const [period, setPeriod] = useState<ClinicPeriod>(initialPeriod);
  const [consultationType, setConsultationType] =
    useState<"PHYSICAL" | "ONLINE">(
      searchParams.get("consultationType") === "ONLINE" ? "ONLINE" : "PHYSICAL"
    );
  const [specialisationId, setSpecialisationId] = useState(
    searchParams.get("specialisationId") || ""
  );
  const [doctorName, setDoctorName] = useState("");
  const [availableDoctors, setAvailableDoctors] = useState<AvailableDoctor[]>([]);
  const [availabilityResultsKey, setAvailabilityResultsKey] = useState<
    string | null
  >(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [requestedDoctorId, setRequestedDoctorId] = useState(
    searchParams.get("doctorId") || ""
  );
  const [availabilitySearching, setAvailabilitySearching] = useState(false);
  const [availabilitySearchCompleted, setAvailabilitySearchCompleted] =
    useState(false);
  const [availabilityVerified, setAvailabilityVerified] = useState(false);
  const [checkingBookingAvailability, setCheckingBookingAvailability] =
    useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [queueRequestState, setQueueRequestState] =
    useState<QueueRequestState | null>(null);
  const [queueRefreshVersion, setQueueRefreshVersion] = useState(0);
  const [searchError, setSearchError] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [message, setMessage] = useState("");
  const [appointmentPage, setAppointmentPage] = useState(0);
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [paymentAppointment, setPaymentAppointment] = useState<Appointment | null>(null);
  const [cancelingAppointment, setCancelingAppointment] =
    useState<Appointment | null>(null);
  const [cancellationReason, setCancellationReason] = useState(
    "Cancelled by patient"
  );
  const [cancellationSubmitting, setCancellationSubmitting] = useState(false);
  const [cancellationError, setCancellationError] = useState("");
  const [lastBooked, setLastBooked] = useState<Appointment | null>(null);
  const [myReviews, setMyReviews] = useState<
    Record<string, PatientReviewSummary>
  >({});
  const [reviewingAppointment, setReviewingAppointment] =
    useState<Appointment | null>(null);
  const [reviewRating, setReviewRating] = useState("5");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState("");

  const fetchAppData = useCallback(
    (signal?: AbortSignal, targetPage = page) =>
      Promise.all([
        apiRequest<Appointment[]>("appointments/me/active", { signal }),
        apiRequest<PagedResponse<Appointment>>(
          `appointments/me/history?page=${targetPage}&size=${APPOINTMENT_PAGE_SIZE}`,
          { signal }
        ),
        apiRequest<Doctor[]>("doctors", { signal }),
      ]),
    [page]
  );

  const applyAppointmentsPayload = useCallback(
    (activeRows: Appointment[], historyPayload: PagedResponse<Appointment>) => {
      setActiveAppointments(Array.isArray(activeRows) ? activeRows : []);
      setHistoryAppointments(
        Array.isArray(historyPayload?.content) ? historyPayload.content : []
      );
      setPage(Number.isFinite(historyPayload?.page) ? historyPayload.page : 0);
      setTotalPages(Math.max(1, Number(historyPayload?.totalPages) || 1));
      setHistoryTotalElements(Number(historyPayload?.totalElements) || 0);
    },
    []
  );

  const loadData = useCallback(
    async (targetPage = page) => {
      setPageError("");
      try {
        const [activeRows, historyPayload, doctorRows] = await fetchAppData(
          undefined,
          targetPage
        );
        applyAppointmentsPayload(activeRows, historyPayload);
        setDoctors(doctorRows);
      } catch (cause) {
        setPageError(requestErrorMessage(cause, "Unable to load appointments."));
      } finally {
        setLoading(false);
      }
    },
    [applyAppointmentsPayload, fetchAppData, page]
  );

  const loadMyReviews = useCallback(async () => {
    try {
      const rows = await apiRequest<PatientReviewSummary[]>("reviews/me");
      if (!Array.isArray(rows)) return;
      const byAppointment: Record<string, PatientReviewSummary> = {};
      for (const row of rows) {
        if (row && typeof row.appointmentId === "string") {
          byAppointment[row.appointmentId] = row;
        }
      }
      setMyReviews(byAppointment);
    } catch {
      // Feedback already given is re-checked when the dialog is opened, so a
      // failed preload must never block the page.
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchAppData(controller.signal)
      .then(([activeRows, historyPayload, doctorRows]) => {
        if (!active) return;
        applyAppointmentsPayload(activeRows, historyPayload);
        setDoctors(doctorRows);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setPageError(requestErrorMessage(cause, "Unable to load appointments."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    void loadMyReviews();

    return () => {
      active = false;
      controller.abort();
    };
  }, [applyAppointmentsPayload, fetchAppData, loadMyReviews]);

  const currentColomboDate = currentDateInColombo();
  const patientQueueAppointment = useMemo(() => {
    const candidates = activeAppointments
      .filter(
        (appointment) =>
          appointment.sessionDate >= currentColomboDate &&
          !["CANCELLED", "COMPLETED", "NO_SHOW"].includes(appointment.status)
      )
      .sort((left, right) => {
        const byDateTime =
          `${left.sessionDate}T${left.sessionStartTime}`.localeCompare(
            `${right.sessionDate}T${right.sessionStartTime}`
          );
        return byDateTime || left.appointmentNumber - right.appointmentNumber;
      });

    return (
      candidates.find((appointment) => appointment.status === "IN_CONSULTATION") ??
      candidates[0] ??
      null
    );
  }, [activeAppointments, currentColomboDate]);
  const queueSessionId = patientQueueAppointment?.sessionId ?? null;
  const queueAppointmentId = patientQueueAppointment?.appointmentId ?? null;
  const queueIsToday =
    patientQueueAppointment?.sessionDate === currentColomboDate;
  const currentQueueRequest =
    queueRequestState?.appointmentId === queueAppointmentId
      ? queueRequestState
      : null;
  const queueSummary = currentQueueRequest?.summary ?? null;
  const queueError = currentQueueRequest?.error ?? "";
  const queueLoading = currentQueueRequest?.loading ?? false;

  useEffect(() => {
    if (!queueSessionId || !queueAppointmentId || !queueIsToday) {
      return;
    }

    let active = true;
    let requestPending = false;
    const activeSessionId = queueSessionId;
    const activeAppointmentId = queueAppointmentId;

    async function refreshQueue() {
      if (requestPending) return;
      requestPending = true;
      setQueueRequestState((current) => ({
        appointmentId: activeAppointmentId,
        summary:
          current?.appointmentId === activeAppointmentId
            ? current.summary
            : null,
        error: "",
        loading: true,
      }));
      try {
        const summary = await apiRequest<SessionQueue>(
          `sessions/${encodeURIComponent(activeSessionId)}/queue`
        );
        if (active) {
          setQueueRequestState({
            appointmentId: activeAppointmentId,
            summary,
            error: "",
            loading: false,
          });
        }
      } catch (cause) {
        if (active) {
          setQueueRequestState({
            appointmentId: activeAppointmentId,
            summary: null,
            error: requestErrorMessage(cause, "Unable to load the live queue."),
            loading: false,
          });
        }
      } finally {
        requestPending = false;
      }
    }

    void refreshQueue();
    const intervalId = window.setInterval(() => void refreshQueue(), 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [queueAppointmentId, queueIsToday, queueRefreshVersion, queueSessionId]);

  const specialisations = useMemo(
    () =>
      [...new Map(
        doctors.map((doctor) => [
          doctor.specialisationId,
          { id: doctor.specialisationId, name: doctor.specialisation },
        ])
      ).values()].sort((a, b) => a.name.localeCompare(b.name)),
    [doctors]
  );

  const filteredAvailableDoctors = useMemo(() => {
    const query = doctorName.trim().toLocaleLowerCase();
    return availableDoctors.filter((doctor) =>
      !query ||
      `Dr. ${doctor.firstName} ${doctor.lastName}`
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [availableDoctors, doctorName]);

  const selectedDoctor = availableDoctors.find(
    (doctor) => doctor.doctorId === selectedDoctorId
  );
  const resultsMatchCriteria =
    availabilityResultsKey ===
    availabilityQuery(
      availabilityDate,
      period,
      consultationType,
      specialisationId
    ).toString();

  const activePendingPaymentCount = activeAppointments.filter(
    (appointment) => appointment.paymentStatus === "PENDING"
  ).length;
  const totalAppointmentCount =
    activeAppointments.length + historyTotalElements;
  const activeVisitCount = activeAppointments.filter((appointment) =>
    ["BOOKED", "ARRIVED", "IN_CONSULTATION"].includes(appointment.status)
  ).length;
  const completedVisitCount = historyAppointments.filter(
    (appointment) => appointment.status === "COMPLETED"
  ).length;
  const confirmedAppointment = useMemo(
    () =>
      activeAppointments.find(
        (appointment) =>
          appointment.acceptanceStatus === "ACCEPTED" &&
          !["CANCELLED", "COMPLETED", "NO_SHOW"].includes(appointment.status)
      ) ?? null,
    [activeAppointments]
  );
  const searchedAppointments = useMemo(
    () =>
      activeAppointments.filter((appointment) =>
        matchesAppointmentSearch(appointment, appointmentSearch)
      ),
    [activeAppointments, appointmentSearch]
  );
  const appointmentTotalPages = Math.ceil(
    searchedAppointments.length / APPOINTMENT_PAGE_SIZE
  );
  const currentAppointmentPage = Math.min(
    appointmentPage,
    Math.max(appointmentTotalPages - 1, 0)
  );
  const visibleAppointments = searchedAppointments.slice(
    currentAppointmentPage * APPOINTMENT_PAGE_SIZE,
    (currentAppointmentPage + 1) * APPOINTMENT_PAGE_SIZE
  );

  async function searchAvailableDoctors() {
    setSearchError("");
    setBookingError("");
    setMessage("");
    setSelectedDoctorId("");
    setAvailabilitySearchCompleted(false);
    setAvailabilityVerified(false);
    setAvailabilityResultsKey(null);
    setAvailabilitySearching(true);
    try {
      const query = availabilityQuery(
        availabilityDate,
        period,
        consultationType,
        specialisationId
      );
      const criteriaKey = query.toString();
      const rows = await apiRequest<AvailableDoctor[]>(
        `sessions/available-doctors?${criteriaKey}`
      );
      setAvailableDoctors(rows);
      setAvailabilityResultsKey(criteriaKey);
      setAvailabilitySearchCompleted(true);
      const requestedDoctorAvailable = Boolean(
        requestedDoctorId &&
          rows.some((doctor) => doctor.doctorId === requestedDoctorId)
      );
      if (requestedDoctorAvailable) {
        setSelectedDoctorId(requestedDoctorId);
        setAvailabilityVerified(true);
      }
      setRequestedDoctorId("");
    } catch (cause) {
      setAvailableDoctors([]);
      setAvailabilitySearchCompleted(false);
      setSearchError(requestErrorMessage(cause, "Unable to search doctors."));
    } finally {
      setAvailabilitySearching(false);
    }
  }

  async function checkBookingAvailability() {
    if (!selectedDoctorId) return;

    setCheckingBookingAvailability(true);
    setBookingError("");
    try {
      const query = availabilityQuery(
        availabilityDate,
        period,
        consultationType,
        specialisationId
      );
      const criteriaKey = query.toString();

      const rows = await apiRequest<AvailableDoctor[]>(
        `sessions/available-doctors?${criteriaKey}`
      );
      setAvailableDoctors(rows);
      setAvailabilityResultsKey(criteriaKey);
      setAvailabilitySearchCompleted(true);

      if (!rows.some((doctor) => doctor.doctorId === selectedDoctorId)) {
        setSelectedDoctorId("");
        setAvailabilityVerified(false);
        setBookingError(
          "This doctor is not available for the updated date and time slot. Choose another available doctor."
        );
        return;
      }

      setAvailabilityVerified(true);
    } catch (cause) {
      setAvailabilityVerified(false);
      setBookingError(
        requestErrorMessage(cause, "Unable to check the updated availability.")
      );
    } finally {
      setCheckingBookingAvailability(false);
    }
  }

  async function bookAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBookingError("");
    setMessage("");
    if (!selectedDoctor) {
      setBookingError("Choose an available doctor before confirming your booking.");
      return;
    }
    if (reason.trim().length < 5 || reason.trim().length > 500) {
      setBookingError("Enter a reason between 5 and 500 characters.");
      return;
    }
    if (!availabilityVerified) {
      setBookingError("Check availability again after changing the date or time slot.");
      return;
    }

    setSaving(true);
    try {
      const created = await apiRequest<Appointment>("appointments/preferred-slot", {
        method: "POST",
        body: JSON.stringify({
          doctorId: selectedDoctor.doctorId,
          sessionDate: availabilityDate,
          period,
          consultationType,
          reason: reason.trim(),
        }),
      });
      setLastBooked(created);
      setMessage(`Appointment booked: ${created.bookingReference}`);
      setReason("");
      setAvailableDoctors([]);
      setSelectedDoctorId("");
      setAvailabilitySearchCompleted(false);
      setAvailabilityVerified(false);
      setAvailabilityResultsKey(null);
      await loadData();
    } catch (cause) {
      setBookingError(requestErrorMessage(cause, "Unable to book appointment."));
    } finally {
      setSaving(false);
    }
  }

  function openConsultation(appointment: Appointment) {
    router.push(
      `/consultation?appointmentId=${encodeURIComponent(
        appointment.appointmentId
      )}`
    );
  }

  async function updateAppointment(
    appointmentId: string,
    action: "check-in"
  ) {
    setPageError("");
    setMessage("");
    try {
      await apiRequest<Appointment>(`appointments/${appointmentId}/${action}`, {
        method: "PATCH",
      });
      setMessage("Check-in completed.");
      await loadData();
    } catch (cause) {
      setPageError(requestErrorMessage(cause, "Unable to update appointment."));
    }
  }

  async function confirmAppointmentCancellation(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    if (!cancelingAppointment) return;

    setCancellationError("");
    setCancellationSubmitting(true);
    try {
      await apiRequest<Appointment>(
        `appointments/${cancelingAppointment.appointmentId}/cancel`,
        {
          method: "PATCH",
          body: JSON.stringify({ reason: cancellationReason.trim() }),
        }
      );
      setCancelingAppointment(null);
      setMessage("Appointment cancelled.");
      await loadData();
    } catch (cause) {
      setCancellationError(
        requestErrorMessage(cause, "Unable to cancel appointment.")
      );
    } finally {
      setCancellationSubmitting(false);
    }
  }

  function openFeedbackDialog(appointment: Appointment) {
    setReviewingAppointment(appointment);
    setReviewRating("5");
    setReviewComment("");
    setReviewError("");
    void loadMyReviews();
  }

  async function confirmFeedbackSubmission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewingAppointment) return;

    setReviewError("");
    setReviewSubmitting(true);
    try {
      const saved = await apiRequest<PatientReviewSummary>(
        `appointments/${reviewingAppointment.appointmentId}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            rating: Number(reviewRating),
            comment: reviewComment.trim() || null,
          }),
        }
      );
      setMyReviews((current) => ({
        ...current,
        [saved.appointmentId]: saved,
      }));
      setReviewingAppointment(null);
      setMessage(
        "Thank you. Your feedback has been recorded and is pending approval."
      );
      await loadMyReviews();
    } catch (cause) {
      setReviewError(
        requestErrorMessage(cause, "Unable to submit your feedback.")
      );
    } finally {
      setReviewSubmitting(false);
    }
  }

  const queueNowServing = queueSummary?.nowServing ?? null;
  const queuePeopleAhead =
    patientQueueAppointment && queueNowServing !== null
      ? Math.max(
          0,
          patientQueueAppointment.appointmentNumber - queueNowServing
        )
      : null;
  const queueStepCount = Math.min(
    Math.max(queueSummary?.maxAppointments ?? 0, 0),
    10
  );
  const completedQueueSteps = Array.from(
    { length: queueStepCount },
    (_, index) => index + 1
  );

  return (
    <Workspace
      role="patient"
      title="Book a session"
      description="Find a doctor, confirm your appointment, and follow your queue."
    >
      <div className={styles.dashboard}>
        {confirmedAppointment && (
          <p className={styles.confirmationBanner} role="status">
            <span className={styles.confirmationBannerIcon} aria-hidden="true">
              ✓
            </span>
            <span>
              <strong>Appointment Confirmed:</strong> The doctor has accepted
              your appointment on{" "}
              {formatSessionDateTime(confirmedAppointment)}. Make sure to be
              ready on time.
            </span>
          </p>
        )}

        <section className={styles.pageBanner}>
          <h1>My appointments</h1>
        </section>

        <section className={styles.metrics} aria-label="Appointment summary">
          <div className={styles.metric}>
            <span className={styles.metricLabel}>My appointments</span>
            <span className={styles.metricValue}>
              {loading ? "—" : totalAppointmentCount}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Active visits</span>
            <span className={styles.metricValue}>
              {loading ? "—" : activeVisitCount}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Completed</span>
            <span className={styles.metricValue}>
              {loading ? "—" : completedVisitCount}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Pending payment</span>
            <span className={styles.metricValue}>
              {loading ? "—" : activePendingPaymentCount}
            </span>
          </div>
        </section>

        <section
          className={styles.queueCard}
          aria-label={queueIsToday ? "Today's queue" : "Next appointment"}
          aria-live="polite"
        >
          <p className={styles.queueEyebrow}>
            <span className={styles.queueDot} aria-hidden="true" />
            {queueIsToday ? "Today's queue" : "Your next appointment"}
          </p>
          {patientQueueAppointment ? (
            <div className={styles.queueLayout}>
              <div>
                <h2 className={styles.queueTitle}>
                  {queueIsToday
                    ? `Live queue #${queueNowServing ?? patientQueueAppointment.appointmentNumber}`
                    : "Your next visit"}
                </h2>
                <p className={styles.queueDetails}>
                  {patientQueueAppointment.doctorName} ·{" "}
                  {formatSessionDateTime(patientQueueAppointment)} ·{" "}
                  {patientQueueAppointment.status.replaceAll("_", " ")} · Your
                  number #{patientQueueAppointment.appointmentNumber} · Slot{" "}
                  {formatClock(patientQueueAppointment.sessionStartTime)}–
                  {addMinutesToClock(patientQueueAppointment.sessionStartTime, 5)}
                </p>
                <p className={styles.queueStatus}>
                  {patientQueueAppointment.status === "IN_CONSULTATION"
                    ? "Your consultation is in progress."
                    : patientQueueAppointment.acceptanceStatus === "PENDING"
                      ? "Waiting for the doctor to accept your appointment."
                      : patientQueueAppointment.paymentStatus === "PENDING"
                        ? "Payment is pending."
                        : queuePeopleAhead === 0
                          ? "You are next in the queue."
                          : queuePeopleAhead !== null
                            ? `${queuePeopleAhead} ${
                                queuePeopleAhead === 1 ? "person" : "people"
                              } ahead in the queue.`
                            : "Your appointment is scheduled."}
                </p>
                <p className={styles.queueRefreshStatus}>
                  {queueIsToday
                    ? queueLoading
                      ? "Refreshing live queue…"
                      : "Queue refreshes automatically every 30 seconds."
                    : "Live queue details appear on the day of your appointment."}
                  {patientQueueAppointment.estimatedConsultationTime &&
                    ` Estimated time: ${patientQueueAppointment.estimatedConsultationTime}.`}
                </p>
                <div className={styles.queueActions}>
                  <button
                    type="button"
                    className={styles.queueRefreshButton}
                    disabled={!queueIsToday || queueLoading}
                    onClick={() => setQueueRefreshVersion((version) => version + 1)}
                  >
                    {queueLoading ? "Refreshing…" : "Refresh queue"}
                  </button>
                  {patientQueueAppointment.consultationType === "ONLINE" &&
                    patientQueueAppointment.status === "IN_CONSULTATION" && (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => openConsultation(patientQueueAppointment)}
                      >
                        Join online consultation
                      </button>
                    )}
                  {patientQueueAppointment.consultationType === "PHYSICAL" &&
                    patientQueueAppointment.status === "IN_CONSULTATION" && (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => openConsultation(patientQueueAppointment)}
                      >
                        Open consultation details
                      </button>
                    )}
                </div>
                {queueError && (
                  <p className="mt-2 text-xs text-red-700" role="alert">
                    {queueError}
                  </p>
                )}
              </div>

              <div className={styles.queueNumber} aria-label={`Your number ${patientQueueAppointment.appointmentNumber}`}>
                <span className={styles.queueNumberLabel}>Your no.</span>
                <span className={styles.queueNumberValue}>
                  {patientQueueAppointment.appointmentNumber}
                </span>
              </div>

              <div className={styles.queueProgress}>
                <p className={styles.queueProgressLabel}>Queue progress</p>
                {queueSummary && completedQueueSteps.length > 0 ? (
                  <div className={styles.queueSteps}>
                    {completedQueueSteps.map((number) => {
                      const stepClass =
                        number === queueNowServing
                          ? styles.queueStepServing
                          : number === patientQueueAppointment.appointmentNumber
                            ? styles.queueStepPatient
                            : "";
                      return (
                        <span
                          key={number}
                          className={`${styles.queueStep} ${stepClass}`}
                          aria-label={`Queue number ${number}${
                            number === queueNowServing
                              ? ", now serving"
                              : number === patientQueueAppointment.appointmentNumber
                                ? ", your number"
                                : ""
                          }`}
                        >
                          {number}
                        </span>
                      );
                    })}
                    {(queueSummary.maxAppointments ?? 0) > queueStepCount && (
                      <span className={styles.queueStep} aria-hidden="true">
                        …
                      </span>
                    )}
                  </div>
                ) : (
                  <p className={styles.queueDetails}>
                    {queueIsToday
                      ? "Live queue numbers are not available yet."
                      : "Your queue position will appear on your appointment day."}
                  </p>
                )}
                <div className={styles.queueLegend}>
                  <span className={styles.queueLegendItem}>
                    <span className={styles.queueLegendServing} aria-hidden="true" />
                    Now serving {queueNowServing ? `#${queueNowServing}` : ""}
                  </span>
                  <span className={styles.queueLegendItem}>
                    <span className={styles.queueLegendPatient} aria-hidden="true" />
                    Your number
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <h2 className={styles.queueTitle}>No upcoming appointments</h2>
              <p className={styles.queueDetails}>
                Search for an available doctor to book your next visit.
              </p>
              <button
                type="button"
                className={styles.queueRefreshButton}
                onClick={() =>
                  document
                    .getElementById("booking-form")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              >
                Find an appointment
              </button>
            </div>
          )}
        </section>

        <section className={styles.clinicSchedule} aria-label="Clinic hours and booking rules">
          <h2 className={styles.clinicTitle}>Clinic slots</h2>
          <p className={styles.clinicDescription}>
            Book online 24/7 for a future date. For same-day consultations, choose
            an open number-issuing period before it closes.
          </p>
          <div className={styles.clinicSlots}>
            {CLINIC_SLOTS.map((slot) => (
              <span key={slot.key} className={styles.clinicSlot}>
                {slot.label} {slot.start}–{slot.end}
              </span>
            ))}
            <span className={styles.clinicSlot}>
              Break {CLINIC_BREAK.start}–{CLINIC_BREAK.end} · no numbers issued
            </span>
            <span className={styles.clinicSlot}>
              Doctor duty {DOCTOR_DUTY.start}–{DOCTOR_DUTY.end} · 8 work hours + lunch
            </span>
          </div>
          <p className={styles.clinicNote}>
            Same-day number issuing closes at 15:00. After that, choose tomorrow
            or a later date. You may cancel an appointment until 30 minutes
            before an online session or 60 minutes before a physical session,
            whether you have paid or not.
          </p>
        </section>

        <section
          id="booking-form"
          className={styles.bookingSection}
          aria-label="Book an appointment"
        >
        <div>
          <p className={styles.bookingEyebrow}>
            Lanka Care Hospital · Patient booking
          </p>
          <h2 className={styles.bookingTitle}>
            Find a doctor and choose a time
          </h2>
          <p className={styles.bookingDescription}>
            Choose a date and a morning or afternoon queue. Each queue issues up
            to 30 numbers; doctors can see up to 60 patients per day. Times are
            shown in Asia/Colombo. Online bookings are open 24/7 for future dates.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium">
            Appointment date
            <input
              className="field"
              type="date"
              min={earliestBookableDateInColombo(period)}
              value={availabilityDate}
              onChange={(event) => {
                setAvailabilityDate(event.target.value);
                setAvailableDoctors([]);
                setSelectedDoctorId("");
                setAvailabilitySearchCompleted(false);
                setAvailabilityVerified(false);
                setSearchError("");
                setBookingError("");
              }}
              required
            />
          </label>
          <label className="text-sm font-medium">
            Number-issuing period
            <select
              className="field"
              value={period}
              onChange={(event) => {
                setPeriod(event.target.value as ClinicPeriod);
                const nextPeriod = event.target.value as ClinicPeriod;
                const minimumDate = earliestBookableDateInColombo(nextPeriod);
                setAvailabilityDate((current) =>
                  !current || current < minimumDate ? minimumDate : current
                );
                setAvailableDoctors([]);
                setSelectedDoctorId("");
                setAvailabilitySearchCompleted(false);
                setAvailabilityVerified(false);
                setSearchError("");
                setBookingError("");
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
              value={consultationType}
              onChange={(event) => {
                setConsultationType(event.target.value as "PHYSICAL" | "ONLINE");
                setAvailableDoctors([]);
                setSelectedDoctorId("");
                setAvailabilitySearchCompleted(false);
                setAvailabilityVerified(false);
                setSearchError("");
                setBookingError("");
              }}
            >
              <option value="PHYSICAL">Physical</option>
              <option value="ONLINE">Online</option>
            </select>
          </label>
          <SearchableSelect
            label="Specialisation"
            value={specialisationId}
            onChange={(nextId) => {
              setSpecialisationId(nextId);
              setAvailableDoctors([]);
              setSelectedDoctorId("");
              setAvailabilitySearchCompleted(false);
              setAvailabilityVerified(false);
              setSearchError("");
              setBookingError("");
            }}
            placeholder="All specialisations"
            searchPlaceholder="Search specialisations…"
            options={specialisations.map((specialisation) => ({
              value: specialisation.id,
              label: specialisation.name,
            }))}
          />
          <label className="text-sm font-medium">
            Doctor name
            <input
              className="field"
              type="search"
              value={doctorName}
              onChange={(event) => {
                setDoctorName(event.target.value);
                setSearchError("");
                setBookingError("");
              }}
              placeholder="Filter available doctors"
            />
          </label>
          <div className="flex items-end">
            <button
              className="primary-button w-full"
              type="button"
              onClick={() => void searchAvailableDoctors()}
              disabled={loading || availabilitySearching || !availabilityDate}
            >
              {availabilitySearching ? "Searching…" : "Search availability"}
            </button>
          </div>
        </div>
        <p className={styles.bookingHint}>
          Search to see doctors available at your selected date and time.
        </p>

        {searchError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {searchError}
          </p>
        )}
        {lastBooked && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="font-semibold text-emerald-900">
              Booking sent to the doctor · {lastBooked.bookingReference}
            </p>
            <p className="mt-1 text-sm text-emerald-900">
              Queue number <strong>#{lastBooked.appointmentNumber}</strong>.
              You can pay now without waiting for doctor acceptance.
            </p>
          </div>
        )}

        {availabilitySearchCompleted && (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.8fr)]">
            <div className="grid gap-3">
              {!resultsMatchCriteria && availableDoctors.length > 0 && (
                <p className="text-sm text-amber-800" role="status">
                  These results are for a different date or slot. Check updated
                  availability before adding a doctor.
                </p>
              )}
              {availableDoctors.length > 0 && (
                <div className="grid content-start gap-3 md:grid-cols-2">
                  <div className={styles.availabilityResultsHeading}>
                    <div>
                      <h3>Available doctors</h3>
                      <p>Select a doctor to review and confirm your booking.</p>
                    </div>
                    <span>{filteredAvailableDoctors.length} matches</span>
                  </div>
                  {filteredAvailableDoctors.map((doctor) => (
                    <label
                      key={doctor.doctorId}
                      className={`${styles.availabilityDoctorCard} ${
                        selectedDoctorId === doctor.doctorId
                          ? styles.availabilityDoctorCardSelected
                          : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="available-doctor"
                        value={doctor.doctorId}
                        checked={selectedDoctorId === doctor.doctorId}
                        disabled={!resultsMatchCriteria}
                        onChange={() => {
                          setSelectedDoctorId(doctor.doctorId);
                          setAvailabilityVerified(true);
                          setBookingError("");
                          setReason("");
                        }}
                        className={styles.availabilityDoctorRadio}
                      />
                      <span className={styles.availabilityDoctorInfo}>
                        <span className={styles.availabilityDoctorName}>
                          <strong>
                            Dr. {doctor.firstName} {doctor.lastName}
                          </strong>
                          {selectedDoctorId === doctor.doctorId && (
                            <span className={styles.availabilitySelectedTag}>
                              Selected
                            </span>
                          )}
                        </span>
                        <span className={styles.availabilityDoctorSpecialisation}>
                            {doctor.specialisation}
                        </span>
                        <span className={styles.availabilityDoctorFee}>
                          {doctor.consultationFee === null
                            ? "Fee not published"
                            : `LKR ${doctor.consultationFee.toLocaleString()}`}
                        </span>
                      </span>
                      <span className={styles.availabilityDoctorAction}>
                        {selectedDoctorId === doctor.doctorId
                          ? "Selected"
                          : "Choose"}
                      </span>
                    </label>
                  ))}
                  {filteredAvailableDoctors.length === 0 && (
                    <p className="text-sm text-slate-600" role="status">
                      No available doctors match that name. Try another search.
                    </p>
                  )}
                </div>
              )}
              {availableDoctors.length === 0 && (
                <DataStatus
                  count={0}
                  noun="available doctors"
                  className="text-sm text-slate-500"
                  emptyMessage="No doctors are available for this date, period, and consultation type."
                />
              )}
            </div>
            <BookingConfirmation
              doctor={selectedDoctor ?? null}
              appointmentDate={availabilityDate}
              minimumDate={earliestBookableDateInColombo(period)}
              period={period}
              consultationType={consultationType}
              reason={reason}
              error={bookingError}
              saving={saving}
              availabilityVerified={availabilityVerified}
              checkingAvailability={checkingBookingAvailability}
              onAppointmentDateChange={(date) => {
                setAvailabilityDate(date);
                setAvailabilityVerified(false);
                setBookingError("");
              }}
              onPeriodChange={(nextPeriod) => {
                setPeriod(nextPeriod);
                const minimumDate =
                  earliestBookableDateInColombo(nextPeriod);
                setAvailabilityDate((current) =>
                  !current || current < minimumDate ? minimumDate : current
                );
                setAvailabilityVerified(false);
                setBookingError("");
              }}
              onCheckAvailability={() => void checkBookingAvailability()}
              onReasonChange={(value) => {
                setReason(value);
                setBookingError("");
              }}
              onSubmit={bookAppointment}
            />
          </div>
        )}
      </section>

      <section className={styles.visitsSection}>
        <div className={styles.visitsBar}>
          <h2>Your visits, past and upcoming</h2>
          <button
            type="button"
            className={styles.visitsRefresh}
            onClick={() => void loadData(page)}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        <div className={styles.visitsControls}>
          <input
            className={`field ${styles.appointmentSearch}`}
            type="search"
            value={appointmentSearch}
            onChange={(event) => {
              setAppointmentSearch(event.target.value);
              setAppointmentPage(0);
            }}
            placeholder="Search your appointments"
            aria-label="Search your appointments"
          />
          <span className={styles.summaryBadge}>
            {loading ? "—" : totalAppointmentCount} total
          </span>
          <span className={styles.summaryBadge}>
            {loading ? "—" : completedVisitCount} completed
          </span>
          <span className={styles.summaryBadge}>
            {loading ? "—" : activePendingPaymentCount} pending payment
          </span>
        </div>
        {loading && (
          <p className="muted">
            <LoadingIndicator label="Loading appointments..." />
          </p>
        )}
        {!loading && !pageError && (
          <DataStatus
            count={activeAppointments.length}
            noun={activeAppointments.length === 1 ? "appointment" : "appointments"}
            className="card text-slate-500"
            emptyMessage="No active or upcoming appointments were returned for your account."
          />
        )}
        {!loading && activeAppointments.length > 0 && searchedAppointments.length === 0 && (
          <p className={styles.noSearchResults}>
            No appointments match “{appointmentSearch.trim()}”.
          </p>
        )}
        <div className={styles.appointmentList}>
          {visibleAppointments.map((appointment) => (
            <article
              className={styles.appointmentCard}
              key={appointment.appointmentId}
            >
              <div className={styles.appointmentTop}>
                <div className={styles.appointmentIdentity}>
                  <p className={styles.appointmentRef}>
                    Booking ref {appointment.bookingReference}
                  </p>
                  <h3 className={styles.appointmentDoctor}>
                    {appointment.doctorName}
                  </h3>
                  <p className={styles.appointmentDate}>
                    {appointment.specialisation}
                    {appointment.consultationType === "ONLINE"
                      ? " · Online"
                      : appointment.roomNumber
                        ? ` · Room ${appointment.roomNumber}`
                        : " · Physical"}
                  </p>
                </div>
                <span className={styles.appointmentStatus}>
                  {appointment.status.replaceAll("_", " ")}
                </span>
              </div>
              <div className={styles.appointmentMeta}>
                <div>
                  <span>Queue number</span>
                  <strong>#{appointment.appointmentNumber}</strong>
                </div>
                <div>
                  <span>Session date</span>
                  <strong>{appointment.sessionDate}</strong>
                </div>
                <div>
                  <span>Start time</span>
                  <strong>{formatClock(appointment.sessionStartTime)}</strong>
                </div>
                <div>
                  <span>Allocated slot</span>
                  <strong>
                    {formatClock(appointment.sessionStartTime)}–
                    {addMinutesToClock(appointment.sessionStartTime, 5)} · finishes{" "}
                    {addMinutesToClock(appointment.sessionStartTime, 5)}
                  </strong>
                </div>
                <div>
                  <span>Booked at</span>
                  <strong>{formatTimestamp(appointment.bookedAt)}</strong>
                </div>
                <div>
                  <span>Visit type</span>
                  <strong>
                    {appointment.consultationType === "ONLINE"
                      ? "Online"
                      : "Physical"}
                  </strong>
                </div>
                <div>
                  <span>Payment</span>
                  <strong>
                    {appointment.paymentStatus.replaceAll("_", " ")}
                    {appointment.paymentMethod
                      ? ` · ${appointment.paymentMethod}`
                      : ""}
                  </strong>
                </div>
                <div>
                  <span>Visit timeline</span>
                  <strong>
                    {appointment.bookedAt
                      ? `Booked ${formatTimestamp(appointment.bookedAt)}`
                      : "Booked —"}
                    {appointment.checkedInAt
                      ? ` · Checked in ${formatTimestamp(appointment.checkedInAt)}`
                      : ""}
                    {appointment.arrivedAt
                      ? ` · Arrived ${formatTimestamp(appointment.arrivedAt)}`
                      : ""}
                  </strong>
                </div>
              </div>
              <div className={styles.appointmentActions}>
                {appointment.paymentStatus === "PENDING" &&
                  appointment.status === "BOOKED" && (
                    <button
                      className="secondary-button"
                      onClick={() => setPaymentAppointment(appointment)}
                    >
                      Pay now · choose payment method
                    </button>
                  )}
                {appointment.paymentStatus === "PENDING" &&
                  appointment.acceptanceStatus === "PENDING" &&
                  appointment.status === "BOOKED" && (
                    <span className={styles.awaitingPayment}>
                      Doctor review is pending. You can pay now.
                    </span>
                  )}
                {appointment.paymentStatus === "PAID" &&
                  appointment.acceptanceStatus === "ACCEPTED" &&
                  appointment.status === "BOOKED" && (
                    <span className={styles.paymentReceived}>
                      Payment received. Waiting for the doctor to start your consultation.
                    </span>
                  )}
                {appointment.paymentStatus === "PAID" &&
                  appointment.acceptanceStatus === "PENDING" &&
                  appointment.status === "BOOKED" && (
                    <span className={styles.paymentReceived}>
                      Payment received. Waiting for the doctor to review your booking.
                    </span>
                  )}
                {appointment.consultationType === "PHYSICAL" &&
                  appointment.status === "BOOKED" &&
                  appointment.acceptanceStatus === "ACCEPTED" &&
                  appointment.paymentStatus === "PAID" && (
                    <button className="secondary-button" onClick={() => void updateAppointment(appointment.appointmentId, "check-in")}>
                      Check in
                    </button>
                  )}
                {canCancel(appointment) && (
                    <button
                      type="button"
                      className={styles.cancelAppointment}
                      onClick={() => {
                        setCancellationReason("");
                        setCancellationError("");
                        setCancelingAppointment(appointment);
                      }}
                    >
                      Cancel appointment
                    </button>
                  )}
                {!canCancel(appointment) &&
                  !["CANCELLED", "COMPLETED", "NO_SHOW"].includes(appointment.status) && (
                    <span className={styles.cancellationHint}>
                      {appointment.status === "IN_CONSULTATION"
                        ? "A consultation already in progress cannot be cancelled."
                        : `Cancellation closes ${cancellationCutoffMinutes(
                            appointment
                          )} minutes before the session starts, whether you have paid or not.`}
                    </span>
                  )}
                <button
                  type="button"
                  className={styles.consultationLink}
                  onClick={() => void openConsultation(appointment)}
                >
                  {appointment.status === "COMPLETED"
                    ? "View summary & feedback"
                    : "Open chat"}
                </button>
                {appointment.status === "COMPLETED" &&
                  (myReviews[appointment.appointmentId] ? (
                    <span className={styles.feedbackRecorded}>
                      Feedback recorded ·{" "}
                      {myReviews[appointment.appointmentId].rating}/5
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={styles.giveFeedback}
                      onClick={() => openFeedbackDialog(appointment)}
                    >
                      Give feedback
                    </button>
                  ))}
              </div>
            </article>
          ))}
        </div>
        <Pagination
          page={currentAppointmentPage}
          pageSize={APPOINTMENT_PAGE_SIZE}
          totalElements={searchedAppointments.length}
          totalPages={appointmentTotalPages}
          onPageChange={setAppointmentPage}
          label="appointments"
        />
      </section>

      <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">Closed Appointment History</h2>
        {loading && (
          <p className="muted">
            <LoadingIndicator label="Loading appointment history..." />
          </p>
        )}
        {!loading && !pageError && (
          <DataStatus
            count={historyTotalElements}
            noun={historyTotalElements === 1 ? "closed appointment" : "closed appointments"}
            className="text-sm text-slate-500"
            emptyMessage="No closed appointment history was returned for your account."
          />
        )}
        <div className={styles.historyList}>
          {historyAppointments.map((appointment) => (
            <article className={styles.historyCard} key={appointment.appointmentId}>
              <div className={styles.historyIdentity}>
                <div>
                  <h3>{appointment.doctorName}</h3>
                  <p>{appointment.specialisation}</p>
                </div>
                <div className={styles.historyVisit}>
                  <time dateTime={`${appointment.sessionDate}T${appointment.sessionStartTime}`}>
                    {formatSessionDateTime(appointment)}
                  </time>
                  <span className={styles.historyStatus}>
                    {appointment.status.replaceAll("_", " ")}
                  </span>
                </div>
              </div>
              <div className={styles.historyMeta}>
                <span>Queue #{appointment.appointmentNumber}</span>
                <span>
                  {appointment.consultationType === "ONLINE"
                    ? "Online"
                    : appointment.roomNumber
                      ? `Room ${appointment.roomNumber}`
                      : "Physical"}
                </span>
                <span>Payment {appointment.paymentStatus.replaceAll("_", " ").toLowerCase()}</span>
              </div>
              <div className={styles.historyActions}>
                {appointment.status === "COMPLETED" && (
                  <>
                    <a
                      className={styles.historyLink}
                      href={`/consultation?appointmentId=${encodeURIComponent(
                        appointment.appointmentId
                      )}`}
                    >
                      View summary &amp; prescription
                    </a>
                    {myReviews[appointment.appointmentId] ? (
                      <span className={styles.feedbackRecorded}>
                        Feedback recorded ·{" "}
                        {myReviews[appointment.appointmentId].rating}/5
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={styles.giveFeedback}
                        onClick={() => openFeedbackDialog(appointment)}
                      >
                        Give feedback (rating 1–5)
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
        {!loading && historyTotalElements > 0 && (
          <Pagination
            page={page + 1}
            pageSize={APPOINTMENT_PAGE_SIZE}
            totalElements={historyTotalElements}
            totalPages={totalPages}
            onChange={(nextPage) => setPage(nextPage - 1)}
            label="closed appointments"
          />
        )}
        <p className="mt-4 text-sm text-slate-500">
          Your live queue number, now-serving update and notifications appear in
          the live queue section above.
        </p>
      </section>

      {paymentAppointment && (
        <PaymentDialog
          key={paymentAppointment.appointmentId}
          appointment={paymentAppointment}
          onClose={() => setPaymentAppointment(null)}
          onPaid={() => {
            setMessage("Payment recorded.");
            void loadData();
          }}
        />
      )}

      {cancelingAppointment && (
        <div
          className={styles.cancelDialogOverlay}
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !cancellationSubmitting
            ) {
              setCancelingAppointment(null);
            }
          }}
        >
          <section
            className={styles.cancelDialog}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            aria-describedby="cancel-dialog-description"
          >
            <h2 id="cancel-dialog-title" className={styles.cancelDialogTitle}>
              Cancel this appointment?
            </h2>
            <p
              id="cancel-dialog-description"
              className={styles.cancelDialogDescription}
            >
              This will cancel your appointment with{" "}
              <strong>{cancelingAppointment.doctorName}</strong> on{" "}
              {formatSessionDateTime(cancelingAppointment)}. This action cannot
              be undone. You can cancel until{" "}
              {cancellationCutoffMinutes(cancelingAppointment)} minutes before
              the session starts, whether you have paid or not. Paid
              cancellations are kept for a manual refund.
            </p>
            <form
              className={styles.cancelDialogForm}
              onSubmit={(event) => void confirmAppointmentCancellation(event)}
            >
              <label htmlFor="cancellation-reason">
                Reason for cancellation (required)
              </label>
              <textarea
                id="cancellation-reason"
                value={cancellationReason}
                onChange={(event) => setCancellationReason(event.target.value)}
                maxLength={500}
                required
                autoFocus
                disabled={cancellationSubmitting}
              />
              {cancellationError && (
                <p className={styles.cancelDialogError} role="alert">
                  {cancellationError}
                </p>
              )}
              <div className={styles.cancelDialogActions}>
                <button
                  type="button"
                  className={styles.keepAppointment}
                  onClick={() => setCancelingAppointment(null)}
                  disabled={cancellationSubmitting}
                >
                  Keep appointment
                </button>
                <button
                  type="submit"
                  className={styles.confirmCancellation}
                  disabled={
                    cancellationSubmitting || !cancellationReason.trim()
                  }
                >
                  {cancellationSubmitting
                    ? "Cancelling..."
                    : "Cancel appointment"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {reviewingAppointment && (
        <div
          className={styles.cancelDialogOverlay}
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !reviewSubmitting
            ) {
              setReviewingAppointment(null);
            }
          }}
        >
          <section
            className={styles.cancelDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-dialog-title"
            aria-describedby="review-dialog-description"
          >
            <h2 id="review-dialog-title" className={styles.cancelDialogTitle}>
              Rate your consultation
            </h2>
            <p
              id="review-dialog-description"
              className={styles.cancelDialogDescription}
            >
              Share your experience with{" "}
              <strong>{reviewingAppointment.doctorName}</strong> on{" "}
              {formatSessionDateTime(reviewingAppointment)}. Your rating and
              comment are checked by a manager before they appear on the
              doctor&apos;s public profile. Feedback opens once the doctor has
              published the consultation summary.
            </p>
            <form
              className={styles.cancelDialogForm}
              onSubmit={(event) => void confirmFeedbackSubmission(event)}
            >
              <label htmlFor="review-rating">Rating (1–5)</label>
              <select
                id="review-rating"
                value={reviewRating}
                onChange={(event) => setReviewRating(event.target.value)}
                disabled={reviewSubmitting}
              >
                {[5, 4, 3, 2, 1].map((score) => (
                  <option key={score} value={score}>
                    {score} out of 5
                    {score === 5 ? " – excellent" : ""}
                  </option>
                ))}
              </select>
              <label htmlFor="review-comment">
                Comment (optional, up to 1000 characters)
              </label>
              <textarea
                id="review-comment"
                value={reviewComment}
                onChange={(event) => setReviewComment(event.target.value)}
                maxLength={1000}
                disabled={reviewSubmitting}
              />
              {reviewError && (
                <p className={styles.cancelDialogError} role="alert">
                  {reviewError}
                </p>
              )}
              <div className={styles.cancelDialogActions}>
                <button
                  type="button"
                  className={styles.keepAppointment}
                  onClick={() => setReviewingAppointment(null)}
                  disabled={reviewSubmitting}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className={styles.confirmFeedback}
                  disabled={reviewSubmitting}
                >
                  {reviewSubmitting ? "Submitting…" : "Submit feedback"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {message && <p role="status" className="mt-4 text-sm text-green-700">{message}</p>}
      {pageError && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {pageError}
        </p>
      )}
      </div>
    </Workspace>
  );
}

export default function AppointmentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-slate-600">Loading appointments…</p>}>
      <AppointmentsContent />
    </Suspense>
  );
}
