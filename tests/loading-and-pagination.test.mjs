import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

const NOTICES = read("src/app/notices/page.tsx");
const AUDIT = read("src/app/admin/audit-logs/page.tsx");
const APPOINTMENTS = read("src/app/appointments/page.tsx");
const DOCTORS = read("src/components/doctors/doctor-directory.tsx");
const SPINNER = read("src/components/common/loading-indicator.tsx");
const CSS = read("src/app/globals.css");

test("Next.js list pages keep their configured page sizes", () => {
  assert.match(NOTICES, /const PAGE_SIZE = 25;/);
  assert.match(AUDIT, /const PAGE_SIZE = 25;/);
  assert.match(APPOINTMENTS, /const APPOINTMENT_PAGE_SIZE = 10;/);
  assert.match(DOCTORS, /const PAGE_SIZE = 20;/);
});

test("Next.js loading and empty states use the shared spinner and status", () => {
  assert.match(SPINNER, /className=\{small \? "mc-spinner mc-spinner-sm" : "mc-spinner"\}/);
  assert.match(CSS, /@keyframes mc-spin/);
  assert.match(NOTICES, /<LoadingIndicator label="Loading notices\.\.\." \/>/);
  assert.match(NOTICES, /<DataStatus[\s\S]*count=\{notices\.length\}/);
  assert.match(DOCTORS, /"Loading hospital doctors…"/);
  assert.match(DOCTORS, /Unable to load the hospital doctor directory right now\./);
  assert.match(AUDIT, /<DataStatus[\s\S]*count=\{logs\.length\}/);
});

test("public notices use the responsive announcement card layout", () => {
  assert.match(NOTICES, /notices\.module\.css/);
  assert.match(NOTICES, /className=\{styles\.heading\}/);
  assert.match(NOTICES, /className=\{styles\.notice\}/);
  assert.match(NOTICES, /className=\{styles\.noticeMeta\}/);
  assert.match(NOTICES, /Hospital announcement/);
  assert.match(NOTICES, /Published by/);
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
