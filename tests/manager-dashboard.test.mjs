import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(
  new URL("../src/components/manager/manager-dashboard.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("the manager dashboard refresh control applies the fetched data to the UI", () => {
  assert.match(SOURCE, /const refreshDashboard = useCallback\(async \(\) =>/);
  assert.match(SOURCE, /setMetrics\(result\.metrics\)/);
  assert.match(SOURCE, /setSessions\(result\.sessions\)/);
  assert.match(SOURCE, /setError\(result\.error\)/);
  assert.match(SOURCE, /onClick=\{\(\) => void refreshDashboard\(\)\}/);
});

test("the dashboard loads all of today's manager-visible sessions and live queues", () => {
  assert.match(SOURCE, /sessions\/manage\?\$\{query\}/);
  assert.match(SOURCE, /from: today/);
  assert.match(SOURCE, /to: today/);
  assert.match(SOURCE, /for \(let page = 1; page < firstPage\.totalPages; page \+= 1\)/);
  assert.match(
    SOURCE,
    /\["OPEN", "SCHEDULED", "IN_PROGRESS"\]\.includes\(session\.status\)/
  );
  assert.match(SOURCE, /sessions\/\$\{encodeURIComponent\(session\.sessionId\)\}\/queue/);
});

test("the revenue metric has enough width and wraps inside its card", () => {
  assert.match(SOURCE, /manager-dashboard__revenue/);
  assert.match(CSS, /\.manager-dashboard__revenue\s*\{[^}]*grid-column:\s*span 2/);
  assert.match(CSS, /\.manager-dashboard__revenue strong\s*\{[^}]*overflow-wrap:\s*anywhere/);
});
