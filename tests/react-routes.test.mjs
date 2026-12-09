import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../src/app/page.tsx", import.meta.url);
const ROUTES = readFileSync(ROOT, "utf8");
const CONFIG = readFileSync(
  new URL("../next.config.ts", import.meta.url),
  "utf8"
);
const SOURCE_FILES = [
  "src/app/page.tsx",
  "src/app/appointments/page.tsx",
  "src/app/consultation/page.tsx",
  "src/components/common/navbar.tsx",
  "src/components/common/footer.tsx",
  "src/components/common/public-landing.tsx",
  "src/components/common/public-notices.tsx",
];

test("the React welcome page is the root route, not a redirect to static HTML", () => {
  assert.match(ROUTES, /<PublicLanding\s*\/>/);
  assert.doesNotMatch(ROUTES, /redirect\(/);
  assert.match(CONFIG, /source: "\/mediclinic-system\.html",\s*destination: "\/"/);
  assert.doesNotMatch(CONFIG, /source: "\/(?:login|register|appointments|doctors)"/);
});

test("the public React experience exposes the reference landing and notices flows", () => {
  const landing = readFileSync(
    new URL("../src/components/common/public-landing.tsx", import.meta.url),
    "utf8"
  );
  const notices = readFileSync(
    new URL("../src/components/common/public-notices.tsx", import.meta.url),
    "utf8"
  );

  assert.match(landing, /Your doctor,/);
  assert.match(landing, /Find a doctor/);
  assert.match(landing, /Free to join/);
  assert.match(landing, /No phone queues/);
  assert.match(landing, /How it works/);
  assert.match(landing, /apiRequest<unknown>\("doctors"\)/);
  assert.match(landing, /apiRequest<unknown>\("specialisations"\)/);
  assert.match(notices, /apiRequest<unknown>\("notices"\)/);
  assert.match(notices, /Hospital updates/);
  assert.match(notices, /Hospital notice pages/);
});

test("React page links no longer point into the legacy HTML application", () => {
  for (const file of SOURCE_FILES) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /mediclinic-system\.html/);
  }
});
