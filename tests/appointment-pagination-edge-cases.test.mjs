import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const APP_SOURCE = readFileSync(
  new URL("../public/mediclinic-app.js", import.meta.url),
  "utf8"
);

function functionSource(name) {
  const start = APP_SOURCE.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `${name} was not found`);

  const bodyStart = APP_SOURCE.indexOf("{", APP_SOURCE.indexOf(")", start));
  let depth = 0;
  for (let i = bodyStart; i < APP_SOURCE.length; i += 1) {
    const char = APP_SOURCE[i];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return APP_SOURCE.slice(start, i + 1);
    }
  }
  throw new Error(`Unterminated function: ${name}`);
}

function makeNode() {
  return {
    hidden: false,
    textContent: "",
    children: [],
    classList: {
      add() {},
      remove() {},
      toggle() {},
    },
    replaceChildren(...nodes) {
      this.children = nodes;
    },
  };
}

function makeHarness({ active = [], historyPages = [], historyCalls = [] } = {}) {
  const nodes = new Map();
  const document = {
    querySelector: (selector) => {
      if (!nodes.has(selector)) nodes.set(selector, makeNode());
      return nodes.get(selector);
    },
  };

  const state = {
    S: undefined,
    appointmentsReload: {
      timer: null,
      inFlight: false,
      pending: false,
      refreshActive: false,
      refreshHistory: false,
      page: null,
      silent: false,
    },
    activeAppointments: [],
    appointmentHistory: [],
    appointmentHistoryPage: { page: 3, size: 100, totalPages: 2 },
    appointments: [],
    appointmentsLoaded: false,
    appointmentsPage: 3,
  };

  const calls = {
    history: historyCalls,
    render: [],
    pagination: [],
    queue: [],
  };

  let pageIndex = 0;
  const MC = {
    myActiveAppointments: async () => active,
    myAppointmentHistory: async (params) => {
      calls.history.push(params);
      const page = historyPages[pageIndex];
      pageIndex += 1;
      if (page instanceof Error) throw page;
      return page;
    },
  };

  const normalizeAppointmentsResponse = (response) => {
    if (Array.isArray(response)) {
      return {
        content: response,
        page: 0,
        size: response.length || 25,
        totalElements: response.length,
        totalPages: 1,
      };
    }
    return response;
  };

  const defaultAppointmentsPage = () => ({
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 1,
    first: true,
    last: true,
  });

  const loadAppointments = new Function(
    "S",
    "state",
    "MC",
    "document",
    "hideQueue",
    "normalizeAppointmentsResponse",
    "setLoadingStatus",
    "setLoadedStatus",
    "renderAppointments",
    "renderAppointmentsPagination",
    "refreshPatientQueue",
    "defaultAppointmentsPage",
    "handleSessionExpired",
    `${functionSource("loadAppointments")}\nreturn loadAppointments;`
  )(
    { role: "CUSTOMER" },
    state,
    MC,
    document,
    () => {},
    normalizeAppointmentsResponse,
    () => {},
    () => {},
    (list) => calls.render.push(list),
    (total) => calls.pagination.push(total),
    async (list) => calls.queue.push(list),
    defaultAppointmentsPage,
    () => {}
  );

  return { calls, document, loadAppointments, nodes, state };
}

const historyPage = (content, totalPages = 1) => ({
  content,
  page: 0,
  size: 100,
  totalElements: content.length,
  totalPages,
});

test("explicit appointment page survives a fresh full-history load", async () => {
  const active = [{ appointmentId: "active-1" }];
  const history = Array.from({ length: 40 }, (_, i) => ({
    appointmentId: `history-${i}`,
  }));
  const h = makeHarness({
    active,
    historyPages: [historyPage(history)],
  });

  await h.loadAppointments({ page: 1 });

  assert.deepEqual(h.calls.history, [{ page: 0, size: 100 }]);
  assert.equal(h.calls.render[0].length, 41);
  assert.equal(h.state.appointmentsPage, 1);
  assert.equal(h.state.appointmentsLoaded, true);
});

test("silent appointments refresh clamps a stale page index", async () => {
  const h = makeHarness({
    historyPages: [historyPage([{ appointmentId: "only-one" }])],
  });

  await h.loadAppointments({ silent: true });

  assert.equal(h.state.appointmentsPage, 0);
  assert.equal(h.state.appointments[0].appointmentId, "only-one");
});

test("fresh appointments load resets a stale page index to zero", async () => {
  const h = makeHarness({
    historyPages: [historyPage(Array.from({ length: 25 }, (_, i) => ({ appointmentId: `a-${i}` })))],
  });

  await h.loadAppointments();

  assert.equal(h.state.appointmentsPage, 0);
  assert.equal(h.calls.pagination[0], 25);
});

test("failed later history page resets pagination and shows the error", async () => {
  const failure = new Error("History page unavailable");
  const h = makeHarness({
    historyPages: [historyPage([{ appointmentId: "partial" }], 2), failure],
  });

  await h.loadAppointments({ page: 2 });

  assert.equal(h.calls.history.length, 2);
  assert.equal(h.state.appointmentsPage, 0);
  assert.equal(h.state.appointmentHistoryPage.page, 0);
  assert.equal(h.document.querySelector("[data-appointments-status]").textContent, failure.message);
  assert.deepEqual(
    h.document.querySelector("[data-appointments-list]").children,
    []
  );
  assert.equal(h.document.querySelector("[data-appointments-empty]").hidden, true);
});
