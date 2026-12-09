import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PATIENT_APPOINTMENTS = readFileSync(
  new URL("../src/components/patient/patient-appointments.tsx", import.meta.url),
  "utf8"
);
const QUEUE_TRACKER = readFileSync(
  new URL("../src/components/patient/patient-queue-tracker.tsx", import.meta.url),
  "utf8"
);

test("patient session search loads the full specialisation list and date range", () => {
  assert.match(PATIENT_APPOINTMENTS, /apiRequest<unknown>\("specialisations"\)/);
  assert.match(PATIENT_APPOINTMENTS, /parseSpecialisations\(specialisationRows\)/);
  assert.match(PATIENT_APPOINTMENTS, /Next week/);
  assert.match(PATIENT_APPOINTMENTS, /Next 9 weeks/);
  assert.match(PATIENT_APPOINTMENTS, /session\.sessionDate <= rangeEnd/);
});

test("appointment cards and queue show allocated time and the patient's queue number", () => {
  assert.match(PATIENT_APPOINTMENTS, /Allocated slot/);
  assert.match(PATIENT_APPOINTMENTS, /consultationStartedAt/);
  assert.match(PATIENT_APPOINTMENTS, /consultationCompletedAt/);
  assert.match(QUEUE_TRACKER, /Queue progress/);
  assert.match(QUEUE_TRACKER, /Your consultation is in progress\./);
  assert.match(QUEUE_TRACKER, /Allocated consultation time:/);
});
