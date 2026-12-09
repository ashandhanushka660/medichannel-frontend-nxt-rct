import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(
  new URL("../src/components/manager/manager-reports.tsx", import.meta.url),
  "utf8"
);
const PAGE = readFileSync(
  new URL("../src/app/manager/reports/page.tsx", import.meta.url),
  "utf8"
);

test("manager reports load date-ranged aggregates from the existing report API", () => {
  assert.match(SOURCE, /apiRequest<unknown>\(`reports\/overview\?\$\{query\}`\)/);
  assert.match(SOURCE, /new URLSearchParams\(\{ from: start, to: end \}\)/);
  assert.match(SOURCE, /if \(from > to\)/);
  assert.match(SOURCE, /Appointments per day/);
  assert.match(SOURCE, /Top doctors/);
  assert.match(SOURCE, /Doctor ratings/);
  assert.match(PAGE, /<ManagerReportsContent\s*\/>/);
  assert.doesNotMatch(PAGE, /WorkspaceContent/);
});
