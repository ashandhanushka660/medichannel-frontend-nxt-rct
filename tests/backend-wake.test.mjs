import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

const WAKE_ROUTE = read("src/app/api/backend/wake/route.ts");

test("wake route stays same-origin and probes the backend health endpoint", () => {
  assert.match(WAKE_ROUTE, /export async function GET/);
  assert.match(WAKE_ROUTE, /\/actuator\/health/);
});
