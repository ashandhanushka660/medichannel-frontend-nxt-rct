import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const LANDING = readFileSync(
  new URL("../src/components/common/public-landing.tsx", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("the welcome page explains how the service works in pages", () => {
  assert.ok(LANDING.includes("HOW_IT_WORKS_PAGES"));
  assert.ok(LANDING.includes("How it works"));
  assert.ok(LANDING.includes("Book in minutes"));
  assert.ok(LANDING.includes("Follow your queue"));
  assert.ok(LANDING.includes("Talk to a doctor"));
});

test("the how it works section is pageable and announces the active page", () => {
  assert.ok(LANDING.includes("setHowPage"));
  assert.ok(LANDING.includes("aria-live=\"polite\""));
  assert.ok(LANDING.includes("aria-current"));
  assert.ok(LANDING.includes("Previous"));
  assert.ok(LANDING.includes("Next"));
  assert.ok(LANDING.includes("landing-how__pager"));
});

test("the how it works cards and pager are styled", () => {
  assert.ok(CSS.includes(".landing-how__pager-button"));
  assert.ok(CSS.includes(".landing-how__pager-button--page.is-active"));
  assert.ok(CSS.includes(".landing-step-card"));
});
