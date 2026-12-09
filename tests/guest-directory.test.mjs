import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const DOCTOR_SEARCH = readFileSync(
  new URL("../src/components/doctors/doctor-search.tsx", import.meta.url),
  "utf8"
);
const FOOTER = readFileSync(
  new URL("../src/components/common/footer.tsx", import.meta.url),
  "utf8"
);
const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("guest doctor directory searches live specialisations and refreshes session availability", () => {
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("doctors"\)/);
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("specialisations"\)/);
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("sessions"\)/);
  assert.match(DOCTOR_SEARCH, /setInterval\([\s\S]*?30_000\)/);
  assert.match(DOCTOR_SEARCH, /appliedFilters\.consultationType/);
  assert.match(DOCTOR_SEARCH, /showingNextAvailable/);
  assert.match(DOCTOR_SEARCH, /outside the current number-issuing[\s\S]*windows/);
  assert.match(DOCTOR_SEARCH, /Show all time slots/);
});

test("guest booking is gated to login and unavailable sessions cannot be booked", () => {
  assert.match(DOCTOR_SEARCH, /fetch\("\/api\/auth\/me"/);
  assert.match(DOCTOR_SEARCH, /dashboardByRole\[viewerRole\]/);
  assert.match(DOCTOR_SEARCH, /\/login\?returnTo=%2Fappointments/);
  assert.match(DOCTOR_SEARCH, /href=\{welcomeHref\}/);
  assert.match(DOCTOR_SEARCH, /isBookable\(session, doctor\)/);
  assert.match(DOCTOR_SEARCH, /type="button"\s+disabled/);
  assert.match(DOCTOR_SEARCH, /"Patient login required" : "Unavailable"/);
  assert.match(CSS, /\.guest-welcome__action \{[\s\S]*?border: 1px solid #fff/);
});

test("the branded footer is shared by public and signed-in workspaces", () => {
  assert.match(FOOTER, /site-footer__mark/);
  assert.match(FOOTER, /Emergency\? Call 1990/);
  assert.match(FOOTER, /My profile/);
  assert.match(WORKSPACE, /import Footer from "@\/components\/common\/footer"/);
  assert.match(WORKSPACE, /<Footer \/>/);
  assert.match(CSS, /linear-gradient\(90deg, var\(--success\), var\(--brand\), var\(--peach\)\)/);
  assert.match(CSS, /\.site-footer \{[\s\S]*?background: var\(--ink\)/);
});
