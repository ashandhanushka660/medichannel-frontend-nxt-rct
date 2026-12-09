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
