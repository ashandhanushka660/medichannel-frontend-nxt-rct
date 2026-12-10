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

test("login returns a tab token and issues no auth cookie", () => {
  assert.match(LOGIN_ROUTE, /token:\s*data\.accessToken/);
  assert.doesNotMatch(LOGIN_ROUTE, /setAuthCookie/);
});

test("registration returns a tab token and issues no auth cookie", () => {
  assert.match(REGISTER_ROUTE, /token:\s*login\.accessToken/);
  assert.doesNotMatch(REGISTER_ROUTE, /setAuthCookie/);
});

test("me ignores ambient cookies for tab requests and requires a bearer token", () => {
  assert.match(ME_ROUTE, /x-medichannel-tab/);
  assert.match(ME_ROUTE, /isTabRequest \? null : readAuthToken\(request\)/);
  assert.match(ME_ROUTE, /incomingAuth/);
});

test("auth cookie library only clears legacy cookies", () => {
  assert.doesNotMatch(COOKIE_LIB, /export function setAuthCookie/);
  assert.match(COOKIE_LIB, /export function clearAuthCookie/);
});

test("logout revokes the tab token on the backend", () => {
  assert.match(LOGOUT_ROUTE, /incomingAuth/);
  assert.match(LOGOUT_ROUTE, /\/api\/v1\/auth\/logout/);
  assert.match(LOGOUT_ROUTE, /clearAuthCookie\(response\)/);
});

const WORKSPACE = read("../src/components/common/workspace.tsx");
const WORKSPACE_SESSION = read("../src/lib/workspace-session.ts");
const NAVBAR = read("../src/components/common/navbar.tsx");

test("Workspace missing mc_tab_token redirects to /login without calling /api/auth/me", async () => {
  const fetchCalls = [];
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    removeItem: (key) => store.delete(key),
  };

  const outcome = await verifyWorkspaceSession({
    expectedRole: "doctor",
    storage,
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url, init });
      return new Response(null, { status: 200 });
    },
  });

  assert.deepEqual(outcome, { status: "redirect", destination: "/login" });
  assert.equal(fetchCalls.length, 0);
});

test("Workspace sends Bearer mc_tab_token, X-Medichannel-Tab: 1, no-store, restores user, and never logs or writes localStorage/cookies", async () => {
  const token = "secret-tab-jwt-token";
  const store = new Map([["mc_tab_token", token]]);
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    removeItem: (key) => store.delete(key),
  };
  const fetchCalls = [];
  const logged = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  console.log = (...args) => logged.push(args.join(" "));
  console.warn = (...args) => logged.push(args.join(" "));
  console.error = (...args) => logged.push(args.join(" "));

  try {
    const outcome = await verifyWorkspaceSession({
      expectedRole: "manager",
      storage,
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url, init });
        return new Response(
          JSON.stringify({ user: { userId: "u1", email: "m@clinic.lk", role: "MANAGER" } }),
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
    assert.equal(fetchCalls[0].init.headers.Authorization, `Bearer ${token}`);
    assert.equal(fetchCalls[0].init.headers["X-Medichannel-Tab"], "1");
    assert.equal(logged.some((entry) => entry.includes(token)), false);
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;
  }

  assert.doesNotMatch(WORKSPACE, /localStorage\.(setItem|getItem|removeItem)/);
  assert.doesNotMatch(WORKSPACE_SESSION, /localStorage\.(setItem|getItem|removeItem)/);
  assert.doesNotMatch(WORKSPACE, /document\.cookie/);
  assert.doesNotMatch(WORKSPACE_SESSION, /document\.cookie/);
  assert.match(WORKSPACE, /!sessionRole/);
});

test("Workspace HTTP 401 clears tab state and redirects to /login", async () => {
  const store = new Map([
    ["mc_tab_token", "expired-token"],
    ["mc_tab_user", JSON.stringify({ role: "ADMIN" })],
  ]);
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    removeItem: (key) => store.delete(key),
  };

  const outcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    storage,
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
  });

  assert.deepEqual(outcome, { status: "redirect", destination: "/login" });
  assert.equal(store.has("mc_tab_token"), false);
  assert.equal(store.has("mc_tab_user"), false);
});

test("Workspace role mismatch redirects to the authenticated role dashboard and HTTP 403 returns error", async () => {
  const store = new Map([["mc_tab_token", "valid-token"]]);
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    removeItem: (key) => store.delete(key),
  };

  const mismatchOutcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    storage,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ user: { userId: "d1", email: "d@clinic.lk", role: "DOCTOR" } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      ),
  });
  assert.deepEqual(mismatchOutcome, { status: "redirect", destination: "/doctor/dashboard" });

  const forbiddenOutcome = await verifyWorkspaceSession({
    expectedRole: "admin",
    storage,
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.deepEqual(forbiddenOutcome, { status: "error", message: "Forbidden" });
});

test("Workspace logout still forwards Bearer token to /api/auth/logout", () => {
  assert.match(WORKSPACE, /sessionStorage\.getItem\("mc_tab_token"\)/);
  assert.match(WORKSPACE, /fetch\("\/api\/auth\/logout"/);
  assert.match(WORKSPACE, /sessionStorage\.removeItem\("mc_tab_token"\)/);
  assert.match(WORKSPACE, /sessionStorage\.removeItem\("mc_tab_user"\)/);
});

test("public navigation restores and logs out the active tab session", () => {
  assert.match(NAVBAR, /sessionStorage\.getItem\("mc_tab_token"\)/);
  assert.match(NAVBAR, /headers\.Authorization = `Bearer \$\{token\}`/);
  assert.match(NAVBAR, /headers\["X-Medichannel-Tab"\] = "1"/);
  assert.match(NAVBAR, /fetch\("\/api\/auth\/me", \{[\s\S]*?headers,[\s\S]*?\}\)/);
  assert.match(NAVBAR, /fetch\("\/api\/auth\/logout", \{[\s\S]*?headers,[\s\S]*?\}\)/);
  assert.match(NAVBAR, /sessionStorage\.removeItem\("mc_tab_token"\)/);
  assert.match(NAVBAR, /sessionStorage\.removeItem\("mc_tab_user"\)/);
});
