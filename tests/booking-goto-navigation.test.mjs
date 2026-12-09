import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const APP_SOURCE = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const HTML_SOURCE = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

function bookingGotoBlock() {
  const start = APP_SOURCE.indexOf(
    'if (event.target.closest("[data-booking-goto]")) {'
  );
  assert.ok(start >= 0, "booking goto handler is missing");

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
  throw new Error("Unterminated booking goto handler");
}

function runBookingGoto(initialActiveView) {
  const state = {
    appointmentsPage: 7,
    appointmentHistoryPage: { page: 4, size: 100 },
  };
  let prevented = 0;
  const event = {
    target: {
      closest: (selector) => selector === "[data-booking-goto]",
    },
    preventDefault: () => {
      prevented += 1;
    },
  };

  const body = `
    let activeView = initialActiveView;
    const calls = [];
    function nav(id) {
      calls.push(["nav", id]);
    }
    function go(options) {
      calls.push(["go", options]);
      activeView = "appointments";
    }
    (function handleBookingGoto() {
      ${bookingGotoBlock()}
    })();
    return { activeView, calls };
  `;
  const result = new Function(
    "event",
    "state",
    "defaultAppointmentsPage",
    "initialActiveView",
    body
  )(
    event,
    state,
    () => ({ page: 0, size: 20, totalElements: 0, totalPages: 1 }),
    initialActiveView
  );

  return { prevented, state, ...result };
}

test("booking success link has a native appointments target and navigation hook", () => {
  assert.match(HTML_SOURCE, /href="#appointments"\s+data-booking-goto/);
  assert.match(HTML_SOURCE, /View my appointments/);
  assert.doesNotMatch(HTML_SOURCE, /<button[^>]*data-booking-goto/);
  assert.match(bookingGotoBlock(), /event\.preventDefault\(\)/);
  assert.match(bookingGotoBlock(), /state\.appointmentsPage = 0/);
  assert.match(bookingGotoBlock(), /defaultAppointmentsPage\(\)/);
  assert.match(bookingGotoBlock(), /nav\("appointments"\)/);
  assert.match(bookingGotoBlock(), /go\(\{ force: true \}\)/);
});

test("booking success button navigates to a fresh first appointments page", () => {
  const result = runBookingGoto("index");

  assert.equal(result.prevented, 1);
  assert.deepEqual(result.calls, [
    ["nav", "appointments"],
    ["go", { force: true }],
  ]);
  assert.equal(result.activeView, "appointments");
  assert.equal(result.state.appointmentsPage, 0);
  assert.equal(result.state.appointmentHistoryPage.page, 0);
});

test("booking success button does not force a second load when already there", () => {
  const result = runBookingGoto("appointments");

  assert.deepEqual(result.calls, [["nav", "appointments"]]);
  assert.equal(result.activeView, "appointments");
  assert.equal(result.state.appointmentsPage, 0);
});
