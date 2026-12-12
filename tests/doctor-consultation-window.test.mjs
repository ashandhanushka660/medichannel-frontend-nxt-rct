import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const DOCTOR_WINDOW = readFileSync(
  new URL("../src/components/doctor/doctor-consultation-workspace.tsx", import.meta.url),
  "utf8"
);
const CHAT = readFileSync(
  new URL("../src/components/appointments/consultation-chat.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("the consultation window exposes the online consultation header with refresh and next patient", () => {
  assert.ok(DOCTOR_WINDOW.includes('id="consultation-window"'));
  assert.ok(DOCTOR_WINDOW.includes("Online consultation"));
  assert.ok(DOCTOR_WINDOW.includes("Consultation status:"));
  assert.ok(DOCTOR_WINDOW.includes("Refresh"));
  assert.ok(DOCTOR_WINDOW.includes("Next patient"));
  assert.ok(DOCTOR_WINDOW.includes("consultation-window__status"));
  assert.ok(DOCTOR_WINDOW.includes("consultation-window__header"));
});

test("the consultation window contains one rescheduling control", () => {
  assert.equal(
    (DOCTOR_WINDOW.match(/id="consultation-window"/g) ?? []).length,
    1
  );
  assert.equal(
    (DOCTOR_WINDOW.match(/className="consultation-window"/g) ?? []).length,
    1
  );
  assert.ok(DOCTOR_WINDOW.includes('aria-label="Reschedule consultation"'));
  assert.ok(DOCTOR_WINDOW.includes("Rescheduling date"));
  assert.ok(DOCTOR_WINDOW.includes("sessions/${selectedAppointment.sessionId}/reschedule"));
  assert.ok(CSS.includes(".consultation-window__reschedule"));
});

test("the consultation selector lists the doctor's available consultations", () => {
  assert.ok(DOCTOR_WINDOW.includes('id="consultation-selector"'));
  assert.ok(DOCTOR_WINDOW.includes("Consultation selector"));
  assert.ok(
    DOCTOR_WINDOW.includes(
      "appointment.bookingReference} \u00b7 ${appointment.patientName}"
    )
  );
});

test("the consultation window offers start consultation and gates it on eligibility", () => {
  assert.ok(DOCTOR_WINDOW.includes("Start consultation"));
  assert.ok(DOCTOR_WINDOW.includes("canStartConsultation(selectedAppointment)"));
  assert.ok(DOCTOR_WINDOW.includes("isQueueBlockedForConsultation("));
});

test("the private chat uses the existing room chat with the doctor viewer role", () => {
  assert.ok(DOCTOR_WINDOW.includes('viewerRole="DOCTOR"'));
  assert.ok(DOCTOR_WINDOW.includes('variant="room"'));
  assert.ok(CHAT.includes("maxLength={1000}"));
  assert.ok(CHAT.includes("Send message"));
  assert.ok(CHAT.includes("No messages yet."));
  assert.ok(CHAT.includes("Live updates connected"));
  assert.ok(CHAT.includes('role="alert"'));
});

test("message bubbles are distinguished by sender role", () => {
  assert.ok(CHAT.includes("msg--own"));
  assert.ok(CHAT.includes('message.senderRole === viewerRole ? "msg--own" : "msg--other"'));
});

test("the doctor summary panel and the summary and feedback section exist", () => {
  assert.ok(DOCTOR_WINDOW.includes("Doctor&apos;s summary"));
  assert.ok(DOCTOR_WINDOW.includes("consultation-panel__header--summary"));
  assert.ok(DOCTOR_WINDOW.includes("consultation-feedback"));
  assert.ok(DOCTOR_WINDOW.includes("Write / Edit Consultation Notes"));
  assert.ok(DOCTOR_WINDOW.includes("window.print()"));
  assert.ok(DOCTOR_WINDOW.includes("SummaryField"));
});

test("the window explains why a consultation room is still locked", () => {
  assert.ok(DOCTOR_WINDOW.includes("consultation-window__notice"));
  assert.ok(
    DOCTOR_WINDOW.includes(
      "Accept the appointment before opening the consultation room."
    )
  );
  assert.ok(
    DOCTOR_WINDOW.includes(
      "Waiting for the patient to complete payment before the room unlocks."
    )
  );
  assert.ok(DOCTOR_WINDOW.includes("Dismiss notice"));
  assert.ok(CSS.includes(".consultation-window__notice"));
});

test("the chat panel shows a start-consultation prompt with a locked composer", () => {
  assert.ok(DOCTOR_WINDOW.includes("consultation-room__ready"));
  assert.ok(
    DOCTOR_WINDOW.includes(
      "This room is ready. Start the consultation to open the private chat"
    )
  );
  assert.ok(DOCTOR_WINDOW.includes("Message (max 1000 characters)"));
  assert.ok(DOCTOR_WINDOW.includes("consultation-room__chat-note"));
  assert.ok(
    DOCTOR_WINDOW.includes(
      "This consultation room unlocks once payment is recorded"
    )
  );
  assert.ok(CSS.includes(".consultation-room__ready"));
});

test("the clinical summary form publishes notes to the patient", () => {
  assert.ok(DOCTOR_WINDOW.includes("Doctor clinical summary"));
  assert.ok(DOCTOR_WINDOW.includes("Diagnosis summary *"));
  assert.ok(DOCTOR_WINDOW.includes("Advice and prescription"));
  assert.ok(DOCTOR_WINDOW.includes("Follow-up instructions"));
  assert.ok(DOCTOR_WINDOW.includes("Write summary"));
  assert.ok(DOCTOR_WINDOW.includes("Save & publish to patient"));
  assert.ok(DOCTOR_WINDOW.includes("Cancel"));
  assert.ok(DOCTOR_WINDOW.includes("Print summary &amp; prescription"));
  assert.ok(CSS.includes(".consultation-summary-form"));
  assert.ok(CSS.includes(".consultation-summary-editor__head"));
  assert.ok(CSS.includes("max-width: 100%"));
});

test("the new window styles and chat role styles are present in the stylesheet", () => {
  assert.ok(CSS.includes(".consultation-window__header"));
  assert.ok(CSS.includes(".consultation-window__status"));
  assert.ok(CSS.includes(".consultation-window__selector"));
  assert.ok(CSS.includes(".consultation-room__messages article.msg--own"));
});

test("the doctor top bar shows the doctor badge and display name", () => {
  const WORKSPACE = readFileSync(
    new URL("../src/components/common/workspace.tsx", import.meta.url),
    "utf8"
  );
  assert.ok(WORKSPACE.includes("workspace-topbar__role--doctor"));
  assert.ok(WORKSPACE.includes("doctor/profile"));
  assert.ok(WORKSPACE.includes("Dr. ${doctorName}"));
  assert.ok(CSS.includes(".workspace-topbar__role--doctor"));
});
