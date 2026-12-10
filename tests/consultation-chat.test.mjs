import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const CHAT = readFileSync(
  new URL("../src/components/appointments/consultation-chat.tsx", import.meta.url),
  "utf8"
);
const STOMP = readFileSync(
  new URL("../src/lib/stomp-client.ts", import.meta.url),
  "utf8"
);
const PATIENT = readFileSync(
  new URL("../src/components/appointments/patient-consultation-record.tsx", import.meta.url),
  "utf8"
);
const DOCTOR = readFileSync(
  new URL("../src/components/doctor/doctor-consultation-workspace.tsx", import.meta.url),
  "utf8"
);

test("active consultations join the room and subscribe to chat, typing, and errors", () => {
  assert.match(CHAT, /appointments\/\$\{appointmentId\}\/consultation\/join/);
  assert.match(CHAT, /\/topic\/appointments\/\$\{appointmentId\}\/chat/);
  assert.match(CHAT, /\/topic\/appointments\/\$\{appointmentId\}\/typing/);
  assert.match(CHAT, /\/user\/queue\/errors/);
  assert.match(PATIENT, /viewerRole="CUSTOMER"/);
  assert.match(DOCTOR, /viewerRole="DOCTOR"/);
});

test("chat sends through STOMP when connected and keeps the REST fallback", () => {
  assert.match(CHAT, /\/app\/appointments\/\$\{appointmentId\}\/chat/);
  assert.match(CHAT, /if \(!sentLive\) \{/);
  assert.match(CHAT, /method: "POST",\s*body: JSON\.stringify\(\{ content: message \}\)/);
  assert.match(CHAT, /Live updates unavailable; messages refresh automatically\./);
  assert.match(CHAT, /if \(!connectedRef\.current\) void refresh\(\)/);
});

test("chat handles typing updates, deduplicates messages, and displays connection state", () => {
  assert.match(CHAT, /\/app\/appointments\/\$\{appointmentId\}\/typing/);
  assert.match(CHAT, /payload\.senderRole === viewerRole/);
  assert.match(CHAT, /mergeMessages\(current, \[payload\]\)/);
  assert.match(CHAT, /Live updates connected/);
  assert.match(CHAT, /Connecting to live updates/);
});

test("the STOMP helper only publishes after connection and serializes JSON payloads", () => {
  assert.match(STOMP, /export type StompPublisher/);
  assert.match(STOMP, /if \(!stomp\.connected\) return false/);
  assert.match(STOMP, /body: JSON\.stringify\(payload\)/);
  assert.match(STOMP, /onPublisherChange\?\.\(null\)/);
});
