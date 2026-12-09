import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const APP = read("../public/mediclinic-app.js");
const HTML = read("../public/mediclinic-system.html");

function functionSource(name) {
  const start = APP.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} was not found`);
  const end = APP.indexOf("\n  function ", start + 1);
  return APP.slice(start, end < 0 ? APP.length : end);
}

function loadPatientCanCancel() {
  const source = [
    functionSource("appointmentStart"),
    functionSource("patientCancellationDeadline"),
    functionSource("patientCanCancel"),
  ].join("\n");
  const sessionStartStub = ({ sessionDate, startTime }) => {
    const clock = String(startTime || "00:00").slice(0, 5);
    const date = new Date(`${sessionDate}T${clock}:00+05:30`);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const factory = new Function(
    "PATIENT_CANCEL_HOURS",
    "sessionStart",
    `${source}\nreturn { patientCanCancel };`
  );
  return factory(3, sessionStartStub).patientCanCancel;
}

function withFixedNow(instant, fn) {
  const original = Date.now;
  Date.now = () => instant.getTime();
  try {
    return fn();
  } finally {
    Date.now = original;
  }
}

const appointment = (overrides = {}) => ({
  appointmentId: "a1",
  status: "BOOKED",
  paymentStatus: "PENDING",
  sessionDate: "2026-12-01",
  sessionStartTime: "10:00:00",
  ...overrides,
});

// 10:00 Asia/Colombo => 04:30 UTC. Three hours before is 07:00 local / 01:30 UTC.
const justBeforeDeadline = new Date("2026-12-01T01:29:59Z");
const atDeadline = new Date("2026-12-01T01:30:00Z");
const justAfterDeadline = new Date("2026-12-01T01:30:01Z");

test("BR-07 constants and helpers are present", () => {
  assert.match(APP, /const PATIENT_CANCEL_HOURS = 3;/);
  assert.match(APP, /function patientCanCancel\(appointment\)/);
  assert.match(APP, /function patientCancellationDeadline\(appointment\)/);
});

test("unpaid booked visits can be cancelled until three hours before the start", () => {
  const canCancel = loadPatientCanCancel();
  withFixedNow(justBeforeDeadline, () => {
    assert.equal(canCancel(appointment()), true);
  });
  // The deadline itself is still allowed, matching the authoritative backend.
  withFixedNow(atDeadline, () => {
    assert.equal(canCancel(appointment()), true);
  });
  withFixedNow(justAfterDeadline, () => {
    assert.equal(canCancel(appointment()), false);
  });
});

test("paid, cancelled and undated visits cannot be cancelled by the patient", () => {
  const canCancel = loadPatientCanCancel();
  withFixedNow(justBeforeDeadline, () => {
    assert.equal(canCancel(appointment({ paymentStatus: "PAID" })), false);
    assert.equal(canCancel(appointment({ status: "CANCELLED" })), false);
    assert.equal(canCancel(appointment({ status: "COMPLETED" })), false);
    assert.equal(canCancel(appointment({ sessionStartTime: null })), false);
    assert.equal(canCancel(null), false);
  });
});

test("the appointments view gates Cancel on BR-07 eligibility", () => {
  const start = APP.indexOf("if (patientCanCancel(appointment)) {");
  const end = APP.indexOf("// Cleared rows disappear", start);
  assert.ok(start >= 0 && end > start, "the cancel action must be gated");
  const block = APP.slice(start, end);
  assert.match(block, /"cancel-appointment",\s*appointment\.appointmentId/);
  assert.match(block, /Paid · contact hospital staff to cancel/);
  assert.match(block, /Cancellation closed · less than three hours/);
  assert.doesNotMatch(APP, /Demo rule: patients can cancel any/);
});

test("the cancellation dialog and page copy state the rule and retained history", () => {
  assert.match(APP, /Unpaid bookings can be cancelled until three hours before the session/);
  assert.match(APP, /cancelled visits stay in your history/);
  assert.match(HTML, /cancel an unpaid appointment until three hours before the session starts/);
  assert.match(HTML, /cancelled appointments stay in your history/);
  assert.match(HTML, /Actual appointment and consultation records remain in the database/);
});

test("clearing history remains a view-only action for closed rows", () => {
  const start = APP.indexOf('if (["COMPLETED", "NO_SHOW", "CANCELLED"].includes(appointment.status))');
  assert.ok(start >= 0, "closed rows should still offer Clear from history");
  const block = APP.slice(start, start + 400);
  assert.match(block, /"clear-appointment"/);
  assert.match(
    APP,
    /Cleared rows disappear only from this participant's history view/
  );
});

test("the injected bell Notices button is gone but the plain nav remains", () => {
  assert.doesNotMatch(APP, /ensureNoticesNav/);
  assert.doesNotMatch(APP, /data-notices-nav/);
  assert.doesNotMatch(APP, /🔔/);
  assert.match(HTML, /href="#notices"[^>]*>Notices</);
});
