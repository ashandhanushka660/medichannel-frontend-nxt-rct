import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8");
const APPOINTMENTS = read("../src/app/appointments/page.tsx");
const BOOKING_CONFIRMATION = read(
  "../src/components/appointments/booking-confirmation.tsx"
);
const API = read("../src/lib/api.ts");
const DOCTORS = read("../src/components/doctors/doctor-directory.tsx");
const WORKSPACE = read("../src/components/common/workspace.tsx");
const LOGIN = read("../src/app/login/page.tsx");
const SCHEDULE = read("../src/lib/clinic-schedule.ts");
const DATES = read("../src/lib/dates.ts");

test("patient booking uses date and period queues with doctor filters", () => {
  assert.match(APPOINTMENTS, /sessions\/available-doctors\?/);
  assert.match(APPOINTMENTS, /period,\s*consultationType/);
  assert.match(APPOINTMENTS, /query\.set\("specialisationId", specialisationId\)/);
  assert.match(APPOINTMENTS, /doctorName\.trim\(\)\.toLocaleLowerCase\(\)/);
  assert.match(APPOINTMENTS, /appointments\/preferred-slot/);
  assert.match(
    APPOINTMENTS,
    /doctorId: selectedDoctor\.doctorId,[\s\S]*?sessionDate: availabilityDate,[\s\S]*?period,[\s\S]*?consultationType/
  );
});

test("booking confirmation summarizes the selected visit and submits its reason", () => {
  assert.match(APPOINTMENTS, /<BookingConfirmation/);
  assert.match(BOOKING_CONFIRMATION, /aria-label="Booking confirmation"/);
  assert.match(BOOKING_CONFIRMATION, /Appointment date/);
  assert.match(BOOKING_CONFIRMATION, /Time slot/);
  assert.match(BOOKING_CONFIRMATION, /onAppointmentDateChange/);
  assert.match(BOOKING_CONFIRMATION, /onPeriodChange/);
  assert.match(BOOKING_CONFIRMATION, /Check updated availability/);
  assert.match(BOOKING_CONFIRMATION, /What would you like to see the doctor about\?/);
  assert.match(BOOKING_CONFIRMATION, /Confirm booking/);
  assert.match(
    BOOKING_CONFIRMATION,
    /Payment is available now, while the doctor reviews your booking/
  );
});

test("editing confirmation criteria invalidates stale doctor availability results", () => {
  assert.match(APPOINTMENTS, /availabilityResultsKey ===\s*availabilityQuery\(/);
  assert.match(APPOINTMENTS, /These results are for a different date or slot/);
  assert.match(APPOINTMENTS, /disabled={!resultsMatchCriteria}/);
  assert.match(
    BOOKING_CONFIRMATION,
    /disabled={!appointmentDate \|\| checkingAvailability \|\| saving}/
  );
});

test("booking errors retain backend reference IDs and display in their own panels", () => {
  assert.match(API, /referenceId\?: unknown/);
  assert.match(API, /new ApiError\(message, response\.status, errorCode, referenceId\)/);
  assert.match(APPOINTMENTS, /Reference \$\{cause\.referenceId\}/);
  assert.match(APPOINTMENTS, /searchError &&/);
  assert.match(BOOKING_CONFIRMATION, /error &&/);
  assert.doesNotMatch(APPOINTMENTS, /\{error &&/);
});

test("clinic periods and duty hours match the number-issuing schedule", () => {
  assert.match(SCHEDULE, /start: "07:00", end: "12:30"/);
  assert.match(SCHEDULE, /start: "13:30", end: "15:00"/);
  assert.match(SCHEDULE, /start: "07:00", end: "16:00"/);
  assert.match(SCHEDULE, /start: "12:30", end: "13:30"/);
  assert.match(APPOINTMENTS, /Online bookings are open 24\/7 for future dates/);
});

test("doctor cards carry their selection into the appointment search", () => {
  assert.match(DOCTORS, /Book a session/);
  assert.match(DOCTORS, /\/appointments\?doctorId=\$\{encodeURIComponent\(/);
  assert.match(DOCTORS, /doctor\.doctorId/);
  assert.match(APPOINTMENTS, /searchParams\.get\("doctorId"\)/);
  assert.match(APPOINTMENTS, /setSelectedDoctorId\(requestedDoctorId\)/);
});

test("payment is available before doctor acceptance and cancellation follows BR-07", () => {
  assert.match(
    APPOINTMENTS,
    /paymentStatus === "PENDING" &&\s+appointment\.status === "BOOKED"/
  );
  assert.match(
    APPOINTMENTS,
    /PHYSICAL_CANCELLATION_CUTOFF_MINUTES = 60/
  );
  assert.match(
    APPOINTMENTS,
    /ONLINE_CANCELLATION_CUTOFF_MINUTES = 30/
  );
  const canCancel = APPOINTMENTS.match(
    /function canCancel\(appointment: Appointment\) \{([\s\S]*?)\n\}/
  )?.[1];
  assert.ok(canCancel);
  // BR-07: only the time rule applies - payment status never blocks a cancel.
  assert.doesNotMatch(canCancel, /paymentStatus/);
  assert.match(APPOINTMENTS, /canCancel\(appointment\)/);
  assert.match(
    APPOINTMENTS,
    /appointments\/\$\{reviewingAppointment\.appointmentId\}\/review/
  );
  assert.match(APPOINTMENTS, /Give feedback/);
});

test("login preserves only safe internal return destinations", () => {
  assert.match(WORKSPACE, /pathname\}\$\{window\.location\.search\}/);
  assert.match(LOGIN, /function safeInternalReturnTo/);
  assert.match(LOGIN, /destination\.origin !== window\.location\.origin/);
  assert.match(LOGIN, /result\.user\.role === "CUSTOMER" && safeReturnTo/);
});

test("customer login opens the appointments workspace by default", () => {
  assert.match(LOGIN, /CUSTOMER:\s*"\/appointments"/);
});

test("bookable dates are calculated in Colombo time and respect period closure", () => {
  assert.match(DATES, /timeZone: "Asia\/Colombo"/);
  assert.match(DATES, /periodEndMinutes\(period\)/);
});
