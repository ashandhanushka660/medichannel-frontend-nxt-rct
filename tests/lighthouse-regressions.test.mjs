import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const LANDING = readFileSync(
  new URL("../src/components/common/public-landing.tsx", import.meta.url),
  "utf8"
);

test("the React landing hero references an image shipped in public", () => {
  const imagePath = LANDING.match(/\bsrc="(\/images\/[^"]+)"/)?.[1];
  assert.ok(imagePath, "landing hero image source is missing");
  assert.ok(
    existsSync(new URL(`../public${imagePath}`, import.meta.url)),
    `landing hero image ${imagePath} is missing from public`
  );
});
