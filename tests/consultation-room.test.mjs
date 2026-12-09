import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOM = readFileSync(
  new URL("../src/components/consultation/consultation-room.tsx", import.meta.url),
  "utf8"
);
const PATIENT_PAGE = readFileSync(
  new URL("../src/app/consultation/page.tsx", import.meta.url),
  "utf8"
);
const DOCTOR_PAGE = readFileSync(
  new URL("../src/app/doctor/consultation/page.tsx", import.meta.url),
  "utf8"
);
const DOCTOR_CONSOLE = readFileSync(
  new URL("../src/components/doctor/doctor-console.tsx", import.meta.url),
  "utf8"
);

test("patient and doctor React consultation pages share the private room workflow", () => {
  assert.match(PATIENT_PAGE, /<ConsultationRoom role="patient" \/>/);
  assert.match(DOCTOR_PAGE, /<ConsultationRoom role="doctor" \/>/);
  assert.match(DOCTOR_CONSOLE, /doctor\/consultation\?appointmentId=/);
  assert.match(ROOM, /appointments\/me/);
  assert.match(ROOM, /doctor\/appointments/);
});

test("consultation actions, live chat, summary and patient feedback use backend contracts", () => {
  assert.match(ROOM, /complete-and-advance/);
  assert.match(ROOM, /Next patient/);
  assert.match(ROOM, /doctor\/appointments\/\$\{encodeURIComponent\(selected\.appointmentId\)\}\/follow-up/);
  assert.match(ROOM, /refreshList\(nextId\)/);
  assert.match(ROOM, /\/consultation\/join/);
  assert.match(ROOM, /chat\/messages\?limit=100/);
  assert.match(ROOM, /\/topic\/appointments\/\$\{encodeURIComponent\(selectedId\)\}\/chat/);
  assert.match(ROOM, /appointments\/\$\{encodeURIComponent\(selected\.appointmentId\)\}\/summary/);
  assert.match(ROOM, /appointments\/\$\{encodeURIComponent\(selected\.appointmentId\)\}\/review/);
  assert.match(ROOM, /status !== "COMPLETED"/);
  assert.match(ROOM, /paymentStatus !== "PAID"/);
});

test("chat history refreshes faster when live WebSocket updates are unavailable", () => {
  assert.match(ROOM, /connection === "live" \? 30000 : 10000/);
  assert.match(ROOM, /Automatic refresh every 10 seconds/);
  assert.match(ROOM, /setMessages\(\(current\) =>/);
  assert.match(ROOM, /appointments\/\$\{encodeURIComponent\(appointmentId\)\}\/chat\/messages\?limit=100/);
});

test("consultation appointment picker can search by participant, queue, date and status", () => {
  assert.match(ROOM, /Search appointments/);
  assert.match(ROOM, /type="search"/);
  assert.match(ROOM, /appointment\.patientName/);
  assert.match(ROOM, /appointment\.doctorName/);
  assert.match(ROOM, /appointment\.appointmentNumber\?\.toString/);
  assert.match(ROOM, /appointment\.sessionDate/);
  assert.match(ROOM, /appointment\.status\.replaceAll/);
  assert.match(ROOM, /pickerAppointments\.map/);
});
