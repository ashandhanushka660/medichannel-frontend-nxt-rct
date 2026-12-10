import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_SOURCE = fs.readFileSync(path.join(ROOT, "src/app/appointments/page.tsx"), "utf8");
const E2E_SOURCE = fs.readFileSync(path.join(ROOT, "scripts/test_workflow_e2e.js"), "utf8");

test("Next.js appointments page uses activeAppointments and backend historyTotalElements for counts", () => {
  assert.match(PAGE_SOURCE, /appointments\/me\/active/);
  assert.match(PAGE_SOURCE, /appointments\/me\/history\?page=/);
  assert.match(
    PAGE_SOURCE,
    /const totalAppointmentCount\s*=\s*activeAppointments\.length \+\s*historyTotalElements/
  );
  assert.match(PAGE_SOURCE, /loading \? "—" : totalAppointmentCount/);
  assert.match(PAGE_SOURCE, /loading \? "—" : activeVisitCount/);
  assert.match(PAGE_SOURCE, /loading \? "—" : completedVisitCount/);
  assert.match(PAGE_SOURCE, /loading \? "—" : activePendingPaymentCount/);
});

test("scripts/test_workflow_e2e.js compatibility with /appointments/me is preserved", () => {
  assert.match(E2E_SOURCE, /api\('\/appointments\/me'/);
  assert.match(E2E_SOURCE, /myAppts\.find/);
});
