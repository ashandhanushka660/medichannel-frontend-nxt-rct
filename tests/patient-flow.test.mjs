import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PROFILE_PAGE = readFileSync(
  new URL("../src/app/profile/page.tsx", import.meta.url),
  "utf8"
);
const APPOINTMENTS_PAGE = readFileSync(
  new URL("../src/app/appointments/page.tsx", import.meta.url),
  "utf8"
);
const CONSULTATION_PAGE = readFileSync(
  new URL("../src/app/consultation/page.tsx", import.meta.url),
  "utf8"
);

test("direct Next.js patient pages no longer contradict the implemented API", () => {
  assert.match(PROFILE_PAGE, /method: hasProfile \? "PUT" : "POST"/);
  assert.match(PROFILE_PAGE, /address: form\.address\.trim\(\) \|\| null/);
  assert.match(APPOINTMENTS_PAGE, /Pay now/);
  assert.match(APPOINTMENTS_PAGE, /appointment\.paymentStatus === "PENDING"/);
  assert.doesNotMatch(APPOINTMENTS_PAGE, /not currently exposed by a patient queue API/);
  assert.doesNotMatch(CONSULTATION_PAGE, /will be enabled after the Spring Boot WebSocket service/);
});
