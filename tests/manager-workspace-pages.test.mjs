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
  assert.match(SESSIONS, /<DataStatus[\s\S]*count=\{sessions\.length\}/);
  assert.match(SESSIONS, /<Pagination[\s\S]*label="sessions"/);
  assert.doesNotMatch(SESSIONS, /Create, edit, delay and cancel physical or online sessions\./);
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

test("authenticated workspace keeps its footer at the bottom", () => {
  assert.match(WORKSPACE, /import Footer from "@\/components\/common\/footer";/);
  assert.match(WORKSPACE, /<div className="flex min-h-screen flex-col bg-slate-50">/);
  assert.match(WORKSPACE, /className="mx-auto grid min-w-0 max-w-7xl flex-1 /);
  assert.match(WORKSPACE, /<\/main>\s*<\/div>\s*<Footer \/>/);
});
