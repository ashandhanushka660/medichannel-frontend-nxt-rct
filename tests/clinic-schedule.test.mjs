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

test("the published clinic slots are 07:00–12:30 and 13:30–15:00 with a 12:30–13:30 break", () => {
  assert.match(SCHEDULE, /start: "07:00", end: "12:30"/);
  assert.match(SCHEDULE, /start: "13:30", end: "15:00"/);
  assert.match(SCHEDULE, /CLINIC_BREAK = \{ start: "12:30", end: "13:30"/);
  assert.match(SCHEDULE, /export function sessionPeriod/);
});

test("patients pick a date and slot, then book through the existing appointment API", () => {
  assert.match(PATIENT, /Time slot/);
  assert.match(PATIENT, /CLINIC_SLOTS\.map/);
  assert.match(PATIENT, /patient-booking-doctor/);
  assert.match(PATIENT, /patient-booking-date/);
  assert.match(PATIENT, /patient-booking-slot/);
  assert.match(PATIENT, /const bookableSessions = useMemo/);
  assert.match(PATIENT, /onClick=\{\(\) => void refreshSessions\(\)\}/);
  assert.match(PATIENT, /Show all time slots/);
  assert.match(PATIENT, /Only manager-opened sessions for doctors marked available/);
  assert.match(PATIENT, /period: periodFilter/);
  assert.match(PATIENT, /sessionPeriod\(session\.startTime, session\.endTime\)/);
  assert.match(PATIENT, /sessionId: selectedSession\.sessionId/);
  assert.match(
    PATIENT,
    /body: JSON\.stringify\(\{\s*sessionId: selectedSession\.sessionId,\s*reason: reason\.trim\(\),?\s*\}\)/
  );
  assert.match(PATIENT, /Unpaid appointments can be cancelled until/);
  assert.match(PATIENT, /Booking closes 60 minutes before a physical session/);
});

test("guest doctor search filters doctor cards by time slot without a separate session list", () => {
  assert.match(GUEST, /Time slot/);
  assert.match(GUEST, /CLINIC_SLOTS\.map/);
  assert.match(GUEST, /appliedFilters\.timeSlot/);
  assert.match(GUEST, /sessionPeriod\(session\.startTime, session\.endTime\)/);
  assert.match(GUEST, /aria-label="Hospital doctors"/);
  assert.doesNotMatch(GUEST, /guest-session-results/);
  assert.doesNotMatch(GUEST, /Search sessions/);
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
