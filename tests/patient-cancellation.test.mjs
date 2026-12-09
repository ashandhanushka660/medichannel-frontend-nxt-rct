import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(
  new URL("../src/components/patient/patient-appointments.tsx", import.meta.url),
  "utf8"
);

test("patient cancellation requires a reason and submits it to the backend", () => {
  assert.match(SOURCE, /setCancellationTarget\(appointment\)/);
  assert.match(SOURCE, /aria-labelledby="appointment-cancellation-title"/);
  assert.match(SOURCE, /Reason for cancellation/);
  assert.match(SOURCE, /const reason = cancellationReason\.trim\(\)/);
  assert.match(SOURCE, /"cancel",\s*reason/);
  assert.match(
    SOURCE,
    /action === "cancel"\s*\?\s*\{\s*body: JSON\.stringify\(\{ reason \}\)/
  );
  assert.match(SOURCE, /maxLength=\{500\}/);
});

test("paid and unpaid booked appointments can be cancelled and rescheduled before cutoff", () => {
  assert.match(SOURCE, /appointment\.status === "BOOKED" &&\s+canCancel\(appointment\)/);
  assert.match(SOURCE, /refundStatus === "PENDING"/);
  assert.match(SOURCE, /appointments\/\$\{encodeURIComponent\(rescheduleTarget\.appointmentId\)\}\/reschedule/);
  assert.match(SOURCE, /Any paid amount carries over/);
});
