"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Workspace from "@/components/common/workspace";
import ConsultationChat from "@/components/appointments/consultation-chat";
import { ApiError, apiRequest } from "@/lib/api";

type PatientAppointment = {
  appointmentId: string;
  doctorId: string;
  doctorName: string;
  specialisation: string;
  sessionDate: string;
  sessionStartTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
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

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

type LoadedPatientRecord = {
  appointment: PatientAppointment | null;
  summary: ConsultationSummary | null;
  review: PatientReview | null;
  summaryMessage: string;
  error: string;
  feedbackError: string;
};

async function fetchPatientRecord(
  appointmentId: string
): Promise<LoadedPatientRecord> {
  if (!appointmentId) {
    return {
      appointment: null,
      summary: null,
      review: null,
      summaryMessage: "",
      error: "",
      feedbackError: "",
    };
  }

  const current = await apiRequest<PatientAppointment>(
    `appointments/${appointmentId}`
  );
  if (current.status !== "COMPLETED") {
    return {
      appointment: current,
      summary: null,
      review: null,
      summaryMessage: "",
      error: "",
      feedbackError: "",
    };
  }

  const [summaryResult, reviewsResult] = await Promise.allSettled([
    apiRequest<ConsultationSummary>(`appointments/${appointmentId}/summary`),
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
      "Your doctor has completed the consultation. The clinical summary will appear here when it is published.";
  } else {
    error = requestErrorMessage(
      summaryResult.reason,
      "Unable to load the consultation summary."
    );
  }

  if (reviewsResult.status === "fulfilled") {
    review =
      reviewsResult.value.find((item) => item.appointmentId === appointmentId) ??
      null;
  } else {
    feedbackError = requestErrorMessage(
      reviewsResult.reason,
      "Unable to check whether feedback was already submitted."
    );
  }

  return {
    appointment: current,
    summary,
    review,
    summaryMessage,
    error,
    feedbackError,
  };
}

export default function PatientConsultationRecord() {
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId") ?? "";
  return (
    <PatientConsultationRecordContent
      key={appointmentId || "no-appointment"}
      appointmentId={appointmentId}
    />
  );
}

function PatientConsultationRecordContent({
  appointmentId,
}: {
  appointmentId: string;
}) {
  const [appointment, setAppointment] = useState<PatientAppointment | null>(
    null
  );
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [review, setReview] = useState<PatientReview | null>(null);
  const [chatJoined, setChatJoined] = useState(false);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(Boolean(appointmentId));
  const [savingReview, setSavingReview] = useState(false);
  const [error, setError] = useState("");
  const [summaryMessage, setSummaryMessage] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  useEffect(() => {
    let active = true;
    if (!appointmentId) return () => {
      active = false;
    };

    fetchPatientRecord(appointmentId)
      .then((record) => {
        if (!active) return;
        setAppointment(record.appointment);
        setSummary(record.summary);
        setReview(record.review);
        setSummaryMessage(record.summaryMessage);
        setError(record.error);
        setFeedbackError(record.feedbackError);
        if (record.review) {
          setRating(String(record.review.rating));
          setComment(record.review.comment ?? "");
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setAppointment(null);
        setError(
          requestErrorMessage(cause, "Unable to load this appointment.")
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appointmentId]);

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
    } catch (cause) {
      setFeedbackError(
        requestErrorMessage(cause, "Unable to submit your feedback.")
      );
    } finally {
      setSavingReview(false);
    }
  }

  function joinOnlineConsultation() {
    setChatJoined(true);
  }

  return (
    <Workspace
      role="patient"
      title="Consultation summary and feedback"
      description="Review your clinical record and share feedback after your consultation."
    >
      {!appointmentId && (
        <p className="card text-sm text-slate-600">
          Open a completed appointment from{" "}
          <Link className="font-semibold text-blue-700 underline" href="/appointments">
            My Appointments
          </Link>{" "}
          to view its summary.
        </p>
      )}
      {loading && appointmentId && (
        <p className="text-sm text-slate-500">Loading appointment record…</p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {appointment && (
        <div className="grid gap-5">
          <section className="card">
            <h2 className="text-lg font-bold">{appointment.doctorName}</h2>
            <p className="mt-1 text-sm text-blue-700">
              {appointment.specialisation}
            </p>
            <p className="mt-3 text-sm text-slate-600">
              {appointment.sessionDate} at {appointment.sessionStartTime} ·{" "}
              {appointment.consultationType === "ONLINE" ? "Online" : "Physical"}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Status: {appointment.status.replaceAll("_", " ")}
            </p>
            {appointment.status === "IN_CONSULTATION" &&
              appointment.consultationType === "ONLINE" && (
                <button
                  type="button"
                  className="primary-button mt-4"
                  onClick={joinOnlineConsultation}
                >
                  Join online consultation
                </button>
              )}
          </section>

          {appointment.consultationType === "ONLINE" &&
            appointment.status === "COMPLETED" && (
              <ConsultationChat
                appointmentId={appointment.appointmentId}
                status={appointment.status}
                viewerRole="CUSTOMER"
              />
            )}
          {appointment.consultationType === "ONLINE" &&
            appointment.status === "IN_CONSULTATION" &&
            chatJoined && (
              <ConsultationChat
                appointmentId={appointment.appointmentId}
                status={appointment.status}
                viewerRole="CUSTOMER"
              />
            )}

          {appointment.status !== "COMPLETED" ? (
            <p className="card text-sm text-slate-600">
              The clinical summary and feedback form are available after the
              consultation is completed.
            </p>
          ) : (
            <>
              <section className="card" aria-label="Clinical summary">
                <h2 className="text-lg font-bold">Clinical summary</h2>
                {summary ? (
                  <div className="mt-4 grid gap-4">
                    <SummaryField label="Symptoms" value={summary.symptoms} />
                    <SummaryField label="Diagnosis" value={summary.diagnosis} />
                    <SummaryField
                      label="Clinical notes and treatment"
                      value={summary.treatmentNotes}
                    />
                    <SummaryField label="Prescription" value={summary.prescription} />
                    <SummaryField
                      label="Follow-up instructions"
                      value={summary.followUpInstructions}
                    />
                    {summary.followUpDate && (
                      <div>
                        <h3 className="text-sm font-semibold text-slate-700">
                          Recommended follow-up date
                        </h3>
                        <p className="mt-1 text-sm text-slate-700">
                          {summary.followUpDate}
                        </p>
                        <Link
                          className="mt-2 inline-flex text-sm font-semibold text-blue-700 underline"
                          href={`/appointments?date=${encodeURIComponent(
                            summary.followUpDate
                          )}&doctorId=${encodeURIComponent(summary.doctorId)}`}
                        >
                          Book a follow-up appointment
                        </Link>
                      </div>
                    )}
                    <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
                      Published by {summary.doctorName} on{" "}
                      {new Date(summary.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-600" role="status">
                    {summaryMessage ||
                      "Your doctor has not published the summary yet."}
                  </p>
                )}
              </section>

              <section className="card" aria-label="Appointment feedback">
                <h2 className="text-lg font-bold">Your feedback</h2>
                {review ? (
                  <div className="mt-3 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
                    <p className="font-semibold">
                      Feedback recorded · {review.rating}/5
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {review.comment || "No written comment."}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={submitFeedback} className="mt-4 grid gap-4">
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
                      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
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
              </section>
            </>
          )}
        </div>
      )}
    </Workspace>
  );
}

function SummaryField({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-700">{label}</h3>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
        {value?.trim() || "Not recorded"}
      </p>
    </div>
  );
}
