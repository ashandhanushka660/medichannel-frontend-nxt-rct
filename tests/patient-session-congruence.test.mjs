import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const APP_SOURCE = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const API_SOURCE = readFileSync(
  new URL("../public/mediclinic-api.js", import.meta.url),
  "utf8"
);
const HTML_SOURCE = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

function functionSource(name) {
  const asyncStart = APP_SOURCE.indexOf(`async function ${name}(`);
  const plainStart = APP_SOURCE.indexOf(`function ${name}(`);
  const start = asyncStart >= 0 ? asyncStart : plainStart;
  assert.ok(start >= 0, `${name} was not found`);

  let depth = 0;
  let started = false;
  for (let i = start; i < APP_SOURCE.length; i += 1) {
    const char = APP_SOURCE[i];
    if (char === "{") {
      depth += 1;
      started = true;
    } else if (char === "}") {
      depth -= 1;
      if (started && depth === 0) {
        return APP_SOURCE.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unterminated function: ${name}`);
}

function node(tag) {
  return {
    tag,
    className: "",
    textContent: "",
    hidden: false,
    dataset: {},
    style: {},
    children: [],
    classList: { add() {} },
    setAttribute() {},
    append(...items) {
      this.children.push(...items);
    },
    replaceChildren(...items) {
      this.children = items;
    },
  };
}

function text(value) {
  return [value.textContent || ""]
    .concat((value.children || []).map(text))
    .join(" ");
}

const CLINIC_WINDOWS = [
  { start: "07:00", end: "11:00", label: "Morning" },
  { start: "13:00", end: "15:00", label: "Evening" },
];
const CLINIC_WINDOW_LABEL = "07:00–11:00 or 13:00–15:00";
const SLOT_MINUTES = 5;
const MAX_PATIENTS_PER_SESSION = 30;
const MAX_PATIENTS_PER_DAY = 60;

function makeSessionHarness(session, queue) {
  const document = {
    createTextNode(value) {
      return { textContent: String(value), children: [] };
    },
    createElement(tag) {
      const item = node(tag);
      let html = "";
      Object.defineProperty(item, "innerHTML", {
        get() {
          return html;
        },
        set(value) {
          html = String(value);
          if (html) {
            const textOnly = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
            item.children = textOnly ? [{ textContent: textOnly, children: [] }] : [];
          } else {
            item.children = [];
          }
        },
        enumerable: true,
        configurable: true,
      });
      return item;
    },
  };
  const el = (tag, className, value) => {
    const item = node(tag);
    if (className) item.className = className;
    if (value !== undefined && value !== null) item.textContent = String(value);
    return item;
  };
  const badge = (label) => el("span", "", label);
  const state = { sessionQueues: { [session.sessionId]: queue } };
  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const renderSessionCard = new Function(
    "document",
    "el",
    "badge",
    "doctorName",
    "formatTime",
    "formatDate",
    "money",
    "bookingDeadline",
    "bookingClosed",
    "isClinicBreakNow",
    "animateStateChange",
    "state",
    "CLINIC_WINDOWS",
    "CLINIC_WINDOW_LABEL",
    "SLOT_MINUTES",
    "MAX_PATIENTS_PER_SESSION",
    "MAX_PATIENTS_PER_DAY",
    "escapeHtml",
    `${functionSource("queueWindowBounds")}
 ${functionSource("miniQueueStripHTML")}
 ${functionSource("sessionWindow")}
 ${functionSource("sessionWindowLabel")}
 ${functionSource("sessionCapacityLabel")}
 ${functionSource("renderSessionCard")}
return renderSessionCard;`
  )(
    document,
    el,
    badge,
    (item) => "Dr. " + item.doctorName,
    (value) => String(value || "").slice(0, 5),
    () => "Tuesday, 24 November 2026",
    (value) => "LKR " + value,
    () => null,
    () => false,
    () => false,
    () => {},
    state,
    CLINIC_WINDOWS,
    CLINIC_WINDOW_LABEL,
    SLOT_MINUTES,
    MAX_PATIENTS_PER_SESSION,
    MAX_PATIENTS_PER_DAY,
    escapeHtml
  );

  return renderSessionCard(session);
}

const session = {
  sessionId: "session-1",
  doctorId: "doctor-1",
  doctorName: "Rajini Kanth",
  doctorAvailable: true,
  specialisation: "Cardiology",
  roomNumber: "A-12",
  sessionDate: "2026-11-24",
  startTime: "07:00:00",
  endTime: "11:00:00",
  consultationType: "PHYSICAL",
  status: "OPEN",
  minutesPerPatient: 5,
  maxAppointments: 6,
  remainingAppointments: 2,
  feeLkr: 2500,
};

const queue = {
  sessionId: "session-1",
  nowServing: 3,
  nextNumber: 4,
  remainingAppointments: 2,
  maxAppointments: 6,
  status: "OPEN",
};

test("patient session dashboard is labelled Book a session", () => {
  assert.match(
    HTML_SOURCE,
    /<section data-view="index" data-title="Book a session"/
  );
  assert.match(HTML_SOURCE, />Book a session<\/a>/);
  assert.match(HTML_SOURCE, /<h1>Book a session<\/h1>/);
});

test("patient sessions are filtered to available doctors only", () => {
  const bookableSessions = new Function(
    `${functionSource("bookableSessions")}\nreturn bookableSessions;`
  )();

  const result = bookableSessions([
    { sessionId: "keep-1", doctorAvailable: true },
    { sessionId: "keep-2" },
    { sessionId: "drop", doctorAvailable: false },
  ]);

  assert.deepEqual(
    result.map((item) => item.sessionId),
    ["keep-1", "keep-2"]
  );
});

test("session cards show congruent clinic hours and the live queue", () => {
  const cardText = text(makeSessionHarness(session, queue));

  for (const expected of [
    "Dr. Rajini Kanth",
    "Morning 07:00–11:00 · 5 min per patient",
    "Up to 6 patients · 60 per day across both sessions",
    "Now serving #3",
    "Next #4",
    "Spots left (live)",
    "Available",
    "Book",
  ]) {
    assert.ok(cardText.includes(expected), `missing ${expected}`);
  }
});

test("the booking confirmation keeps showing the allocated queue number", () => {
  assert.match(APP_SOURCE, /number\.textContent = "#" \+ appointment\.appointmentNumber/);
  assert.match(
    APP_SOURCE,
    /Your queue number is allocated as soon as you confirm\./
  );
  assert.match(
    HTML_SOURCE,
    /<link rel="stylesheet" href="\/vendor\/mediclinic-tailwind\.css\?v=20261130l"/
  );
});

test("the time period choice lives in the booking panel, not the filter area", () => {
  assert.equal(HTML_SOURCE.includes('id="index-period"'), false);

  const formStart = HTML_SOURCE.indexOf('<div data-booking-form');
  const select = HTML_SOURCE.match(/<select id="index-bp"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select, "the booking period select was not found");
  assert.ok(formStart >= 0 && HTML_SOURCE.indexOf('<select id="index-bp"') > formStart);

  const options = [...select[1].matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map(
    (match) => ({ value: match[1], label: match[2] })
  );

  assert.deepEqual(
    options.map((option) => option.value),
    ["", "MORNING", "EVENING"]
  );
  assert.equal(options[0].label, "Choose a period");
  assert.equal(options[1].label, "Morning · 07:00 – 11:00");
  assert.equal(options[2].label, "Evening · 13:00 – 15:00");
  assert.match(HTML_SOURCE, /<label for="index-bp"[^>]*>Time period \*<\/label>/);
  assert.match(APP_SOURCE, /Please choose Morning or Evening for this booking\./);
});

test("session filters no longer carry a period but bookings do", () => {
  const values = {
    "index-q": "Wijesinghe",
    "index-sp": "cardiology-id",
    "index-dt": "2026-11-24",
    "index-ty": "ONLINE",
  };
  const $ = (id) => ({ value: values[id] || "" });

  const currentFilters = new Function(
    "$",
    `${functionSource("currentFilters")}\nreturn currentFilters;`
  )($);

  assert.deepEqual(currentFilters(), {
    q: "Wijesinghe",
    specialisationId: "cardiology-id",
    date: "2026-11-24",
    consultationType: "ONLINE",
  });

  const periodLabel = new Function(
    "CLINIC_WINDOWS",
    `${functionSource("periodLabel")}\nreturn periodLabel;`
  )(CLINIC_WINDOWS);
  assert.equal(periodLabel("07:00"), "Morning 07:00–11:00");
  assert.equal(periodLabel("13:00"), "Evening 13:00–15:00");
  assert.equal(periodLabel(""), "");

  assert.match(APP_SOURCE, /MC\.sessions\(requestFilters\)/);
  assert.match(API_SOURCE, /sessions\(filters\) \{\s*return request\("sessions" \+ query\(filters\)\);/);
  assert.match(APP_SOURCE, /rangeLabel \+\n\s*" · " \+ CLINIC_WINDOW_LABEL/);
  assert.match(APP_SOURCE, /const CLINIC_WINDOW_LABEL =\n\s*MORNING_START \+ "–" \+ MORNING_END/);
  assert.match(APP_SOURCE, /const period = periodInput \? periodInput\.value : ""/);
  assert.match(
    APP_SOURCE,
    /MC\.bookAppointment\(\s*session\.sessionId,\s*reason,\s*period\s*\)/
  );
  assert.match(API_SOURCE, /bookAppointment\(sessionId, reason, period\) \{/);
  assert.match(API_SOURCE, /body: \{ sessionId, reason, period \}/);
  assert.match(APP_SOURCE, /The selected period does not match this session\./);
  assert.match(APP_SOURCE, /isClinicBreakNow\(\)/);
});

function loadConfirmBooking(values, session) {
  const error = { hidden: false, textContent: "" };
  const button = { disabled: false };
  const calls = [];
  const document = {
    querySelector: (selector) => {
      if (selector === "[data-booking-error]") return error;
      if (selector === "[data-booking-confirm]") return button;
      return null;
    },
  };
  const $ = (id) => ({ value: values[id] || "" });
  const state = { selectedSession: session, appointments: [] };

  const confirmBooking = new Function(
    "document",
    "$",
    "state",
    "S",
    "MC",
    "MAX_REASON_LENGTH",
    "formatDate",
    "sessionPeriodValue",
    "isClinicBreakNow",
    "bookingClosed",
    "saveIntent",
    "nav",
    "showBookingSuccess",
    "clearIntent",
    "loadAppointments",
    "loadSessions",
    `${functionSource("confirmBooking")}\nreturn confirmBooking;`
  )(
    document,
    $,
    state,
    { role: "CUSTOMER" },
    {
      bookAppointment: async (...args) => {
        calls.push(args);
        return { appointmentId: "a1" };
      },
    },
    500,
    (value) => String(value),
    () => "MORNING",
    () => false,
    () => false,
    () => {},
    () => {},
    () => {},
    () => {},
    async () => {},
    async () => {}
  );

  return { confirmBooking, error, calls };
}

test("confirm booking has a calendar date that stays separate from the booking payload", () => {
  const formStart = HTML_SOURCE.indexOf('<div data-booking-form');
  const dateInput = HTML_SOURCE.match(/<input id="booking-date"[^>]*type="date"[^>]*>/);
  assert.ok(dateInput, "the booking date input was not found");
  assert.ok(formStart >= 0 && HTML_SOURCE.indexOf('id="booking-date"') > formStart);
  assert.ok(
    HTML_SOURCE.indexOf('id="booking-date"') < HTML_SOURCE.indexOf('id="index-bp"')
  );
  assert.match(HTML_SOURCE, /<label for="booking-date"[^>]*>Date \*<\/label>/);
  assert.match(HTML_SOURCE, /data-booking-date-confirmed/);

  assert.match(APP_SOURCE, /bookingDateInput\.value = state\.bookingDate/);
  assert.match(APP_SOURCE, /saveIntent\(session, reason, period, bookingDate\)/);
  assert.match(APP_SOURCE, /date: intent\.date/);
  assert.match(APP_SOURCE, /event\.target\.id === "booking-date"/);
  assert.match(APP_SOURCE, /searchDate\.value = date/);
  assert.match(APP_SOURCE, /state\.sessionsLoaded = false/);
  assert.match(APP_SOURCE, /void loadSessions\(\)/);
  assert.match(
    APP_SOURCE,
    /formatDate\(\s*appointment\.sessionDate \|\| \(session && session\.sessionDate\)\s*\)/
  );
  assert.match(API_SOURCE, /body: \{ sessionId, reason, period \}/);
});

test("a date that does not match the selected session blocks booking", async () => {
  const { confirmBooking, error, calls } = loadConfirmBooking(
    {
      "booking-date": "2026-11-25",
      "index-rs": "Chest pain for three days",
      "index-bp": "MORNING",
    },
    {
      sessionId: "session-1",
      sessionDate: "2026-11-26",
      startTime: "07:00",
      remainingAppointments: 2,
    }
  );

  await confirmBooking();

  assert.equal(error.hidden, false);
  assert.match(error.textContent, /selected date does not match this session/);
  assert.deepEqual(calls, []);
});

test("a matching date still books with only session, reason and period", async () => {
  const { confirmBooking, calls } = loadConfirmBooking(
    {
      "booking-date": "2026-11-26",
      "index-rs": "Chest pain for three days",
      "index-bp": "MORNING",
    },
    {
      sessionId: "session-1",
      sessionDate: "2026-11-26",
      startTime: "07:00",
      remainingAppointments: 2,
    }
  );

  await confirmBooking();

  assert.deepEqual(calls, [["session-1", "Chest pain for three days", "MORNING"]]);
});

function makeDateHarness() {
  const nodes = new Map();
  const node = (key, extras = {}) => {
    if (!nodes.has(key)) {
      nodes.set(key, {
        hidden: false,
        textContent: "",
        disabled: false,
        value: "",
        dataset: {},
        ...extras,
      });
    }
    return nodes.get(key);
  };
  const document = { querySelector: (selector) => node(selector) };
  const $ = (id) => document.querySelector(`#${id}`);
  const state = {
    selectedSession: { sessionId: "old-session" },
    booking: { appointmentId: "old-booking" },
    bookingDate: "2026-11-24",
    sessionsLoaded: true,
  };
  let loads = 0;

  const clearBookingPanel = () => {
    state.selectedSession = null;
    state.booking = null;
    state.bookingDate = "";
    document.querySelector("[data-booking-form]").hidden = true;
    document.querySelector("#booking-date").value = "";
    document.querySelector("[data-booking-confirm]").disabled = false;
  };

  const applyBookingDate = new Function(
    "document",
    "$",
    "state",
    "formatDate",
    "loadSessions",
    "clearBookingPanel",
    `${functionSource("applyBookingDate")}\nreturn applyBookingDate;`
  )(
    document,
    $,
    state,
    (value) => String(value),
    () => {
      loads += 1;
    },
    clearBookingPanel
  );

  return { applyBookingDate, node, state, loads: () => loads };
}

test("choosing a calendar date keeps the booking form open", () => {
  assert.match(
    APP_SOURCE,
    /event\.target\.id === "booking-date"[\s\S]{0,80}applyBookingDate\(event\.target\.value\)/
  );

  const harness = makeDateHarness();

  harness.applyBookingDate("2026-11-26");

  assert.equal(harness.node("[data-booking-form]").hidden, false);
  assert.equal(harness.node("#booking-date").value, "2026-11-26");
  assert.equal(harness.state.bookingDate, "2026-11-26");
  assert.equal(harness.state.selectedSession, null);
  assert.equal(harness.state.booking, null);
  assert.equal(harness.node("[data-booking-confirm]").disabled, true);
  assert.equal(harness.node("#index-dt").value, "2026-11-26");
  assert.match(harness.node("[data-booking-note]").textContent, /2026-11-26/);
  assert.equal(harness.state.sessionsLoaded, false);
  assert.equal(harness.loads(), 1);
});
