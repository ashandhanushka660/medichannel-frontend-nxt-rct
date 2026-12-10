import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const NEXT_CONFIG = read("../next.config.ts");
const ROBOTS = read("../src/app/robots.ts");
const SITEMAP = read("../src/app/sitemap.ts");
const LAYOUT = read("../src/app/layout.tsx");

test("React routes are indexed while private routes are excluded", () => {
  assert.match(ROBOTS, /userAgent: "\*"/);
  assert.match(ROBOTS, /allow: \["\/", "\/doctors"\]/);
  assert.match(ROBOTS, /\/api\//);
  assert.match(ROBOTS, /sitemap: `\$\{SITE_URL\}\/sitemap\.xml`/);
  assert.match(SITEMAP, /url: SITE_URL/);
  assert.match(SITEMAP, /url: `\$\{SITE_URL\}\/doctors`/);
  assert.match(LAYOUT, /title: "MediChannel · Lanka Care Hospital"/);
  assert.match(NEXT_CONFIG, /X-Robots-Tag/);
  for (const path of ["/login", "/appointments", "/profile", "/admin/:path*"]) {
    assert.ok(NEXT_CONFIG.includes(`"${path}"`), `missing noindex path ${path}`);
  }
  assert.doesNotMatch(ROBOTS + SITEMAP + LAYOUT, /mediclinic-system\.html/);
});
