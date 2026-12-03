import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const APP = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);

function extractFunction(name) {
  const start = APP.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  let depth = 0;
  let started = false;
  for (let i = start; i < APP.length; i += 1) {
    if (APP[i] === "{") {
      depth += 1;
      started = true;
    } else if (APP[i] === "}") {
      depth -= 1;
      if (started && depth === 0) return APP.slice(start, i + 1);
    }
  }
  throw new Error(`Unterminated ${name}`);
}

test("Manager create session form displays backend doctor/room conflict messages, keeps form and inputs open, and refreshes on success", async () => {
  const src = extractFunction("handleManagerCreateSession");
  const fields = {
    "sess-doc": { value: "doc-1", selectedOptions: [{ textContent: "Dr. Silva" }] },
    "sess-type": { value: "ONLINE" },
    "sess-room": { value: "room-1" },
    "sess-date": { value: "2099-06-01" },
    "sess-start": { value: "07:00" },
    "sess-max": { value: "10" },
    "sess-mins": { value: "5" },
    "sess-fee": { value: "2500" },
  };
  const statusEl = { textContent: "", isError: false };
  const submitBtn = { disabled: false };
  const form = {
    querySelector(sel) {
      if (sel === "[data-create-session-status]") return statusEl;
      if (sel === "button[type=submit]") return submitBtn;
      return null;
    },
    resetCalled: false,
    reset() { this.resetCalled = true; },
  };

  let nextError = null;
  let refreshCalls = 0;

  const fn = new Function(
    "$",
    "CLINIC_WINDOWS",
    "MAX_PATIENTS_PER_SESSION",
    "SLOT_MINUTES",
    "CLINIC_WINDOW_LABEL",
    "MC",
    "setStatus",
    "showNotificationToast",
    "invalidateManagerDashboard",
    "loadOnce",
    "loadManagerSessions",
    "state",
    "loadSessions",
    "loadAuditLogs",
    `${src}\nreturn handleManagerCreateSession;`
  )(
    (id) => fields[id] || null,
    [{ start: "07:00", end: "11:00" }, { start: "13:00", end: "15:00" }],
    30,
    5,
    "07:00–11:00 or 13:00–15:00",
    {
      createSession: async () => {
        if (nextError) throw nextError;
        return { sessionId: "s-1" };
      },
    },
    (el, msg, err) => {
      el.textContent = msg;
      el.isError = !!err;
    },
    () => {},
    () => {},
    (fnRef) => { if (fnRef === "loadManagerSessions") refreshCalls += 1; },
    "loadManagerSessions",
    { sessionsLoaded: true },
    () => {},
    "loadAuditLogs"
  );

  // 1. Doctor conflict message displayed; form and values preserved
  nextError = new Error("The doctor already has another session during this time.");
  await fn(form);
  assert.equal(statusEl.textContent, "The doctor already has another session during this time.");
  assert.equal(statusEl.isError, true);
  assert.equal(submitBtn.disabled, false);
  assert.equal(form.resetCalled, false);
  assert.equal(fields["sess-doc"].value, "doc-1");
  assert.equal(fields["sess-date"].value, "2099-06-01");
  assert.equal(refreshCalls, 0);

  // 2. Room conflict message displayed; form and values preserved
  nextError = new Error("The selected room is already assigned to another session during this time.");
  await fn(form);
  assert.equal(statusEl.textContent, "The selected room is already assigned to another session during this time.");
  assert.equal(statusEl.isError, true);
  assert.equal(submitBtn.disabled, false);

  // 3. Successful creation refreshes session list
  nextError = null;
  await fn(form);
  assert.equal(statusEl.isError, false);
  assert.match(statusEl.textContent, /Session successfully scheduled/);
  assert.equal(refreshCalls, 1);
});

test("Manager session management preserves pagination flow", () => {
  assert.match(APP, /loadManagerSessions/);
  assert.match(APP, /data-manager-sessions-tbody/);
});
