// GAR CHORD LAB analytics receiver: Cloudflare Worker + D1.
//
// - Accepts only allowlisted anonymous events from allowlisted origins.
// - Re-sanitizes every property server-side; saved names, memos,
//   feedback text, names and emails never get stored.
// - POST /stats counts chord popularity: chord names only, monthly
//   counters, no visitor/session ID. A progression is counted only
//   when the client sends one, which happens only on explicit opt-in
//   at save time. Publication uses a minimum-count threshold.
// - IP address and User-Agent are used only transiently for bot checks
//   and are never written to D1. Country comes from Cloudflare request
//   metadata. Referrer is reduced to a domain; UTM values are cleaned.
// - Visitor/session IDs are stored only as salted SHA-256 hashes.
//   Set the ANALYTICS_SALT secret once and never rotate it, or repeat
//   and retention counting will restart.

export const ALLOWED_EVENTS = new Set([
  "favorite_add", "favorites_open",
  "tutorial_start", "tutorial_complete", "tutorial_skip",
  "page_view", "session_start", "tab_view", "instrument_switch",
  "chord_add", "progression_play", "progression_save", "progression_load",
  "reverse_lookup", "share", "share_prompt_show", "share_prompt_close",
  "share_prompt_click", "feedback_open", "feedback_send",
  "language_switch", "piano_size_switch", "whimsy",
  // NOTE: revenue events (e.g. purchase_completed) are deliberately NOT
  // accepted from the browser. They must arrive server-to-server with a
  // signature from the payment provider; see analytics/README.md.
]);

const PROP_RULES = {
  tab: ["chords", "search", "scale", "reverse", "compose", "saved", "fretboard"],
  instrument: ["guitar", "piano", "score"],
  method: ["native", "x", "threads", "copy"],
  category: ["request", "bug", "other"],
  language: ["en", "ja", "zh-Hant"],
  size: ["medium", "large", "full"],
  bars_bucket: ["1-4", "5-8", "9+"],
  saved_count_bucket: ["0", "1", "2-5", "6-20", "21+"],
  // Tutorial drop-off step only ("0" = declined the first-visit
  // prompt, "1".."10" = step shown when skipped). No content.
  tutorial_step: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const MAX_EVENTS_PER_VISITOR_PER_MINUTE = 120;

export function sanitizeEvent(input) {
  if (!input || typeof input !== "object") return null;
  if (!ALLOWED_EVENTS.has(input.event_name)) return null;
  if (!UUID_RE.test(input.event_id || "")) return null;
  if (!UUID_RE.test(input.visitor_id || "")) return null;
  if (!UUID_RE.test(input.session_id || "")) return null;
  const props = {};
  const rawProps = input.props && typeof input.props === "object" ? input.props : {};
  for (const [key, allowed] of Object.entries(PROP_RULES)) {
    if (allowed.includes(rawProps[key])) props[key] = rawProps[key];
  }
  const cleanUtm = (v) => {
    if (typeof v !== "string") return null;
    const cleaned = v.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 64);
    return cleaned || null;
  };
  let referrerDomain = null;
  if (typeof input.referrer_domain === "string" &&
      /^[a-z0-9.-]{1,128}$/i.test(input.referrer_domain)) {
    referrerDomain = input.referrer_domain.toLowerCase();
  }
  return {
    event_id: input.event_id,
    visitor_id: input.visitor_id,
    session_id: input.session_id,
    event_name: input.event_name,
    page_path: input.page_path === "/guide.html" ? "/guide.html" : "/",
    language: PROP_RULES.language.includes(input.language) ? input.language : "en",
    referrer_domain: referrerDomain,
    utm_source: cleanUtm(input.utm_source),
    utm_medium: cleanUtm(input.utm_medium),
    utm_campaign: cleanUtm(input.utm_campaign),
    device_class: ["mobile", "tablet", "desktop"].includes(input.device_class)
      ? input.device_class : "desktop",
    is_new_visitor: input.is_new_visitor === true ? 1 : 0,
    props,
  };
}

async function hashId(salt, id) {
  const data = new TextEncoder().encode(`${salt || ""}:${id}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function jstDate(epochMs) {
  return new Date(epochMs + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function corsHeaders(origin, allowedOrigins) {
  if (!allowedOrigins.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

export const CHORD_NAME_RE = /^[A-G](#|b)?[A-Za-z0-9#+\-()]{0,12}(\/[A-G](#|b)?)?$/;

export function sanitizeStats(input) {
  if (!input || typeof input !== "object") return null;
  const clean = (list, max) => (Array.isArray(list) ? list : [])
    .filter((c) => typeof c === "string" && CHORD_NAME_RE.test(c)).slice(0, max);
  const chords = clean(input.chords, 32);
  const progression = input.progression ? clean(input.progression, 16) : null;
  if (!chords.length && !(progression && progression.length >= 2)) return null;
  return { chords,
    progression: progression && progression.length >= 2 ? progression : null };
}

async function handleStats(input, env, cors) {
  const stats = sanitizeStats(input);
  if (!stats) return new Response("invalid stats", { status: 400, headers: cors });
  const month = jstDate(Date.now()).slice(0, 7);
  for (const chord of stats.chords) {
    await env.DB.prepare(
      `INSERT INTO chord_stats (month, chord, count) VALUES (?, ?, 1)
       ON CONFLICT(month, chord) DO UPDATE SET count = count + 1`
    ).bind(month, chord).run();
  }
  if (stats.progression) {
    await env.DB.prepare(
      `INSERT INTO progression_stats (month, progression, count) VALUES (?, ?, 1)
       ON CONFLICT(month, progression) DO UPDATE SET count = count + 1`
    ).bind(month, stats.progression.join(" ")).run();
  }
  return new Response(null, { status: 204, headers: cors });
}

export async function handleRequest(request, env) {
  const allowedOrigins = (env.ALLOWED_ORIGINS ||
    "https://garchordlab.com,https://www.garchordlab.com")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get("Origin") || "";
  const cors = corsHeaders(origin, allowedOrigins);
  const url = new URL(request.url);
  if (url.pathname === "/players") {
    // Public headcount only: distinct anonymous visitor hashes ever
    // counted. No IDs, names or records leave the server.
    const pub = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json", "Cache-Control": "public, max-age=300" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: pub });
    if (request.method !== "GET") return new Response("method not allowed", { status: 405, headers: pub });
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT visitor_hash FROM events UNION SELECT visitor_hash FROM players)").first();
    return new Response(JSON.stringify({ players: row ? row.n : 0 }), { headers: pub });
  }
  if (url.pathname !== "/events" && url.pathname !== "/stats") return new Response("not found", { status: 404, headers: cors });
  if (request.method === "OPTIONS") {
    return allowedOrigins.includes(origin)
      ? new Response(null, { status: 204, headers: cors })
      : new Response("forbidden", { status: 403 });
  }
  if (request.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });
  if (!allowedOrigins.includes(origin)) return new Response("forbidden", { status: 403 });

  // Bot check: User-Agent is inspected transiently and never stored.
  const ua = request.headers.get("User-Agent") || "";
  if (/bot|crawler|spider|headless|preview|monitor/i.test(ua)) {
    return new Response(null, { status: 204, headers: cors });
  }

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_BODY_BYTES) return new Response("too large", { status: 413, headers: cors });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return new Response("too large", { status: 413, headers: cors });
  }
  let input;
  try { input = JSON.parse(text); } catch { return new Response("bad json", { status: 400, headers: cors }); }
  if (url.pathname === "/stats") return handleStats(input, env, cors);
  const event = sanitizeEvent(input);
  if (!event) return new Response("invalid event", { status: 400, headers: cors });

  const now = Date.now();
  const visitorHash = await hashId(env.ANALYTICS_SALT, event.visitor_id);
  const sessionHash = await hashId(env.ANALYTICS_SALT, event.session_id);

  // Rate limit per visitor, counted in D1 so it holds across isolates.
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM events WHERE visitor_hash = ? AND received_at >= ?"
  ).bind(visitorHash, now - 60_000).first();
  if (recent && recent.n >= MAX_EVENTS_PER_VISITOR_PER_MINUTE) {
    return new Response("rate limited", { status: 429, headers: cors });
  }

  const country = request.cf && /^[A-Z]{2}$/.test(request.cf.country || "")
    ? request.cf.country : "ZZ";

  // INSERT OR IGNORE on event_id = duplicate deliveries count once.
  await env.DB.prepare(
    `INSERT OR IGNORE INTO events (
       event_id, visitor_hash, session_hash, event_name, event_date_jst,
       received_at, page_path, language, country, referrer_domain,
       utm_source, utm_medium, utm_campaign, device_class, is_new_visitor,
       prop_tab, prop_instrument, prop_method, prop_category, prop_size,
       prop_bars_bucket, prop_saved_count_bucket, prop_tutorial_step
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    event.event_id, visitorHash, sessionHash, event.event_name, jstDate(now),
    now, event.page_path, event.language, country, event.referrer_domain,
    event.utm_source, event.utm_medium, event.utm_campaign, event.device_class,
    event.is_new_visitor,
    event.props.tab || null, event.props.instrument || null,
    event.props.method || null, event.props.category || null,
    event.props.size || null, event.props.bars_bucket || null,
    event.props.saved_count_bucket || null,
    event.props.tutorial_step || null
  ).run();

  await env.DB.prepare(
    "INSERT OR IGNORE INTO players (visitor_hash, first_seen_at) VALUES (?, ?)"
  ).bind(visitorHash, now).run();

  return new Response(null, { status: 204, headers: cors });
}

export default {
  fetch(request, env) { return handleRequest(request, env); },
  // Retention: raw events are kept 400 days (covers D30 cohorts and a
  // year of comparison). Run analytics/queries.sql monthly exports into
  // daily_aggregates before this deletes anything older.
  async scheduled(_event, env) {
    const cutoff = Date.now() - 400 * 24 * 60 * 60 * 1000;
    await env.DB.prepare("DELETE FROM events WHERE received_at < ?").bind(cutoff).run();
  },
};
