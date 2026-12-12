import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const DASHBOARD = readFileSync(
  new URL("../src/app/manager/dashboard/page.tsx", import.meta.url),
  "utf8"
);
const SESSIONS = readFileSync(
  new URL("../src/app/manager/sessions/page.tsx", import.meta.url),
  "utf8"
);
const REPORTS = readFileSync(
  new URL("../src/app/manager/reports/page.tsx", import.meta.url),
  "utf8"
);
const RECEPTION = readFileSync(
  new URL("../src/app/manager/reception/page.tsx", import.meta.url),
  "utf8"
);
const DOCTORS = readFileSync(
  new URL("../src/app/manager/doctors/page.tsx", import.meta.url),
  "utf8"
);
const DOCTOR_DASHBOARD = readFileSync(
  new URL("../src/app/doctor/dashboard/page.tsx", import.meta.url),
  "utf8"
);
const NOTICES = readFileSync(
  new URL("../src/app/manager/notices/page.tsx", import.meta.url),
  "utf8"
);
const FEEDBACK = readFileSync(
  new URL("../src/app/manager/feedback/page.tsx", import.meta.url),
  "utf8"
);
const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);

test("Next.js manager dashboard renders live report and session data", () => {
  assert.match(DASHBOARD, /^"use client";/);
  assert.match(DASHBOARD, /apiRequest<ReportOverview>\(`reports\/overview\?from=\$\{today\}&to=\$\{today\}`/);
  assert.match(DASHBOARD, /apiRequest<PagedSessions>\(\s*`sessions\/manage\?from=\$\{today\}&to=\$\{today\}&page=0&size=25`/);
  assert.match(DASHBOARD, /<StatCard\s+title="Sessions this week"/);
  assert.match(DASHBOARD, /<StatCard\s+title="Revenue"/);
  assert.match(DASHBOARD, /Today&apos;s active doctor sessions &amp; live queues/);
  assert.match(DASHBOARD, /<DataStatus[\s\S]*count=\{sessions\.length\}/);
  assert.doesNotMatch(DASHBOARD, /Connect this page to the Spring Boot API/);
  assert.doesNotMatch(DASHBOARD, /value: "—"/);
});

test("Next.js manager sessions renders scheduled and active sessions with paging", () => {
  assert.match(SESSIONS, /^"use client";/);
  assert.match(SESSIONS, /Scheduled and active sessions/);
  assert.match(SESSIONS, /apiRequest<PagedResponse<ManagerSession>>\(\s*`sessions\/manage\?from=\$\{from\}&to=\$\{to\}&page=\$\{page\}&size=\$\{PAGE_SIZE\}`/);
  assert.match(SESSIONS, /type="date"/);
  assert.match(SESSIONS, /<option key=\{weeks\} value=\{weeks\}>/);
  assert.match(SESSIONS, /26: "6 months"/);
  assert.match(SESSIONS, /<DataStatus[\s\S]*count=\{sessions\.length\}/);
  assert.match(SESSIONS, /<Pagination[\s\S]*label="sessions"/);
  assert.match(SESSIONS, /method: editingSessionId \? "PUT" : "POST"/);
  assert.match(SESSIONS, /sessions\/\$\{cancellingSession\}\/cancel/);
  assert.match(SESSIONS, /sessions\/\$\{sessionId\}\/delay/);
  assert.match(SESSIONS, /Schedule a new session/);
  assert.match(SESSIONS, /Select an active consultation room for a physical session/);
  assert.match(SESSIONS, /Confirm session cancellation/);
});

test("Next.js manager sessions renders an emphasized queue badge and numbered strip", () => {
  assert.match(SESSIONS, /function QueueStrip\(/);
  assert.match(SESSIONS, /function QueueCell\(/);
  assert.match(SESSIONS, /<QueueCell session=\{session\} \/>/);
  assert.match(SESSIONS, /const start = Math\.max\(1, live - 3\)/);
  assert.match(SESSIONS, /const end = start \+ 6/);
  assert.match(SESSIONS, /bg-sky-50 border border-sky-200 shadow-sm/);
  assert.match(SESSIONS, /h-9 w-9 text-\[10px\] font-extrabold/);
  assert.match(SESSIONS, /h-8 w-8 text-\[11px\] font-bold/);
  assert.match(SESSIONS, /backgroundColor: "#ff0000"/);
  assert.match(SESSIONS, /borderColor: "#ff0000"/);
  assert.match(SESSIONS, /color: "#fff"/);
  assert.match(SESSIONS, /Now serving #\{nowServing\}/);
  assert.match(SESSIONS, /In queue: #\{nextNumber \?\? 1\}/);
  assert.match(SESSIONS, /Starts at #\{nextNumber \?\? 1\}/);
  assert.doesNotMatch(SESSIONS, /\{formatQueue\(session\)\}/);
});

test("manager workspace renders the legacy console shell with a bottom footer", () => {
  assert.match(WORKSPACE, /import Footer from "@\/components\/common\/footer";/);
  assert.match(WORKSPACE, /className=\{styles\.managerShell\}/);
  assert.match(WORKSPACE, /aria-label="Manager primary navigation"/);
  assert.match(WORKSPACE, /className=\{styles\.managerSidebarNav\}/);
  assert.match(WORKSPACE, /<\/main>\s*<\/div>\s*<Footer \/>/);
});

test("manager dashboard mirrors the legacy hospital command centre", () => {
  assert.match(DASHBOARD, /Today at Lanka Care Hospital/);
  assert.match(
    DASHBOARD,
    /Live clinical operations and hospital channelling status/
  );
  assert.match(DASHBOARD, /Book for walk-in patient/);
  assert.match(DASHBOARD, /title="Doctors scheduled today"/);
  assert.match(DASHBOARD, /title="Completed today"/);
  assert.match(DASHBOARD, /title="Cancelled today"/);
  assert.match(DASHBOARD, /title="Appointments"/);
  assert.match(DASHBOARD, /title="Physical \/ online"/);
  assert.match(DASHBOARD, /Current Queue #/);
  assert.match(DASHBOARD, /function QueueCell\(/);
  assert.match(DASHBOARD, /Now serving #\{nowServing\}/);
  assert.match(DASHBOARD, /Starts at #\{nextNumber \?\? 1\}/);
});

test("manager reports use the date-range report API and render database results", () => {
  assert.match(REPORTS, /reports\/overview\?from=\$\{appliedRange\.from\}&to=\$\{appliedRange\.to\}/);
  assert.match(REPORTS, /Appointments per day/);
  assert.match(REPORTS, /Top doctors by appointments/);
  assert.match(REPORTS, /Doctor ratings/);
  assert.match(REPORTS, /No-show rate/);
  assert.match(REPORTS, /The start date must be on or before the end date/);
  assert.match(REPORTS, /reports\.module\.css/);
  assert.match(REPORTS, /className=\{styles\.metrics\}/);
  assert.match(REPORTS, /className=\{styles\.rangeForm\}/);
});

test("manager doctor directory has summary cards and a responsive styled roster", () => {
  assert.match(DOCTORS, /doctors\.module\.css/);
  assert.match(DOCTORS, /Total doctors/);
  assert.match(DOCTORS, /Specialisations/);
  assert.match(DOCTORS, /className=\{styles\.doctorTable\}/);
  assert.match(DOCTORS, /styles\.availability/);
});

test("manager reception supports live appointments, payments, arrival, and walk-ins", () => {
  assert.match(RECEPTION, /admin\/appointments\?date=\$\{date\}/);
  assert.match(RECEPTION, /admin\/appointments\/\$\{appointment\.appointmentId\}\/arrive/);
  assert.match(RECEPTION, /appointments\/\$\{appointment\.appointmentId\}\/payments/);
  assert.match(RECEPTION, /admin\/appointments\/walk-in/);
  assert.match(RECEPTION, /sessions\/manage\?from=\$\{date\}&to=\$\{date\}/);
});

test("manager doctor workspace edits profiles, availability, specialisations, and rooms", () => {
  assert.match(DOCTORS, /method: "PUT"/);
  assert.match(DOCTORS, /public\/doctors/);
  assert.match(DOCTORS, /fullProfile: false/);
  assert.match(DOCTORS, /doctors\/\$\{doctor\.doctorId\}\/availability/);
  assert.match(DOCTORS, /specialisations\/\$\{editingSpecialisationId\}/);
  assert.match(DOCTORS, /current list endpoint returns active specialisations only/);
  assert.match(DOCTORS, /rooms\/\$\{room\.id\}\/\$\{room\.active \? "deactivate" : "activate"\}/);
  assert.match(DOCTORS, /consultationFee: fee,/);
  assert.match(DOCTORS, /Number\.isFinite\(fee\)/);
  assert.match(DOCTORS, /biography: doctorForm\.biography\.trim\(\) \|\| null/);
  assert.match(DOCTORS, /Public biography/);
});

test("manager notices support authoring, publishing, editing, and deletion", () => {
  assert.match(NOTICES, /^"use client";/);
  assert.match(NOTICES, /notices\/manage\?page=\$\{page\}&size=\$\{PAGE_SIZE\}/);
  assert.match(NOTICES, /editingId \? `notices\/\$\{editingId\}` : "notices"/);
  assert.match(NOTICES, /method: editingId \? "PUT" : "POST"/);
  assert.match(NOTICES, /notices\/\$\{notice\.id\}\/\$\{published \? "publish" : "withdraw"\}/);
  assert.match(NOTICES, /apiRequest\(`notices\/\$\{notice\.id\}`, \{ method: "DELETE" \}\)/);
  assert.match(NOTICES, /<option value="true">Published<\/option>/);
  assert.match(NOTICES, /<option value="false">Drafts<\/option>/);
  assert.match(NOTICES, /role="manager"/);
});

test("manager feedback supports approval, hiding, and deletion", () => {
  assert.match(FEEDBACK, /^"use client";/);
  assert.match(FEEDBACK, /reviews\/manage\?page=\$\{page\}&size=\$\{PAGE_SIZE\}/);
  assert.match(FEEDBACK, /reviews\/\$\{item\.reviewId\}\/\$\{action\}/);
  assert.match(FEEDBACK, /method: "PATCH"/);
  assert.match(FEEDBACK, /apiRequest\(`reviews\/\$\{item\.reviewId\}`, \{ method: "DELETE" \}\)/);
  assert.match(FEEDBACK, /<option value="APPROVED">Approved<\/option>/);
  assert.match(FEEDBACK, /<option value="PENDING">Pending<\/option>/);
  assert.match(FEEDBACK, /<option value="HIDDEN">Hidden<\/option>/);
  assert.match(FEEDBACK, /role="manager"/);
});

test("manager navigation exposes notices and feedback moderation", () => {
  assert.match(WORKSPACE, /label: "Notices", href: "\/manager\/notices"/);
  assert.match(WORKSPACE, /label: "Feedback", href: "\/manager\/feedback"/);
});

test("doctor dashboard renders the authenticated doctor's schedule and appointments", () => {
  assert.match(DOCTOR_DASHBOARD, /doctor\/profile/);
  assert.match(
    DOCTOR_DASHBOARD,
    /doctor\/appointments\?date=\$\{encodeURIComponent\(selectedDate\)\}/
  );
  assert.match(
    DOCTOR_DASHBOARD,
    /doctor\/sessions\?date=\$\{encodeURIComponent\(selectedDate\)\}/
  );
  assert.match(DOCTOR_DASHBOARD, /Today&apos;s sessions/);
  assert.match(DOCTOR_DASHBOARD, /Patients in this session/);
  assert.match(DOCTOR_DASHBOARD, /In consultation/);
  assert.match(DOCTOR_DASHBOARD, /Manage patient list/);
  assert.match(DOCTOR_DASHBOARD, /doctor-records__header-actions/);
  assert.match(DOCTOR_DASHBOARD, /Refresh schedule/);
});

test("doctor workspace exposes the reference portal navigation", () => {
  for (const label of [
    "Sessions and appointments",
    "Today's sessions",
    "Patient list",
    "Past consultations",
    "Notes",
    "Consultation window",
  ]) {
    assert.ok(WORKSPACE.includes(label), `missing doctor navigation item: ${label}`);
  }
  assert.match(WORKSPACE, /workspace-doctor-sidebar/);
  assert.match(WORKSPACE, /Doctor primary navigation/);
});
