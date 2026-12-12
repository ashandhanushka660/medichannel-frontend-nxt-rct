"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Workspace from "@/components/common/workspace";
import SearchableSelect from "@/components/common/searchable-select";
import ConsultationChat from "@/components/appointments/consultation-chat";
import { ApiError, apiRequest } from "@/lib/api";
import { dateKeyInColombo } from "@/lib/dates";

type PatientAppointment = {
  appointmentId: string;
  bookingReference: string;
  sessionId: string;
  appointmentNumber: number;
  doctorId: string;
  doctorName: string;
  specialisation: string;
  sessionDate: string;
  sessionStartTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
};

type PagedResponse<T> = {
  content: T[];
};

type SessionQueue = {
  nowServing?: number | null;
  maxAppointments?: number | null;
};

type ConsultationSummary = {
  summaryId: string;
  appointmentId: string;
  doctorId: string;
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

type PatientReview = {
  reviewId: string;
  appointmentId: string;
  rating: number;
  comment: string | null;
  moderationStatus: string;
  createdAt: string;
};

type LoadedRecord = {
  summary: ConsultationSummary | null;
  review: PatientReview | null;
  summaryMessage: string;
  error: string;
  feedbackError: string;
};

type QueueRequestState = {
  appointmentId: string;
  queue: SessionQueue | null;
  error: string;
  loading: boolean;
};

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

function consultationPriority(appointment: PatientAppointment) {
  if (appointment.status === "IN_CONSULTATION") {
    // A live online consultation is the one with an open chat room, so it is
    // always the most useful thing to show first.
    return appointment.consultationType === "ONLINE" ? 0 : 1;
  }
  if (appointment.status === "COMPLETED") return 2;
  const priority: Record<string, number> = {
    ARRIVED: 3,
    CHECKED_IN: 4,
    BOOKED: 5,
  };
  return priority[appointment.status] ?? 9;
}

function sortConsultations(appointments: PatientAppointment[]) {
  return appointments
    .filter((appointment) =>
      ["IN_CONSULTATION", "ARRIVED", "CHECKED_IN", "BOOKED", "COMPLETED"].includes(
        appointment.status
      )
    )
    .sort((left, right) => {
      const byStatus =
        consultationPriority(left) - consultationPriority(right);
      if (byStatus) return byStatus;
      const byDate = left.sessionDate.localeCompare(right.sessionDate);
      if (byDate) return left.status === "COMPLETED" ? -byDate : byDate;
      const byTime = left.sessionStartTime.localeCompare(right.sessionStartTime);
      if (byTime) return byTime;
      return left.appointmentNumber - right.appointmentNumber;
    });
}

async function loadCompletedRecord(
  appointment: PatientAppointment
): Promise<LoadedRecord> {
  if (appointment.status !== "COMPLETED") {
    return {
      summary: null,
      review: null,
      summaryMessage: "",
      error: "",
      feedbackError: "",
    };
  }

  const [summaryResult, reviewsResult] = await Promise.allSettled([
    apiRequest<ConsultationSummary>(
      `appointments/${appointment.appointmentId}/summary`
    ),
    apiRequest<PatientReview[]>("reviews/me"),
  ]);
  let summary: ConsultationSummary | null = null;
  let review: PatientReview | null = null;
  let summaryMessage = "";
  let error = "";
  let feedbackError = "";

  if (summaryResult.status === "fulfilled") {
    summary = summaryResult.value;
  } else if (
    summaryResult.reason instanceof ApiError &&
    summaryResult.reason.status === 404
  ) {
    summaryMessage =
      "The consultation is complete. Your doctor's summary will appear here when it is published.";
  } else {
    error = requestErrorMessage(
      summaryResult.reason,
      "Unable to load the consultation summary."
    );
  }

  if (reviewsResult.status === "fulfilled") {
    review =
      reviewsResult.value.find(
        (item) => item.appointmentId === appointment.appointmentId
      ) ?? null;
  } else {
    feedbackError = requestErrorMessage(
      reviewsResult.reason,
      "Unable to check whether feedback was already submitted."
    );
  }

  return { summary, review, summaryMessage, error, feedbackError };
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ");
}

function consultationTypeLabel(type: "PHYSICAL" | "ONLINE") {
  return type === "ONLINE" ? "Online" : "Physical";
}

export default function PatientConsultationRoom() {
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId") ?? "";
  return (
    <PatientConsultationRoomContent
      key={appointmentId || "no-appointment"}
      requestedAppointmentId={appointmentId}
    />
  );
}

function PatientConsultationRoomContent({
  requestedAppointmentId,
}: {
  requestedAppointmentId: string;
}) {
  const router = useRouter();
  const [appointments, setAppointments] = useState<PatientAppointment[]>([]);
  const [appointment, setAppointment] = useState<PatientAppointment | null>(
    null
  );
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [review, setReview] = useState<PatientReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [queueRefreshVersion, setQueueRefreshVersion] = useState(0);
  const [queueRequestState, setQueueRequestState] =
    useState<QueueRequestState | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [summaryMessage, setSummaryMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadConsultations() {
      try {
        const [activeRows, historyResponse] = await Promise.all([
          apiRequest<PatientAppointment[]>("appointments/me/active", {
            signal: controller.signal,
          }),
          apiRequest<PagedResponse<PatientAppointment>>(
            "appointments/me/history?page=0&size=20",
            { signal: controller.signal }
          ),
        ]);
        let rows = sortConsultations([
          ...(Array.isArray(activeRows) ? activeRows : []),
          ...(Array.isArray(historyResponse?.content)
            ? historyResponse.content
            : []),
        ]);
        let selected =
          rows.find(
            (row) => row.appointmentId === requestedAppointmentId
          ) ??
          rows.find(
            (row) =>
              row.status === "IN_CONSULTATION" &&
              row.consultationType === "ONLINE"
          ) ??
          rows.find((row) => row.status === "IN_CONSULTATION") ??
          rows.find((row) => row.status === "COMPLETED") ??
          rows[0] ??
          null;

        if (requestedAppointmentId && !selected) {
          selected = await apiRequest<PatientAppointment>(
            `appointments/${encodeURIComponent(requestedAppointmentId)}`,
            { signal: controller.signal }
          );
          rows = sortConsultations([...rows, selected]);
        }

        if (!active) return;
        setAppointments(rows);
        setAppointment(selected);
        if (selected) {
          const record = await loadCompletedRecord(selected);
          if (!active) return;
          setSummary(record.summary);
          setReview(record.review);
          setSummaryMessage(record.summaryMessage);
          setError(record.error);
          setFeedbackError(record.feedbackError);
          if (record.review) {
            setRating(String(record.review.rating));
            setComment(record.review.comment ?? "");
          }
        }
      } catch (cause: unknown) {
        if (active) {
          setError(
            requestErrorMessage(cause, "Unable to load your consultations.")
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadConsultations();
    return () => {
      active = false;
      controller.abort();
    };
  }, [requestedAppointmentId]);

  const today = dateKeyInColombo();
  const queueIsAvailable =
    appointment !== null &&
    appointment.sessionDate === today &&
    !["COMPLETED", "CANCELLED", "NO_SHOW"].includes(appointment.status);
  const currentQueueRequest =
    queueRequestState?.appointmentId === appointment?.appointmentId
      ? queueRequestState
      : null;
  const queueSummary = currentQueueRequest?.queue ?? null;
  const queueError = currentQueueRequest?.error ?? "";
  const queueLoading =
    queueIsAvailable &&
    (currentQueueRequest?.loading ?? currentQueueRequest === null);

  useEffect(() => {
    if (!appointment?.sessionId || !queueIsAvailable) return;

    let active = true;
    let requestPending = false;
    const activeAppointmentId = appointment.appointmentId;
    const activeSessionId = appointment.sessionId;

    async function refreshQueue() {
      if (requestPending) return;
      requestPending = true;
      setQueueRequestState((current) => ({
        appointmentId: activeAppointmentId,
        queue:
          current?.appointmentId === activeAppointmentId
            ? current.queue
            : null,
        error: "",
        loading: true,
      }));
      try {
        const queue = await apiRequest<SessionQueue>(
          `sessions/${encodeURIComponent(activeSessionId)}/queue`
        );
        if (active) {
          setQueueRequestState({
            appointmentId: activeAppointmentId,
            queue,
            error: "",
            loading: false,
          });
        }
      } catch (cause: unknown) {
        if (active) {
          setQueueRequestState({
            appointmentId: activeAppointmentId,
            queue: null,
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
  }, [
    appointment?.appointmentId,
    appointment?.sessionId,
    queueIsAvailable,
    queueRefreshVersion,
  ]);

  function chooseAppointment(nextAppointmentId: string) {
    if (!nextAppointmentId) return;
    router.replace(
      `/consultation?appointmentId=${encodeURIComponent(nextAppointmentId)}`,
      { scroll: false }
    );
  }

  async function refreshConsultation() {
    if (!appointment) return;
    setRefreshing(true);
    setError("");
    setFeedbackError("");
    setFeedbackMessage("");
    try {
      const refreshed = await apiRequest<PatientAppointment>(
        `appointments/${encodeURIComponent(appointment.appointmentId)}`
      );
      setAppointment(refreshed);
      setAppointments((current) =>
        sortConsultations(
          current.map((item) =>
            item.appointmentId === refreshed.appointmentId ? refreshed : item
          )
        )
      );
      const record = await loadCompletedRecord(refreshed);
      setSummary(record.summary);
      setReview(record.review);
      setSummaryMessage(record.summaryMessage);
      setError(record.error);
      setFeedbackError(record.feedbackError);
      if (record.review) {
        setRating(String(record.review.rating));
        setComment(record.review.comment ?? "");
      }
      setQueueRefreshVersion((version) => version + 1);
    } catch (cause: unknown) {
      setError(
        requestErrorMessage(cause, "Unable to refresh this consultation.")
      );
    } finally {
      setRefreshing(false);
    }
  }

  // Until the consultation reaches a terminal state the doctor may start,
  // complete or publish the summary at any moment, so keep the patient's view
  // in step with the server without forcing them to press Refresh.
  useEffect(() => {
    if (!appointment) return;
    if (["COMPLETED", "CANCELLED", "NO_SHOW"].includes(appointment.status)) {
      return;
    }
    const appointmentId = appointment.appointmentId;
    const timer = window.setInterval(() => {
      void apiRequest<PatientAppointment>(
        `appointments/${encodeURIComponent(appointmentId)}`
      )
        .then(async (refreshed) => {
          setAppointment(refreshed);
          setAppointments((current) =>
            sortConsultations(
              current.map((item) =>
                item.appointmentId === refreshed.appointmentId
                  ? refreshed
                  : item
              )
            )
          );
          const record = await loadCompletedRecord(refreshed);
          setSummary(record.summary);
          setReview(record.review);
          setSummaryMessage(record.summaryMessage);
          setError(record.error);
          setFeedbackError(record.feedbackError);
          if (record.review) {
            setRating(String(record.review.rating));
            setComment(record.review.comment ?? "");
          }
          setQueueRefreshVersion((version) => version + 1);
        })
        .catch(() => {
          // Keep the last known state; the user can still press Refresh.
        });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [appointment?.appointmentId, appointment?.status]);

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!appointment || appointment.status !== "COMPLETED") return;

    setSavingReview(true);
    setFeedbackError("");
    setFeedbackMessage("");
    try {
      const saved = await apiRequest<PatientReview>(
        `appointments/${appointment.appointmentId}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            rating: Number(rating),
            comment: comment.trim() || null,
          }),
        }
      );
      setReview(saved);
      setFeedbackMessage("Thank you. Your feedback has been recorded.");
    } catch (cause: unknown) {
      setFeedbackError(
        requestErrorMessage(cause, "Unable to submit your feedback.")
      );
    } finally {
      setSavingReview(false);
    }
  }

  const queueNowServing =
    queueSummary?.nowServing ??
    (appointment?.status === "IN_CONSULTATION"
      ? appointment.appointmentNumber
      : null);
  const queueMaximum = Math.max(queueSummary?.maxAppointments ?? 0, 0);
  const queueStepCount = Math.min(queueMaximum, 7);
  const queueStepStart = appointment
    ? Math.min(
        Math.max(1, appointment.appointmentNumber - 3),
        Math.max(1, queueMaximum - queueStepCount + 1)
      )
    : 1;
  const queueSteps = queueSummary
    ? Array.from(
        { length: queueStepCount },
        (_, index) => queueStepStart + index
      )
    : [];
  const isCompleted = appointment?.status === "COMPLETED";
  const onlineRoomIsOpen =
    appointment?.consultationType === "ONLINE" &&
    ["IN_CONSULTATION", "COMPLETED"].includes(appointment.status);
  const liveConsultation =
    appointments.find(
      (item) =>
        item.status === "IN_CONSULTATION" &&
        item.appointmentId !== appointment?.appointmentId
    ) ?? null;

  return (
    <Workspace
      role="patient"
      title="Consultation"
      description="Open your private consultation room and clinical record."
      showPageHeading={false}
    >
      <div className="consultation-room">
        <section className="consultation-room__details card">
          <div>
            <h1>Online consultation</h1>
            {appointment ? (
              <p>
                Dr. {appointment.doctorName} · {appointment.specialisation} ·
                Ref {appointment.bookingReference}
              </p>
            ) : (
              <p>Choose an appointment to view its consultation.</p>
            )}
          </div>
          <div className="consultation-room__details-actions">
            {appointment && (
              <>
                <button
                  type="button"
                  className="consultation-room__refresh"
                  onClick={() => void refreshConsultation()}
                  disabled={refreshing}
                >
                  {refreshing ? "Refreshing…" : "Refresh"}
                </button>
                <span className="consultation-room__status">
                  {statusLabel(appointment.status)}
                </span>
              </>
            )}
          </div>
        </section>

        <section className="consultation-room__picker card">
          <label
            className="consultation-room__search-label"
            htmlFor="consultation-picker"
          >
            Your consultations
          </label>
          {loading ? (
            <p className="mt-2 text-sm text-slate-600">
              Loading consultations…
            </p>
          ) : (
            <div className="consultation-room__picker-row">
              <SearchableSelect
                id="consultation-picker"
                value={appointment?.appointmentId ?? ""}
                onChange={chooseAppointment}
                disabled={appointments.length === 0}
                placeholder="No consultations yet"
                searchPlaceholder="Search your consultations…"
                options={appointments.map((item) => ({
                  value: item.appointmentId,
                  label: `${item.bookingReference} · Dr. ${item.doctorName} · ${item.sessionDate} · ${consultationTypeLabel(item.consultationType)} · ${statusLabel(item.status)}`,
                }))}
              />
              {appointment && (
                <p className="consultation-room__search-count">
                  {appointment.consultationType === "ONLINE"
                    ? "Online consultation"
                    : "Physical consultation"}
                </p>
              )}
            </div>
          )}
        </section>

        {liveConsultation && (
          <p
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900"
          >
            <span>
              A consultation with Dr. {liveConsultation.doctorName} is happening
              right now. Its private chat and live queue are in that
              consultation, not the one currently selected.
            </span>
            <button
              type="button"
              className="primary-button"
              onClick={() => chooseAppointment(liveConsultation.appointmentId)}
            >
              Open live consultation
            </button>
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {!loading && !appointment && (
          <p className="card text-sm text-slate-600">
            You do not have a consultation to display yet.{" "}
            <Link
              className="font-semibold text-blue-700 underline"
              href="/appointments"
            >
              View or book an appointment
            </Link>
            .
          </p>
        )}

        {appointment && (
          <>
            {queueIsAvailable && (
              <section
                className="consultation-room__queue card"
                aria-label="Consultation queue"
                aria-live="polite"
              >
                <div className="consultation-room__queue-serving">
                  <span className="consultation-room__queue-label">
                    Current consultation
                  </span>
                  <span className="consultation-room__queue-ball consultation-room__queue-ball--serving">
                    {queueNowServing ?? "—"}
                  </span>
                </div>
                <div className="consultation-room__queue-patient">
                  <span className="consultation-room__queue-label">
                    Your number #{appointment.appointmentNumber}
                  </span>
                  {queueSteps.length > 0 ? (
                    <div className="consultation-room__queue-track">
                      {queueSteps.map((number) => {
                        const isServing = number === queueNowServing;
                        const isPatient = number === appointment.appointmentNumber;
                        return (
                          <span
                            key={number}
                            className={[
                              "consultation-room__queue-ball",
                              isServing &&
                                "consultation-room__queue-ball--serving",
                              isPatient &&
                                "consultation-room__queue-ball--patient",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            aria-label={[
                              `Queue number ${number}`,
                              isServing ? "now serving" : "",
                              isPatient ? "your number" : "",
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          >
                            {number}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="consultation-room__queue-help">
                      {queueLoading
                        ? "Loading the live queue…"
                        : "Live queue numbers are not available yet."}
                    </p>
                  )}
                  {queueError && (
                    <p className="consultation-room__queue-error" role="alert">
                      {queueError}
                    </p>
                  )}
                </div>
              </section>
            )}

            <div className="consultation-room__grid">
              {onlineRoomIsOpen ? (
                <ConsultationChat
                  appointmentId={appointment.appointmentId}
                  status={appointment.status}
                  viewerRole="CUSTOMER"
                  variant="room"
                />
              ) : (
                <section
                  className="consultation-room__chat card"
                  aria-label="Private chat"
                >
                  <div className="consultation-panel__header consultation-panel__header--chat">
                    <h2>Private chat</h2>
                  </div>
                  <p className="text-sm text-slate-600">
                    {appointment.consultationType !== "ONLINE"
                      ? "Private chat is available for online consultations. Select an online visit from the list above."
                      : appointment.status === "COMPLETED"
                        ? "No chat transcript is available for this consultation."
                        : "The private chat will open when the doctor starts your consultation."}
                  </p>
                </section>
              )}

              <section
                className="consultation-room__summary card"
                aria-label="Doctor's summary"
              >
                <div className="consultation-panel__header consultation-panel__header--summary">
                  <h2>Doctor&apos;s summary</h2>
                  <p>
                    {isCompleted
                      ? "Your consultation summary and prescription."
                      : "The summary appears here after the doctor completes the consultation."}
                  </p>
                </div>
                <div className="consultation-room__summary-body">
                  {summary ? (
                    <div className="grid gap-3">
                      <SummaryField label="Symptoms" value={summary.symptoms} />
                      <SummaryField label="Diagnosis" value={summary.diagnosis} />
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
                      {summary.followUpDate && (
                        <div>
                          <h3 className="text-sm font-semibold text-slate-700">
                            Follow-up date
                          </h3>
                          <p className="text-sm text-slate-700">
                            {summary.followUpDate}
                          </p>
                          <Link
                            className="mt-2 inline-flex text-sm font-semibold text-blue-700 underline"
                            href={`/appointments?date=${encodeURIComponent(
                              summary.followUpDate
                            )}&doctorId=${encodeURIComponent(summary.doctorId)}`}
                          >
                            Book a follow-up
                          </Link>
                        </div>
                      )}
                      <p className="border-t border-slate-200 pt-2 text-xs text-slate-500">
                        Published by {summary.doctorName} on{" "}
                        {new Date(summary.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600" role="status">
                      {summaryMessage ||
                        (isCompleted
                          ? "Your doctor has not published the summary yet."
                          : "The clinical summary and prescription will be available here after your consultation. Select a completed visit from the list above to read a published record.")}
                    </p>
                  )}
                  <button
                    className="consultation-room__print-button secondary-button"
                    type="button"
                    onClick={() => window.print()}
                    disabled={!summary}
                  >
                    Print summary &amp; prescription
                  </button>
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
                  Visible to you after the doctor completes the consultation.
                </p>
              </div>
              <div className="consultation-feedback__body">
                {!isCompleted ? (
                  <p className="text-sm text-slate-600">
                    Feedback opens once the doctor completes your visit and
                    publishes the clinical record. Completed visits appear in
                    the &ldquo;Your consultations&rdquo; list above &mdash;
                    select one to read its summary and leave your rating and
                    comment.
                  </p>
                ) : review ? (
                  <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
                    <p className="font-semibold">
                      Feedback recorded · {review.rating}/5
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {review.comment || "No written comment."}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={submitFeedback} className="grid gap-4">
                    <label className="text-sm font-medium">
                      Rating
                      <select
                        className="field mt-1"
                        value={rating}
                        onChange={(event) => setRating(event.target.value)}
                      >
                        {[5, 4, 3, 2, 1].map((score) => (
                          <option key={score} value={score}>
                            {score} out of 5
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-medium">
                      Comment (optional)
                      <textarea
                        className="field mt-1 min-h-24"
                        maxLength={1000}
                        value={comment}
                        onChange={(event) => setComment(event.target.value)}
                      />
                    </label>
                    {feedbackError && (
                      <p
                        role="alert"
                        className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                      >
                        {feedbackError}
                      </p>
                    )}
                    {feedbackMessage && (
                      <p role="status" className="text-sm text-emerald-700">
                        {feedbackMessage}
                      </p>
                    )}
                    <button
                      className="primary-button w-fit"
                      type="submit"
                      disabled={savingReview}
                    >
                      {savingReview ? "Submitting…" : "Submit feedback"}
                    </button>
                  </form>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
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
