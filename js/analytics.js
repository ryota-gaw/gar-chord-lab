// GAR CHORD LAB anonymous analytics client.
//
// Design rules:
// - Empty endpoint = nothing is sent and no visitor ID is created.
// - The visitor ID is a random pseudonymous ID kept in this browser only.
//   It exists so repeat visits and D1/D7/D30 retention can be counted.
// - Event properties are allowlisted. Saved names, memos, feedback
//   text, names and email addresses are dropped here, before anything
//   leaves the browser, and again in the Worker.
// - Chord popularity is counted separately via shareStats(): chord
//   names only, no visitor/session ID, monthly counters. A progression
//   is sent only when the user explicitly opts in at save time.
// - Opting out (footer toggle, Do Not Track, or Global Privacy Control)
//   stops sending and deletes the local IDs.

export const ANALYTICS_EVENTS = Object.freeze([
  "page_view", "session_start", "tab_view", "instrument_switch",
  "chord_add", "progression_play", "progression_save", "progression_load",
  "reverse_lookup", "share", "share_prompt_show", "share_prompt_close",
  "share_prompt_click", "feedback_open", "feedback_send",
  "language_switch", "piano_size_switch", "whimsy",
]);

export const CHORD_NAME_RE = /^[A-G](#|b)?[A-Za-z0-9#+\-()]{0,12}(\/[A-G](#|b)?)?$/;

const PROP_RULES = {
  tab: ["chords", "search", "scale", "reverse", "compose", "saved", "fretboard"],
  instrument: ["guitar", "piano", "score"],
  method: ["native", "x", "threads", "copy"],
  category: ["request", "bug", "other"],
  language: ["en", "ja", "zh-Hant"],
  size: ["medium", "large", "full"],
};

export function bucketCount(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v === 1) return "1";
  if (v <= 5) return "2-5";
  if (v <= 20) return "6-20";
  return "21+";
}

// Keep only allowlisted, coarse properties. Everything else — including
// any chord name a caller passed — is dropped.
export function sanitizeProps(event, params = {}) {
  if (!ANALYTICS_EVENTS.includes(event)) return null;
  const out = {};
  for (const [key, allowed] of Object.entries(PROP_RULES)) {
    if (allowed.includes(params[key])) out[key] = params[key];
  }
  if (event === "progression_play" && Number.isFinite(Number(params.bars))) {
    const bars = Math.round(Number(params.bars));
    if (bars >= 1 && bars <= 32) out.bars_bucket = bars <= 4 ? "1-4" : bars <= 8 ? "5-8" : "9+";
  }
  if (event === "progression_save" && params.saved_count !== undefined) {
    out.saved_count_bucket = bucketCount(params.saved_count);
  }
  return out;
}

function randomId(cryptoObj) {
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoObj && cryptoObj.getRandomValues) cryptoObj.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function cleanUtm(value) {
  if (typeof value !== "string") return undefined;
  const v = value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 64);
  return v || undefined;
}

export function createAnalytics(options = {}) {
  const endpoint = options.endpoint || "";
  const local = options.localStorage;
  const session = options.sessionStorage;
  const nav = options.navigator || {};
  const loc = options.location || {};
  const doc = options.document || {};
  const fetchFn = options.fetchFn;
  const now = options.now || (() => Date.now());
  const cryptoObj = options.cryptoObj;
  const SESSION_IDLE_MS = 30 * 60 * 1000;
  const MAX_EVENTS_PER_SESSION = 300;
  let sentThisSession = 0;
  let sessionStarted = false;

  const get = (store, key) => { try { return store && store.getItem(key); } catch { return null; } };
  const set = (store, key, value) => { try { store && store.setItem(key, value); } catch {} };
  const del = (store, key) => { try { store && store.removeItem(key); } catch {} };

  function optedOut() {
    if (get(local, "gar-analytics-opt-out") === "1") return true;
    if (nav.doNotTrack === "1" || nav.doNotTrack === "yes") return true;
    if (nav.globalPrivacyControl === true) return true;
    return false;
  }
  function enabled() { return Boolean(endpoint) && !optedOut(); }

  function visitor() {
    let id = get(local, "gar-analytics-visitor-id");
    let isNew = false;
    if (!id) {
      id = randomId(cryptoObj);
      isNew = true;
      set(local, "gar-analytics-visitor-id", id);
      set(local, "gar-analytics-first-seen", new Date(now()).toISOString().slice(0, 10));
    }
    return { id, isNew };
  }

  function currentSession() {
    const raw = get(session, "gar-analytics-session");
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch {}
    const t = now();
    if (!parsed || !parsed.id || t - (parsed.last || 0) > SESSION_IDLE_MS) {
      parsed = { id: randomId(cryptoObj), last: t };
      sessionStarted = false;
    } else {
      parsed.last = t;
    }
    set(session, "gar-analytics-session", JSON.stringify(parsed));
    return parsed.id;
  }

  function context() {
    let referrerDomain;
    try {
      if (doc.referrer) {
        const host = new URL(doc.referrer).hostname;
        if (host && host !== loc.hostname) referrerDomain = host.slice(0, 128);
      }
    } catch {}
    let utm = {};
    try {
      const q = new URLSearchParams(loc.search || "");
      for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
        const v = cleanUtm(q.get(key));
        if (v) utm[key] = v;
      }
    } catch {}
    const width = options.innerWidth || 0;
    return {
      page_path: loc.pathname === "/guide.html" ? "/guide.html" : "/",
      language: PROP_RULES.language.includes(doc.documentElement && doc.documentElement.lang)
        ? doc.documentElement.lang : "en",
      ...(referrerDomain ? { referrer_domain: referrerDomain } : {}),
      ...utm,
      device_class: width && width < 640 ? "mobile" : width && width < 1024 ? "tablet" : "desktop",
    };
  }

  async function send(payload, url = endpoint) {
    if (!fetchFn) return false;
    try {
      await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: "omit",
      });
      return true;
    } catch { return false; }
  }

  function track(event, params = {}) {
    if (!enabled()) return false;
    const props = sanitizeProps(event, params);
    if (props === null) return false;
    if (sentThisSession >= MAX_EVENTS_PER_SESSION) return false;
    const v = visitor();
    const sessionId = currentSession();
    const base = {
      visitor_id: v.id,
      session_id: sessionId,
      ...context(),
    };
    if (!sessionStarted && event !== "session_start") {
      sessionStarted = true;
      sentThisSession++;
      send({ ...base, event_id: randomId(cryptoObj), event_name: "session_start",
        occurred_at: new Date(now()).toISOString(), is_new_visitor: v.isNew, props: {} });
    }
    if (event === "session_start") sessionStarted = true;
    sentThisSession++;
    send({ ...base, event_id: randomId(cryptoObj), event_name: event,
      occurred_at: new Date(now()).toISOString(),
      ...(event === "page_view" || event === "session_start" ? { is_new_visitor: v.isNew } : {}),
      props });
    return true;
  }

  // Chord popularity counters: names only, never linked to the
  // visitor/session IDs above. `progression` must only be passed when
  // the user explicitly opted in to sharing it for anonymous stats.
  function shareStats({ chords = [], progression = null } = {}) {
    if (!enabled()) return false;
    const clean = (list, max) => (Array.isArray(list) ? list : [])
      .filter((c) => typeof c === "string" && CHORD_NAME_RE.test(c)).slice(0, max);
    const cleanChords = clean(chords, 32);
    const cleanProgression = progression ? clean(progression, 16) : null;
    if (!cleanChords.length && !(cleanProgression && cleanProgression.length >= 2)) return false;
    const statsUrl = endpoint.replace(/\/events$/, "/stats");
    send({ chords: cleanChords,
      ...(cleanProgression && cleanProgression.length >= 2
        ? { progression: cleanProgression } : {}) }, statsUrl);
    return true;
  }

  function setOptOut(value) {
    if (value) {
      set(local, "gar-analytics-opt-out", "1");
      del(local, "gar-analytics-visitor-id");
      del(local, "gar-analytics-first-seen");
      del(session, "gar-analytics-session");
      sessionStarted = false;
    } else {
      del(local, "gar-analytics-opt-out");
    }
  }

  return { track, shareStats, enabled, optedOut, setOptOut };
}
