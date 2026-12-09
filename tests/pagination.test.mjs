import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
}

const PAGINATION = source("components/common/pagination.tsx");
const SEARCHABLE_SELECT = source("components/common/searchable-select.tsx");
const CSS = source("app/globals.css");
const DOCTOR_SEARCH = source("components/doctors/doctor-search.tsx");

const PAGINATED = [
  "components/patient/patient-appointments.tsx",
  "components/doctor/doctor-console.tsx",
  "components/doctor/doctor-medical-records.tsx",
  "components/manager/manager-dashboard.tsx",
  "components/manager/manager-doctors.tsx",
  "components/manager/manager-rooms.tsx",
  "components/manager/manager-reception.tsx",
  "components/admin/admin-staff-management.tsx",
];

test("the shared pagination helper slices long client-side lists", () => {
  assert.match(PAGINATION, /export function usePagination<T>/);
  assert.match(PAGINATION, /items\.slice\(\(current - 1\) \* pageSize, current \* pageSize\)/);
  assert.match(PAGINATION, /export default function Pagination/);
  assert.match(CSS, /\.pagination \{/);
  assert.match(CSS, /\.pagination__status \{/);
});

test("long workspace lists render page items and a pagination control", () => {
  for (const path of PAGINATED) {
    const file = source(path);
    assert.match(file, /usePagination\(/, `${path} should paginate its list`);
    assert.match(file, /\.pageItems\.map\(/, `${path} should render page items`);
    assert.match(file, /<Pagination/, `${path} should render the pagination control`);
  }
});

test("the public doctor directory shows every doctor instead of truncating to eight", () => {
  assert.doesNotMatch(DOCTOR_SEARCH, /\.slice\(0, 8\)/);
  assert.match(DOCTOR_SEARCH, /const doctorPage = usePagination\(filteredDoctors, 12\)/);
  assert.match(DOCTOR_SEARCH, /doctorPage\.pageItems\.map/);
  assert.match(DOCTOR_SEARCH, /const sessionPage = usePagination\(searchedSessions, 10\)/);
  assert.match(DOCTOR_SEARCH, /placeholder="e\.g\. Perera"/);
});

test("large schedule pickers use the searchable combobox", () => {
  const managerSessions = source("components/manager/manager-sessions.tsx");
  assert.match(managerSessions, /import SearchableSelect from "@\/components\/common\/searchable-select"/);
  assert.match(managerSessions, /<SearchableSelect[\s\S]*?label="Doctor"/);
  assert.match(managerSessions, /<SearchableSelect[\s\S]*?label="Room"/);
  assert.match(SEARCHABLE_SELECT, /filtered = useMemo/);
  assert.match(CSS, /\.searchable-select__panel \{/);
});

test("doctor appointment history can be searched and is paginated", () => {
  const records = source("components/doctor/doctor-medical-records.tsx");
  assert.match(records, /const \[historySearch, setHistorySearch\]/);
  assert.match(records, /filteredHistoryAppointments/);
  assert.match(records, /const historyPage = usePagination\(filteredHistoryAppointments, 10\)/);
  assert.match(records, /const patientPage = usePagination\(patients, 10\)/);
});
