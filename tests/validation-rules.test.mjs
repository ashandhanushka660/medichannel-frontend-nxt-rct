import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const VALIDATION = read("src/lib/validation.ts");
const REGISTER = read("src/app/register/page.tsx");
const REGISTER_ROUTE = read("src/app/api/auth/register/route.ts");
const PROFILE = read("src/app/profile/page.tsx");
const ADMIN_DASHBOARD = read("src/components/admin/admin-dashboard.tsx");
const ADMIN_USERS = read("src/app/admin/users/page.tsx");
const MANAGER_DOCTORS = read("src/app/manager/doctors/page.tsx");
const MANAGER_SESSIONS = read("src/app/manager/sessions/page.tsx");

test("BR-10 NIC, phone, password and SLMC rules live in one validator", () => {
  assert.match(VALIDATION, /NIC_PATTERN = \/\^\(\?:\\d\{9\}\[VX\]\|\\d\{12\}\)\$\//);
  assert.match(VALIDATION, /PHONE_PATTERN = \/\^07\\d\{8\}\$\//);
  assert.match(
    VALIDATION,
    /SLMC_PATTERN = \/\^SLMC-\(\?:\\d\{5\}\|\\d\{8\}\)\$\//
  );
  assert.match(VALIDATION, /PASSWORD_MIN_LENGTH = 8/);
  assert.match(VALIDATION, /PASSWORD_MAX_LENGTH = 72/);
  assert.match(VALIDATION, /!\/\[A-Za-z\]\//);
  assert.match(VALIDATION, /!\/\\d\//);
  assert.match(VALIDATION, /!\/\[\^A-Za-z0-9\]\//);
});

test("registration validates every BR-10 field before calling the backend", () => {
  assert.match(REGISTER, /fullNameProblem\(form\.fullName\)/);
  assert.match(REGISTER, /isValidNic\(form\.nic\)/);
  assert.match(REGISTER, /isValidPhone\(form\.phone\)/);
  assert.match(REGISTER, /passwordProblem\(form\.password\)/);
  assert.match(REGISTER, /dateOfBirthProblem\(form\.dateOfBirth\)/);
  assert.match(REGISTER, /Passwords do not match/);
  assert.match(REGISTER, /minLength=\{PASSWORD_MIN_LENGTH\}/);
  assert.match(REGISTER, /maxLength=\{12\}/);
  assert.match(REGISTER, /maxLength=\{10\}/);
  assert.match(REGISTER, /noValidate/);
  assert.doesNotMatch(REGISTER, /minLength=\{\s*12\s*\}/);
  assert.doesNotMatch(REGISTER, /not saved because/);
});

test("the registration route re-checks NIC and phone as a trust boundary", () => {
  assert.match(REGISTER_ROUTE, /normalizeNic\(input\.nic\)/);
  assert.match(REGISTER_ROUTE, /isValidNic\(nic\)/);
  assert.match(REGISTER_ROUTE, /normalizePhone\(input\.phone\)/);
  assert.match(REGISTER_ROUTE, /isValidPhone\(phone\)/);
});

test("profile edits apply the same NIC, phone and gender rules", () => {
  assert.match(PROFILE, /isValidNic\(nic\)/);
  assert.match(PROFILE, /isValidPhone\(phone\)/);
  assert.match(PROFILE, /maxLength=\{12\}/);
  assert.match(PROFILE, /maxLength=\{10\}/);
  assert.match(PROFILE, /value="FEMALE"/);
  assert.match(PROFILE, /value="MALE"/);
  assert.match(PROFILE, /value="OTHER"/);
});

test("staff doctor forms normalize and validate SLMC numbers", () => {
  for (const source of [ADMIN_DASHBOARD, ADMIN_USERS, MANAGER_DOCTORS]) {
    assert.match(source, /isValidSlmc\(/);
    assert.match(source, /normalizeSlmc\(/);
    assert.match(source, /SLMC_HINT/);
    assert.match(source, /maxLength=\{13\}/);
    assert.doesNotMatch(source, /pattern="SLMC-/);
  }
});

test("session forms enforce BR-01 limits before submission", () => {
  assert.match(MANAGER_SESSIONS, /maxAppointments < 1 \|\|/);
  assert.match(MANAGER_SESSIONS, /maxAppointments > 60/);
  assert.match(MANAGER_SESSIONS, /minutesPerPatient < 5 \|\|/);
  assert.match(MANAGER_SESSIONS, /minutesPerPatient > 30/);
  assert.match(MANAGER_SESSIONS, /feeLkr < 0/);
  assert.match(MANAGER_SESSIONS, /Select an active consultation room for a physical session/);
});
