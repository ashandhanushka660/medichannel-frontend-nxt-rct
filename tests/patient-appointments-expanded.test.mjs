import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const APP = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const HTML = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

function section(view) {
  const start = HTML.indexOf(`<section data-view="${view}"`);
  assert.ok(start >= 0, `${view} section was not found`);
  const end = HTML.indexOf("<section data-view=", start + 1);
  return HTML.slice(start, end < 0 ? HTML.length : end);
}

test("live queue circle is solid red through a custom class and inline style", () => {
  assert.match(
    HTML,
    /\.mc-live-queue-circle\{background-color:#ff0000!important;border-color:#ff0000!important;color:#fff!important\}/
  );
  assert.match(APP, /function renderQueueStripInto\(strip, patientNumber, liveNumber, maxNumber\)/);
  assert.match(APP, /function renderPatientNumberBallInto\(node, patientNumber, label\)/);
  assert.match(APP, /mc-live-queue-circle/);
  assert.match(APP, /background-color:#ff0000;border-color:#ff0000;color:#fff/);
  assert.doesNotMatch(APP, /bg-rose-500/);
  assert.match(
    HTML,
    /\.mc-patient-queue-circle\{background-color:#2563eb!important/
  );
});

test("polling strips stay blue-free; individual number is a separate ball", () => {
  const stripStart = APP.indexOf("function renderQueueStripInto(");
  const stripEnd = APP.indexOf("\n  function ", stripStart + 1);
  const stripFn = APP.slice(stripStart, stripEnd < 0 ? APP.length : stripEnd);
  assert.match(stripFn, /mc-live-queue-circle/);
  assert.doesNotMatch(stripFn, /mc-patient-queue-circle/);
  assert.doesNotMatch(stripFn, /background-color:#2563eb/);
  assert.doesNotMatch(stripFn, /data-patientQueueNumber/);

  const ballStart = APP.indexOf("function renderPatientNumberBallInto(");
  const ballEnd = APP.indexOf("\n  function ", ballStart + 1);
  const ballFn = APP.slice(ballStart, ballEnd < 0 ? APP.length : ballEnd);
  assert.match(ballFn, /mc-patient-queue-circle/);
  assert.match(ballFn, /background-color:#2563eb;border-color:#2563eb;color:#fff/);
  assert.match(ballFn, /h-11 w-11 sm:h-12 sm:w-12/);

  assert.match(HTML, /data-patient-number-ball/);
  assert.match(HTML, /data-consult-number-ball/);
  assert.match(HTML, /data-consult-queue-strip/);
  assert.match(APP, /function renderConsultQueueStrip\(appointment, liveOverride\)/);
});

test("queue windows always have seven balls and clamp to the session maximum", () => {
  const start = APP.indexOf("function queueWindowBounds(");
  const end = APP.indexOf("\n  function ", start + 1);
  const fn = APP.slice(start, end < 0 ? APP.length : end);
  assert.match(fn, /start \+ 6/);
  assert.match(fn, /Math\.max\(1, live - 3\)/);
  assert.match(fn, /hasMax - 6/);
});

test("miniature queue strips use the same solid red live circle", () => {
  const start = APP.indexOf("function miniQueueStripHTML(liveNumber, emphasis = false, maxNumber) {");
  const end = APP.indexOf("\n  function ", start + 1);
  const fn = APP.slice(start, end < 0 ? APP.length : end);
  assert.match(fn, /queueWindowBounds\(live, maxNumber\)/);
  assert.match(fn, /mc-live-queue-circle/);
  assert.match(fn, /style="background-color:#ff0000;border-color:#ff0000;color:#fff"/);
  assert.doesNotMatch(fn, /bg-rose-500/);
  assert.doesNotMatch(fn, /mc-patient-queue-circle/);
});

test("appointment records are rendered first, directly under the heading", () => {
  const appointments = section("appointments");
  const heading = appointments.indexOf("Your visits, past and upcoming");
  const records = appointments.indexOf("data-appointments-list");
  const notice = appointments.indexOf('data-dismissible-notice="appointments-clear-history"');
  const help = appointments.indexOf("You can cancel an unpaid appointment until three hours");
  assert.ok(heading >= 0 && records > heading, "records must follow the heading");
  assert.ok(notice > records, "clear-history notice must sit below the records");
  assert.ok(help > records, "help text must sit below the records");
  assert.doesNotMatch(appointments, /<table class="rt">/);
  assert.match(appointments, /data-appointments-list class="grid gap-3"/);
});

test("appointments render expanded full-detail cards", () => {
  const start = APP.indexOf("function renderAppointments(list) {");
  const end = APP.indexOf("function actionButton(label, tone, name, id) {", start);
  const fn = APP.slice(start, end);
  assert.match(fn, /document\.querySelector\("\[data-appointments-list\]"\)/);
  assert.match(fn, /el\(\s*"article",/);
  assert.match(fn, /const pageSize = 20;/);
  for (const label of [
    "Booking ref ",
    "Queue number",
    "Session date",
    "Start time",
    "Allocated slot",
    "Booked at",
    "Visit type",
    "Payment",
    "Visit timeline",
    "Reason for visit",
  ]) {
    assert.ok(fn.includes(`"${label}"`) || fn.includes(`"${label.trim()}"`), `missing detail: ${label}`);
  }
  assert.match(fn, /appointment\.cancellationReason/);
  assert.match(fn, /appointment\.status === "NO_SHOW"/);
  assert.match(fn, /renderAppointmentsPagination\(allItems\.length\)/);
});

test("appointment records keep the personal ball after the polling strip moves", () => {
  const start = APP.indexOf("function renderAppointments(list) {");
  const end = APP.indexOf("function actionButton(label, tone, name, id) {", start);
  const fn = APP.slice(start, end);
  assert.doesNotMatch(fn, /appointmentQueueStrip/);
  assert.doesNotMatch(fn, /renderQueueStripInto\(/);
  assert.doesNotMatch(HTML, /data-appointment-queue-strip/);
  assert.match(fn, /numberBall\.dataset\.appointmentNumberBall = "";/);
  assert.match(fn, /renderPatientNumberBallInto\(/);
});

test("poll and WS updates refresh the consultation queue strip", () => {
  assert.match(
    APP,
    /state\.sessionQueues\[current\.sessionId\] = \{\s*nowServing: summary\.nowServing,/
  );
  assert.match(APP, /cached\.nowServing = liveNumber;/);
  assert.equal((APP.match(/renderConsultQueueStrip\(null, liveNumber\);/g) || []).length, 2);
});

test("informational notices are dismissible for the tab session only", () => {
  const tagged = HTML.match(/data-dismissible-notice="[^"]+"/g) || [];
  assert.deepEqual(
    tagged.sort(),
    [
      'data-dismissible-notice="admin-staff-accounts"',
      'data-dismissible-notice="appointments-clear-history"',
      'data-dismissible-notice="booking-queue-info"',
      'data-dismissible-notice="consult-readonly"',
      'data-dismissible-notice="doctor-clear-history"',
      'data-dismissible-notice="doctor-patient-list"',
      'data-dismissible-notice="manager-create-password"',
    ].sort()
  );
  assert.match(section("admin"), /data-dismissible-notice="admin-staff-accounts"/);

  assert.match(APP, /function hydrateDismissibleNotices\(\)/);
  assert.match(APP, /"mc_notice_dismissed_" \+ key/);
  assert.match(APP, /setAttribute\("aria-label", "Dismiss message"\)/);
  assert.match(APP, /sessionStorage\.getItem\(storageKey\)/);
  assert.match(APP, /sessionStorage\.setItem\(storageKey, "1"\)/);
  assert.match(APP, /setupPublicScrollReveals\(\);\s*hydrateDismissibleNotices\(\);/);
  assert.doesNotMatch(APP, /ensureNoticesNav/);
});
