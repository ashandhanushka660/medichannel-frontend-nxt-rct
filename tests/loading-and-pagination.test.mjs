import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

const APP = read("public/mediclinic-app.js");
const HTML = read("public/mediclinic-system.html");
const NOTICES = read("src/app/notices/page.tsx");
const AUDIT = read("src/app/admin/audit-logs/page.tsx");
const APPOINTMENTS = read("src/app/appointments/page.tsx");
const DOCTORS = read("src/components/doctors/doctor-search.tsx");
const SPINNER = read("src/components/common/loading-indicator.tsx");
const CSS = read("src/app/globals.css");

test("static app shows a turning circular wheel with loading text", () => {
  assert.match(APP, /function spinnerNode\(small\)/);
  assert.match(APP, /function loadingNode\(message, small\)/);
  assert.match(APP, /setLoadingStatus\(status, "Loading available sessions…"\)/);
  assert.match(HTML, /\.mc-spinner\{[^}]*border-radius:50%;animation:app-spin/);
});

test("static lists and paged requests use expected page sizes", () => {
  assert.match(APP, /const pageSize = 25;/);
  assert.match(APP, /const pageSize = 20;\n\s+const pages = Math\.max\(1, Math\.ceil\(items\.length \/ pageSize\)\);\n\s+const page = Math\.min\(Math\.max\(state\.directory\.page \|\| 0, 0\), pages - 1\);/);
  assert.match(APP, /MC\.pagedNotices\(\{\n\s+page: state\.publicNoticesPage,\n\s+size: 5,\n\s+\}\)/);
});

test("static post-load status reports Loaded or No data only when empty", () => {
  assert.match(APP, /function setLoadedStatus\(node, count, noun, emptyMessage, prefix\)/);
  assert.match(APP, /"No data — "/);
  assert.match(APP, /"Loaded " \+ total \+ " " \+ noun/);
});

test("Next.js lists request 25 records per page", () => {
  assert.match(NOTICES, /const PAGE_SIZE = 25;/);
  assert.match(AUDIT, /const PAGE_SIZE = 25;/);
  assert.match(APPOINTMENTS, /const APPOINTMENT_PAGE_SIZE = 25;/);
  assert.match(DOCTORS, /usePagination\(filteredDoctors, 12\)/);
});

test("Next.js loading and empty states use the shared spinner and status", () => {
  assert.match(SPINNER, /className=\{small \? "mc-spinner mc-spinner-sm" : "mc-spinner"\}/);
  assert.match(CSS, /@keyframes mc-spin/);
  assert.match(NOTICES, /<LoadingIndicator label="Loading notices\.\.\." \/>/);
  assert.match(NOTICES, /<DataStatus[\s\S]*count=\{notices\.length\}/);
  assert.match(DOCTORS, /"Loading doctors…"/);
  assert.match(DOCTORS, /Unable to load hospital doctors and sessions\./);
  assert.match(AUDIT, /<DataStatus[\s\S]*count=\{logs\.length\}/);
});

test("in-progress static status renders the circular wheel inside the component", () => {
  assert.match(APP, /const LOADING_TEXT = \/\^\(\?:loading\|creating\|saving\|publishing/);
  assert.match(APP, /if \(!isError && LOADING_TEXT\.test\(next\)\) \{/);
  assert.match(APP, /node\.replaceChildren\(loadingNode\(next\)\)/);
  assert.doesNotMatch(APP, /textContent = "Loading[^"]*…"/);
});

test("floating global and route loading wheels are removed", () => {
  assert.doesNotMatch(HTML, /\.mc-global-loading,\.mc-route-loading\{position:fixed/);
  assert.doesNotMatch(APP, /function installGlobalLoadingIndicator\(\)/);
  assert.doesNotMatch(APP, /function setRouteLoading\(title\)/);
  assert.doesNotMatch(APP, /window\.fetch = function \(\.\.\.args\)/);
});

test("initial static placeholders already contain a wheel", () => {
  for (const label of [
    "Loading hospital doctors…",
    "Loading sessions…",
    "Loading available sessions…",
    "Loading today’s appointments…",
    "Loading audit log…",
  ]) {
    const index = HTML.indexOf(label);
    assert.notEqual(index, -1, `missing placeholder: ${label}`);
    const before = HTML.slice(Math.max(0, index - 200), index);
    assert.match(before, /mc-spinner/, `placeholder without wheel: ${label}`);
  }
});

test("Next.js root route fallback remains in-page and no global request wheel", () => {
  const ROUTE = read("src/app/loading.tsx");
  const LAYOUT = read("src/app/layout.tsx");
  const API = read("src/lib/api.ts");

  assert.match(ROUTE, /export default function Loading\(\)/);
  assert.match(ROUTE, /<LoadingIndicator label="Loading page…" \/>/);
  assert.doesNotMatch(LAYOUT, /<GlobalLoading \/>/);
  assert.doesNotMatch(API, /mc:request-start/);
  assert.doesNotMatch(API, /mc:request-end/);
});

test("staff directory shows spinner, retries failures, and only shows empty on success", () => {
  assert.match(APP, /renderTableLoadingRow\(adminTbody, 5, "Loading staff accounts…"\)/);
  assert.match(APP, /renderTableLoadingRow\(managerTbody, 4, "Loading staff accounts…"\)/);
  assert.match(APP, /Could not load staff accounts/);
  assert.match(APP, /renderTableErrorRow\(adminTbody, 5, message, "Retry"/);
  assert.match(APP, /No staff accounts found\./);
  assert.match(APP, /for \(let attempt = 0; attempt < 3; attempt \+= 1\)/);
});

test("manager sessions and dashboard sessions use paginated manager endpoint", () => {
  assert.match(APP, /MC\.manageSessions\(/);
  assert.match(APP, /loadManagerDashboardSessions/);
  assert.match(APP, /renderManagerSessionsPagination/);
  assert.match(APP, /"Loading today’s sessions…"/);
  assert.match(APP, /No sessions scheduled for today\./);
});

test("staff and rooms have client-side pagination", () => {
  assert.match(APP, /function renderStaffDirectory\(\)/);
  assert.match(APP, /data-staff-pagination/);
  assert.match(APP, /function renderAdminRooms\(\)/);
  assert.match(APP, /data-rooms-pagination/);
});

test("doctor history defaults to 25 records per page", () => {
  assert.match(APP, /state\.doctor\.historyPage && state\.doctor\.historyPage\.size\) \|\| 25/);
});

test("patient appointments use 20 records per page", () => {
  assert.match(APP, /const hasRequestedPage =\s*options && Number\.isInteger\(options\.page\) && options\.page >= 0/);
  assert.match(APP, /state\.appointmentsPage = Math\.min\(\s*Math\.max\(requestedPage, 0\),\s*totalPages - 1\s*\)/);
  assert.match(APP, /Math\.max\(1, Math\.ceil\(.*\/ 20\)\)/);
  assert.match(APP, /"Page " \+ \(page \+ 1\) \+ " of " \+ totalPages/);
});

test("doctor history error shows only retry and hides empty state and pagination", () => {
  assert.match(APP, /data-doctor-history-retry/);
  assert.match(APP, /if \(empty\) empty\.hidden = true;\s*const pagination = document\.querySelector\("\[data-doctor-history-pagination\]"\);\s*if \(pagination\) pagination\.hidden = true;/);
});

test("consultation picker failure shows inline retry and hides layout", () => {
  assert.match(APP, /data-consult-retry/);
  assert.match(APP, /Consultation service is not available right now\./);
  assert.match(APP, /Could not load consultations\./);
  assert.match(APP, /if \(layout\) layout\.hidden = true;\s*if \(empty\) \{\s*empty\.hidden = false;\s*empty\.replaceChildren\(\);/);
});

test("login and registration never show backend-starting button text", () => {
  assert.doesNotMatch(APP, /Starting backend/);
  assert.doesNotMatch(APP, /Backend is starting/);
});
