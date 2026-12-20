import test from "node:test";
import assert from "node:assert/strict";
import { createAnalytics, sanitizeProps } from "../js/analytics.js";
import { handleRequest, sanitizeEvent } from "../analytics/worker.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

function makeClient(overrides = {}) {
  const sent = [];
  const local = fakeStorage();
  const session = fakeStorage();
  let clock = Date.parse("2026-12-21T00:00:00Z");
  const analytics = createAnalytics({
    endpoint: "https://analytics.example.test/events",
    localStorage: local,
    sessionStorage: session,
    navigator: {},
    location: { pathname: "/", hostname: "garchordlab.com", search: "?utm_source=Threads&utm_campaign=Launch_1&secret=x" },
    document: { referrer: "https://www.threads.com/@someone/post/123?x=1", documentElement: { lang: "ja" } },
    innerWidth: 390,
    cryptoObj: globalThis.crypto,
    now: () => clock,
    fetchFn: async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; },
    ...overrides,
  });
  return { analytics, sent, local, session, advance: (ms) => { clock += ms; } };
}

test("sanitizeProps drops chord names and content, keeps coarse props", () => {
  assert.deepEqual(
    sanitizeProps("chord_add", { chord: "Cmaj7", instrument: "guitar", name: "x", memo: "y" }),
    { instrument: "guitar" });
  assert.deepEqual(
    sanitizeProps("progression_save", { saved_count: 7, progression: ["C", "G"] }),
    { saved_count_bucket: "6-20" });
  assert.equal(sanitizeProps("purchase_completed", { amount: 100 }), null);
  assert.deepEqual(sanitizeProps("tab_view", { tab: "evil" }), {});
  for (const tab of ["search", "scale", "fretboard"]) {
    assert.deepEqual(sanitizeProps("tab_view", { tab }), { tab });
  }
  assert.deepEqual(
    sanitizeProps("instrument_switch", { tab: "search", instrument: "score" }),
    { tab: "search", instrument: "score" });
});

test("client sends session_start + page_view with anonymous IDs, no content", async () => {
  const { analytics, sent } = makeClient();
  analytics.track("page_view", {});
  analytics.track("chord_add", { chord: "F#m7b5", instrument: "piano" });
  analytics.track("feedback_send", { category: "bug", message: "secret", email: "a@b.c" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(sent.map((e) => e.event_name), ["session_start", "page_view", "chord_add", "feedback_send"]);
  const text = JSON.stringify(sent);
  for (const forbidden of ["F#m7b5", "secret", "a@b.c", "post/123", "secret=x"]) {
    assert.ok(!text.includes(forbidden), `leaked ${forbidden}`);
  }
  assert.equal(sent[1].is_new_visitor, true);
  assert.equal(sent[1].referrer_domain, "www.threads.com");
  assert.equal(sent[1].utm_source, "threads");
  assert.equal(sent[1].utm_campaign, "launch_1");
  assert.equal(sent[1].device_class, "mobile");
  assert.match(sent[1].visitor_id, /^[0-9a-f-]{36}$/);
  assert.equal(sent[2].props.instrument, "piano");
  assert.deepEqual(sent[3].props, { category: "bug" });
});

test("empty endpoint sends nothing and creates no visitor ID", async () => {
  const { analytics, sent, local } = makeClient({ endpoint: "" });
  assert.equal(analytics.track("page_view", {}), false);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(sent.length, 0);
  assert.equal(local.map.size, 0);
});

test("opt-out and DNT stop sending; opt-out deletes local IDs", async () => {
  const a = makeClient();
  a.analytics.track("page_view", {});
  a.analytics.setOptOut(true);
  assert.equal(a.analytics.track("page_view", {}), false);
  assert.equal(a.local.getItem("gar-analytics-visitor-id"), null);
  const b = makeClient({ navigator: { doNotTrack: "1" } });
  assert.equal(b.analytics.track("page_view", {}), false);
  const c = makeClient({ navigator: { globalPrivacyControl: true } });
  assert.equal(c.analytics.track("page_view", {}), false);
});

test("session rotates after 30 minutes idle, visitor stays for retention", async () => {
  const { analytics, sent, advance } = makeClient();
  analytics.track("page_view", {});
  advance(31 * 60 * 1000);
  analytics.track("page_view", {});
  await new Promise((r) => setTimeout(r, 0));
  const sessions = sent.filter((e) => e.event_name === "session_start");
  assert.equal(sessions.length, 2);
  assert.notEqual(sessions[0].session_id, sessions[1].session_id);
  assert.equal(sessions[0].visitor_id, sessions[1].visitor_id);
  assert.equal(sessions[1].is_new_visitor, false);
});

// ---- Worker ----

function fakeDb() {
  const inserts = [];
  return {
    inserts,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first: async () => ({ n: 0 }),
            run: async () => { inserts.push({ sql, args }); return { success: true }; },
          };
        },
      };
    },
  };
}

function workerRequest(body, headers = {}) {
  const req = new Request("https://analytics.example.test/events", {
    method: "POST",
    headers: { Origin: "https://garchordlab.com", "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  Object.defineProperty(req, "cf", { value: { country: "JP" } });
  return req;
}

const VALID = {
  event_id: "11111111-1111-4111-8111-111111111111",
  visitor_id: "22222222-2222-4222-8222-222222222222",
  session_id: "33333333-3333-4333-8333-333333333333",
  event_name: "chord_add",
  page_path: "/",
  language: "ja",
  referrer_domain: "www.threads.com",
  utm_source: "threads",
  device_class: "mobile",
  props: { instrument: "guitar", chord: "Cmaj7", memo: "secret" },
};

test("worker stores hashed IDs and coarse props only", async () => {
  const db = fakeDb();
  const res = await handleRequest(workerRequest(VALID), { DB: db, ANALYTICS_SALT: "test-salt" });
  assert.equal(res.status, 204);
  assert.equal(db.inserts.length, 1);
  const { sql, args } = db.inserts[0];
  assert.match(sql, /INSERT OR IGNORE/);
  const stored = JSON.stringify(args);
  for (const forbidden of ["Cmaj7", "secret", VALID.visitor_id, VALID.session_id, "Mozilla"]) {
    assert.ok(!stored.includes(forbidden), `stored ${forbidden}`);
  }
  assert.ok(args.includes("JP"));
  assert.ok(args.includes("guitar"));
});

test("worker rejects bad origin, unknown events, oversize and bots", async () => {
  const env = { DB: fakeDb(), ANALYTICS_SALT: "s" };
  assert.equal((await handleRequest(
    workerRequest(VALID, { Origin: "https://evil.example" }), env)).status, 403);
  assert.equal((await handleRequest(
    workerRequest({ ...VALID, event_name: "purchase_completed" }), env)).status, 400);
  assert.equal((await handleRequest(
    workerRequest("x".repeat(5000)), env)).status, 413);
  const bot = await handleRequest(
    workerRequest(VALID, { "User-Agent": "Googlebot/2.1" }), env);
  assert.equal(bot.status, 204);
  assert.equal(env.DB.inserts.length, 0);
});

test("worker accepts 6-tab names and score instrument", () => {
  for (const tab of ["search", "scale", "fretboard"]) {
    assert.deepEqual(sanitizeEvent({ ...VALID, event_name: "tab_view", props: { tab } }).props, { tab });
  }
  assert.deepEqual(
    sanitizeEvent({ ...VALID, event_name: "instrument_switch",
      props: { tab: "search", instrument: "score" } }).props,
    { tab: "search", instrument: "score" });
});

test("sanitizeEvent strips content server-side too", () => {
  const event = sanitizeEvent({ ...VALID, name: "Ryota", email: "a@b.c" });
  assert.deepEqual(event.props, { instrument: "guitar" });
  assert.equal("name" in event, false);
  assert.equal("email" in event, false);
});

test("shareStats sends chord names only, no IDs, progression only on opt-in", async () => {
  const { analytics, sent } = makeClient();
  analytics.shareStats({ chords: ["Cmaj7", "Am7", "not a chord!!"] });
  analytics.shareStats({ chords: ["F", "G"], progression: ["F", "G", "Am"] });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(sent[0], { chords: ["Cmaj7", "Am7"] });
  assert.deepEqual(sent[1], { chords: ["F", "G"], progression: ["F", "G", "Am"] });
  assert.ok(!JSON.stringify(sent).includes("visitor"));
});

test("worker /stats counts chords and opted-in progressions, stores no IDs", async () => {
  const db = fakeDb();
  const req = new Request("https://analytics.example.test/stats", {
    method: "POST",
    headers: { Origin: "https://garchordlab.com", "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({ chords: ["Cmaj7", "evil; DROP"], progression: ["F", "G"],
      name: "secret", memo: "secret" }),
  });
  const res = await handleRequest(req, { DB: db, ANALYTICS_SALT: "s" });
  assert.equal(res.status, 204);
  const stored = JSON.stringify(db.inserts);
  assert.ok(stored.includes("Cmaj7"));
  assert.ok(stored.includes("F G"));
  assert.ok(!stored.includes("secret"));
  assert.ok(!stored.includes("DROP"));
});
