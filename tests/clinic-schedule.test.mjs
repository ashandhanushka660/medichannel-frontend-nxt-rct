import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
}

const SCHEDULE = source("lib/clinic-schedule.ts");
const PATIENT = source("components/patient/patient-appointments.tsx");
const GUEST = source("components/doctors/doctor-search.tsx");
const MANAGER = source("components/manager/manager-sessions.tsx");

test("legacy manager roster helpers retain their published shift windows", () => {
  assert.match(SCHEDULE, /start: "07:00", end: "12:30"/);
  assert.match(SCHEDULE, /start: "13:30", end: "15:00"/);
  assert.match(SCHEDULE, /CLINIC_BREAK = \{ start: "12:30", end: "13:30"/);
  assert.match(SCHEDULE, /export function sessionPeriod/);
});

test("patients search 24-hour preferred slots and book through the direct-slot API", () => {
  assert.match(PATIENT, /availabilityTimeOptions/);
  assert.match(PATIENT, /Array\.from\(\{ length: 48 \}/);
  assert.match(PATIENT, /sessions\/available-doctors\?/);
  assert.match(PATIENT, /appointments\/preferred-slot/);
  assert.match(PATIENT, /availabilitySpecialisation/);
  assert.match(PATIENT, /availabilityType/);
  assert.match(PATIENT, /availableDoctors/);
  assert.match(PATIENT, /availabilitySearchCompleted/);
  assert.match(
    PATIENT,
    /doctorId: selectedAvailableDoctor\.doctorId,[\s\S]*?sessionDate: availabilityDate,[\s\S]*?startTime: availabilityTime,[\s\S]*?consultationType: availabilityType/
  );
  assert.match(PATIENT, /<section className="card space-y-5" aria-label="Book a preferred time">/);
});

test("guest doctor search checks exact 30-minute availability without a session list", () => {
  assert.match(GUEST, /const SLOT_TIMES = Array\.from\(\{ length: 48 \}/);
  assert.match(GUEST, /sessions\/available-doctors\?/);
  assert.match(GUEST, /startTime: timeSlotFilter/);
  assert.match(GUEST, /availableDoctorIds/);
  assert.match(GUEST, /aria-label="Hospital doctors"/);
  assert.doesNotMatch(GUEST, /guest-session-results/);
  assert.doesNotMatch(GUEST, /Search sessions/);
});

test("manager doctors can create and restore timed availability blocks", () => {
  const managerDoctors = source("components/manager/manager-doctors.tsx");
  assert.match(managerDoctors, /manager\/doctor-availability-blocks/);
  assert.match(managerDoctors, /type="date"/);
  assert.match(managerDoctors, /type="time"/);
  assert.match(managerDoctors, /createAvailabilityBlock/);
  assert.match(managerDoctors, /removeAvailabilityBlock/);
});

test("manager schedules full-day shifts by default and supports half-days", () => {
  assert.match(MANAGER, /import \{ CLINIC_SLOTS, sessionPeriod \}/);
  assert.match(MANAGER, /FULL_DAY/);
  assert.match(MANAGER, /MORNING_ONLY/);
  assert.match(MANAGER, /AFTERNOON_ONLY/);
  assert.match(MANAGER, /apiRequest<unknown>\("sessions\/day"/);
  assert.match(MANAGER, /Maximum appointments per slot \(1–30\)/);
  assert.match(MANAGER, /Choose one of the published clinic slots: 07:00–12:30 or 13:30–15:00/);
  assert.match(MANAGER, /startTime: "07:00"/);
  assert.match(MANAGER, /endTime: "12:30"/);
});
