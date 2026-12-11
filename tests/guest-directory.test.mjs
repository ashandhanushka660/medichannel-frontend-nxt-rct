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

test("guest doctor directory checks exact time availability across the roster", () => {
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("doctors", \{ signal: controller\.signal \}\)/);
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("specialisations", \{ signal: controller\.signal \}\)/);
  assert.match(DOCTOR_SEARCH, /apiRequest<unknown>\("sessions", \{ signal: controller\.signal \}\)/);
  assert.match(DOCTOR_SEARCH, /setInterval\([\s\S]*?30_000\)/);
  assert.match(DOCTOR_SEARCH, /appliedFilters\.consultationType/);
  assert.match(DOCTOR_SEARCH, /`sessions\?\$\{query\}`/);
  assert.match(DOCTOR_SEARCH, /date: searchDate/);
  assert.match(DOCTOR_SEARCH, /query\.set\("consultationType", typeFilter\)/);
  assert.match(DOCTOR_SEARCH, /availableDoctorIds/);
  assert.match(DOCTOR_SEARCH, /SLOT_TIMES\.map/);
  assert.match(DOCTOR_SEARCH, /useState\("09:00"\)/);
  assert.doesNotMatch(DOCTOR_SEARCH, /TIME_SLOT_OPTIONS|time-slot-selector-banner/);
  assert.match(DOCTOR_SEARCH, /length: 11[\s\S]*length: 3/);
  assert.doesNotMatch(DOCTOR_SEARCH, /guest-session-results/);
  assert.doesNotMatch(DOCTOR_SEARCH, /Search sessions/);
  assert.match(
    CSS,
    /\.guest-doctor-search__actions\s*\{[^}]*display: grid;[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*width: 100%;/
  );
  assert.match(
    CSS,
    /\.guest-doctor-search__submit,\s*\.guest-doctor-search__reset\s*\{[^}]*width: 100%;[^}]*min-width: 0;[^}]*box-sizing: border-box;/
  );
  assert.match(
    CSS,
    /@media \(max-width: 620px\) \{[\s\S]*?\.guest-doctor-search__actions\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/
  );
});

test("doctor profiles remain visible when no one is bookable for a selected slot", () => {
  assert.match(DOCTOR_SEARCH, /typeof item\.doctorId !== "string"/);
  assert.match(DOCTOR_SEARCH, /doctorById\.get\(session\.doctorId\)/);
  assert.match(
    DOCTOR_SEARCH,
    /if \(appliedFilters\.availability === "UNAVAILABLE"\) \{\s*return !hasBookableSession;\s*\}\s*return true;/
  );
  assert.match(DOCTOR_SEARCH, /No bookable sessions match this date, time, and consultation type/);
  assert.match(DOCTOR_SEARCH, /doctor\?\.available === true/);
  assert.match(DOCTOR_SEARCH, /if \(appliedFilters\.availability === "AVAILABLE"\)/);
  assert.match(
    DOCTOR_SEARCH,
    /<header className="guest-doctor-card__header">[\s\S]*?<h3>\{doctor\.fullName\}<\/h3>/
  );
  assert.match(DOCTOR_SEARCH, /className="guest-doctor-card__body"/);
  assert.match(DOCTOR_SEARCH, /guest-doctor-card__avatar/);
  assert.match(CSS, /\.guest-doctor-card__header\s*\{[\s\S]*?background: linear-gradient/);
  assert.match(CSS, /\.guest-doctor-card:hover/);
  assert.match(
    CSS,
    /\.guest-doctor-grid\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/
  );
  assert.match(
    CSS,
    /@media \(max-width: 620px\) \{[\s\S]*?\.guest-doctor-grid\s*\{\s*grid-template-columns: minmax\(0, 1fr\);/
  );
});

test("doctor cards show upcoming availability from real sessions and use a wider workspace", () => {
  assert.match(DOCTOR_SEARCH, /const bookableSessions = upcoming\.filter/);
  assert.match(DOCTOR_SEARCH, /Available session times/);
  assert.match(DOCTOR_SEARCH, /formatSessionDate\(session\.sessionDate\)/);
  assert.match(DOCTOR_SEARCH, /formatTime\(session\.startTime\)/);
  assert.match(DOCTOR_SEARCH, /formatTime\(session\.endTime\)/);
  assert.match(DOCTOR_SEARCH, /bookableSessions\.slice\(0, 3\)/);
  assert.match(DOCTOR_SEARCH, /isBookable\(session, doctor\)/);
  assert.match(DOCTOR_SEARCH, /<dt>Upcoming sessions<\/dt>/);
  assert.match(DOCTOR_SEARCH, /<dt>Location<\/dt>/);
  assert.match(DOCTOR_SEARCH, /<dt>Appointments left<\/dt>/);
  assert.match(DOCTOR_SEARCH, /<dt>Next matching session<\/dt>/);
  assert.match(DOCTOR_SEARCH, /session\.remainingAppointments \?\? 0/);
  assert.match(DOCTOR_SEARCH, /item\.doctorId/);
  assert.match(DOCTOR_SEARCH, /item\.consultationFee/);
  assert.match(DOCTOR_SEARCH, /item\.roomNumber/);
  const workspaceCss = readFileSync(
    new URL("../src/components/common/workspace.module.css", import.meta.url),
    "utf8"
  );
  assert.match(workspaceCss, /\.patientContent\s*\{[^}]*width: min\(1500px, 100%\)/);
});

test("doctor search queries public sessions with the backend date and type contract", () => {
  assert.match(DOCTOR_SEARCH, /sessions\?\$\{query\}/);
  assert.match(DOCTOR_SEARCH, /query\.set\("consultationType", typeFilter\)/);
  assert.match(DOCTOR_SEARCH, /overlapsSelectedSlot\(session, timeSlotFilter\)/);
  assert.doesNotMatch(DOCTOR_SEARCH, /sessions\/available-doctors\?\$\{query\}/);
  assert.match(DOCTOR_SEARCH, /sessionStart < slotStart \+ 30 && sessionEnd > slotStart/);
  assert.match(DOCTOR_SEARCH, /isValidDateKey\(searchDate\)/);
  assert.match(DOCTOR_SEARCH, /cause\.status === 401 \|\| cause\.status === 403/);
  assert.match(DOCTOR_SEARCH, /cause\.status >= 500/);
  assert.match(DOCTOR_SEARCH, /cause\.status === 400 \|\| cause\.status === 422/);
  assert.match(DOCTOR_SEARCH, /A network error prevented the availability check/);
  assert.match(DOCTOR_SEARCH, /The hospital returned an invalid availability response/);
  assert.match(DOCTOR_SEARCH, /No bookable sessions match this date, time, and consultation type/);
  assert.match(DOCTOR_SEARCH, /doctor\?\.available === true/);
});

test("preferred-slot booking is gated to login and checks the requested doctor", () => {
  assert.match(DOCTOR_SEARCH, /fetch\("\/api\/auth\/me"/);
  assert.match(DOCTOR_SEARCH, /dashboardByRole\[viewerRole\]/);
  assert.match(DOCTOR_SEARCH, /\/login\?returnTo=%2Fappointments/);
  assert.match(DOCTOR_SEARCH, /href=\{welcomeHref\}/);
  assert.match(DOCTOR_SEARCH, /isBookable\(session, doctor\)/);
  assert.match(DOCTOR_SEARCH, /availableDoctorIds\?\.includes\(doctor\.id\)/);
  assert.match(DOCTOR_SEARCH, /preferredSlotHref/);
  assert.match(DOCTOR_SEARCH, /Choose a time/);
  assert.match(DOCTOR_SEARCH, /"UNAVAILABLE"/);
  assert.match(DOCTOR_SEARCH, /"SELECT DATE AND TIME"/);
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
