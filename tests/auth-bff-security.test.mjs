import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyWorkspaceSession } from "../src/lib/workspace-session.ts";

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const LOGIN_ROUTE = read("../src/app/api/auth/login/route.ts");
const REGISTER_ROUTE = read("../src/app/api/auth/register/route.ts");
const ME_ROUTE = read("../src/app/api/auth/me/route.ts");
const LOGOUT_ROUTE = read("../src/app/api/auth/logout/route.ts");
const COOKIE_LIB = read("../src/lib/auth-cookie.ts");
const SESSION_HINT_LIB = read("../src/lib/session-cookie.ts");

test("login issues an HttpOnly cookie and never returns the token", () => {
  assert.match(LOGIN_ROUTE, /setAuthCookie\(result, data\.accessToken/);
  assert.doesNotMatch(LOGIN_ROUTE, /token:\s*data\.accessToken/);
  assert.doesNotMatch(LOGIN_ROUTE, /sessionStorage/);
});

test("registration issues an HttpOnly cookie and never returns the token", () => {
  assert.match(REGISTER_ROUTE, /setAuthCookie\(/);
  assert.doesNotMatch(REGISTER_ROUTE, /token:\s*login\.accessToken/);
  assert.doesNotMatch(REGISTER_ROUTE, /sessionStorage/);
});

test("the auth cookie is HttpOnly, Secure in production, and SameSite", () => {
  assert.match(COOKIE_LIB, /httpOnly:\s*true/);
  assert.match(COOKIE_LIB, /secure:\s*isProduction/);
  assert.match(COOKIE_LIB, /sameSite:\s*"lax"/);
  assert.match(COOKIE_LIB, /path:\s*"\/"/);
  assert.match(COOKIE_LIB, /__Host-medichannel_token/);
  assert.match(COOKIE_LIB, /export function setAuthCookie/);
});

test("the session hint is a separate, non-credential cookie", () => {
  assert.match(SESSION_HINT_LIB, /medichannel_session_hint/);
  assert.match(SESSION_HINT_LIB, /export function hasSessionHint/);
  // The hint cookie only ever carries the literal "1"; the token stays in the
  // HttpOnly cookie.
  assert.match(COOKIE_LIB, /SESSION_HINT_COOKIE_NAME, "1"/);
});

test("me authenticates from the cookie only and does not accept a bearer token", () => {
  assert.match(ME_ROUTE, /const token = readAuthToken\(request\)/);
  assert.doesNotMatch(ME_ROUTE, /incomingAuth/);
  assert.doesNotMatch(ME_ROUTE, /x-medichannel-tab/i);
  assert.doesNotMatch(ME_ROUTE, /isTabRequest/);
});

test("logout revokes the cookie session and clears the cookie", () => {
  assert.match(LOGOUT_ROUTE, /const token = readAuthToken\(request\)/);
  assert.match(LOGOUT_ROUTE, /\/api\/v1\/auth\/logout/);
  assert.match(LOGOUT_ROUTE, /clearAuthCookie\(response\)/);
  assert.doesNotMatch(LOGOUT_ROUTE, /incomingAuth/);
});

const WORKSPACE = read("../src/components/common/workspace.tsx");
const WORKSPACE_SESSION = read("../src/lib/workspace-session.ts");
const NAVBAR = read("../src/components/common/navbar.tsx");
const APPLICATIONS = [WORKSPACE, WORKSPACE_SESSION, NAVBAR, read("../src/lib/api.ts")];

test("Workspace without a session hint redirects to /login without calling /api/auth/me", async () => {
  const fetchCalls = [];

  const outcome = await verifyWorkspaceSession({
    expectedRole: "doctor",
    sessionHint: false,
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url, init });
      return new Response(null, { status: 200 });
    },
  });

  assert.deepEqual(outcome, { status: "redirect", destination: "/login" });
  assert.equal(fetchCalls.length, 0);
});

test("Workspace verifies the cookie through /api/auth/me and restores the user", async () => {
  const fetchCalls = [];
  let logged = "";
  const origLog = console.log;
  console.log = (...args) => {
    logged += args.join(" ");
  };

  try {
    const outcome = await verifyWorkspaceSession({
      expectedRole: "manager",
      sessionHint: true,
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url, init });
        return new Response(
          JSON.stringify({
            user: { userId: "u1", email: "m@clinic.lk", role: "MANAGER" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });

    assert.deepEqual(outcome, {
      status: "authenticated",
      role: "manager",
      email: "m@clinic.lk",
    });
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, "/api/auth/me");
    assert.equal(fetchCalls[0].init.cache, "no-store");
    assert.equal(fetchCalls[0].init.credentials, "same-origin");
    assert.equal(fetchCalls[0].init.headers, undefined);
    assert.equal(logged.includes("secret"), false);
  } finally {
    console.log = origLog;
  }

  for (const source of APPLICATIONS) {
    assert.doesNotMatch(source, /localStorage\.(setItem|getItem|removeItem)/);
    assert.doesNotMatch(source, /sessionStorage/);
    assert.doesNotMatch(source, /mc_tab_token/);
    assert.doesNotMatch(source, /X-Medichannel-Tab/i);
    assert.doesNotMatch(source, /document\.cookie/);
  }
  assert.match(WORKSPACE, /!sessionRole/);
});

test("Workspace HTTP 401 redirects to /login", async () => {
  const outcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    sessionHint: true,
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
  });

  assert.deepEqual(outcome, { status: "redirect", destination: "/login" });
});

test("Workspace role mismatch redirects to the authenticated role dashboard and HTTP 403 returns error", async () => {
  const mismatchOutcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    sessionHint: true,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          user: { userId: "d1", email: "d@clinic.lk", role: "DOCTOR" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      ),
  });
  assert.deepEqual(mismatchOutcome, {
    status: "redirect",
    destination: "/doctor/dashboard",
  });

  const forbiddenOutcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    sessionHint: true,
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.deepEqual(forbiddenOutcome, { status: "error", message: "Forbidden" });
});

test("Workspace and public navigation log out through the cookie", () => {
  assert.match(WORKSPACE, /fetch\("\/api\/auth\/logout"/);
  assert.match(WORKSPACE, /credentials: "same-origin"/);
  assert.match(NAVBAR, /fetch\("\/api\/auth\/me"/);
  assert.match(NAVBAR, /fetch\("\/api\/auth\/logout"/);
  assert.match(NAVBAR, /hasSessionHint\(\)/);
});
