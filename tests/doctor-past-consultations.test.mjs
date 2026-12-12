import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const PAGE = read("src/app/doctor/past-consultations/page.tsx");
const COMPONENT = read("src/components/doctor/doctor-past-consultations.tsx");
const CONSULTATION = read("src/components/doctor/doctor-consultation-workspace.tsx");
const WORKSPACE = read("src/components/common/workspace.tsx");

test("past consultations live on their own page", () => {
  assert.ok(PAGE.includes("DoctorPastConsultations"));
  assert.ok(
    COMPONENT.includes("Past consultations &amp; appointment history")
  );
  assert.ok(
    COMPONENT.includes("doctor/appointments/history?page=0&size=100")
  );
  assert.ok(COMPONENT.includes("View summary"));
  assert.ok(
    COMPONENT.includes("appointments/${appointment.appointmentId}/summary")
  );
  assert.ok(WORKSPACE.includes('label: "Past consultations"'));
  assert.ok(WORKSPACE.includes('href: "/doctor/past-consultations"'));
  assert.equal(CONSULTATION.includes('id="history"'), false);
});

test("past consultation summaries are read-only and closeable", () => {
  assert.ok(COMPONENT.includes("Consultation summary ·"));
  assert.ok(COMPONENT.includes("Close summary"));
  assert.ok(COMPONENT.includes("followUpDate"));
});
