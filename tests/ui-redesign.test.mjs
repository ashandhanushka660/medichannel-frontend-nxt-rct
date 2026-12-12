import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const LOGIN = read("src/app/login/page.tsx");
const APPOINTMENTS = read("src/app/appointments/page.tsx");
const APPOINTMENT_CSS = read("src/app/appointments/appointments.module.css");
const PATIENT_ROOM = read("src/components/appointments/patient-consultation-room.tsx");
const DOCTOR_ROOM = read("src/components/doctor/doctor-consultation-workspace.tsx");
const SEARCHABLE = read("src/components/common/searchable-select.tsx");
const LANDING = read("src/components/common/public-landing.tsx");
const CSS = read("src/app/globals.css");

test("the login window uses the split welcome layout", () => {
  assert.ok(LOGIN.includes("login-page__promo"));
  assert.ok(LOGIN.includes("Skip the phone queue."));
  assert.ok(LOGIN.includes("Emergency? Call 1990"));
  assert.ok(LOGIN.includes("login-card__show"));
  assert.ok(LOGIN.includes('"Log In"'));
  assert.ok(LOGIN.includes("Doctor and manager accounts are created"));
  assert.ok(CSS.includes(".login-page__promo"));
});

test("my appointments has the confirmation banner, title bar and visit cards", () => {
  assert.ok(APPOINTMENTS.includes("confirmationBanner"));
  assert.ok(APPOINTMENTS.includes("Appointment Confirmed:"));
  assert.ok(APPOINTMENTS.includes("pageBanner"));
  assert.ok(APPOINTMENTS.includes("Your visits, past and upcoming"));
  assert.ok(APPOINTMENTS.includes("appointmentMeta"));
  assert.ok(APPOINTMENTS.includes("Visit timeline"));
  assert.ok(APPOINTMENTS.includes("Open chat"));
  assert.ok(APPOINTMENT_CSS.includes(".pageBanner"));
  assert.ok(APPOINTMENT_CSS.includes(".appointmentMeta"));
});

test("the login and registration cards use the app's normal scale", () => {
  assert.ok(CSS.includes("width: min(100%, 34rem)"));
  assert.ok(CSS.includes("max-width: 48rem"));
  assert.ok(CSS.includes("padding: 2.75rem"));
  assert.ok(CSS.includes("font-size: 2.4rem"));
  assert.equal(CSS.includes("width: min(100%, 42.5rem)"), false);
  assert.equal(CSS.includes("max-width: 61.2rem"), false);
});

test("the homepage how-it-works cards use the styled card grid", () => {
  assert.ok(LANDING.includes('className="landing-step"'));
  assert.equal(LANDING.includes("landing-step-card"), false);
  assert.ok(CSS.includes(".landing-step {"));
  assert.ok(CSS.includes(".landing-step:hover"));
  assert.ok(CSS.includes("overflow-wrap: anywhere"));
  assert.ok(CSS.includes("grid-template-columns: repeat(3, minmax(0, 1fr))"));
});

test("the patient consultation room is full size and searchable", () => {
  assert.ok(PATIENT_ROOM.includes("Online consultation"));
  assert.ok(PATIENT_ROOM.includes("<SearchableSelect"));
  assert.ok(CSS.includes(".consultation-room {\n  width: 100%;\n  max-width: none;"));
});

test("large dropdowns get a search field inside the dropdown panel", () => {
  assert.ok(SEARCHABLE.includes("searchThreshold = 10"));
  assert.ok(SEARCHABLE.includes("options.length > searchThreshold"));
  assert.ok(SEARCHABLE.includes('type="search"'));
  assert.ok(SEARCHABLE.includes("searchable-select__panel"));
  assert.ok(SEARCHABLE.includes("searchable-select__list"));
  assert.ok(SEARCHABLE.includes("No matching options"));
  assert.equal(SEARCHABLE.includes("<select"), false);
});

test("the consultation window keeps note editing in the retained panel", () => {
  assert.ok(DOCTOR_ROOM.includes("Doctor clinical summary"));
  assert.ok(DOCTOR_ROOM.includes("Clinical notes and treatment"));
  assert.ok(DOCTOR_ROOM.includes("Recommended follow-up date"));
  assert.ok(DOCTOR_ROOM.includes("Rescheduling date"));
  assert.equal(DOCTOR_ROOM.includes('id="notes"'), false);
  assert.equal(DOCTOR_ROOM.includes("<select"), false);
});

test("the doctor sees the patient's feedback after completion", () => {
  assert.ok(DOCTOR_ROOM.includes("Patient feedback"));
  assert.ok(DOCTOR_ROOM.includes("doctors/${currentDoctorId}/reviews"));
  assert.ok(DOCTOR_ROOM.includes("patientFeedback"));
  assert.ok(DOCTOR_ROOM.includes("★"));
  assert.ok(CSS.includes(".consultation-feedback__review"));
});
