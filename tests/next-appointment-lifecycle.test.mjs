import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const APPOINTMENTS = read("../src/app/appointments/page.tsx");
const BOOKING = read("../src/components/appointments/booking-confirmation.tsx");
const DOCTOR = read(
  "../src/components/doctor/doctor-consultation-workspace.tsx"
);
const DOCTOR_SESSIONS = read(
  "../src/components/doctor/doctor-session-workspace.tsx"
);
const PATIENT_RECORD = read(
  "../src/components/appointments/patient-consultation-room.tsx"
);
const CHAT = read("../src/components/appointments/consultation-chat.tsx");

test("booking confirmation lets patients revise and recheck the selected slot", () => {
  assert.match(BOOKING, /type="date"/);
  assert.match(BOOKING, /value=\{appointmentDate\}/);
  assert.match(BOOKING, /value=\{period\}/);
  assert.match(BOOKING, /Check updated availability/);
  assert.match(APPOINTMENTS, /async function checkBookingAvailability\(\)/);
  assert.match(APPOINTMENTS, /sessions\/available-doctors\?\$\{criteriaKey\}/);
  assert.match(APPOINTMENTS, /This doctor is not available for the updated date and time slot/);
  assert.match(APPOINTMENTS, /Selected/);
  assert.match(APPOINTMENTS, /availabilityDoctorCard/);
  assert.match(APPOINTMENTS, /type="radio"/);
  assert.match(APPOINTMENTS, /appointments\/preferred-slot/);
});

test("patient can pay before doctor acceptance and see the correct pending state", () => {
  assert.match(
    APPOINTMENTS,
    /appointment\.paymentStatus === "PENDING" &&\s+appointment\.status === "BOOKED"/
  );
  assert.match(APPOINTMENTS, /Doctor review is pending\. You can pay now\./);
  assert.match(APPOINTMENTS, /Waiting for the doctor to review your booking/);
  assert.match(APPOINTMENTS, /Payment received\. Waiting for the doctor to start your consultation/);
});

test("doctor actions follow acceptance, payment, arrival, and consultation state", () => {
  assert.match(DOCTOR, /doctor\/appointments\/active/);
  assert.match(DOCTOR, /doctor\/appointments\/history/);
  assert.match(DOCTOR, /\/accept/);
  assert.match(DOCTOR, /\/decline/);
  assert.match(DOCTOR, /\/start/);
  assert.match(DOCTOR, /\/complete/);
  assert.match(DOCTOR, /appointment\.paymentStatus !== "PAID"/);
  assert.match(DOCTOR, /appointment\.status === "ARRIVED"/);
  assert.match(DOCTOR, /Waiting for the patient to complete payment/);
  assert.match(DOCTOR, /doctor\/appointments\/\$\{appointmentId\}\/arrive/);
  assert.match(DOCTOR, /Mark arrived/);
  assert.match(DOCTOR, /Mark no-show/);
  assert.match(DOCTOR, /doctor\/appointments\/\$\{cancelingId\}\/cancel/);
  assert.match(DOCTOR, /Cancel appointment/);
  assert.match(DOCTOR, /appointments\/\$\{appointment\.appointmentId\}\/delay/);
  assert.match(DOCTOR, /60 : 30/);
});

test("doctor sessions expose scheduled actions and queue-number ordering", () => {
  assert.match(DOCTOR_SESSIONS, /doctor\/sessions\?date=/);
  assert.match(DOCTOR_SESSIONS, /sessions\/\$\{session\.sessionId\}\/queue/);
  assert.match(DOCTOR_SESSIONS, /"SCHEDULED", "OPEN"/);
  assert.match(DOCTOR_SESSIONS, /"delay"/);
  assert.match(DOCTOR_SESSIONS, /"cancel"/);
  assert.match(DOCTOR_SESSIONS, />\s*Accept\s*</);
  assert.match(DOCTOR_SESSIONS, /Decline/);
  assert.match(DOCTOR_SESSIONS, /Cancel appointment/);
  assert.match(DOCTOR_SESSIONS, /Resolve #\{earlierNumber\} first\./);
  assert.match(DOCTOR_SESSIONS, /"arrive"/);
  assert.match(DOCTOR_SESSIONS, /"no-show"/);
  assert.match(DOCTOR_SESSIONS, /id="patient-list"/);
  assert.match(DOCTOR_SESSIONS, /Check-in/);
});

test("doctor publishes clinical notes and follow-up date before patients review", () => {
  assert.match(DOCTOR, /symptoms:/);
  assert.match(DOCTOR, /diagnosis:/);
  assert.match(DOCTOR, /treatmentNotes:/);
  assert.match(DOCTOR, /prescription:/);
  assert.match(DOCTOR, /followUpInstructions:/);
  assert.match(DOCTOR, /followUpDate:/);
  assert.match(DOCTOR, /appointments\/\$\{selectedAppointment\.appointmentId\}\/summary/);
  assert.match(PATIENT_RECORD, /appointments\/\$\{appointment\.appointmentId\}\/summary/);
  assert.match(PATIENT_RECORD, /appointments\/\$\{appointment\.appointmentId\}\/review/);
  assert.match(PATIENT_RECORD, /Book a follow-up/);
  assert.match(PATIENT_RECORD, /appointment\.status !== "COMPLETED"/);
  assert.match(CHAT, /appointments\/\$\{appointmentId\}\/chat\/messages/);
  assert.match(CHAT, /connectStompSubscriptions/);
  assert.match(CHAT, /if \(!connectedRef\.current\) void refresh\(\)/);
  assert.match(CHAT, /This completed consultation transcript is read-only/);
});
