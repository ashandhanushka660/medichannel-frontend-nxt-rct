import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOM = readFileSync(
  new URL("../src/components/appointments/patient-consultation-room.tsx", import.meta.url),
  "utf8"
);
const CHAT = readFileSync(
  new URL("../src/components/appointments/consultation-chat.tsx", import.meta.url),
  "utf8"
);
const PAGE = readFileSync(
  new URL("../src/app/consultation/page.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("the consultation room lists the patient's active and recent appointments", () => {
  assert.match(ROOM, /appointments\/me\/active/);
  assert.match(ROOM, /appointments\/me\/history\?page=0&size=20/);
  assert.match(ROOM, /id="consultation-picker"/);
  assert.match(ROOM, /requestedAppointmentId/);
  assert.match(ROOM, /router\.replace\(\s*`\/consultation\?appointmentId=/);
  assert.match(PAGE, /<Suspense/);
});

test("the room shows live queue numbers for today's consultation and refreshes them", () => {
  assert.match(ROOM, /sessions\/\$\{encodeURIComponent\(activeSessionId\)\}\/queue/);
  assert.match(ROOM, /setInterval\(\(\) => void refreshQueue\(\), 30_000\)/);
  assert.match(ROOM, /Current consultation/);
  assert.match(ROOM, /Your number #\{appointment\.appointmentNumber\}/);
  assert.match(ROOM, /setQueueRefreshVersion\(\(version\) => version \+ 1\)/);
});

test("the consultation room keeps chat, printable summary, and completed-only feedback", () => {
  assert.match(ROOM, /variant="room"/);
  assert.match(ROOM, /Print summary &amp; prescription/);
  assert.match(ROOM, /onClick=\{\(\) => window\.print\(\)\}/);
  assert.match(ROOM, /appointment\.status === "COMPLETED"/);
  assert.match(ROOM, /appointments\/\$\{appointment\.appointmentId\}\/review/);
  assert.match(CHAT, /Private chat/);
  assert.match(CHAT, /The doctor can complete the consultation at any time/);
});

test("patient consultation panels, chat, and controls are sized for readability", () => {
  assert.match(CSS, /\.consultation-room\s*\{[^}]*width: min\(100%, 1500px\)/);
  assert.match(CSS, /\.consultation-room__chat,\s*\.consultation-room__summary\s*\{[^}]*min-height: 31rem/);
  assert.match(CSS, /\.consultation-room__messages\s*\{[^}]*min-height: 17rem/);
  assert.match(CSS, /\.consultation-room__composer \.field\s*\{[^}]*min-height: 3rem/);
  assert.match(CSS, /@media \(max-width: 900px\) \{[\s\S]*?\.consultation-room__chat,\s*\.consultation-room__summary\s*\{[^}]*min-height: 26rem/);
});
