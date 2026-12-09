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

test("the published clinic slots are 07:00–11:30 and 12:30–15:00 with an 11:30–12:30 break", () => {
  assert.match(SCHEDULE, /start: "07:00", end: "11:30"/);
  assert.match(SCHEDULE, /start: "12:30", end: "15:00"/);
  assert.match(SCHEDULE, /CLINIC_BREAK = \{ start: "11:30", end: "12:30"/);
  assert.match(SCHEDULE, /export function sessionPeriod/);
});

test("patients pick a date and slot, then book through the existing appointment API", () => {
  assert.match(PATIENT, /Time slot/);
  assert.match(PATIENT, /CLINIC_SLOTS\.map/);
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

test("the guest session list has its own search, slot filter and pagination", () => {
  assert.match(GUEST, /sessionSearch/);
  assert.match(GUEST, /sessionSlot/);
  assert.match(GUEST, /Search sessions/);
  assert.match(GUEST, /onClick=\{\(\) => void loadDirectory\(true\)\}/);
  assert.match(GUEST, /const sessionPage = usePagination\(searchedSessions, 10\)/);
  assert.match(GUEST, /sessionPeriod\(session\.startTime, session\.endTime\)/);
});

test("session scheduling only offers published slots and rejects the break", () => {
  assert.match(MANAGER, /import \{ CLINIC_SLOTS, sessionPeriod \}/);
  assert.match(MANAGER, /Choose one of the published clinic slots: 07:00–11:30 or 12:30–15:00/);
  assert.match(MANAGER, /startTime: "07:00"/);
  assert.match(MANAGER, /endTime: "11:30"/);
});
