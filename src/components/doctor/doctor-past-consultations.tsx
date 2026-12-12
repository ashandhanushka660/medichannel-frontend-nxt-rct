"use client";

import { useEffect, useState } from "react";
import Workspace from "@/components/common/workspace";
import { ApiError, apiRequest } from "@/lib/api";

type DoctorAppointment = {
  appointmentId: string;
  sessionId: string;
  bookingReference: string;
  appointmentNumber: number;
  patientName: string;
  sessionDate: string;
  startTime: string;
  consultationType: "PHYSICAL" | "ONLINE";
  status: string;
  paymentStatus: string;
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

function formatStatus(appointment: DoctorAppointment) {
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

export default function DoctorPastConsultations() {
  const [historyAppointments, setHistoryAppointments] = useState<
    DoctorAppointment[]
  >([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [selectedAppointment, setSelectedAppointment] =
    useState<DoctorAppointment | null>(null);
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    let active = true;

    apiRequest<PagedResponse<DoctorAppointment>>(
      "doctor/appointments/history?page=0&size=100"
    )
      .then((result) => {
        if (!active) return;
        setHistoryAppointments(
          Array.isArray(result?.content) ? result.content : []
        );
        setTotalRecords(result?.totalElements ?? 0);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setPageError(
          cause instanceof ApiError
            ? `${cause.message} (HTTP ${cause.status})`
            : cause instanceof Error
              ? cause.message
              : "Unable to load your past consultations."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function viewSummary(appointment: DoctorAppointment) {
    setSelectedAppointment(appointment);
    setSummary(null);
    setSummaryError("");
    setLoadingSummary(true);

    try {
      const record = await apiRequest<ConsultationSummary>(
        `appointments/${appointment.appointmentId}/summary`
      );
      setSummary(record);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        return;
      }
      setSummaryError(
        cause instanceof ApiError
          ? `${cause.message} (HTTP ${cause.status})`
          : cause instanceof Error
            ? cause.message
            : "Unable to load the consultation summary."
      );
    } finally {
      setLoadingSummary(false);
    }
  }

  return (
    <Workspace
      role="doctor"
      title="Past consultations"
      description="Review completed consultations and closed appointments."
    >
      <section
        className="doctor-records doctor-past-consultations"
        aria-label="Past consultations and appointment history"
      >
        <header className="doctor-records__header">
          <div>
            <h2>Past consultations &amp; appointment history</h2>
            <p>Review completed consultations and closed appointments.</p>
          </div>
          <span>{loading ? "—" : totalRecords} records</span>
        </header>

        {pageError && (
          <p role="alert" className="workspace-inline-error">
            {pageError}
          </p>
        )}

        {loading ? (
          <p className="workspace-empty">Loading past consultations…</p>
        ) : historyAppointments.length === 0 ? (
          <p className="workspace-empty">
            No completed or closed appointments yet.
          </p>
        ) : (
          <div className="workspace-table-wrap">
            <table className="workspace-table doctor-records__table">
              <thead>
                <tr>
                  <th>Session date</th>
                  <th>No.</th>
                  <th>Patient</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {historyAppointments.map((appointment) => (
                  <tr key={appointment.appointmentId}>
                    <td>{appointment.sessionDate}</td>
                    <td>#{appointment.appointmentNumber}</td>
                    <td className="workspace-table__primary">
                      {appointment.patientName}
                    </td>
                    <td>{appointment.consultationType}</td>
                    <td>{formatStatus(appointment)}</td>
                    <td>{appointment.paymentStatus.replaceAll("_", " ")}</td>
                    <td>
                      {appointment.status === "COMPLETED" ? (
                        <button
                          className="secondary-button doctor-records__action"
                          type="button"
                          onClick={() => void viewSummary(appointment)}
                        >
                          View summary
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedAppointment && (
        <section
          className="consultation-feedback card"
          aria-label="Consultation summary"
        >
          <div className="consultation-panel__header consultation-panel__header--feedback">
            <h2>
              Consultation summary · {selectedAppointment.patientName}
            </h2>
            <p>
              {selectedAppointment.sessionDate} ·{" "}
              {selectedAppointment.consultationType} ·{" "}
              {formatStatus(selectedAppointment)}
            </p>
          </div>
          <div className="consultation-feedback__body">
            {loadingSummary ? (
              <p className="text-sm text-slate-600">Loading summary…</p>
            ) : summaryError ? (
              <p role="alert" className="text-sm text-red-700">
                {summaryError}
              </p>
            ) : summary ? (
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
                <SummaryField
                  label="Follow-up date"
                  value={summary.followUpDate}
                />
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                No consultation summary has been published for this
                appointment.
              </p>
            )}
            <button
              className="secondary-button doctor-records__action"
              type="button"
              onClick={() => {
                setSelectedAppointment(null);
                setSummary(null);
                setSummaryError("");
              }}
            >
              Close summary
            </button>
          </div>
        </section>
      )}
    </Workspace>
  );
}
