import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();

function readSource(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("manager doctors page loads doctors/manage inside Workspace while preserving fullProfile guard", () => {
  const source = readSource("src/app/manager/doctors/page.tsx");
  assert.match(source, /apiRequest<Omit<Doctor,\s*"fullProfile">\[\]>\("doctors\/manage"/);
  assert.match(source, /disabled=\{!doctor\.fullProfile\}/);
  assert.match(source, /<Workspace[\s\S]*<ManagerDoctorsContent \/>[\s\S]*<\/Workspace>/);
});

test("profile page normalizes uppercase backend gender values to explicit option values", () => {
  const source = readSource("src/app/profile/page.tsx");
  assert.match(source, /function normalizeGenderValue/);
  assert.match(source, /<option value="FEMALE">Female<\/option>/);
  assert.match(source, /<option value="MALE">Male<\/option>/);
  assert.match(source, /<option value="OTHER">Other<\/option>/);
});

test("appointments page wraps AppointmentsContent inside Workspace to block unauthenticated fetches", () => {
  const source = readSource("src/app/appointments/page.tsx");
  assert.match(source, /<Workspace[\s\S]*<AppointmentsContent \/>[\s\S]*<\/Workspace>/);
});
