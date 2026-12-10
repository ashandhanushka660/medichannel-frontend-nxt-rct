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

test("a copied URL cannot restore a session from another browser context", () => {
  // Sign-in no longer writes a cookie that a different context could reuse.
  assert.doesNotMatch(LOGIN_ROUTE, /setAuthCookie/);
  assert.doesNotMatch(REGISTER_ROUTE, /setAuthCookie/);

  // The BFF ignores ambient cookies for tab requests.
  assert.match(ME_ROUTE, /isTabRequest \? null : readAuthToken\(request\)/);
  assert.match(BACKEND_ROUTE, /isTabRequest \? null : readAuthToken\(request\)/);
  assert.match(
    AUTH_COOKIE,
    /SESSION_HINT_COOKIE_NAME = "medichannel_session_hint"/
  );
});
