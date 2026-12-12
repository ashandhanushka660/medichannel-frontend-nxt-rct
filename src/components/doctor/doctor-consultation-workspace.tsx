"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import ConsultationChat from "@/components/appointments/consultation-chat";
import SearchableSelect from "@/components/common/searchable-select";
import { ApiError, apiRequest } from "@/lib/api";
import { colomboDateTime } from "@/lib/dates";

type DoctorAppointment = {
  appointmentId: string;
  sessionId: string;
  bookingReference: string;
  appointmentNumber: number;
  patientName: string;
  sessionDate: string;
  startTime: string;
  estimatedConsultationTime: string | null;
  consultationType: "PHYSICAL" | "ONLINE";
  roomNumber: string | null;
  status: string;
  paymentStatus: string;
  consultationFeeLkr: number;
  acceptanceStatus: string;
};

type PagedResponse<T> = {
  content: T[];
  page: number;
  totalPages: number;
  totalElements: number;
};

type ConsultationSummary = {
  summaryId: string;
  appointmentId: string;
  doctorName: string;
  consultationDate: string;
  symptoms: string | null;
  diagnosis: string;
  treatmentNotes: string | null;
  prescription: string | null;
  followUpInstructions: string | null;
  followUpDate: string | null;
  updatedAt: string;
};

type PatientFeedback = {
  reviewId: string;
  appointmentId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
};

type DoctorReviewsResponse = {
  reviews: PatientFeedback[];
};

type RescheduledSession = {
  sessionDate: string;
};

type SummaryForm = {
  symptoms: string;
  diagnosis: string;
  treatmentNotes: string;
  prescription: string;
  followUpInstructions: string;
  followUpDate: string;
};

const EMPTY_SUMMARY: SummaryForm = {
  symptoms: "",
  diagnosis: "",
  treatmentNotes: "",
  prescription: "",
  followUpInstructions: "",
  followUpDate: "",
};

function clinicTodayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : fallback;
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

function doctorActionsBeforeCutoff(appointment: DoctorAppointment) {
  const start = colomboDateTime(appointment.sessionDate, appointment.startTime);
  const cutoffMinutes = appointment.consultationType === "PHYSICAL" ? 60 : 30;
  return start !== null && Date.now() <= start.getTime() - cutoffMinutes * 60_000;
}

function earlierActiveAppointmentNumber(
  appointments: DoctorAppointment[],
  appointment: DoctorAppointment
) {
  if (appointment.appointmentNumber === null) return null;
  return appointments
    .filter(
      (candidate) =>
        candidate.sessionId === appointment.sessionId &&
        candidate.appointmentNumber !== null &&
        candidate.appointmentNumber < appointment.appointmentNumber &&
        ["BOOKED", "CHECKED_IN", "ARRIVED", "IN_CONSULTATION"].includes(
          candidate.status
        )
    )
    .reduce<number | null>(
      (earliest, candidate) =>
        earliest === null ||
        (candidate.appointmentNumber !== null &&
          candidate.appointmentNumber < earliest)
          ? candidate.appointmentNumber
          : earliest,
      null
    );
}

function formatStatus(appointment: DoctorAppointment) {
  if (
    appointment.status === "BOOKED" &&
    appointment.acceptanceStatus === "PENDING"
  ) {
    return "Awaiting your decision";
  }
  if (
    appointment.status === "BOOKED" &&
    appointment.acceptanceStatus === "ACCEPTED" &&
    appointment.paymentStatus === "PENDING"
  ) {
    return "Accepted - pending patient payment";
  }
  return appointment.status.replaceAll("_", " ");
}

function SummaryField({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-700">{label}</h3>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
        {value?.trim() || "Not recorded"}
      </p>
    </div>
  );
}

export default function DoctorConsultationWorkspace() {
  const [activeAppointments, setActiveAppointments] = useState<
    DoctorAppointment[]
  >([]);
  const [selectedAppointment, setSelectedAppointment] =
    useState<DoctorAppointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [summaryForm, setSummaryForm] = useState<SummaryForm>(EMPTY_SUMMARY);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [delayMinutes, setDelayMinutes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [savingReschedule, setSavingReschedule] = useState(false);
  const [pageError, setPageError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [summaryMessage, setSummaryMessage] = useState("");
  const [message, setMessage] = useState("");
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [doctorId, setDoctorId] = useState("");
  const [patientFeedback, setPatientFeedback] = useState<PatientFeedback | null>(
    null
  );
  const [feedbackError, setFeedbackError] = useState("");

  const fetchAppointments = useCallback(async () => {
    const [active, history] = await Promise.all([
      apiRequest<DoctorAppointment[]>("doctor/appointments/active"),
      apiRequest<PagedResponse<DoctorAppointment>>(
        "doctor/appointments/history?page=0&size=25"
      ),
    ]);
    return {
      active: Array.isArray(active) ? active : [],
      history: Array.isArray(history?.content) ? history.content : [],
    };
  }, []);

  const applyAppointments = useCallback(
    (result: {
      active: DoctorAppointment[];
      history: DoctorAppointment[];
    }) => {
      setActiveAppointments(result.active);
    },
    []
  );

  const reloadAppointments = useCallback(async () => {
    setPageError("");
    try {
      applyAppointments(await fetchAppointments());
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to load your appointments.")
      );
    } finally {
      setLoading(false);
    }
  }, [applyAppointments, fetchAppointments]);

  const isQueueBlockedForConsultation = (appointment: DoctorAppointment) =>
    earlierActiveAppointmentNumber(activeAppointments, appointment) !== null;

  async function refreshConsultationWindow() {
    setPageError("");
    try {
      const result = await fetchAppointments();
      applyAppointments(result);
      if (selectedAppointment) {
        const updated = result.active.find(
          (item) => item.appointmentId === selectedAppointment.appointmentId
        );
        if (updated) await selectAppointment(updated);
      }
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to load the consultation window.")
      );
    }
  }

  function nextPatientSelection() {
    const currentId = selectedAppointment?.appointmentId ?? null;
    const ordered = [...activeAppointments].sort((a, b) => {
      const date = a.sessionDate.localeCompare(b.sessionDate);
      if (date !== 0) return date;
      const time = a.startTime.localeCompare(b.startTime);
      if (time !== 0) return time;
      return (a.appointmentNumber ?? 0) - (b.appointmentNumber ?? 0);
    });
    for (const candidate of ordered) {
      if (candidate.appointmentId === currentId) continue;
      if (earlierActiveAppointmentNumber(activeAppointments, candidate) !== null) {
        continue;
      }
      void selectAppointment(candidate);
      setMessage(`Selected next eligible appointment: ${candidate.patientName} (${candidate.bookingReference}).`);
      return;
    }
    setPageError("No next eligible appointment is available right now.");
  }

  useEffect(() => {
    let active = true;
    fetchAppointments()
      .then((result) => {
        if (active) applyAppointments(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setPageError(
            requestErrorMessage(cause, "Unable to load your appointments.")
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyAppointments, fetchAppointments]);

  useEffect(() => {
    if (!selectedAppointment || selectedAppointment.status !== "COMPLETED") {
      return;
    }

    let active = true;
    const appointmentId = selectedAppointment.appointmentId;

    async function loadPatientFeedback() {
      try {
        let currentDoctorId = doctorId;
        if (!currentDoctorId) {
          const profile = await apiRequest<{ doctorId: string }>(
            "doctor/profile"
          );
          currentDoctorId = profile.doctorId;
          if (active) setDoctorId(currentDoctorId);
        }
        const result = await apiRequest<DoctorReviewsResponse>(
          `doctors/${currentDoctorId}/reviews?page=0&size=100`
        );
        if (!active) return;
        setPatientFeedback(
          result.reviews.find((review) => review.appointmentId === appointmentId) ??
            null
        );
      } catch (cause) {
        if (active) {
          setFeedbackError(
            requestErrorMessage(
              cause,
              "Unable to load the patient's feedback."
            )
          );
        }
      }
    }

    void loadPatientFeedback();
    return () => {
      active = false;
    };
  }, [doctorId, selectedAppointment]);

  async function selectAppointment(appointment: DoctorAppointment) {
    setSelectedAppointment(appointment);
    setRescheduleDate(appointment.sessionDate);
    setSummary(null);
    setSummaryForm(EMPTY_SUMMARY);
    setSummaryError("");
    setSummaryMessage("");
    setNoticeDismissed(false);
    setPatientFeedback(null);
    setFeedbackError("");
    if (appointment.status !== "COMPLETED") return;

    setLoadingSummary(true);
    try {
      const record = await apiRequest<ConsultationSummary>(
        `appointments/${appointment.appointmentId}/summary`
      );
      setSummary(record);
      setSummaryForm({
        symptoms: record.symptoms ?? "",
        diagnosis: record.diagnosis ?? "",
        treatmentNotes: record.treatmentNotes ?? "",
        prescription: record.prescription ?? "",
        followUpInstructions: record.followUpInstructions ?? "",
        followUpDate: record.followUpDate ?? "",
      });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) return;
      setSummaryError(
        requestErrorMessage(cause, "Unable to load the consultation summary.")
      );
    } finally {
      setLoadingSummary(false);
    }
  }

  async function acceptAppointment(appointmentId: string) {
    setBusyId(appointmentId);
    setPageError("");
    setMessage("");
    try {
      const accepted = await apiRequest<DoctorAppointment>(
        `doctor/appointments/${appointmentId}/accept`,
        {
          method: "PATCH",
          body: JSON.stringify({}),
        }
      );
      setMessage(
        accepted.paymentStatus === "PAID"
          ? "Appointment accepted. Payment is already recorded."
          : "Appointment accepted. The patient can now pay."
      );
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to accept this appointment.")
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
    setBusyId(decliningId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`doctor/appointments/${decliningId}/decline`, {
        method: "PATCH",
        body: JSON.stringify({ reason }),
      });
      setMessage("Appointment declined. The patient has been notified.");
      setDecliningId(null);
      setDeclineReason("");
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to decline this appointment.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function markArrived(appointmentId: string) {
    setBusyId(appointmentId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`doctor/appointments/${appointmentId}/arrive`, {
        method: "PATCH",
        body: JSON.stringify({}),
      });
      setMessage("Patient arrival recorded.");
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to record patient arrival.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function markNoShow(appointmentId: string) {
    setBusyId(appointmentId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`doctor/appointments/${appointmentId}/no-show`, {
        method: "PATCH",
        body: JSON.stringify({}),
      });
      setMessage("Appointment marked as no-show.");
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to mark this appointment as no-show.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function delayQueue(appointment: DoctorAppointment) {
    const minutes = Number(delayMinutes[appointment.appointmentId] ?? "5");
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 480) {
      setPageError("Enter a delay in whole minutes between 0 and 480.");
      return;
    }
    setBusyId(appointment.appointmentId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`appointments/${appointment.appointmentId}/delay`, {
        method: "PATCH",
        body: JSON.stringify({ delayMinutes: minutes }),
      });
      setMessage(
        `Queue delayed by ${minutes} minutes from appointment #${appointment.appointmentNumber}.`
      );
      await reloadAppointments();
    } catch (cause) {
      setPageError(requestErrorMessage(cause, "Unable to delay this queue."));
    } finally {
      setBusyId(null);
    }
  }

  async function rescheduleConsultation() {
    if (!selectedAppointment) return;
    if (!rescheduleDate) {
      setPageError("Choose a rescheduling date.");
      return;
    }
    setSavingReschedule(true);
    setPageError("");
    setMessage("");
    try {
      const saved = await apiRequest<RescheduledSession>(
        `sessions/${selectedAppointment.sessionId}/reschedule`,
        {
          method: "PATCH",
          body: JSON.stringify({ sessionDate: rescheduleDate }),
        }
      );
      const updatedAppointment = {
        ...selectedAppointment,
        sessionDate: saved.sessionDate,
      };
      setActiveAppointments((current) =>
        current.map((appointment) =>
          appointment.sessionId === selectedAppointment.sessionId
            ? { ...appointment, sessionDate: saved.sessionDate }
            : appointment
        )
      );
      setSelectedAppointment(updatedAppointment);
      setRescheduleDate(saved.sessionDate);
      setMessage(`Consultation rescheduled to ${saved.sessionDate}.`);
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to reschedule this consultation.")
      );
    } finally {
      setSavingReschedule(false);
    }
  }

  async function cancelAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelingId) return;
    const reason = cancelReason.trim();
    if (!reason) {
      setPageError("Enter a reason before cancelling the appointment.");
      return;
    }
    setBusyId(cancelingId);
    setPageError("");
    setMessage("");
    try {
      await apiRequest(`doctor/appointments/${cancelingId}/cancel`, {
        method: "PATCH",
        body: JSON.stringify({ reason }),
      });
      setMessage("Appointment cancelled. The patient has been notified.");
      setCancelingId(null);
      setCancelReason("");
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to cancel this appointment.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function startConsultation(appointment: DoctorAppointment) {
    setBusyId(appointment.appointmentId);
    setPageError("");
    setMessage("");
    try {
      const updated = await apiRequest<DoctorAppointment>(
        `doctor/appointments/${appointment.appointmentId}/start`,
        { method: "PATCH", body: JSON.stringify({}) }
      );
      const started = { ...appointment, ...updated };
      void selectAppointment(started);
      document
        .getElementById("consultation-window")
        ?.scrollIntoView({ behavior: "smooth" });
      setMessage("Consultation started. Complete the clinical summary before publishing it.");
      await reloadAppointments();
    } catch (cause) {
      setPageError(
        requestErrorMessage(cause, "Unable to start this consultation.")
      );
    } finally {
      setBusyId(null);
    }
  }

  async function publishSummary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAppointment) return;
    if (!summaryForm.diagnosis.trim()) {
      setSummaryError("Diagnosis is required before publishing the summary.");
      return;
    }

    setSavingSummary(true);
    setSummaryError("");
    setSummaryMessage("");
    try {
      let completedAppointment = selectedAppointment;
      if (selectedAppointment.status === "IN_CONSULTATION") {
        const completed = await apiRequest<DoctorAppointment>(
          `doctor/appointments/${selectedAppointment.appointmentId}/complete`,
          { method: "PATCH", body: JSON.stringify({}) }
        );
        completedAppointment = { ...selectedAppointment, ...completed };
        setSelectedAppointment(completedAppointment);
      } else if (selectedAppointment.status !== "COMPLETED") {
        throw new Error("Start the consultation before publishing its summary.");
      }

      const payload = {
        symptoms: summaryForm.symptoms.trim() || null,
        diagnosis: summaryForm.diagnosis.trim(),
        treatmentNotes: summaryForm.treatmentNotes.trim() || null,
        prescription: summaryForm.prescription.trim() || null,
        followUpInstructions:
          summaryForm.followUpInstructions.trim() || null,
        followUpDate: summaryForm.followUpDate || null,
      };
      const saved = await apiRequest<ConsultationSummary>(
        `appointments/${selectedAppointment.appointmentId}/summary`,
        {
          method: summary ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );
      setSummary(saved);
      setSummaryMessage(
        "Consultation completed and the summary, notes, and prescription were published to the patient."
      );
      await reloadAppointments();
    } catch (cause) {
      setSummaryError(
        requestErrorMessage(cause, "Unable to publish the consultation summary.")
      );
    } finally {
      setSavingSummary(false);
    }
  }

  function updateSummaryField<K extends keyof SummaryForm>(
    key: K,
    value: SummaryForm[K]
  ) {
    setSummaryForm((current) => ({ ...current, [key]: value }));
  }

  function renderAppointment(appointment: DoctorAppointment, history = false) {
    const isPendingDecision =
      appointment.status === "BOOKED" &&
      appointment.acceptanceStatus === "PENDING";
    const isAcceptedAwaitingPayment =
      appointment.status === "BOOKED" &&
      appointment.acceptanceStatus === "ACCEPTED" &&
      appointment.paymentStatus === "PENDING";
    const beforeCutoff = doctorActionsBeforeCutoff(appointment);
    const earlierNumber = earlierActiveAppointmentNumber(
      activeAppointments,
      appointment
    );
    const queueBlocked = earlierNumber !== null;
    const canStart = canStartConsultation(appointment) && !queueBlocked;
    const canRecordNoShow =
      !history &&
      appointment.acceptanceStatus === "ACCEPTED" &&
      appointment.paymentStatus === "PAID" &&
      ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status);
    const canManageQueue =
      !history &&
      beforeCutoff &&
      appointment.acceptanceStatus === "ACCEPTED" &&
      ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status);
    const canCancelAppointment =
      !history &&
      appointment.acceptanceStatus === "ACCEPTED" &&
      ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status);

    return (
      <article className="card" key={appointment.appointmentId}>
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h3 className="font-bold">{appointment.patientName}</h3>
            <p className="mt-1 text-sm text-slate-600">
              {appointment.sessionDate} at {appointment.startTime}
              {appointment.roomNumber
                ? ` · Room ${appointment.roomNumber}`
                : appointment.consultationType === "ONLINE"
                  ? " · Online"
                  : ""}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Appointment #{appointment.appointmentNumber} · Ref{" "}
              {appointment.bookingReference}
            </p>
          </div>
          <div className="text-sm">
            <p className="font-semibold">{formatStatus(appointment)}</p>
            <p>Payment: {appointment.paymentStatus.replaceAll("_", " ")}</p>
          </div>
        </div>

        {isPendingDecision && !history && (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="primary-button"
              type="button"
              onClick={() => void acceptAppointment(appointment.appointmentId)}
              disabled={busyId === appointment.appointmentId}
            >
              {busyId === appointment.appointmentId
                ? "Saving…"
                : "Accept appointment"}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setDecliningId(appointment.appointmentId);
                setDeclineReason("");
              }}
              disabled={busyId === appointment.appointmentId}
            >
              Decline
            </button>
          </div>
        )}

        {decliningId === appointment.appointmentId && (
          <form onSubmit={declineAppointment} className="mt-4 grid gap-3">
            <label className="text-sm font-medium">
              Reason for declining
              <textarea
                className="field mt-1 min-h-20"
                maxLength={500}
                value={declineReason}
                onChange={(event) => setDeclineReason(event.target.value)}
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
        )}

        {cancelingId === appointment.appointmentId && (
          <form onSubmit={cancelAppointment} className="mt-4 grid gap-3">
            <label className="text-sm font-medium">
              Reason for cancelling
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
                disabled={busyId === appointment.appointmentId}
              >
                Confirm cancellation
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setCancelingId(null)}
                disabled={busyId === appointment.appointmentId}
              >
                Keep appointment
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {isAcceptedAwaitingPayment && (
            <p className="text-sm text-amber-800">
              Waiting for the patient to complete payment.
            </p>
          )}
          {appointment.acceptanceStatus === "ACCEPTED" &&
            appointment.paymentStatus === "PAID" &&
            appointment.consultationType === "PHYSICAL" &&
            ["BOOKED", "CHECKED_IN"].includes(appointment.status) &&
            !history && (
              <button
                className="secondary-button"
                type="button"
                onClick={() => void markArrived(appointment.appointmentId)}
                disabled={busyId === appointment.appointmentId}
              >
                {busyId === appointment.appointmentId
                  ? "Saving…"
                  : "Mark arrived"}
              </button>
            )}
          {canRecordNoShow && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void markNoShow(appointment.appointmentId)}
              disabled={busyId === appointment.appointmentId}
            >
              Mark no-show
            </button>
          )}
          {canManageQueue && (
            <>
              <label className="flex items-center gap-2 text-sm">
                Delay queue (minutes)
                <input
                  className="field w-24"
                  type="number"
                  min="0"
                  max="480"
                  value={delayMinutes[appointment.appointmentId] ?? "5"}
                  onChange={(event) =>
                    setDelayMinutes((current) => ({
                      ...current,
                      [appointment.appointmentId]: event.target.value,
                    }))
                  }
                />
              </label>
              <button
                className="secondary-button"
                type="button"
                onClick={() => void delayQueue(appointment)}
                disabled={busyId === appointment.appointmentId}
              >
                Delay queue
              </button>
            </>
          )}
          {canCancelAppointment && (
            <button
              className="secondary-button doctor-records__action--cancel"
              type="button"
              onClick={() => {
                setCancelingId(appointment.appointmentId);
                setCancelReason("");
              }}
              disabled={busyId === appointment.appointmentId || !beforeCutoff}
              title={
                beforeCutoff
                  ? "Cancel this appointment"
                  : "Cancellation is closed before the session"
              }
            >
              Cancel appointment
            </button>
          )}
          {!history &&
            appointment.acceptanceStatus === "ACCEPTED" &&
            ["BOOKED", "CHECKED_IN", "ARRIVED"].includes(appointment.status) &&
            !beforeCutoff && (
              <p className="text-sm text-slate-600">
                Cancellation and delay are closed within{" "}
                {appointment.consultationType === "PHYSICAL" ? "60" : "30"} minutes
                of the session start.
              </p>
            )}
          {queueBlocked && !history && (
            <p className="text-sm text-slate-600">
              Resolve appointment #{earlierNumber} first to keep the queue in order.
            </p>
          )}
          {canStart && !history && (
            <button
              className="primary-button"
              type="button"
              onClick={() => void startConsultation(appointment)}
              disabled={busyId === appointment.appointmentId}
            >
              {busyId === appointment.appointmentId
                ? "Starting…"
                : "Start consultation"}
            </button>
          )}
          {appointment.status === "IN_CONSULTATION" && !history && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                void selectAppointment(appointment);
                document
                  .getElementById("consultation-window")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Open consultation workspace
            </button>
          )}
          {history && appointment.status === "COMPLETED" && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void selectAppointment(appointment)}
            >
              View or edit summary
            </button>
          )}
        </div>
      </article>
    );
  }

  const canWriteSummary =
    selectedAppointment !== null &&
    ["IN_CONSULTATION", "COMPLETED"].includes(selectedAppointment.status);
  const consultationNotice = (() => {
    if (!selectedAppointment) return "";
    if (selectedAppointment.acceptanceStatus === "PENDING") {
      return "Accept the appointment before opening the consultation room.";
    }
    if (
      selectedAppointment.acceptanceStatus === "ACCEPTED" &&
      selectedAppointment.paymentStatus === "PENDING"
    ) {
      return "Waiting for the patient to complete payment before the room unlocks.";
    }
    if (
      selectedAppointment.consultationType === "PHYSICAL" &&
      selectedAppointment.acceptanceStatus === "ACCEPTED" &&
      selectedAppointment.paymentStatus === "PAID" &&
      ["BOOKED", "CHECKED_IN"].includes(selectedAppointment.status)
    ) {
      return "Record the patient's arrival before opening the consultation room.";
    }
    const earlier = earlierActiveAppointmentNumber(
      activeAppointments,
      selectedAppointment
    );
    if (earlier !== null) {
      return `Resolve appointment #${earlier} first to keep the queue in order.`;
    }
    return "";
  })();

  return (
    <Workspace
      role="doctor"
      title="Consultation window"
      description="Review appointment requests, conduct consultations, and publish clinical records."
      showPageHeading={false}
    >
      <div className="doctor-consultation-workspace space-y-5">
        <div className="workspace-page-head">
          <div>
            <p className="workspace-page-head__eyebrow">
              DOCTOR CONSOLE <span>·</span> PRIVATE ONLINE CARE
            </p>
            <h1>Consultation window</h1>
            <p>
              Review appointment requests, consult with patients, and publish
              clinical records.
            </p>
          </div>
          <span className="workspace-page-head__mark" aria-hidden="true">
            +
          </span>
        </div>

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

        <section
          id="active-appointments"
          className="doctor-records"
          aria-label="Active appointments"
        >
          <header className="doctor-records__header">
            <div>
              <h2>Active appointments</h2>
              <p>Open a patient to continue their consultation or review booking requests.</p>
            </div>
            <span>{activeAppointments.length} active</span>
          </header>
          {loading ? (
            <p className="workspace-empty">Loading appointments…</p>
          ) : activeAppointments.length === 0 ? (
            <p className="workspace-empty">There are no active appointment requests.</p>
          ) : (
            <div className="grid gap-3 p-3">
              {activeAppointments.map((appointment) =>
                renderAppointment(appointment)
              )}
            </div>
          )}
        </section>

        <section
          id="consultation-window"
          className="doctor-records"
          aria-label="Consultation window"
        >
          <div className="consultation-window">
            <div className="consultation-window__header">
              <div>
                <h2>Online consultation</h2>
                <p>
                  {selectedAppointment
                    ? `${selectedAppointment.patientName} · Ref ${selectedAppointment.bookingReference}`
                    : "Select a consultation from the selector to open the consultation room."}
                </p>
              </div>
              <div className="consultation-window__header-actions">
                <span className="consultation-window__status">
                  {selectedAppointment
                    ? formatStatus(selectedAppointment)
                    : "No consultation selected"}
                </span>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void refreshConsultationWindow()}
                >
                  Refresh
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => nextPatientSelection()}
                >
                  Next patient
                </button>
              </div>
            </div>

            <div className="consultation-window__selector">
              <label htmlFor="consultation-selector">Consultation selector</label>
              <SearchableSelect
                id="consultation-selector"
                value={selectedAppointment?.appointmentId ?? ""}
                onChange={(nextId) => {
                  const appointment = activeAppointments.find(
                    (item) => item.appointmentId === nextId
                  );
                  if (appointment) void selectAppointment(appointment);
                }}
                placeholder="Select a consultation"
                searchPlaceholder="Search appointments…"
               options={activeAppointments.map((appointment) => ({
                 value: appointment.appointmentId,
                 label: `${appointment.bookingReference} · ${appointment.patientName} · ${appointment.sessionDate} · ${formatStatus(appointment)}`,
               }))}
             />
            </div>

            {selectedAppointment && (
              <section
                className="consultation-window__reschedule"
                aria-label="Reschedule consultation"
              >
                <div>
                  <h3>Reschedule consultation</h3>
                  <p>
                    Move this consultation session and its queue to a new date.
                  </p>
                </div>
                <div className="consultation-window__reschedule-controls">
                  <label>
                    Rescheduling date
                    <input
                      className="field"
                      type="date"
                      min={clinicTodayISO()}
                      value={rescheduleDate}
                      onChange={(event) => setRescheduleDate(event.target.value)}
                      disabled={savingReschedule}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void rescheduleConsultation()}
                    disabled={
                      savingReschedule ||
                      !rescheduleDate ||
                      rescheduleDate === selectedAppointment.sessionDate
                    }
                  >
                    {savingReschedule ? "Rescheduling…" : "Save new date"}
                  </button>
                </div>
              </section>
            )}

            {consultationNotice && !noticeDismissed && (
              <div className="consultation-window__notice" role="alert">
                <p>{consultationNotice}</p>
                <button
                  type="button"
                  aria-label="Dismiss notice"
                  onClick={() => setNoticeDismissed(true)}
                >
                  ×
                </button>
              </div>
            )}

            <div className="consultation-room__grid">
              <div>
                {selectedAppointment &&
                selectedAppointment.consultationType === "ONLINE" &&
                selectedAppointment.status === "IN_CONSULTATION" ? (
                  <div id="consultation-chat">
                    <ConsultationChat
                      appointmentId={selectedAppointment.appointmentId}
                      status={selectedAppointment.status}
                      viewerRole="DOCTOR"
                      variant="room"
                    />
                  </div>
                ) : selectedAppointment ? (
                  <section
                    className="consultation-room__chat card"
                    aria-label="Private chat"
                  >
                    <div className="consultation-panel__header consultation-panel__header--chat">
                      <div>
                        <h2>Private chat</h2>
                        <p>
                          Consultation status: {formatStatus(selectedAppointment)}
                        </p>
                      </div>
                    </div>
                    <div className="consultation-room__ready">
                      <p>
                        {selectedAppointment.consultationType !== "ONLINE"
                          ? "Private chat is available for online consultations."
                          : "This room is ready. Start the consultation to open the private chat for both you and the patient."}
                      </p>
                      {selectedAppointment.consultationType === "ONLINE" &&
                        canStartConsultation(selectedAppointment) &&
                        !isQueueBlockedForConsultation(
                          selectedAppointment
                        ) && (
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() =>
                              void startConsultation(selectedAppointment)
                            }
                          >
                            Start consultation
                          </button>
                        )}
                    </div>
                    <div
                      className="consultation-room__messages"
                      aria-hidden="true"
                    />
                    <form
                      className="consultation-room__composer"
                      onSubmit={(event) => event.preventDefault()}
                    >
                      <label>
                        Message (max 1000 characters)
                        <input
                          className="field"
                          type="text"
                          placeholder="Waiting for you to open the chat…"
                          maxLength={1000}
                          disabled
                          readOnly
                        />
                      </label>
                      <button
                        className="consultation-room__send primary-button"
                        type="submit"
                        disabled
                      >
                        Send
                      </button>
                    </form>
                    <p className="consultation-room__chat-note">
                      This consultation room unlocks once payment is recorded
                      and you start the consultation.
                    </p>
                  </section>
                ) : (
                  <section
                    className="consultation-room__chat card"
                    aria-label="Private chat"
                  >
                    <div className="consultation-panel__header consultation-panel__header--chat">
                      <h2>Private chat</h2>
                    </div>
                    <p className="text-sm text-slate-600">
                      Select a consultation to open its private chat.
                    </p>
                  </section>
                )}
              </div>

              <section
                className="consultation-room__summary card"
                aria-label="Doctor's summary"
              >
                <div className="consultation-panel__header consultation-panel__header--summary">
                  <h2>Doctor&apos;s summary</h2>
                  <p>
                    {selectedAppointment
                      ? `${selectedAppointment.patientName} · Ref ${selectedAppointment.bookingReference} · ${selectedAppointment.sessionDate} · ${selectedAppointment.consultationType}`
                      : "Select a consultation to review its clinical record."}
                  </p>
                </div>
                <div className="consultation-room__summary-body">
                  {loadingSummary ? (
                    <p className="text-sm text-slate-600">
                      Loading the saved clinical record…
                    </p>
                  ) : summary ? (
                    <div className="grid gap-3">
                      <SummaryField label="Symptoms" value={summary.symptoms} />
                      <SummaryField
                        label="Diagnosis"
                        value={summary.diagnosis}
                      />
                      <SummaryField
                        label="Treatment"
                        value={summary.treatmentNotes}
                      />
                      <SummaryField
                        label="Prescription"
                        value={summary.prescription}
                      />
                      <SummaryField
                        label="Follow-up instructions"
                        value={summary.followUpInstructions}
                      />
                      {summary.followUpDate ? (
                        <div>
                          <h3 className="text-sm font-semibold text-slate-700">
                            Follow-up date
                          </h3>
                          <p className="mt-1 text-sm text-slate-700">
                            {summary.followUpDate}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">
                      The summary appears here after the doctor completes the
                      consultation.
                    </p>
                  )}
                  <div className="consultation-summary-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => window.print()}
                      disabled={!summary}
                    >
                      Print summary &amp; prescription
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={!canWriteSummary}
                      onClick={() =>
                        document
                          .getElementById("summary-diagnosis")
                          ?.focus({ preventScroll: false })
                      }
                    >
                      Write / Edit Consultation Notes
                    </button>
                  </div>
                  <div className="consultation-summary-editor">
                    <div className="consultation-summary-editor__head">
                      <h3>Doctor clinical summary</h3>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={!canWriteSummary}
                        onClick={() =>
                          document
                            .getElementById("summary-diagnosis")
                            ?.focus({ preventScroll: false })
                        }
                      >
                        {canWriteSummary ? "Write summary" : "Start consultation first"}
                      </button>
                    </div>
                    {!canWriteSummary && (
                      <p className="text-sm text-slate-600" role="status">
                        The clinical summary unlocks when you start the
                        consultation. Use <strong>Start consultation</strong> on
                        the patient&apos;s appointment (or pick an in-progress
                        visit) to enable these fields.
                      </p>
                    )}
                    <form
                      onSubmit={publishSummary}
                      className="consultation-summary-form"
                    >
                        <label>
                          Symptoms
                          <textarea
                            className="field mt-1 min-h-20"
                            maxLength={2000}
                            placeholder="Patient symptoms…"
                            value={summaryForm.symptoms}
                            onChange={(event) =>
                              updateSummaryField("symptoms", event.target.value)
                            }
                            disabled={!canWriteSummary}
                          />
                        </label>
                        <label>
                          Diagnosis summary *
                          <textarea
                            id="summary-diagnosis"
                            className="field mt-1 min-h-20"
                            maxLength={2000}
                            placeholder="Clinical diagnosis or summary…"
                            value={summaryForm.diagnosis}
                            onChange={(event) =>
                              updateSummaryField(
                                "diagnosis",
                                event.target.value
                              )
                            }
                            required
                            disabled={!canWriteSummary}
                          />
                        </label>
                        <label>
                          Clinical notes and treatment
                          <textarea
                            className="field mt-1 min-h-20"
                            maxLength={4000}
                            placeholder="Clinical notes and treatment…"
                            value={summaryForm.treatmentNotes}
                            onChange={(event) =>
                              updateSummaryField(
                                "treatmentNotes",
                                event.target.value
                              )
                            }
                            disabled={!canWriteSummary}
                          />
                        </label>
                        <label>
                          Advice and prescription
                          <textarea
                            className="field mt-1 min-h-20"
                            maxLength={4000}
                            placeholder="Prescription, medicines, advice…"
                            value={summaryForm.prescription}
                            onChange={(event) =>
                              updateSummaryField(
                                "prescription",
                                event.target.value
                              )
                            }
                            disabled={!canWriteSummary}
                          />
                        </label>
                        <label>
                          Recommended follow-up date
                          <input
                            className="field"
                            type="date"
                            value={summaryForm.followUpDate}
                            onChange={(event) =>
                              updateSummaryField(
                                "followUpDate",
                                event.target.value
                              )
                            }
                            disabled={!canWriteSummary}
                          />
                        </label>
                        <label>
                          Follow-up instructions
                          <textarea
                            className="field mt-1 min-h-20"
                            maxLength={2000}
                            placeholder="Follow-up instructions, warning signs…"
                            value={summaryForm.followUpInstructions}
                            onChange={(event) =>
                              updateSummaryField(
                                "followUpInstructions",
                                event.target.value
                              )
                            }
                            disabled={!canWriteSummary}
                          />
                        </label>
                        {summaryError && (
                          <p role="alert" className="workspace-inline-error">
                            {summaryError}
                          </p>
                        )}
                        {summaryMessage && (
                          <p role="status" className="workspace-inline-success">
                            {summaryMessage}
                          </p>
                        )}
                        <div className="consultation-summary-form__actions">
                          <button
                            className="primary-button"
                            type="submit"
                            disabled={savingSummary || !canWriteSummary}
                          >
                            {savingSummary
                              ? "Saving…"
                              : "Save & publish to patient"}
                          </button>
                          <button
                            className="secondary-button"
                            type="button"
                            onClick={() => {
                              setSummaryError("");
                              setSummaryMessage("");
                              if (summary) {
                                setSummaryForm({
                                  symptoms: summary.symptoms ?? "",
                                  diagnosis: summary.diagnosis ?? "",
                                  treatmentNotes: summary.treatmentNotes ?? "",
                                  prescription: summary.prescription ?? "",
                                  followUpInstructions:
                                    summary.followUpInstructions ?? "",
                                  followUpDate: summary.followUpDate ?? "",
                                });
                              } else {
                                setSummaryForm(EMPTY_SUMMARY);
                              }
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                    </form>
                  </div>
                  {!canWriteSummary && (
                    <p className="text-sm text-slate-600">
                      Clinical notes can be saved after this consultation has
                      started.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <section
              className="consultation-feedback card"
              aria-label="Consultation summary and feedback"
            >
              <div className="consultation-panel__header consultation-panel__header--feedback">
                <h2>Consultation summary and feedback</h2>
                <p>
                  {selectedAppointment
                    ? `Completion status: ${formatStatus(selectedAppointment)}`
                    : "Select a consultation to view its summary and feedback."}
                </p>
              </div>
              <div className="consultation-feedback__body">
                {!selectedAppointment ? (
                  <p className="text-sm text-slate-600">
                    Select a consultation to view its summary and feedback.
                  </p>
                ) : selectedAppointment.status === "COMPLETED" ? (
                  <>
                    {summary ? (
                      <div className="grid gap-3">
                        <SummaryField label="Symptoms" value={summary.symptoms} />
                        <SummaryField
                          label="Diagnosis"
                          value={summary.diagnosis}
                        />
                        <SummaryField
                          label="Treatment"
                          value={summary.treatmentNotes}
                        />
                        <SummaryField
                          label="Prescription"
                          value={summary.prescription}
                        />
                        <SummaryField
                          label="Follow-up instructions"
                          value={summary.followUpInstructions}
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-slate-600">
                        The doctor has not published the summary yet.
                      </p>
                    )}
                    <div className="consultation-feedback__review">
                      <h3>Patient feedback</h3>
                      {patientFeedback ? (
                        <>
                          <p
                            className="consultation-feedback__rating"
                            aria-label={`${patientFeedback.rating} out of 5 stars`}
                          >
                            {"★".repeat(patientFeedback.rating)}
                            <span aria-hidden="true">
                              {"☆".repeat(5 - patientFeedback.rating)}
                            </span>
                          </p>
                          <p className="consultation-feedback__comment">
                            {patientFeedback.comment?.trim() ||
                              "No written comment was provided."}
                          </p>
                          <p className="consultation-feedback__date">
                            Submitted{" "}
                            {new Date(patientFeedback.createdAt).toLocaleDateString()}
                          </p>
                        </>
                      ) : feedbackError ? (
                        <p role="alert" className="text-sm text-red-700">
                          {feedbackError}
                        </p>
                      ) : (
                        <p className="text-sm text-slate-600">
                          The patient has not submitted feedback yet.
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-slate-600">
                    Feedback appears here after the consultation is completed.
                  </p>
                )}
              </div>
            </section>
          </div>
        </section>

      </div>
    </Workspace>
  );
}
