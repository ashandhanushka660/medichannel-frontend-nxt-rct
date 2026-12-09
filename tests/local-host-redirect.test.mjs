import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PROXY = readFileSync(
  new URL("../src/proxy.ts", import.meta.url),
  "utf8"
);

test("development requests on 127.0.0.1 redirect to the canonical localhost host", () => {
  assert.match(PROXY, /process\.env\.NODE_ENV === "development"/);
  assert.match(PROXY, /request\.headers\.get\("host"\)/);
  assert.ok(PROXY.includes("/^127\\.0\\.0\\.1(?::\\d+)?$/i.test(requestHost)"));
  assert.match(PROXY, /url\.hostname = "localhost"/);
  assert.match(PROXY, /http-equiv="refresh"/);
  assert.match(PROXY, /localhost<\/a>/);
});
