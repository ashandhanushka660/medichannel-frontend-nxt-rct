"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import {
  EMPTY_SUMMARY_FORM,
  parseConsultationSummary,
  summaryFormFrom,
  type ConsultationSummary,
  type SummaryForm,
} from "@/lib/consultation-summary";

type DoctorAppointment = {
  appointmentId: string;
  appointmentNumber: number | null;
  bookingReference: string;
  patientId: string | null;
  patientName: string;
  sessionDate: string;
  sessionStartTime: string;
  consultationType: "ONLINE" | "PHYSICAL";
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
};

type PatientGroup = {
  key: string;
  name: string;
  appointments: DoctorAppointment[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseAppointments(value: unknown): DoctorAppointment[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned an invalid appointment list.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.appointmentId !== "string" ||
      typeof item.status !== "string" ||
      typeof item.paymentStatus !== "string" ||
      (item.consultationType !== "ONLINE" &&
        item.consultationType !== "PHYSICAL")
    ) {
      throw new Error("The backend returned incomplete appointment data.");
    }
    return {
      appointmentId: item.appointmentId,
      appointmentNumber:
        typeof item.appointmentNumber === "number" &&
        Number.isSafeInteger(item.appointmentNumber) &&
        item.appointmentNumber > 0
          ? item.appointmentNumber
          : null,
      bookingReference:
        optionalString(item.bookingReference) ?? item.appointmentId,
      patientId: optionalString(item.patientId),
      patientName: optionalString(item.patientName) ?? "Patient",
      sessionDate: optionalString(item.sessionDate) ?? "",
      sessionStartTime:
        optionalString(item.sessionStartTime ?? item.startTime) ?? "",
      consultationType: item.consultationType,
      status: item.status,
      paymentStatus: item.paymentStatus,
      paymentMethod: optionalString(item.paymentMethod),
    };
  });
}

function patientKey(appointment: DoctorAppointment) {
  return appointment.patientId ?? appointment.patientName;
}

function formatSessionDate(value: string) {
  if (!value) return "Date not available";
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

function appointmentLabel(appointment: DoctorAppointment) {
  const number = appointment.appointmentNumber
    ? `#${appointment.appointmentNumber}`
    : appointment.bookingReference;
  const time = appointment.sessionStartTime
    ? appointment.sessionStartTime.slice(0, 5)
    : "time unavailable";
  return `${number} · ${formatSessionDate(appointment.sessionDate)} · ${time} · ${appointment.status.replaceAll("_", " ")}`;
}

function parseErrorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

export function DoctorMedicalRecords({ view }: { view: "past" | "notes" }) {
  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [selectedPatientKey, setSelectedPatientKey] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [selectedAppointmentId, setSelectedAppointmentId] = useState("");
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [summaryAppointmentId, setSummaryAppointmentId] = useState("");
  const [summaryForm, setSummaryForm] = useState<SummaryForm>(EMPTY_SUMMARY_FORM);
  const [listLoading, setListLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listError, setListError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [notice, setNotice] = useState("");
  const summaryRequestRef = useRef(0);

  const retrieveSummary = useCallback(async (appointmentId: string) => {
    const requestId = ++summaryRequestRef.current;
    setSummaryLoading(true);
    setSummaryError("");
    setNotice("");
    setSummary(null);
    setSummaryAppointmentId("");
    setSummaryForm(EMPTY_SUMMARY_FORM);
    try {
      const record = parseConsultationSummary(
        await apiRequest<unknown>(
          `appointments/${encodeURIComponent(appointmentId)}/summary`
        )
      );
      if (requestId !== summaryRequestRef.current) return;
      setSummary(record);
      setSummaryForm(summaryFormFrom(record));
      setSummaryAppointmentId(appointmentId);
    } catch (cause) {
      if (requestId !== summaryRequestRef.current) return;
      if (cause instanceof ApiError && cause.status === 404) {
        setSummary(null);
        setSummaryForm(EMPTY_SUMMARY_FORM);
        setSummaryAppointmentId(appointmentId);
      } else {
        setSummaryError(
          parseErrorMessage(cause, "Unable to retrieve this consultation note.")
        );
      }
    } finally {
      if (requestId === summaryRequestRef.current) setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void apiRequest<unknown>("doctor/appointments")
      .then(parseAppointments)
      .then((rows) => {
        if (!active) return;
        const completed = rows
          .filter((appointment) => appointment.status === "COMPLETED")
          .sort((a, b) => {
            const dateOrder = b.sessionDate.localeCompare(a.sessionDate);
            return (
              dateOrder ||
              (b.appointmentNumber ?? 0) - (a.appointmentNumber ?? 0)
            );
          });
        setAppointments(rows);
        const requestedId = new URLSearchParams(window.location.search).get(
          "appointmentId"
        );
        const initial =
          completed.find((appointment) => appointment.appointmentId === requestedId) ??
          completed[0];
        if (initial) {
          setSelectedPatientKey(patientKey(initial));
          setSelectedAppointmentId(initial.appointmentId);
          void retrieveSummary(initial.appointmentId);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setListError(
            parseErrorMessage(cause, "Unable to load your appointments.")
          );
        }
      })
      .finally(() => {
        if (active) setListLoading(false);
      });

    return () => {
      active = false;
      summaryRequestRef.current += 1;
    };
  }, [retrieveSummary]);

  const completedAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => appointment.status === "COMPLETED")
        .sort((a, b) => {
          const dateOrder = b.sessionDate.localeCompare(a.sessionDate);
          return (
            dateOrder ||
            (b.appointmentNumber ?? 0) - (a.appointmentNumber ?? 0)
          );
        }),
    [appointments]
  );

  const patients = useMemo(() => {
    const groups = new Map<string, PatientGroup>();
    for (const appointment of completedAppointments) {
      const key = patientKey(appointment);
      const existing = groups.get(key);
      if (existing) {
        existing.appointments.push(appointment);
      } else {
        groups.set(key, {
          key,
          name: appointment.patientName,
          appointments: [appointment],
        });
      }
    }
    return [...groups.values()];
  }, [completedAppointments]);

  const selectedPatient = patients.find(
    (patient) => patient.key === selectedPatientKey
  );
  const patientAppointments = selectedPatient?.appointments ?? [];
  const selectedAppointment = appointments.find(
    (appointment) => appointment.appointmentId === selectedAppointmentId
  );
  const selectedSummary =
    summaryAppointmentId === selectedAppointmentId ? summary : null;
  const visibleSummaryForm =
    summaryAppointmentId === selectedAppointmentId
      ? summaryForm
      : EMPTY_SUMMARY_FORM;
  const availableDates = [...new Set(
    patientAppointments.map((appointment) => appointment.sessionDate).filter(Boolean)
  )];
  const selectedDate = selectedAppointment?.sessionDate ?? "";

  function choosePatient(key: string) {
    const patient = patients.find((candidate) => candidate.key === key);
    const firstAppointment = patient?.appointments[0];
    setSelectedPatientKey(key);
    if (firstAppointment) {
      setSelectedAppointmentId(firstAppointment.appointmentId);
      void retrieveSummary(firstAppointment.appointmentId);
    } else {
      summaryRequestRef.current += 1;
      setSelectedAppointmentId("");
      setSummary(null);
      setSummaryAppointmentId("");
      setSummaryForm(EMPTY_SUMMARY_FORM);
      setSummaryLoading(false);
    }
  }

  function chooseAppointment(appointmentId: string) {
    setSelectedAppointmentId(appointmentId);
    if (appointmentId) void retrieveSummary(appointmentId);
  }

  function chooseDate(date: string) {
    const appointment = patientAppointments.find(
      (candidate) => candidate.sessionDate === date
    );
    if (appointment) chooseAppointment(appointment.appointmentId);
  }

  function updateSummaryField(field: keyof SummaryForm, value: string) {
    setSummaryForm((current) => ({
      ...(summaryAppointmentId === selectedAppointmentId
        ? current
        : EMPTY_SUMMARY_FORM),
      [field]: value,
    }));
  }

  async function saveSummary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAppointment || selectedAppointment.status !== "COMPLETED") {
      setSummaryError("Notes can only be saved after a consultation is completed.");
      return;
    }
    const diagnosis = visibleSummaryForm.diagnosis.trim();
    if (!diagnosis) {
      setSummaryError("Enter a diagnosis before saving the consultation note.");
      return;
    }

    setSaving(true);
    setSummaryError("");
    setNotice("");
    const body = {
      symptoms: visibleSummaryForm.symptoms.trim() || null,
      diagnosis,
      treatmentNotes: visibleSummaryForm.treatmentNotes.trim() || null,
      prescription: visibleSummaryForm.prescription.trim() || null,
      followUpInstructions:
        visibleSummaryForm.followUpInstructions.trim() || null,
      followUpDate: visibleSummaryForm.followUpDate || null,
    };
    try {
      const saved = parseConsultationSummary(
        await apiRequest<unknown>(
          `appointments/${encodeURIComponent(selectedAppointment.appointmentId)}/summary`,
          {
            method: selectedSummary ? "PUT" : "POST",
            body: JSON.stringify(body),
          }
        )
      );
      setSummary(saved);
      setSummaryForm(summaryFormFrom(saved));
      setSummaryAppointmentId(selectedAppointment.appointmentId);
      setNotice(
        selectedSummary
          ? "Consultation note updated and published to the patient."
          : "Consultation note saved and published to the patient."
      );
    } catch (cause) {
      setSummaryError(
        parseErrorMessage(cause, "Unable to save the consultation note.")
      );
    } finally {
      setSaving(false);
    }
  }

  const historyAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) =>
          ["COMPLETED", "CANCELLED", "NO_SHOW"].includes(appointment.status)
        )
        .sort((a, b) => {
          const dateOrder = b.sessionDate.localeCompare(a.sessionDate);
          return (
            dateOrder ||
            (b.appointmentNumber ?? 0) - (a.appointmentNumber ?? 0)
          );
        }),
    [appointments]
  );

  const filteredHistoryAppointments = useMemo(() => {
    const needle = historySearch.trim().toLocaleLowerCase();
    if (!needle) return historyAppointments;
    return historyAppointments.filter((appointment) =>
      `${appointment.patientName} ${appointment.appointmentNumber ?? ""} ${appointment.bookingReference} ${appointment.status} ${appointment.consultationType}`
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [historyAppointments, historySearch]);

  const historyPage = usePagination(filteredHistoryAppointments, 10);
  const patientPage = usePagination(patients, 10);

  if (view === "past") {
    return (
      <section className="doctor-records">
        <header className="doctor-records__header">
          <div>
            <h2>Past consultations &amp; appointment history</h2>
            <p>Review completed visits, cancellations, and recorded no-shows.</p>
          </div>
          <label className="doctor-records__search">
            <span className="sr-only">Search appointment history</span>
            <input
              className="field"
              type="search"
              placeholder="Search patient, # or reference"
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
            />
          </label>
        </header>
        {listLoading && <p className="workspace-empty" role="status">Loading appointment history…</p>}
        {listError && <p className="workspace-inline-error" role="alert">{listError}</p>}
        {!listLoading && !listError && historyAppointments.length === 0 && (
          <p className="workspace-empty">No past consultations or closed appointments were found.</p>
        )}
        {!listLoading && !listError && historyAppointments.length > 0 && filteredHistoryAppointments.length === 0 && (
          <p className="workspace-empty">No records match this search.</p>
        )}
        {filteredHistoryAppointments.length > 0 && (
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
                {historyPage.pageItems.map((appointment) => (
                  <tr key={appointment.appointmentId}>
                    <td>
                      {formatSessionDate(appointment.sessionDate)}
                      {appointment.sessionStartTime
                        ? ` · ${appointment.sessionStartTime.slice(0, 5)}`
                        : ""}
                    </td>
                    <td className="workspace-table__primary">
                      {appointment.appointmentNumber
                        ? `#${appointment.appointmentNumber}`
                        : "—"}
                    </td>
                    <td className="workspace-table__primary">{appointment.patientName}</td>
                    <td>{appointment.consultationType === "ONLINE" ? "Online" : "Physical"}</td>
                    <td>
                      <span className="workspace-status" data-status={appointment.status}>
                        {appointment.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>
                      {appointment.paymentStatus.replaceAll("_", " ")}
                      {appointment.paymentMethod
                        ? ` · ${appointment.paymentMethod.replaceAll("_", " ")}`
                        : ""}
                    </td>
                    <td>
                      {appointment.status === "COMPLETED" ? (
                        <Link
                          className="secondary-button doctor-records__action"
                          href={`/doctor/notes?appointmentId=${encodeURIComponent(appointment.appointmentId)}`}
                        >
                          Notes
                        </Link>
                      ) : (
                        <span className="muted">No clinical note</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={historyPage.page}
          totalPages={historyPage.totalPages}
          onChange={historyPage.setPage}
        />
      </section>
    );
  }

  return (
    <div className="doctor-notes-layout">
      <section className="doctor-notes">
        <header className="doctor-records__header doctor-notes__header">
          <div>
            <h2>
              {selectedAppointment
                ? `#${selectedAppointment.appointmentNumber ?? "—"} · ${selectedAppointment.patientName}`
                : "Consultation notes"}
            </h2>
            <p>
              {selectedAppointment
                ? `Status: ${selectedAppointment.status.replaceAll("_", " ")} · Payment: ${selectedAppointment.paymentStatus.replaceAll("_", " ")} · Ref ${selectedAppointment.bookingReference}`
                : "Select a patient and appointment to view or update a note."}
            </p>
          </div>
        </header>

        <div className="doctor-notes__selectors">
          <label>
            Session date
            <select
              className="field"
              value={selectedDate}
              onChange={(event) => chooseDate(event.target.value)}
              disabled={!availableDates.length}
            >
              {!availableDates.length && <option value="">No completed visits</option>}
              {availableDates.map((date) => (
                <option key={date} value={date}>{formatSessionDate(date)}</option>
              ))}
            </select>
          </label>
          <label>
            Appointment number
            <select
              className="field"
              value={selectedAppointmentId}
              onChange={(event) => chooseAppointment(event.target.value)}
              disabled={!patientAppointments.length}
            >
              {!patientAppointments.length && <option value="">Select a patient first</option>}
              {patientAppointments.map((appointment) => (
                <option key={appointment.appointmentId} value={appointment.appointmentId}>
                  {appointmentLabel(appointment)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Patient
            <input
              className="field"
              type="text"
              value={selectedPatient?.name ?? ""}
              readOnly
              placeholder="Choose a patient"
            />
          </label>
        </div>

        {listLoading && <p className="workspace-empty" role="status">Loading patient notes…</p>}
        {listError && <p className="workspace-inline-error" role="alert">{listError}</p>}
        {!listLoading && !listError && patients.length === 0 && (
          <p className="workspace-empty">
            Completed consultations will appear here. The backend allows clinical notes to be saved after a consultation is completed.
          </p>
        )}
        {summaryLoading ? (
          <p className="workspace-empty" role="status">Retrieving the consultation note…</p>
        ) : selectedAppointment ? (
          <>
            {summaryError && <p className="workspace-inline-error" role="alert">{summaryError}</p>}
            {notice && <p className="workspace-inline-success" role="status">{notice}</p>}
            <form className="doctor-notes__form" onSubmit={saveSummary}>
              <label>
                Symptoms
                <textarea
                  className="field"
                  rows={3}
                  maxLength={2000}
                  value={visibleSummaryForm.symptoms}
                  onChange={(event) => updateSummaryField("symptoms", event.target.value)}
                />
              </label>
              <label>
                Diagnosis summary <span aria-hidden="true">*</span>
                <textarea
                  className="field"
                  rows={3}
                  maxLength={2000}
                  required
                  value={visibleSummaryForm.diagnosis}
                  onChange={(event) => updateSummaryField("diagnosis", event.target.value)}
                />
              </label>
              <label>
                Treatment notes and advice
                <textarea
                  className="field"
                  rows={3}
                  maxLength={4000}
                  value={visibleSummaryForm.treatmentNotes}
                  onChange={(event) => updateSummaryField("treatmentNotes", event.target.value)}
                />
              </label>
              <label>
                Prescription
                <textarea
                  className="field"
                  rows={3}
                  maxLength={4000}
                  value={visibleSummaryForm.prescription}
                  onChange={(event) => updateSummaryField("prescription", event.target.value)}
                />
              </label>
              <div className="doctor-notes__follow-up">
                <label>
                  Follow-up instructions
                  <textarea
                    className="field"
                    rows={3}
                    maxLength={2000}
                    value={visibleSummaryForm.followUpInstructions}
                    onChange={(event) =>
                      updateSummaryField("followUpInstructions", event.target.value)
                    }
                  />
                </label>
                <label>
                  Follow-up date
                  <input
                    className="field"
                    type="date"
                    value={visibleSummaryForm.followUpDate}
                    onChange={(event) => updateSummaryField("followUpDate", event.target.value)}
                  />
                </label>
              </div>
              {selectedAppointment.status !== "COMPLETED" && (
                <p className="doctor-notes__notice">
                  The backend only allows notes to be saved after the consultation is completed.
                </p>
              )}
              <div className="doctor-notes__actions">
                {selectedSummary && (
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => window.print()}
                  >
                    Print summary
                  </button>
                )}
                <button
                  className="primary-button"
                  type="submit"
                  disabled={
                    saving ||
                    selectedAppointment.status !== "COMPLETED" ||
                    summaryLoading
                  }
                >
                  {saving
                    ? "Saving…"
                    : selectedSummary
                      ? "Update and save notes"
                      : "Save and publish to patient"}
                </button>
              </div>
            </form>
          </>
        ) : null}
      </section>

      <aside className="doctor-notes__patient-panel">
        <h2>Patients with completed consultations</h2>
        <p>Select a patient, then choose the appointment number to retrieve that note.</p>
        {listLoading && <p role="status" className="muted">Loading patients…</p>}
        <div className="doctor-notes__patient-list" role="radiogroup" aria-label="Select a patient">
          {patientPage.pageItems.map((patient) => (
            <label
              className={`doctor-notes__patient-option${patient.key === selectedPatientKey ? " is-selected" : ""}`}
              key={patient.key}
            >
              <input
                type="radio"
                name="doctor-notes-patient"
                value={patient.key}
                checked={patient.key === selectedPatientKey}
                onChange={() => choosePatient(patient.key)}
              />
              <span>
                <strong>{patient.name}</strong>
                <small>
                  {patient.appointments.length} completed{" "}
                  {patient.appointments.length === 1 ? "visit" : "visits"}
                </small>
              </span>
            </label>
          ))}
        </div>
        <Pagination
          page={patientPage.page}
          totalPages={patientPage.totalPages}
          onChange={patientPage.setPage}
        />
      </aside>
    </div>
  );
}
