import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const APP = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const HTML = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

test("global messages can be dismissed with a close button", () => {
  const block = APP.match(/function setAppMessage\(message, tone\) \{([\s\S]*?)\n  \}/);
  assert.ok(block, "setAppMessage was not found");
  assert.match(block[1], /aria-label", "Dismiss message"/);
  assert.match(block[1], /addEventListener\("click", \(\) => setAppMessage\(""\)\)/);
  assert.match(HTML, /id="app-session-warning"/);
});

test("multi-tab notice no longer tells users to use Incognito", () => {
  assert.doesNotMatch(APP, /Incognito/i);
  assert.doesNotMatch(APP, /session cookie was replaced/i);
});

test("chat errors are dismissible and offer a retry", () => {
  const block = APP.match(/function showChatNotice\(message, actions\) \{([\s\S]*?)\n  \}/);
  assert.ok(block, "showChatNotice was not found");
  assert.match(block[1], /aria-label", "Dismiss message"/);
  assert.match(block[1], /card\.remove\(\)/);
  assert.match(APP, /chatActionButton\("Retry"/);
});

test("a locked consultation room refreshes server status once before failing", () => {
  assert.match(APP, /async function refreshConsultationStatus/);
  assert.match(APP, /MC\.myAppointment\(appointmentId\)/);
  assert.match(APP, /MC\.doctorAppointments\(\{\}\)/);
  assert.match(APP, /locked && !settings\.retried/);
  assert.match(
    APP,
    /return loadChatHistory\(appointmentId, \{\s*retried: true,\s*force: true,\s*\}\);/
  );
});

test("locked and completed rooms never show the generic consultation error", () => {
  assert.match(APP, /function renderConsultWaiting\(appointment\)/);
  assert.match(APP, /!\["IN_CONSULTATION", "COMPLETED"\]\.includes\(current\.status\)/);
  assert.match(APP, /renderConsultWaiting\(current \|\| \{ appointmentId \}\)/);
  assert.doesNotMatch(
    APP,
    /message \+ " The doctor opens the room by starting the consultation/
  );
});

test("the consultation picker opens active rooms before closed transcripts", () => {
  assert.match(APP, /IN_CONSULTATION: 0,/);
  assert.match(APP, /COMPLETED: 3,/);
  assert.match(APP, /priority\[a\.status\] \?\? 9/);
});

test("consultation rooms keep ascending date and queue-number order", () => {
  assert.match(
    APP,
    /String\(a\.sessionDate \|\| ""\)\.localeCompare\(\s*String\(b\.sessionDate \|\| ""\)\s*\)/
  );
  assert.match(
    APP,
    /a\.startTime \|\| a\.sessionStartTime \|\| ""/
  );
  assert.match(APP, /\(a\.appointmentNumber \|\| 0\) - \(b\.appointmentNumber \|\| 0\)/);
});

test("both roles have a visible refresh button in the consultation view", () => {
  const consultIndex = HTML.indexOf('data-view="consult"');
  const refreshIndex = HTML.indexOf("data-consult-refresh");
  assert.ok(consultIndex >= 0 && refreshIndex > consultIndex);
  assert.match(HTML, /data-consult-refresh[\s\S]{0,240}>Refresh</);
  assert.match(APP, /async function refreshConsultationRoom/);
  assert.match(APP, /querySelector\("\[data-consult-refresh\]"\)/);
  assert.match(APP, /void refreshConsultationRoom\(\)/);
  assert.match(APP, /button\.disabled = true/);
  assert.match(APP, /await loadConsultationPicker\(\)/);
  assert.doesNotMatch(APP, /chatActionButton\("Refresh consultation status"/);
});

test("the doctor sidebar keeps space between the consultation label and live-chat badge", () => {
  const doctorIndex = HTML.indexOf('data-view="doctor"');
  const consultIndex = HTML.indexOf('data-view="consult"');
  const doctorSection = HTML.slice(doctorIndex, consultIndex);

  assert.match(
    doctorSection,
    /lg:grid lg:grid-cols-\[280px_1fr\] lg:min-h-\[calc\(100vh-60px\)\]/
  );
  assert.doesNotMatch(doctorSection, /lg:grid-cols-\[240px_1fr\]/);
  assert.match(
    doctorSection,
    /<a href="#consult" class="sa flex items-center justify-between gap-3 font-semibold text-brand hover:bg-snow"><span class="shrink-0">Consultation window<\/span><span class="inline-block shrink-0 px-1\.5 py-0\.5 rounded text-\[10px\] font-bold bg-peach text-white">Live Chat<\/span><\/a>/
  );
});

test("the current consultation number lives in the consultation window", () => {
  const doctorIndex = HTML.indexOf('data-view="doctor"');
  const consultIndex = HTML.indexOf('data-view="consult"');
  const managerIndex = HTML.indexOf('data-view="manager"');
  const doctorSection = HTML.slice(doctorIndex, consultIndex);
  const consultSection = HTML.slice(consultIndex, managerIndex);

  assert.doesNotMatch(doctorSection, /data-doctor-number-ball/);
  assert.doesNotMatch(doctorSection, /data-doctor-live-queue-strip/);
  assert.match(
    consultSection,
    /data-consult-number hidden aria-live="polite"[\s\S]{0,500}data-consult-number-ball[\s\S]{0,300}data-consult-queue-strip/
  );
  assert.match(APP, /function renderConsultNumberBall\(appointment\)/);
  assert.match(
    APP,
    /const label = S\.role === "DOCTOR" \? "Consulting" : "Your number";/
  );
  assert.match(APP, /renderConsultNumberBall\(appointment\);/);
  assert.match(APP, /renderConsultNumberBall\(state\.consult\.appointment\);/);
});

test("the next-patient action lives only in the doctor consultation window", () => {
  const doctorIndex = HTML.indexOf('data-view="doctor"');
  const consultIndex = HTML.indexOf('data-view="consult"');
  const managerIndex = HTML.indexOf('data-view="manager"');
  const nextIndex = HTML.indexOf("data-doctor-next-consult");

  assert.ok(doctorIndex >= 0);
  assert.ok(consultIndex > doctorIndex);
  assert.ok(nextIndex > consultIndex);
  assert.ok(managerIndex > nextIndex);

  const doctorSection = HTML.slice(doctorIndex, consultIndex);
  const consultSection = HTML.slice(consultIndex, managerIndex);
  assert.doesNotMatch(doctorSection, /data-doctor-next-consult/);
  assert.match(consultSection, /data-doctor-next-consult/);

  assert.match(HTML, /data-doctor-next-consult data-roles="DOCTOR"/);
  assert.match(
    HTML,
    /data-doctor-next-consult[\s\S]{0,700}data-doctor-next-label>Next patient<\/span>/
  );
  assert.match(
    HTML,
    /data-doctor-next-spinner[^>]*class="mc-spinner mc-spinner-light"[^>]*hidden/
  );
});

test("patients can neither see nor invoke the next-patient action", () => {
  assert.match(APP, /document\.querySelectorAll\("\[data-roles\]"\)\.forEach/);
  assert.match(
    APP,
    /document\.querySelector\(\s*'\[data-view="consult"\] \[data-doctor-next-consult\]'\s*\)/
  );
  assert.match(APP, /if \(!S \|\| S\.role !== "DOCTOR"\) \{\s*nextBtn\.hidden = true;/);
  assert.match(APP, /if \(!nextBtn \|\| !S \|\| S\.role !== "DOCTOR"\) return;/);
  assert.match(
    APP,
    /const doctorNextBtn = event\.target\.closest\("\[data-doctor-next-consult\]"\)/
  );
  assert.match(
    APP,
    /if \(S && S\.role === "DOCTOR"\) \{\s*void completeAndAdvanceFromDoctor\(doctorNextBtn\);/
  );
});

test("the consultation window re-enables next patient after advancing", () => {
  assert.match(APP, /function renderDoctorNextButton\(\)/);
  assert.match(APP, /async function completeAndAdvanceFromDoctor\(nextBtn\)/);
  assert.match(APP, /const active = findDoctorActiveConsultation\(\)/);
  assert.match(APP, /MC\.completeAndAdvance\(active\.appointmentId\)/);
  assert.match(APP, /renderDoctorNextButton\(\);/);
  assert.match(
    APP,
    /function renderConsultHeader\(appointment\) \{[\s\S]{0,8000}renderDoctorNextButton\(\);/
  );
  assert.match(
    APP,
    /const displayed = state\.consult\.appointment;\s*if \(displayed && displayed\.status === "IN_CONSULTATION"\) \{\s*return displayed;\s*\}/
  );
  assert.match(APP, /state\.consult\.requestedId = result\.next\.appointmentId/);
  assert.match(APP, /state\.consult\.appointmentId = result\.next\.appointmentId/);
  assert.match(APP, /await refreshConsultationRoom\(\)/);
});

test("the next-patient action shows a loading wheel during the transition", () => {
  assert.match(APP, /function setDoctorNextLoading\(nextBtn, loading\)/);
  assert.match(
    APP,
    /nextBtn\.querySelector\("\[data-doctor-next-spinner\]"\)/
  );
  assert.match(APP, /nextBtn\.dataset\.loading = loading \? "true" : "false";/);
  assert.match(APP, /if \(nextSpinner\) nextSpinner\.hidden = !loading/);
  assert.match(
    APP,
    /nextBtn\.setAttribute\("aria-busy", loading \? "true" : "false"\)/
  );
  assert.match(APP, /setDoctorNextLoading\(nextBtn, true\);/);
  assert.match(APP, /setDoctorNextLoading\(nextBtn, false\);/);
  assert.match(HTML, /\.mc-spinner-light\{/);
});

test("stale status events cannot overwrite the newly opened consultation room", () => {
  assert.match(APP, /const eventId = String\(payload\.appointmentId \|\| id\)/);
  assert.match(APP, /const openId = String\(state\.consult\.appointment\.appointmentId \|\| id\)/);
  assert.match(APP, /if \(eventId !== openId\) return;/);
});

test("the next patient is opened in the same consultation window", () => {
  assert.match(APP, /state\.consult\.requestedId = result\.next\.appointmentId/);
  assert.match(APP, /state\.consult\.appointmentId = result\.next\.appointmentId/);
  assert.match(APP, /await refreshConsultationRoom\(\)/);
  assert.match(APP, /result\.paymentRequired/);
});

test("doctors still get a start action beside the locked chat message", () => {
  assert.match(APP, /id = "consult-room-control"/);
  assert.match(APP, /chatActionButton\("Start consultation"/);
});

test("booked and closed rooms never send unauthorised chat subscriptions", () => {
  const block = APP.match(/function subscribeConsultation\(appointment\) \{([\s\S]*?)\n  \}/);
  assert.ok(block, "subscribeConsultation was not found");
  const guard = block[1].indexOf('if (appointment.status !== "IN_CONSULTATION")');
  const firstTopic = block[1].indexOf('"/topic/appointments/" + id + "/chat"');
  assert.ok(guard >= 0, "missing non-active status guard");
  assert.ok(firstTopic >= 0, "missing chat topic");
  assert.ok(guard < firstTopic, "chat topics are subscribed before the status guard");
  assert.match(APP, /function startConsultationStatusPolling\(appointmentId\)/);
  assert.match(APP, /function stopConsultationStatusPolling\(\)/);
});

test("browser cache is busted after asset changes", () => {
  assert.match(HTML, /mediclinic-app(?:\.min)?\.js\?v=20261130l/);
  assert.match(HTML, /mediclinic-api\.js\?v=20261130l/);
});
