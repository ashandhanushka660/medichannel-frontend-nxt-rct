import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const APP = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const HTML = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);
const CONFIG = readFileSync(
  new URL("../next.config.ts", import.meta.url),
  "utf8"
);
const CSS = readFileSync(
  new URL("../public/vendor/mediclinic-tailwind.css", import.meta.url),
  "utf8"
);

function section(view) {
  const start = HTML.indexOf(`<section data-view="${view}"`);
  assert.ok(start >= 0, `${view} section was not found`);
  const end = HTML.indexOf("<section data-view=", start + 1);
  return HTML.slice(start, end < 0 ? HTML.length : end);
}

function bootScript() {
  const start = HTML.indexOf("<script>");
  const end = HTML.indexOf("</script>", start);
  return HTML.slice(start, end);
}

test("pre-paint boot script filters role links before the first paint", () => {
  const boot = bootScript();
  assert.match(boot, /sessionStorage\.getItem\("mc_tab_user"\)/);
  assert.match(boot, /document\.querySelectorAll\("\[data-roles\]"\)\.forEach/);
  assert.match(boot, /raw\.indexOf\("GUEST"\)>=0/);
  assert.match(boot, /link\.hidden=/);
  assert.match(boot, /document\.querySelectorAll\("\[data-guest-only\]"\)\.forEach/);
  assert.match(boot, /item\.hidden=!!role/);

  // The role pass must complete before the nav is revealed and before the
  // app-ready flag that paints the views.
  assert.ok(
    boot.indexOf('dataset.navReady="true"') < boot.indexOf('dataset.appReady="true"'),
    "nav must be ready before app-ready"
  );
});

test("CSP hashes are still generated from the HTML inline scripts", () => {
  assert.match(CONFIG, /inlineScriptHashes/);
  assert.match(CONFIG, /<script\(\?\!\[\^>\]\*\\bsrc=\)/);
  assert.match(CONFIG, /createHash\("sha256"\)/);
});

test("CSS hides role and guest-only items until nav readiness", () => {
  assert.match(
    HTML,
    /body:not\(\[data-nav-ready="true"\]\) \[data-roles\],body:not\(\[data-nav-ready="true"\]\) \[data-guest-only\]\{visibility:hidden!important\}/
  );
  assert.match(HTML, /<body data-app-ready="true">/);
});

test("render applies authoritative roles then reveals the navigation", () => {
  const rolesPass = APP.indexOf('document.querySelectorAll("[data-roles]")');
  const navReady = APP.indexOf('document.body.dataset.navReady = "true"');
  assert.ok(rolesPass >= 0 && navReady > rolesPass, "render must reveal nav after role filtering");
  assert.match(APP, /function hydrateDismissibleNotices\(\)/);
});

test("guest directory shows a large teal permanent Welcome Guest banner with a green booking CTA", () => {
  const doctors = section("doctors");
  const banner = doctors.indexOf("Welcome Guest");
  const hero = doctors.indexOf('aria-labelledby="directory-heading"');
  assert.ok(banner >= 0 && hero > banner, "banner must appear above the directory hero");

  const bannerStart = doctors.lastIndexOf("<section", banner);
  const bannerEnd = doctors.indexOf("</section>", banner);
  assert.ok(bannerStart >= 0 && bannerEnd > banner, "guest banner section was not found");
  const bannerMarkup = doctors.slice(bannerStart, bannerEnd + "</section>".length);

  assert.match(bannerMarkup, /data-guest-only[^>]*class="mc-guest-welcome"/);
  assert.match(bannerMarkup, /aria-labelledby="guest-welcome-heading"/);
  assert.match(bannerMarkup, /id="guest-welcome-heading" class="mc-guest-welcome-title">Welcome Guest<\/h2>/);
  assert.match(bannerMarkup, /You’re browsing the hospital doctor directory\. Log in to book a session\./);
  assert.match(bannerMarkup, /href="#login" class="mc-guest-welcome-cta cta">Log in to book/);
  assert.doesNotMatch(bannerMarkup, /data-dismissible-notice/);
  assert.doesNotMatch(bannerMarkup, /pr-9/);

  const cssStart = HTML.indexOf(".mc-guest-welcome{");
  const cssEnd = HTML.indexOf("body:not([data-nav-ready=", cssStart);
  assert.ok(cssStart >= 0 && cssEnd > cssStart, "guest banner styles were not found");
  const welcomeCss = HTML.slice(cssStart, cssEnd);
  assert.match(welcomeCss, /position:relative/);
  assert.doesNotMatch(welcomeCss, /position:fixed/);
  assert.match(welcomeCss, /min-height:11\.5rem/);
  assert.match(welcomeCss, /font-size:clamp\(2\.25rem,5vw,3\.5rem\)/);
  assert.match(welcomeCss, /linear-gradient\(115deg,var\(--gwc-deep\)/);
  assert.match(welcomeCss, /--gwc-mid:#226583/);
  assert.match(welcomeCss, /\.mc-guest-welcome-cta\{[^}]*border:2px solid #fff;/);
  assert.match(welcomeCss, /\.mc-guest-welcome-cta\{[^}]*background:rgba\(22,163,74,\.75\);color:#fff/);
  assert.match(welcomeCss, /\.mc-guest-welcome-cta:hover\{background:rgba\(21,128,61,\.85\);color:#fff\}/);
  assert.doesNotMatch(welcomeCss, /#7f1d1d|#be123c|#e11d48|#9f1239|color:#226583/);
});

test("staff accounts and doctor patient list carry their informational notices", () => {
  const admin = section("admin");
  assert.match(admin, /data-dismissible-notice="admin-staff-accounts"/);
  assert.match(
    admin,
    /you can edit, deactivate, reset password and delete accounts here\./
  );

  const doctor = section("doctor");
  assert.match(doctor, /data-dismissible-notice="doctor-patient-list"/);
  assert.match(
    doctor,
    /you can view the patients’ sessions and accept or decline them\./
  );
});

test("primary navigation links are larger, bolder and higher contrast", () => {
  const navs = HTML.match(/<nav aria-label="Pages"[\s\S]*?<\/nav>/g) || [];
  assert.equal(navs.length, 9, "every static view should have the Pages nav");

  const links = navs.flatMap(
    (nav) => nav.match(/<a\s[^>]*href="#[^"]+"[^>]*>/g) || []
  );
  assert.ok(links.length >= 80, "expected the full navigation in every view");

  links.forEach((link) => {
    assert.match(link, /text-sm lg:text-base/);
    assert.match(link, /font-extrabold/);
    assert.match(link, /tracking-wide/);
    assert.match(link, /bg-brand text-white|text-ink hover:bg-snow hover:text-brand/);
  });

  assert.ok(CSS.includes(".font-extrabold{font-weight:800}"));
  assert.match(CSS, /\.hover\\:text-brand:hover\{[^}]*color:rgb\(43 122 158/);
  assert.ok(
    CSS.includes(".lg\\:text-base{font-size:1rem;line-height:1.5rem}")
  );
});
