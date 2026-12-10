import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const AUTH_COOKIE = readFileSync(
  new URL("../src/lib/auth-cookie.ts", import.meta.url),
  "utf8"
);
const LOGIN_ROUTE = readFileSync(
  new URL("../src/app/api/auth/login/route.ts", import.meta.url),
  "utf8"
);
const REGISTER_ROUTE = readFileSync(
  new URL("../src/app/api/auth/register/route.ts", import.meta.url),
  "utf8"
);
const ME_ROUTE = readFileSync(
  new URL("../src/app/api/auth/me/route.ts", import.meta.url),
  "utf8"
);
const BACKEND_ROUTE = readFileSync(
  new URL("../src/app/api/backend/[...path]/route.ts", import.meta.url),
  "utf8"
);
const API = readFileSync(
  new URL("../src/lib/api.ts", import.meta.url),
  "utf8"
);

test("sign-in stores the JWT in the HttpOnly cookie, not in JavaScript", () => {
  assert.match(LOGIN_ROUTE, /setAuthCookie\(/);
  assert.match(REGISTER_ROUTE, /setAuthCookie\(/);
  assert.doesNotMatch(LOGIN_ROUTE, /token:\s*data\.accessToken/);
  assert.doesNotMatch(REGISTER_ROUTE, /token:\s*login\.accessToken/);
  assert.doesNotMatch(API, /sessionStorage/);
  assert.doesNotMatch(API, /localStorage/);
});

test("the BFF reads the cookie and the frontend sends no bearer token", () => {
  assert.match(ME_ROUTE, /readAuthToken\(request\)/);
  assert.match(BACKEND_ROUTE, /readAuthToken\(request\)/);
  assert.doesNotMatch(ME_ROUTE, /incomingAuth/);
  assert.doesNotMatch(BACKEND_ROUTE, /incomingAuth/);
});

test("the JWT cookie is HttpOnly, Secure in production, and scoped to the host", () => {
  assert.match(AUTH_COOKIE, /httpOnly: true/);
  assert.match(AUTH_COOKIE, /secure: isProduction/);
  assert.match(AUTH_COOKIE, /sameSite: "lax"/);
  assert.match(AUTH_COOKIE, /__Host-medichannel_token/);
  assert.match(AUTH_COOKIE, /SESSION_HINT_COOKIE_NAME, "1"/);
});
