import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);
const RECORDS = readFileSync(
  new URL("../src/components/doctor/doctor-medical-records.tsx", import.meta.url),
  "utf8"
);
const SUMMARY_CONTRACT = readFileSync(
  new URL("../src/lib/consultation-summary.ts", import.meta.url),
  "utf8"
);
const DOCTOR_CONSOLE = readFileSync(
  new URL("../src/components/doctor/doctor-console.tsx", import.meta.url),
  "utf8"
);

test("doctor workspace exposes the reference sidebar and patient-list anchor", () => {
  assert.match(WORKSPACE, /Past consultations/);
  assert.match(WORKSPACE, /label: "Notes"/);
  assert.match(WORKSPACE, /label: "Consultation window"/);
  assert.match(DOCTOR_CONSOLE, /id="patient-list"/);
});

test("doctor notes select a patient and appointment before loading the summary", () => {
  assert.match(RECORDS, /apiRequest<unknown>\("doctor\/appointments"\)/);
  assert.match(RECORDS, /role="radiogroup" aria-label="Select a patient"/);
  assert.match(RECORDS, /Appointment number/);
  assert.match(RECORDS, /appointments\/\$\{encodeURIComponent\(appointmentId\)\}\/summary/);
  assert.match(RECORDS, /appointments\/\$\{encodeURIComponent\(selectedAppointment\.appointmentId\)\}\/summary/);
});

test("doctor note edits reuse the consultation summary contract and update existing records", () => {
  assert.match(SUMMARY_CONTRACT, /diagnosis: string/);
  assert.match(SUMMARY_CONTRACT, /treatmentNotes/);
  assert.match(SUMMARY_CONTRACT, /followUpInstructions/);
  assert.match(RECORDS, /method: selectedSummary \? "PUT" : "POST"/);
  assert.match(RECORDS, /selectedAppointment\.status !== "COMPLETED"/);
});
