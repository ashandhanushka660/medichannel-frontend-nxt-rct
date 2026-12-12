#!/usr/bin/env node
/**
 * Black-box smoke tests for the MediChannel frontend.
 *
 * Start the app first, then run:
 *   SMOKE_BASE_URL=http://localhost:3000 npm run test:smoke
 */

const baseUrl = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(
  /\/$/,
  ""
);

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL ${message}`);
  }
}

async function request(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
    ...init,
  });
  const text = await response.text();
  return { response, text };
}

async function main() {
  console.log(`MediChannel smoke tests → ${baseUrl}\n`);

  console.log("Routing");
  {
    const { response, text } = await request("/");
    assert(response.status === 200, "root serves the React application");
    assert(
      text.includes("MediChannel"),
      "root response contains the application shell"
    );
    assert(
      !text.includes("mediclinic-system.html") &&
        !text.includes("/mediclinic-app.js"),
      "root response does not reference the removed legacy bundle"
    );

    const legacy = await request("/mediclinic-system.html");
    assert(
      [404, 410].includes(legacy.response.status),
      "the legacy HTML bundle is no longer served"
    );
  }

  console.log("\nSecurity headers");
  {
    const { response } = await request("/");
    assert(
      response.headers.get("x-frame-options") === "DENY",
      "X-Frame-Options is DENY"
    );
    assert(
      response.headers.get("x-content-type-options") === "nosniff",
      "MIME sniffing is disabled"
    );
    assert(
      response.headers.get("cross-origin-opener-policy") === "same-origin",
      "COOP is same-origin"
    );
    assert(
      response.headers.get("cross-origin-resource-policy") === "same-origin",
      "CORP is same-origin"
    );
  }

  console.log("\nAsset caching");
  {
    const root = await request("/");
    const fontPath = root.text.match(
      /\/_next\/static\/(?:immutable\/)?media\/[^"']+\.woff2/
    )?.[0];
    assert(Boolean(fontPath), "the page preloads a self-hosted font");
    if (fontPath) {
      const font = await request(fontPath);
      assert(
        (font.response.headers.get("cache-control") || "").includes(
          "immutable"
        ),
        "local font is immutable"
      );
    }

    const image = await request("/images/hero-doctor-1000.jpg");
    assert(
      (image.response.headers.get("cache-control") || "").includes("immutable"),
      "hero image is immutable"
    );
  }

  console.log("\nAPI and CSRF protections");
  {
    const me = await request("/api/auth/me");
    assert(me.response.status === 401, "session endpoint rejects anonymous users");
    assert(
      (me.response.headers.get("cache-control") || "").includes("no-store"),
      "session responses are never cached"
    );

    const csrf = await request("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ email: "a@b.test", password: "x" }),
    });
    assert(
      csrf.response.status === 403,
      "cross-origin login attempts are rejected"
    );

    const wake = await request("/api/backend/wake", {
      signal: AbortSignal.timeout(35_000),
    });
    assert(
      [200, 503].includes(wake.response.status),
      "wake endpoint reports a backend state"
    );
    assert(
      (wake.response.headers.get("cache-control") || "").includes("no-store"),
      "wake responses are never cached"
    );
  }

  console.log("\nSearch and discovery");
  {
    const robots = await request("/robots.txt");
    assert(robots.response.status === 200, "robots.txt is served");
    assert(
      robots.text.includes("/doctors") &&
        robots.text.includes("sitemap.xml"),
      "robots.txt allows the public directory and points to the sitemap"
    );

    const sitemap = await request("/sitemap.xml");
    assert(sitemap.response.status === 200, "sitemap.xml is served");
    assert(
      sitemap.text.includes("https://app.medichannel.dpdns.org/doctors"),
      "sitemap uses the canonical production URL"
    );

    const directory = await request("/api/backend/public/doctors");
    assert(
      directory.response.status === 200 &&
        Array.isArray(JSON.parse(directory.text || "[]")),
      "public guest doctor directory is reachable"
    );

    const sessions = await request("/api/backend/sessions");
    assert(
      sessions.response.status === 200,
      "public session search is reachable"
    );
    const sessionList = JSON.parse(sessions.text || "[]");
    assert(Array.isArray(sessionList), "session search returns a list");

    if (sessionList.length > 0) {
      const day = sessionList[0].sessionDate;
      const ranged = await request(
        `/api/backend/sessions?from=${day}&to=${day}`
      );
      const rangedList = JSON.parse(ranged.text || "[]");
      assert(
        ranged.response.status === 200 &&
          Array.isArray(rangedList) &&
          rangedList.length > 0 &&
          rangedList.every((session) => session.sessionDate === day),
        `inclusive from/to filters sessions to ${day}`
      );
    }

    const filtered = await request(
      "/api/backend/sessions?q=dr&consultationType=ONLINE"
    );
    assert(
      filtered.response.status === 200,
      "session search accepts a doctor query and consultation type"
    );

    const specialisations = await request("/api/backend/specialisations");
    assert(
      specialisations.response.status === 200 &&
        Array.isArray(JSON.parse(specialisations.text || "[]")),
      "specialisation list is available to the search filter"
    );
  }

  console.log("\nAnonymous access is denied");
  {
    const appointmentId = "00000000-0000-0000-0000-000000000000";

    const booking = await request("/api/backend/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: appointmentId,
        reasonForVisit: "Smoke test booking attempt",
      }),
    });
    assert(
      [401, 403].includes(booking.response.status),
      "anonymous booking is rejected"
    );

    const chat = await request(
      "/api/backend/appointments/" + appointmentId + "/chat/messages"
    );
    assert(
      [401, 403].includes(chat.response.status),
      "anonymous chat history is rejected"
    );

    const ticket = await request("/api/backend/auth/ws-ticket", {
      method: "POST",
    });
    assert(
      [401, 403].includes(ticket.response.status),
      "anonymous WebSocket tickets are rejected"
    );
  }

  console.log("\nRealtime configuration");
  {
    const config = await request("/api/realtime/config");
    assert(config.response.status === 200, "realtime config is available");
    const body = JSON.parse(config.text || "{}");
    assert(
      typeof body.websocketUrl === "string" &&
        /^wss?:\/\//.test(body.websocketUrl),
      "realtime config exposes a ws/wss endpoint"
    );
    assert(
      (config.response.headers.get("cache-control") || "").includes("no-store"),
      "realtime config is never cached"
    );
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error("\nSmoke tests crashed:", error);
  process.exit(1);
});
