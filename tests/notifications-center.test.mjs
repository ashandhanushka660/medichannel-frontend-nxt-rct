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

test("patient Alerts opens the authenticated notification inbox", () => {
  assert.match(WORKSPACE, /href="\/notifications" className=\{styles\.patientAlerts\}/);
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

test("notification actions route patients to the related consultation or appointments", () => {
  assert.match(PAGE, /notificationDestination/);
  assert.match(PAGE, /\/consultation\?appointmentId=/);
  assert.match(PAGE, /return "\/appointments"/);
  assert.match(PAGE, /Open consultation/);
  assert.match(PAGE, /View appointment/);
});
