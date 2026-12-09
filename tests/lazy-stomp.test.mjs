import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const APP_SOURCE = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);
const HTML_SOURCE = readFileSync(
  new URL("../public/mediclinic-system.html", import.meta.url),
  "utf8"
);

function functionSource(name) {
  const start = APP_SOURCE.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} was not found`);

  let depth = 0;
  let started = false;
  for (let i = start; i < APP_SOURCE.length; i += 1) {
    const char = APP_SOURCE[i];
    if (char === "{") {
      depth += 1;
      started = true;
    } else if (char === "}") {
      depth -= 1;
      if (started && depth === 0) {
        return APP_SOURCE.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unterminated function: ${name}`);
}

function makeScript() {
  return {
    src: "",
    async: false,
    handlers: {},
    addEventListener(type, fn) {
      this.handlers[type] = fn;
    },
    remove() {},
  };
}

function makeLoader({ existingScript = null } = {}) {
  const scripts = [];
  const document = {
    querySelector: () => existingScript,
    createElement: () => {
      const script = makeScript();
      scripts.push(script);
      return script;
    },
    head: {
      appendChild: (script) => script,
    },
  };

  const loadStompLibrary = new Function(
    "document",
    "StompJs",
    `let stompLoadPromise = null;\n${functionSource("loadStompLibrary")}\nreturn loadStompLibrary;`
  )(document, undefined);

  return { loadStompLibrary, scripts };
}

test("STOMP is no longer loaded eagerly in the replica HTML", () => {
  assert.doesNotMatch(
    HTML_SOURCE,
    /<script[^>]+src="\/vendor\/stomp\.umd\.min\.js"/
  );
  assert.match(HTML_SOURCE, /\/mediclinic-manager\.js\?v=/);
  assert.match(HTML_SOURCE, /\/mediclinic-app\.js\?v=/);
  assert.ok(
    HTML_SOURCE.indexOf("/mediclinic-manager.js?v=") <
      HTML_SOURCE.indexOf("/mediclinic-app.js?v=")
  );
});

test("realtime setup waits for the lazily injected STOMP script", () => {
  const getRealtime = functionSource("getRealtime");
  assert.match(getRealtime, /await loadStompLibrary\(\)/);
  assert.match(functionSource("loadStompLibrary"), /document\.head\.appendChild\(script\)/);
  assert.match(functionSource("loadStompLibrary"), /script\.src = "\/vendor\/stomp\.umd\.min\.js"/);
});

test("STOMP script is injected once and cached on success", async () => {
  const { loadStompLibrary, scripts } = makeLoader();

  const first = loadStompLibrary();
  const second = loadStompLibrary();

  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, "/vendor/stomp.umd.min.js");
  assert.equal(scripts[0].async, true);

  scripts[0].handlers.load();
  await first;
  await second;
});

test("STOMP load failure allows a retry on the next realtime use", async () => {
  const { loadStompLibrary, scripts } = makeLoader();

  const first = loadStompLibrary();
  scripts[0].handlers.error();
  await assert.rejects(first, /live update library did not load/i);

  const second = loadStompLibrary();
  assert.equal(scripts.length, 2);
  scripts[1].handlers.load();
  await second;
});

test("an existing STOMP script is reused instead of injected again", async () => {
  const existing = makeScript();
  const { loadStompLibrary, scripts } = makeLoader({ existingScript: existing });

  const promise = loadStompLibrary();
  assert.equal(scripts.length, 0);
  assert.ok(existing.handlers.load);

  existing.handlers.load();
  await promise;
});
