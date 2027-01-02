-- GAR CHORD LAB analytics schema (Cloudflare D1 / SQLite).
-- No IP addresses, no User-Agents, no chord names, no progression
-- content, no saved names/memos, no feedback text, no names/emails.
CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,              -- duplicate deliveries count once
  visitor_hash TEXT NOT NULL,             -- salted hash of random browser ID
  session_hash TEXT NOT NULL,             -- salted hash of session ID
  event_name TEXT NOT NULL,
  event_date_jst TEXT NOT NULL,           -- Asia/Tokyo date, YYYY-MM-DD
  received_at INTEGER NOT NULL,           -- epoch ms, server receive time
  page_path TEXT NOT NULL DEFAULT '/',
  language TEXT NOT NULL DEFAULT 'en',
  country TEXT NOT NULL DEFAULT 'ZZ',     -- Cloudflare country code only
  referrer_domain TEXT,                   -- domain only, no path/query
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  device_class TEXT NOT NULL DEFAULT 'desktop',
  is_new_visitor INTEGER NOT NULL DEFAULT 0,
  prop_tab TEXT,
  prop_instrument TEXT,
  prop_method TEXT,
  prop_category TEXT,
  prop_size TEXT,
  prop_bars_bucket TEXT,
  prop_saved_count_bucket TEXT,
  prop_tutorial_step TEXT   -- tutorial drop-off step "0".."10", no content
);
-- Existing databases created before 2026-12-26 need the new column once:
--   ALTER TABLE events ADD COLUMN prop_tutorial_step TEXT;
-- analytics/deploy.sh runs it when the column is missing.
CREATE INDEX IF NOT EXISTS idx_events_date ON events (event_date_jst);
CREATE INDEX IF NOT EXISTS idx_events_name_date ON events (event_name, event_date_jst);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events (visitor_hash, event_date_jst);
CREATE INDEX IF NOT EXISTS idx_events_session ON events (session_hash);
CREATE INDEX IF NOT EXISTS idx_events_received ON events (received_at);

-- Monthly rollups kept after raw events pass the 400-day retention.
CREATE TABLE IF NOT EXISTS daily_aggregates (
  event_date_jst TEXT NOT NULL,
  event_name TEXT NOT NULL,
  event_count INTEGER NOT NULL,
  visitor_count INTEGER NOT NULL,
  PRIMARY KEY (event_date_jst, event_name)
);

-- Future revenue design (not collected now): purchase events must come
-- server-to-server from the payment provider with signature verification,
-- never from the browser. Planned fields: provider, product_type,
-- currency, amount_minor, visitor_hash (only if the buyer consents to
-- linking), received_at. Do not create this table until payments exist.

-- Chord popularity counters. Names only, monthly, never linked to a
-- visitor. Progressions arrive only on explicit opt-in at save time.
-- Publish only rows at or above the minimum-count threshold (20).
CREATE TABLE IF NOT EXISTS chord_stats (
  month TEXT NOT NULL,
  chord TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (month, chord)
);

CREATE TABLE IF NOT EXISTS progression_stats (
  month TEXT NOT NULL,
  progression TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (month, progression)
);

-- Player headcount: one row per anonymous browser ID (salted hash
-- only), kept beyond the 400-day raw-event retention so the public
-- count only grows. No names, no records.
CREATE TABLE IF NOT EXISTS players (
  visitor_hash TEXT PRIMARY KEY,
  first_seen_at INTEGER NOT NULL
);

-- Letters box (added 2026-12-29): official announcements and personal
-- replies to feedback, read by the app via GET /inbox. target is 'all'
-- for announcements or one anonymous player ID (localPlayerId) for a
-- personal reply. Rows are inserted by the operator only (wrangler d1
-- execute); there is no write endpoint. Titles/bodies are operator
-- authored announcements, not user data.
CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL DEFAULT 'all',
  kind TEXT NOT NULL DEFAULT 'official',  -- 'official' | 'reply'
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL           -- epoch ms
);
CREATE INDEX IF NOT EXISTS idx_inbox_target ON inbox_messages (target, created_at);

-- Song requests (added 2027-01-02): songs players asked to have
-- registered, submitted from the song finder via POST /song-request
-- with the anonymous player ID (localPlayerId). One row per person
-- per song: the (title_key, player_id) primary key makes re-sends a
-- no-op, and GET /song-requests publishes only the per-song totals
-- (title + artist + people count), never the IDs. title_key is the
-- normalized "title - artist" key computed by the Worker.
CREATE TABLE IF NOT EXISTS song_requests (
  title_key TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  player_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,          -- epoch ms
  PRIMARY KEY (title_key, player_id)
);
CREATE INDEX IF NOT EXISTS idx_song_requests_key ON song_requests (title_key);
