/**
 * Live demo seeder for the shared 10-patient online queue across the roster.
 *
 * Creates one ONLINE session per doctor and books patient1..patient10 as
 * separate patients so their appointment numbers are #1..#10 in strict order.
 * Sessions use non-overlapping published windows so the same ten patients can
 * be reused for every doctor. Every account is expected/created with the same
 * demo password. Tokens and passwords are never printed or written to disk.
 *
 * The run is resumable: a doctor whose demo queue already holds all ten
 * appointments is skipped, and a partial session is cancelled and rebuilt.
 * Access tokens are refreshed automatically when the backend answers 401, so a
 * long all-roster run no longer stops halfway through.
 *
 * Set ADVANCE_ALL=true to call complete-and-advance nine times per doctor and
 * verify every queue reaches patient10.
 */
const BASE_URL =
  process.env.BASE_URL ||
  "https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/api/v1";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const PRIMARY_DOCTOR_EMAIL = process.env.DOCTOR_EMAIL;
if (!DEMO_PASSWORD || !ADMIN_EMAIL || !ADMIN_PASSWORD || !PRIMARY_DOCTOR_EMAIL) {
  throw new Error(
    "Set DEMO_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD, and DOCTOR_EMAIL before running this seed script."
  );
}
const PRIMARY_FIRST_NAME = process.env.DOCTOR_FIRST_NAME || "Anushka";
const PRIMARY_LAST_NAME = process.env.DOCTOR_LAST_NAME || "Liyanage";

const SESSION_START_DATE =
  process.env.SESSION_START_DATE || process.env.SESSION_DATE || "2026-12-01";
const MAX_APPOINTMENTS = Number(process.env.MAX_APPOINTMENTS || 10);
const PATIENT_COUNT = Number(process.env.PATIENT_COUNT || 10);
const CANDIDATE_SLOT_COUNT = Number(process.env.CANDIDATE_SLOT_COUNT || 200);
const ADVANCE_ALL = process.env.ADVANCE_ALL === "true";

const SLOT_TEMPLATES = [
  { startTime: "07:00:00", endTime: "11:00:00", period: "MORNING" },
  { startTime: "13:00:00", endTime: "15:00:00", period: "EVENING" },
];
const ACTIVE_STATUSES = new Set(["SCHEDULED", "OPEN", "IN_PROGRESS"]);

// Access tokens live only in memory for the lifetime of the run.
const tokenCache = new Map();

function cacheKey(email) {
  return String(email || "").toLowerCase();
}

function safeMessage(body) {
  if (body && typeof body === "object") {
    return String(
      body.message || body.error || body.detail || "Request was rejected."
    );
  }
  return "Request was rejected.";
}

async function api(path, options = {}) {
  const auth = options.auth || null;

  const send = async () => {
    const headers = { "Content-Type": "application/json" };
    let token = options.token;
    if (auth) {
      token = await getToken(auth);
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${BASE_URL}${path}`, {
      method: options.method || "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    const text = await response.text();
    return { response, text };
  };

  let { response, text } = await send();

  // A long roster run outlives the short-lived access token. Drop the cached
  // token and retry the same request once with a fresh login.
  if (auth && response.status === 401) {
    tokenCache.delete(cacheKey(auth.email));
    ({ response, text } = await send());
  }

  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const error = new Error(
      `${options.method || "GET"} ${path} -> HTTP ${response.status}: ${safeMessage(body)}`
    );
    error.status = response.status;
    error.body = body;
    throw error;
  }

  return body;
}

async function login(email, password) {
  const body = await api("/auth/login", {
    method: "POST",
    body: { email, password },
  });
  if (!body || !body.accessToken) {
    throw new Error("Login failed for a demo account.");
  }
  tokenCache.set(cacheKey(email), body.accessToken);
  return body.accessToken;
}

async function getToken(auth) {
  const key = cacheKey(auth.email);
  const cached = tokenCache.get(key);
  if (cached) return cached;
  return login(auth.email, auth.password);
}

function patientEmail(number) {
  return `patient${number}@medichannel.demo`;
}

function patientAuth(number) {
  return { email: patientEmail(number), password: DEMO_PASSWORD };
}

async function ensurePatientAccount(number, adminAuth) {
  const auth = patientAuth(number);
  try {
    await login(auth.email, auth.password);
    return auth;
  } catch (error) {
    if (error.status !== 401 && error.status !== 404) throw error;
  }

  await api("/admin/users", {
    method: "POST",
    auth: adminAuth,
    body: {
      role: "CUSTOMER",
      email: auth.email,
      password: DEMO_PASSWORD,
      confirmPassword: DEMO_PASSWORD,
      firstName: "Patient",
      lastName: String(number),
    },
  });
  await login(auth.email, auth.password);
  return auth;
}

async function ensurePatientProfile(number, auth) {
  let existing = null;
  try {
    existing = await api("/patients/me", { auth });
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  const payload = {
    firstName: "Patient",
    lastName: String(number),
    phone: `07712345${String(10 + number)}`,
    nic: `199${String(number).padStart(3, "0")}654321`,
    dateOfBirth: `1990-01-${String(number).padStart(2, "0")}`,
    gender: number % 2 === 0 ? "FEMALE" : "MALE",
    address: "Lanka Care Hospital online consultation demo",
  };

  // GET /patients/me returns the profile envelope without an `id` field.
  // Any successful GET means the profile row already exists, so update it.
  if (existing) {
    await api("/patients/me", { method: "PUT", auth, body: payload });
    return;
  }
  await api("/patients/me", { method: "POST", auth, body: payload });
}

function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function buildCandidateSlots(startDate, count) {
  const slots = [];
  for (let day = 0; slots.length < count; day += 1) {
    const date = addDays(startDate, day);
    for (const template of SLOT_TEMPLATES) {
      if (slots.length >= count) break;
      slots.push({ date, ...template });
    }
  }
  return slots;
}

function isActive(session) {
  return ACTIVE_STATUSES.has(session.status);
}

function timesOverlap(leftStart, leftEnd, rightStart, rightEnd) {
  return leftStart < rightEnd && rightStart < leftEnd;
}

function matchesExactSession(session, slot) {
  return (
    session.sessionDate === slot.date &&
    session.startTime === slot.startTime &&
    session.endTime === slot.endTime &&
    session.consultationType === "ONLINE" &&
    isActive(session) &&
    Number(session.maxAppointments) === MAX_APPOINTMENTS
  );
}

async function doctorSessions(doctorAuth, date) {
  const sessions = await api(
    `/doctor/sessions?date=${encodeURIComponent(date)}`,
    { auth: doctorAuth }
  );
  return Array.isArray(sessions) ? sessions : [];
}

async function chooseSlot(doctorAuth, slots, firstIndex) {
  for (let index = firstIndex; index < slots.length; index += 1) {
    const slot = slots[index];
    const sessions = await doctorSessions(doctorAuth, slot.date);
    const exact = sessions.filter((session) => matchesExactSession(session, slot));
    const blocking = sessions.filter(
      (session) =>
        isActive(session) &&
        session.sessionDate === slot.date &&
        timesOverlap(
          slot.startTime,
          slot.endTime,
          session.startTime,
          session.endTime
        ) &&
        !exact.includes(session)
    );
    if (blocking.length === 0) {
      return { slot, index, exact };
    }
  }
  throw new Error("No non-overlapping demo slot was available for a doctor.");
}

/**
 * Resume support. A doctor whose demo queue already holds every patient is
 * skipped. Only a small window of candidate slots is inspected so an all-roster
 * resume does not turn into hundreds of requests per doctor.
 */
async function findExistingDemoQueue(doctorAuth, slots, startIndex, windowSize = 3) {
  const byDate = new Map();
  const end = Math.min(slots.length, startIndex + windowSize);

  for (let index = startIndex; index < end; index += 1) {
    const slot = slots[index];
    let sessions = byDate.get(slot.date);
    if (!sessions) {
      sessions = await doctorSessions(doctorAuth, slot.date);
      byDate.set(slot.date, sessions);
    }

    const exact = sessions.find((session) => matchesExactSession(session, slot));
    if (!exact) continue;

    try {
      const queue = await api(`/doctor/sessions/${exact.sessionId}/queue`, {
        auth: doctorAuth,
      });
      const booked = Array.isArray(queue.appointments)
        ? queue.appointments.length
        : 0;
      if (booked >= PATIENT_COUNT) {
        return { index, session: exact, queue };
      }
    } catch {
      // A queue that cannot be read is treated as incomplete and rebuilt.
    }
  }
  return null;
}

async function doctorAuthFor(user, adminAuth) {
  const auth = { email: user.email, password: DEMO_PASSWORD };
  try {
    await login(auth.email, auth.password);
    return auth;
  } catch (error) {
    if (error.status !== 401 && error.status !== 403) throw error;
    await api(`/admin/users/${encodeURIComponent(user.userId)}/reset-password`, {
      method: "POST",
      auth: adminAuth,
      body: {
        newPassword: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
      },
    });
    await login(auth.email, auth.password);
    return auth;
  }
}

function isPrimaryDoctor(doctor, user) {
  const email = String(user.email || "").toLowerCase();
  const name =
    `${doctor.firstName || ""} ${doctor.lastName || ""}`.trim().toLowerCase();
  return (
    email === PRIMARY_DOCTOR_EMAIL.toLowerCase() ||
    name === `${PRIMARY_FIRST_NAME} ${PRIMARY_LAST_NAME}`.toLowerCase()
  );
}

async function loadRoster(adminAuth) {
  const [doctors, users] = await Promise.all([
    api("/doctors"),
    api("/admin/users?role=DOCTOR", { auth: adminAuth }),
  ]);

  const usersByDoctorId = new Map();
  for (const user of Array.isArray(users) ? users : []) {
    if (user.role === "DOCTOR" && user.doctorId) {
      usersByDoctorId.set(user.doctorId, user);
    }
  }

  const roster = (Array.isArray(doctors) ? doctors : [])
    .filter((doctor) => doctor.doctorId && usersByDoctorId.has(doctor.doctorId))
    .map((doctor) => ({
      doctor,
      user: usersByDoctorId.get(doctor.doctorId),
    }))
    .sort((left, right) => {
      const leftPrimary = isPrimaryDoctor(left.doctor, left.user) ? 0 : 1;
      const rightPrimary = isPrimaryDoctor(right.doctor, right.user) ? 0 : 1;
      if (leftPrimary !== rightPrimary) return leftPrimary - rightPrimary;
      return String(left.doctor.doctorId).localeCompare(
        String(right.doctor.doctorId)
      );
    });

  if (roster.length === 0) {
    throw new Error("No doctor accounts were found for the demo roster.");
  }
  return roster;
}

async function createDedicatedSession(
  doctor,
  slot,
  staleSessions,
  adminAuth,
  doctorAuth
) {
  for (const stale of staleSessions) {
    await api(`/sessions/${stale.sessionId}/cancel`, {
      method: "PATCH",
      auth: adminAuth,
      body: {
        reason: "Replaced by the all-roster 10-patient online queue demo.",
      },
    });
    console.log(
      `${doctor.doctorName}: cancelled stale session ${stale.sessionId}.`
    );
  }

  const profile = await api("/doctor/profile", { auth: doctorAuth });
  const feeLkr = Number(profile.consultationFee || 3500);
  if (!Number.isFinite(feeLkr) || feeLkr <= 0) {
    throw new Error(
      `${doctor.doctorName}: a valid consultation fee was not found.`
    );
  }

  const created = await api("/sessions", {
    method: "POST",
    auth: adminAuth,
    body: {
      doctorId: doctor.doctorId,
      roomId: null,
      sessionDate: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      consultationType: "ONLINE",
      maxAppointments: MAX_APPOINTMENTS,
      minutesPerPatient: 5,
      feeLkr,
    },
  });

  // Keep the session OPEN while patients book. Starting it earlier would make
  // self-booking reject every appointment as "not accepting bookings".
  console.log(
    `${doctor.doctorName}: created session ${created.sessionId} for ${slot.date} ${slot.startTime}-${slot.endTime} (${MAX_APPOINTMENTS} places).`
  );
  return created.sessionId;
}

async function bookQueue(sessionId, slot, doctorAuth, patientAuths) {
  const appointments = [];

  for (let number = 1; number <= PATIENT_COUNT; number += 1) {
    const auth = patientAuths.get(number);
    const booked = await api("/appointments", {
      method: "POST",
      auth,
      body: {
        sessionId,
        reason: `Online demo consultation for patient ${number}.`,
        period: slot.period,
      },
    });

    if (booked.appointmentNumber !== number) {
      throw new Error(
        `Unexpected queue number ${booked.appointmentNumber} for patient${number}; expected ${number}.`
      );
    }

    await api(`/doctor/appointments/${booked.appointmentId}/accept`, {
      method: "PATCH",
      auth: doctorAuth,
      body: {},
    });
    await api(`/appointments/${booked.appointmentId}/payments`, {
      method: "POST",
      auth,
      body: { method: "CARD" },
    });
    await api(`/appointments/${booked.appointmentId}/check-in`, {
      method: "PATCH",
      auth,
      body: {},
    });

    appointments.push({
      number: booked.appointmentNumber,
      appointmentId: booked.appointmentId,
      patient: `patient${number}`,
    });
  }

  console.log(
    `Booked #1..#${PATIENT_COUNT} for patient1..patient${PATIENT_COUNT} (accepted, paid, checked in).`
  );
  return appointments;
}

async function advanceQueue(appointments, doctorAuth) {
  let active = appointments[0];
  await api(`/doctor/appointments/${active.appointmentId}/start`, {
    method: "PATCH",
    auth: doctorAuth,
    body: {},
  });
  console.log(`Started consultation for #${active.number}.`);

  for (let index = 1; index < appointments.length; index += 1) {
    const result = await api(
      `/doctor/appointments/${active.appointmentId}/complete-and-advance`,
      { method: "PATCH", auth: doctorAuth, body: {} }
    );
    if (!result.next || !result.next.appointmentNumber) {
      throw new Error(`Next patient was not started after #${active.number}.`);
    }
    if (result.next.appointmentNumber !== index + 1) {
      throw new Error(
        `Chronological queue broken: expected #${index + 1}, got #${result.next.appointmentNumber}.`
      );
    }
    active = {
      number: result.next.appointmentNumber,
      appointmentId: result.next.appointmentId,
    };
    console.log(`Next patient advanced to #${active.number}.`);
  }
}

async function seedDoctor(doctor, user, slots, firstIndex, adminAuth, patientAuths) {
  const label = doctor.doctorName ||
    `Dr. ${doctor.firstName || ""} ${doctor.lastName || ""}`.trim();
  const doctorAuth = await doctorAuthFor(user, adminAuth);
  const { slot, index, exact } = await chooseSlot(doctorAuth, slots, firstIndex);

  if (index !== firstIndex) {
    console.log(
      `${label}: skipped to ${slot.date} ${slot.startTime}-${slot.endTime}.`
    );
  }

  const sessionId = await createDedicatedSession(
    { ...doctor, doctorName: label },
    slot,
    exact,
    adminAuth,
    doctorAuth
  );
  const appointments = await bookQueue(
    sessionId,
    slot,
    doctorAuth,
    patientAuths
  );

  await api(`/sessions/${sessionId}/start`, {
    method: "PATCH",
    auth: doctorAuth,
    body: {},
  });

  if (!ADVANCE_ALL) {
    const first = appointments[0];
    await api(`/doctor/appointments/${first.appointmentId}/start`, {
      method: "PATCH",
      auth: doctorAuth,
      body: {},
    });
    console.log(`${label}: started consultation for #${first.number}.`);
  } else {
    await advanceQueue(appointments, doctorAuth);
  }

  const queue = await api(`/doctor/sessions/${sessionId}/queue`, {
    auth: doctorAuth,
  });
  console.log(
    `${label}: now serving #${queue.nowServing ?? "-"}, next #${queue.nextNumber ?? "-"}, status ${queue.status}.`
  );
  return index + 1;
}

async function main() {
  console.log(
    "Seeding all-roster online queue demos (no tokens or passwords are logged)..."
  );

  const adminAuth = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD };
  await login(ADMIN_EMAIL, ADMIN_PASSWORD);

  const patientAuths = new Map();
  for (let number = 1; number <= PATIENT_COUNT; number += 1) {
    const auth = await ensurePatientAccount(number, adminAuth);
    patientAuths.set(number, auth);
    await ensurePatientProfile(number, auth);
  }
  console.log(`Verified patient1..patient${PATIENT_COUNT} accounts and profiles.`);

  const roster = await loadRoster(adminAuth);
  const slots = buildCandidateSlots(
    SESSION_START_DATE,
    Math.max(CANDIDATE_SLOT_COUNT, roster.length + 1)
  );
  console.log(
    `Prepared ${roster.length} doctors across non-overlapping slots from ${SESSION_START_DATE}.`
  );

  let nextSlotIndex = 0;
  let skipped = 0;
  for (const entry of roster) {
    const doctorAuth = await doctorAuthFor(entry.user, adminAuth);
    const existing = await findExistingDemoQueue(
      doctorAuth,
      slots,
      nextSlotIndex
    );

    if (existing) {
      const label =
        entry.doctor.doctorName ||
        `Dr. ${entry.doctor.firstName || ""} ${entry.doctor.lastName || ""}`.trim();
      console.log(
        `${label}: already seeded (${existing.queue.appointments.length} appointments, status ${existing.queue.status}), skipping.`
      );
      nextSlotIndex = existing.index + 1;
      skipped += 1;
      continue;
    }

    nextSlotIndex = await seedDoctor(
      entry.doctor,
      entry.user,
      slots,
      nextSlotIndex,
      adminAuth,
      patientAuths
    );
  }

  console.log(
    `Completed ${roster.length} doctor queues (${skipped} already seeded).`
  );
}

main().catch((error) => {
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
});
