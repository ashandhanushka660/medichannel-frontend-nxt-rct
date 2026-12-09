import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SESSION_ROUTE = readFileSync(
  new URL("../src/app/api/auth/me/route.ts", import.meta.url),
  "utf8"
);
const API_CLIENT = readFileSync(
  new URL("../src/lib/api.ts", import.meta.url),
  "utf8"
);
const WORKSPACE = readFileSync(
  new URL("../src/components/common/workspace.tsx", import.meta.url),
  "utf8"
);
const LOGIN = readFileSync(
  new URL("../src/app/login/page.tsx", import.meta.url),
  "utf8"
);

test("expired access tokens return users to login with their page preserved", () => {
  assert.match(API_CLIENT, /response\.status === 401/);
  assert.match(API_CLIENT, /sessionExpiredLoginUrl\(\)/);
  assert.doesNotMatch(WORKSPACE, /expiryTimer|expires in about one minute/);
  assert.match(LOGIN, /access tokens currently expire 15 minutes after sign-in/i);
  assert.match(LOGIN, /safeReturnPath\(/);
  assert.match(SESSION_ROUTE, /expiresAt: tokenExpiry\(token\)/);
});
