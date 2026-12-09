import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(
  new URL("../src/components/admin/admin-audit-logs.tsx", import.meta.url),
  "utf8"
);
const PAGE = readFileSync(
  new URL("../src/app/admin/audit-logs/page.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("admin audit history uses the paginated, read-only backend endpoint", () => {
  assert.match(SOURCE, /apiRequest<unknown>\(`audit-logs\?\$\{query\}`\)/);
  assert.match(SOURCE, /page: String\(pageNumber\)/);
  assert.match(SOURCE, /query\.set\("userRole", activeFilters\.userRole\)/);
  assert.match(SOURCE, /query\.set\("from", toInstant/);
  assert.match(SOURCE, /query\.set\("to", toInstant/);
  assert.match(SOURCE, /consultation messages, and medical notes/);
  assert.match(SOURCE, /result\.totalPages/);
  assert.match(PAGE, /<AdminAuditLogs\s*\/>/);
  assert.doesNotMatch(PAGE, /Audit events will be loaded/);
});

test("audit-log columns wrap identifiers and details without collapsing", () => {
  assert.match(SOURCE, /className="workspace-table audit-log-table"/);
  assert.match(CSS, /\.audit-log-table\s*\{[^}]*table-layout:\s*fixed/);
  assert.match(CSS, /\.audit-log-table\s*\{[^}]*min-width:/);
  assert.match(CSS, /\.audit-log-table td\s*\{[^}]*overflow-wrap:\s*anywhere/);
});
