import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const DIRECTORY = readFileSync(
  new URL("../src/components/doctors/doctor-directory.tsx", import.meta.url),
  "utf8"
);
const PAGE = readFileSync(
  new URL("../src/app/doctors/page.tsx", import.meta.url),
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

test("the public doctor directory reads the published roster and specialisations", () => {
  assert.match(PAGE, /import DoctorDirectory from "@\/components\/doctors\/doctor-directory"/);
  assert.match(PAGE, /<DoctorDirectory \/>/);
  assert.match(DIRECTORY, /apiRequest<unknown>\("public\/doctors", \{ signal: controller\.signal \}\)/);
  assert.match(DIRECTORY, /apiRequest<unknown>\("specialisations", \{/);
  assert.doesNotMatch(DIRECTORY, /apiRequest<unknown>\("sessions"/);
  assert.doesNotMatch(DIRECTORY, /sessions\/available-doctors/);
  assert.doesNotMatch(DIRECTORY, /\/api\/auth\/login/);
});

test("the directory refreshes live queue data every 15 seconds while visible", () => {
  assert.match(DIRECTORY, /window\.setInterval\([\s\S]*?15_000\)/);
  assert.match(DIRECTORY, /document\.visibilityState === "visible"/);
  assert.match(DIRECTORY, /requestRef\.current\?\.abort\(\)/);
  assert.match(DIRECTORY, /signal: controller\.signal/);
  assert.match(DIRECTORY, /mountedRef\.current/);
});

test("guests and signed-in patients get the legacy directory actions", () => {
  assert.match(DIRECTORY, /fetch\("\/api\/auth\/me"/);
  assert.match(DIRECTORY, /hasSessionHint\(\)/);
  assert.match(DIRECTORY, /Log in to book/);
  assert.match(DIRECTORY, /Register/);
  assert.match(DIRECTORY, /Book a session/);
  assert.match(DIRECTORY, /\/appointments\?doctorId=\$\{encodeURIComponent\(/);
  assert.match(DIRECTORY, /doctor\.doctorId/);
  assert.doesNotMatch(DIRECTORY, /doctor-search|DoctorSearch/);
});

test("doctor cards show the legacy identity, facts, and queue fields", () => {
  assert.match(DIRECTORY, /doctorName/);
  assert.match(DIRECTORY, /specialisation/);
  assert.match(DIRECTORY, /<dt>Room<\/dt>/);
  assert.match(DIRECTORY, /<dt>Consultation fee<\/dt>/);
  assert.match(DIRECTORY, /<dt>Clinic hours<\/dt>/);
  assert.match(DIRECTORY, /<dt>Attending<\/dt>/);
  assert.match(DIRECTORY, /<span>Now serving<\/span>/);
  assert.match(DIRECTORY, /<span>Next number<\/span>/);
  assert.match(DIRECTORY, /<span>Spots left<\/span>/);
  assert.match(DIRECTORY, /remainingAppointments/);
  assert.match(DIRECTORY, /Allocated per session/);
  assert.match(DIRECTORY, /07:00–11:00 or 13:00–15:00 · 5 min per patient/);
  assert.match(DIRECTORY, /Next session/);
});

test("status badges and attending labels follow the hospital queues", () => {
  assert.match(DIRECTORY, /if \(!doctor\.available\) return \["Unavailable", "red"\]/);
  assert.match(DIRECTORY, /sessionStatus === "IN_PROGRESS"\) return \["Attending now", "green"\]/);
  assert.match(DIRECTORY, /sessionStatus === "OPEN"\) return \["Accepting bookings", "blue"\]/);
  assert.match(DIRECTORY, /sessionStatus === "SCHEDULED"\) return \["Scheduled today", "blue"\]/);
  assert.match(DIRECTORY, /return \["Available", "green"\]/);
  assert.match(DIRECTORY, /"Not attending right now"/);
  assert.match(DIRECTORY, /`\$\{mode\} · in consultation`/);
  assert.match(DIRECTORY, /`\$\{mode\} · ready for patients`/);
  assert.match(DIRECTORY, /`\$\{mode\} · scheduled`/);
});

test("filters match the legacy name, specialisation, availability, and type controls", () => {
  assert.match(DIRECTORY, /Doctor name/);
  assert.match(DIRECTORY, /placeholder="e\.g\. Perera"/);
  assert.match(DIRECTORY, /All specialisations/);
  assert.match(DIRECTORY, /All doctors/);
  assert.match(DIRECTORY, /Available now/);
  assert.match(DIRECTORY, /Unavailable/);
  assert.match(DIRECTORY, /All types/);
  assert.match(DIRECTORY, /<option value="ONLINE">Online<\/option>/);
  assert.match(DIRECTORY, /<option value="PHYSICAL">Physical<\/option>/);
  assert.match(DIRECTORY, /Search doctors/);
  assert.match(DIRECTORY, /appliedFilters\.doctor/);
  assert.match(DIRECTORY, /appliedFilters\.specialisationId/);
  assert.match(DIRECTORY, /appliedFilters\.availability/);
  assert.match(DIRECTORY, /appliedFilters\.consultationType/);
  assert.doesNotMatch(DIRECTORY, /type="date"/);
  assert.doesNotMatch(DIRECTORY, /type="time"/);
  assert.doesNotMatch(DIRECTORY, /session-availability|availability search/i);
});

test("the directory paginates twenty doctors per page", () => {
  assert.match(DIRECTORY, /const PAGE_SIZE = 20;/);
  assert.match(
    DIRECTORY,
    /filteredDoctors\.slice\([\s\S]*?\(currentPage - 1\) \* PAGE_SIZE,[\s\S]*?currentPage \* PAGE_SIZE/
  );
  assert.match(DIRECTORY, /Page \{currentPage\} of \{totalPages\}/);
  assert.match(DIRECTORY, /aria-current=\{pageNumber === currentPage \? "page" : undefined\}/);
  assert.match(DIRECTORY, /Previous/);
  assert.match(DIRECTORY, /Next/);
  assert.match(DIRECTORY, /Loaded \$\{filteredDoctors\.length\}/);
  assert.match(DIRECTORY, /No data — No doctors match these filters/);
  assert.match(DIRECTORY, /No data — No doctors are published yet/);
});

test("the legacy directory styles are scoped and the browse form spans five columns", () => {
  assert.match(CSS, /\.hospital-directory__welcome\s*\{[\s\S]*?linear-gradient\(115deg/);
  assert.match(
    CSS,
    /\.hospital-directory__welcome-action\s*\{[\s\S]*?min-height: 3\.25rem/
  );
  assert.match(
    CSS,
    /@media \(min-width: 1024px\) \{[\s\S]*?\.hospital-directory__filters\s*\{[\s\S]*?grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/
  );
  assert.match(
    CSS,
    /@media \(min-width: 768px\) \{[\s\S]*?\.hospital-directory__grid\s*\{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/
  );
  assert.match(
    CSS,
    /@media \(min-width: 1280px\) \{[\s\S]*?\.hospital-directory__grid\s*\{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/
  );
  assert.match(CSS, /\.hospital-directory__badge--blue/);
  assert.match(CSS, /\.hospital-directory__badge--green/);
  assert.match(CSS, /\.hospital-directory__badge--red/);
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
