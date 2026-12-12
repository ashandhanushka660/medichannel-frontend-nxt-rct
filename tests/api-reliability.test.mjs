import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

const API_CLIENT = read("src/lib/api.ts");
const APPOINTMENTS = read("src/app/appointments/page.tsx");
const DOCTOR_SEARCH = read("src/components/doctors/doctor-directory.tsx");
const WORKSPACE = read("src/components/common/workspace.tsx");
const BACKEND_URL = read("src/lib/backend-url.ts");

test("the React API client applies a default timeout but honours caller signals", () => {
  assert.match(API_CLIENT, /options\.signal \?\?/);
  assert.match(API_CLIENT, /AbortSignal\.timeout\(25_000\)/);
});

test("private pages abort or guard requests when they unmount", () => {
  assert.match(APPOINTMENTS, /fetchAppData\(controller\.signal\)/);
  assert.match(APPOINTMENTS, /controller\.abort\(\)/);
  assert.match(DOCTOR_SEARCH, /signal: controller\.signal/);
  assert.match(DOCTOR_SEARCH, /requestRef\.current\?\.abort\(\)/);
  assert.match(DOCTOR_SEARCH, /requestRef\.current\?\.abort\(\);\s*window\.clearTimeout/);
  assert.match(
    WORKSPACE,
    /if \(active\)\s*\{\s*router\.replace\(`\/login\?returnTo=/
  );
});

test("retired backend deployments cannot override the current API origin", () => {
  assert.match(
    BACKEND_URL,
    /medichannel-backend-api-a6f6f73c85e5\.herokuapp\.com/
  );
  assert.match(BACKEND_URL, /evening-plains-20028-0ce7ee55df0f/);
});
