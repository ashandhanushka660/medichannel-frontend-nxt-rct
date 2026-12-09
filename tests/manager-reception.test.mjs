import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(
  new URL("../src/components/manager/manager-reception.tsx", import.meta.url),
  "utf8"
);

test("walk-in booking loads the selected day's open physical sessions with capacity", () => {
  assert.match(SOURCE, /sessions\/manage\?\$\{query\}/);
  assert.match(SOURCE, /session\.sessionDate === date/);
  assert.match(SOURCE, /session\.consultationType === "PHYSICAL"/);
  assert.match(SOURCE, /session\.status === "OPEN"/);
  assert.match(SOURCE, /session\.remainingAppointments > 0/);
  assert.match(SOURCE, /admin\/appointments\/walk-in/);
});

test("the session picker distinguishes loading, unavailable and load-error states", () => {
  assert.match(SOURCE, /Loading available sessions…/);
  assert.match(SOURCE, /Unable to load sessions/);
  assert.match(SOURCE, /No open physical sessions available/);
  assert.match(SOURCE, /!loading && !sessionLoadFailed && walkInSessions\.length === 0/);
});

test("walk-in sessions load independently of appointments and can be delayed in a modal", () => {
  assert.match(SOURCE, /Promise\.allSettled/);
  assert.match(SOURCE, /setSessions\(result\.sessions\)/);
  assert.match(SOURCE, /sessions\/\$\{encodeURIComponent\(delayTarget\.sessionId\)\}\/delay/);
  assert.match(SOURCE, /id="manager-session-delay-title"/);
  assert.match(SOURCE, /max=\{2147483647\}/);
});

test("staff can review pending refunds and explicitly confirm manual processing", () => {
  assert.match(SOURCE, /admin\/refunds/);
  assert.match(SOURCE, /Mark processed/);
  assert.match(SOURCE, /Confirm refund processing/);
  assert.match(SOURCE, /money\s+has been returned outside this app/);
});
