import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PAGE = readFileSync(
  new URL("../src/app/notifications/page.tsx", import.meta.url),
  "utf8"
);
const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);
const BELL = readFileSync(
  new URL("../src/components/common/notification-bell.tsx", import.meta.url),
  "utf8"
);
const HELPERS = readFileSync(
  new URL("../src/lib/notifications.ts", import.meta.url),
  "utf8"
);
const NEXT_CONFIG = readFileSync(
  new URL("../next.config.ts", import.meta.url),
  "utf8"
);

test("patient Alerts opens a latest-notification preview with a See all link", () => {
  assert.match(WORKSPACE, /<NotificationBell \/>/);
  assert.match(BELL, /🔔/);
  assert.match(BELL, /PREVIEW_SIZE = 5/);
  assert.match(BELL, /sortNotificationsByNewest\(response\)\.slice\(0, PREVIEW_SIZE\)/);
  assert.match(BELL, /href="\/notifications"/);
  assert.match(BELL, /See all/);
  assert.match(PAGE, /role="patient"/);
  assert.match(PAGE, /title="Notifications"/);
});

test("the inbox loads private notifications, marks them read, and handles live updates", () => {
  assert.match(PAGE, /apiRequest<WorkflowNotification\[\]>\("notifications"\)/);
  assert.match(PAGE, /notifications\/read-all/);
  assert.match(PAGE, /notifications\/\$\{encodeURIComponent\(/);
  assert.match(PAGE, /\/user\/queue\/notifications/);
  assert.match(PAGE, /30_000/);
  assert.match(PAGE, /isWorkflowNotification/);
});

test("the full notification inbox sorts and paginates all notifications", () => {
  assert.match(HELPERS, /sortNotificationsByNewest/);
  assert.match(PAGE, /PAGE_SIZE = 10/);
  assert.match(PAGE, /usePagination\(notifications, PAGE_SIZE\)/);
  assert.match(PAGE, /pageItems\.map/);
  assert.match(PAGE, /<Pagination/);
  assert.match(PAGE, /label="notifications"/);
});

test("the private notification inbox is excluded from search indexing", () => {
  assert.match(NEXT_CONFIG, /"\/notifications"/);
  assert.match(NEXT_CONFIG, /X-Robots-Tag/);
});

test("notification actions route patients to the related consultation or appointments", () => {
  assert.match(HELPERS, /notificationDestination/);
  assert.match(HELPERS, /\/consultation\?appointmentId=/);
  assert.match(HELPERS, /return "\/appointments"/);
  assert.match(PAGE, /Open consultation/);
  assert.match(PAGE, /View appointment/);
});
