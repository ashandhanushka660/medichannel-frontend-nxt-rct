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
    assert(
      response.status === 200,
      "React welcome page is served directly at the root URL"
    );
    assert(
      text.includes("Your doctor,") &&
        text.includes("Hospital doctors") &&
        text.includes("Notices &amp; announcements"),
      "welcome page includes the reference content"
    );
    assert(
      !text.includes("mediclinic-system.html"),
      "welcome page does not expose a legacy HTML URL"
    );
    const legacy = await request("/mediclinic-system.html");
    assert(
      [301, 302, 303, 307, 308].includes(legacy.response.status) &&
        legacy.response.headers.get("location") === "/",
      "legacy HTML URL redirects to the React root"
    );
    const doctors = await request("/doctors");
    assert(doctors.response.status === 200, "doctor directory has a direct React route");
    const notices = await request("/notices");
    assert(notices.response.status === 200, "hospital notices have a direct React route");
    const login = await request("/login");
    assert(login.response.status === 200, "login has a direct React route");
    const legacyScript = await request("/mediclinic-app.js");
    assert(
      [301, 302, 303, 307, 308].includes(legacyScript.response.status) &&
        legacyScript.response.headers.get("location") === "/",
      "legacy app script URL redirects instead of serving vanilla JavaScript"
    );
  }

  console.log("\nReact application");
  {
    const { response, text } = await request("/mediclinic-system.html");
    assert(response.status === 200, "app HTML returns 200");
    assert(
      text.includes("/vendor/mediclinic-tailwind.css?v="),
      "compiled Tailwind CSS is self-hosted"
    );
    assert(
      !text.includes("cdn.tailwindcss.com"),
      "no third-party Tailwind CDN reference"
    );
    assert(
      text.includes("/mediclinic-app.js?v="),
      "application script is versioned"
    );
    assert(
      text.includes("data-patient-queue-card"),
      "welcome queue card is present"
    );
    assert(text.includes("data-guest-only"), "guest-only controls are present");
    assert(
      text.includes("data-home-dashboard"),
      "dashboard control is present"
    );
    assert(
      text.includes('id="index-range"') &&
        text.includes('id="manager-session-range"'),
      "week-by-week Sessions for selectors are present"
    );
    assert(
      !text.includes("bcrypt") && !text.includes("AES-256-GCM"),
      "no unverifiable crypto claims in the frontend"
    );
    const versions = [
      ...text.matchAll(
        /\/(?:vendor\/mediclinic-tailwind\.css|images\/hero-doctor-1000\.jpg|mediclinic-(?:api|manager|app)\.js)\?v=([^"']+)/g
      ),
    ].map((match) => match[1]);
    assert(
      versions.length === 5 && new Set(versions).size === 1,
      "all versioned static assets share one cache-busting version"
    );
    assert(
      text.includes('<main id="main-content" tabindex="-1"'),
      "skip link has a static main-content target"
    );
    assert(
      text.includes('meta[name="robots"]') &&
        text.includes('meta.setAttribute("content","noindex,nofollow")'),
      "private hash routes request noindex while the public page remains indexable"
    );
    assert(!text.includes("<iframe"), "no iframes in the static app");
    const brandLinks =
      text.match(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*?MediChannel[\s\S]*?<\/a>/g) ||
      [];
    assert(
      brandLinks.length >= 9 &&
        brandLinks.every((link) => link.includes('href="#welcome"')),
      "every logo and app-name link returns to the welcome screen"
    );
    for (const view of ["login", "register"]) {
      const chunk = text.match(
        new RegExp(`<section data-view="${view}"[\\s\\S]*?</section>`)
      );
      assert(
        Boolean(chunk) &&
          chunk[0].includes("lg:grid-cols-2") &&
          chunk[0].includes("<aside") &&
          chunk[0].includes('bg-gradient-to-br from-brand') &&
          !chunk[0].includes("Demo accounts (prototype only)"),
        `${view} uses the split promo layout on large screens`
      );
    }
  }

  console.log("\nSecurity headers");
  {
    const { response } = await request("/");
    const csp = response.headers.get("content-security-policy") || "";
    assert(csp.includes("default-src 'self'"), "CSP defaults to same origin");
    assert(csp.includes("script-src 'self'"), "CSP allows only same-origin scripts");
    assert(
      csp.includes("'sha256-"),
      "CSP includes the hash for the inline view-selection script"
    );
    assert(
      !csp.includes("cdn.tailwindcss.com"),
      "CSP does not trust the Tailwind CDN"
    );
    assert(
      csp.includes("frame-ancestors 'none'"),
      "CSP blocks framing"
    );
    assert(
      csp.includes("object-src 'none'"),
      "CSP blocks plugins/objects"
    );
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

  console.log("\nLegacy route deprecation");
  {
    const apiScript = await request("/mediclinic-api.js");
    assert(
      [301, 302, 303, 307, 308].includes(apiScript.response.status) &&
        apiScript.response.headers.get("location") === "/",
      "legacy API script is not served"
    );
    const managerScript = await request("/mediclinic-manager.js");
    assert(
      (app.response.headers.get("cache-control") || "").includes(
        "immutable"
      ),
      "versioned app script is immutable"
    );

    const font = await request("/fonts/plus-jakarta-sans-latin.woff2");
    assert(
      (font.response.headers.get("cache-control") || "").includes("immutable"),
      "local font is immutable"
    );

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
      robots.text.includes("mediclinic-system.html") &&
        robots.text.includes("sitemap.xml"),
      "robots.txt points crawlers to the public app and sitemap"
    );

    const sitemap = await request("/sitemap.xml");
    assert(sitemap.response.status === 200, "sitemap.xml is served");
    assert(
      sitemap.text.includes("https://app.medichannel.dpdns.org/mediclinic-system.html"),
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

    const { response } = await request("/");
    const csp = response.headers.get("content-security-policy") || "";
    const websocketOrigin = new URL(body.websocketUrl).origin;
    const connectSrc = csp
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("connect-src "));
    const allowedOrigins = connectSrc ? connectSrc.split(/\s+/).slice(1) : [];

    assert(
      allowedOrigins.includes(websocketOrigin),
      "CSP allows the configured realtime WebSocket origin"
    );
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error("\nSmoke tests crashed:", error);
  process.exit(1);
});
