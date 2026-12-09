import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const HTML = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

test("primary navigation accents use only design-system tokens", () => {
  for (const rule of [
    'nav[aria-label="Pages"] a[href="#doctors"]{color:rgba(197,48,48,.8)}',
    'nav[aria-label="Pages"] a[href="#consult"]{color:#276749}',
    'nav[aria-label="Pages"] a[href="#appointments"]{color:#2B7A9E}',
    'nav[aria-label="Pages"] a[href="#index"]{color:#E8734A}',
    'nav[aria-label="Pages"] a[aria-current="page"]{color:#fff!important}',
  ]) {
    assert.ok(HTML.includes(rule), `missing navigation accent rule: ${rule}`);
  }
});

test("accented links are present in the top navigation of every view", () => {
  for (const view of ["doctors", "doctor", "consult", "manager", "admin", "welcome"]) {
    const start = HTML.indexOf(`<section data-view="${view}"`);
    assert.ok(start >= 0, `${view} view was not found`);
    const end = HTML.indexOf("<section data-view=", start + 1);
    const section = HTML.slice(start, end < 0 ? HTML.length : end);

    for (const href of ["#doctors", "#index", "#appointments", "#consult"]) {
      assert.ok(
        section.includes(`<a href="${href}"`),
        `${view} navigation is missing ${href}`
      );
    }
  }
});
