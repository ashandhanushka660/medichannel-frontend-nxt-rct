import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);
const DASHBOARD = readFileSync(
  new URL("../src/components/admin/admin-dashboard.tsx", import.meta.url),
  "utf8"
);
const DASHBOARD_PAGE = readFileSync(
  new URL("../src/app/admin/dashboard/page.tsx", import.meta.url),
  "utf8"
);
const ACCOUNTS = readFileSync(
  new URL("../src/app/admin/users/page.tsx", import.meta.url),
  "utf8"
);
const ROOMS = readFileSync(
  new URL("../src/app/admin/rooms/page.tsx", import.meta.url),
  "utf8"
);
const AUDIT_LOGS = readFileSync(
  new URL("../src/app/admin/audit-logs/page.tsx", import.meta.url),
  "utf8"
);
const WORKSPACE_STYLES = readFileSync(
  new URL("../src/components/common/workspace.module.css", import.meta.url),
  "utf8"
);
const ADMIN_STYLES = readFileSync(
  new URL("../src/components/admin/admin-ui.module.css", import.meta.url),
  "utf8"
);

test("admin workspace has the legacy shell and all four admin sections", () => {
  for (const route of [
    "/admin/dashboard",
    "/admin/users",
    "/admin/rooms",
    "/admin/audit-logs",
  ]) {
    assert.ok(WORKSPACE.includes(route), `missing admin route ${route}`);
  }
  assert.match(WORKSPACE, /WorkspaceIdentityContext\.Provider/);
  assert.match(WORKSPACE_STYLES, /\.adminSidebar/);
  assert.match(WORKSPACE_STYLES, /\.adminNavigationLinkActive/);
  assert.match(ADMIN_STYLES, /background: #e8734a/);
});

test("admin dashboard renders exactly one admin shell", () => {
  const pageShells = (DASHBOARD_PAGE.match(/<Workspace\b/g) ?? []).length;
  const contentShells = (DASHBOARD.match(/<Workspace\b/g) ?? []).length;
  assert.equal(
    pageShells + contentShells,
    1,
    "the dashboard must not nest a second Workspace shell"
  );
  assert.match(DASHBOARD_PAGE, /<AdminDashboardContent \/>/);
});

test("admin dashboard shows live counts and creates all supported account roles", () => {
  assert.match(DASHBOARD, /admin\/stats/);
  assert.match(DASHBOARD, /admin\/users/);
  assert.match(DASHBOARD, /Active accounts/);
  assert.match(DASHBOARD, /Total appointments/);
  assert.match(DASHBOARD, /"DOCTOR"/);
  assert.match(DASHBOARD, /"MANAGER"/);
  assert.match(DASHBOARD, /"CUSTOMER"/);
  assert.match(DASHBOARD, /"ADMIN"/);
  assert.match(DASHBOARD, /\("doctors", \{\s*method: "POST"/);
  assert.match(DASHBOARD, /\("admin\/users", \{\s*method: "POST"/);
  assert.match(DASHBOARD, /admin\/users\/\$\{encodeURIComponent\(pendingDoctor\.userId\)\}\/activate/);
});

test("staff accounts load and use the supported administrative actions", () => {
  assert.match(ACCOUNTS, /apiRequest<unknown>\("admin\/users"/);
  assert.match(ACCOUNTS, /apiRequest<unknown>\("doctors"/);
  assert.match(ACCOUNTS, /reset-password/);
  assert.match(ACCOUNTS, /method: "DELETE"/);
  assert.match(ACCOUNTS, /action === "suspend" \? "deactivated" : "activated"/);
  assert.match(ACCOUNTS, /deleteConfirmation\.trim\(\) !== "DELETE"/);
  assert.match(ACCOUNTS, /user\.email\.toLowerCase\(\) === ownEmail\.toLowerCase\(\)/);
});

test("rooms page reads and creates rooms through the existing API", () => {
  assert.match(ROOMS, /apiRequest<unknown>\("rooms"/);
  assert.match(ROOMS, /apiRequest<\{ roomNumber\?: string \}>\("rooms"/);
  assert.match(ROOMS, /roomNumber/);
  assert.match(ROOMS, /Create new room/);
});

test("audit history keeps its API pagination and filters in the new layout", () => {
  assert.match(AUDIT_LOGS, /audit-logs\?\$\{buildQuery\(appliedFilters, page\)\}/);
  assert.match(AUDIT_LOGS, /<AdminPanel/);
  assert.match(AUDIT_LOGS, /<Pagination/);
  assert.match(AUDIT_LOGS, /Filter audit activity/);
});
