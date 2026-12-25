-- GAR CHORD LAB analytics report queries (D1 / SQLite).
-- Dates are Asia/Tokyo. Replace the date literals with the period you
-- want. Definitions are fixed in analytics/README.md; if a definition
-- ever changes, record the date and do not mix old and new numbers.

-- 1. Overview for a period: PV, visitors, uniques, sessions, saves.
SELECT
  SUM(event_name = 'page_view') AS page_views,
  COUNT(DISTINCT CASE WHEN event_name = 'page_view' THEN visitor_hash END) AS visitors,
  COUNT(DISTINCT visitor_hash) AS unique_users,
  COUNT(DISTINCT session_hash) AS sessions,
  SUM(event_name = 'progression_save') AS saves,
  COUNT(DISTINCT CASE WHEN event_name = 'progression_save' THEN visitor_hash END) AS savers
FROM events
WHERE event_date_jst BETWEEN '2026-12-21' AND '2027-01-19';

-- 2. New vs returning visitors per day (first seen in the whole table).
WITH first_seen AS (
  SELECT visitor_hash, MIN(event_date_jst) AS first_date FROM events GROUP BY visitor_hash
)
SELECT e.event_date_jst,
  COUNT(DISTINCT CASE WHEN f.first_date = e.event_date_jst THEN e.visitor_hash END) AS new_visitors,
  COUNT(DISTINCT CASE WHEN f.first_date < e.event_date_jst THEN e.visitor_hash END) AS returning_visitors
FROM events e JOIN first_seen f ON f.visitor_hash = e.visitor_hash
WHERE e.event_name = 'page_view'
GROUP BY e.event_date_jst ORDER BY e.event_date_jst;

-- 3. DAU / WAU / MAU ending on a given date.
SELECT
  (SELECT COUNT(DISTINCT visitor_hash) FROM events
     WHERE event_date_jst = '2027-01-19') AS dau,
  (SELECT COUNT(DISTINCT visitor_hash) FROM events
     WHERE event_date_jst BETWEEN date('2027-01-19', '-6 days') AND '2027-01-19') AS wau,
  (SELECT COUNT(DISTINCT visitor_hash) FROM events
     WHERE event_date_jst BETWEEN date('2027-01-19', '-29 days') AND '2027-01-19') AS mau;

-- 4. Cohort retention D1 / D7 / D30 (share of a first-seen cohort that
--    was active again exactly N days later; also read as "within N days"
--    by changing = to BETWEEN).
WITH first_seen AS (
  SELECT visitor_hash, MIN(event_date_jst) AS first_date FROM events GROUP BY visitor_hash
), active AS (
  SELECT DISTINCT visitor_hash, event_date_jst FROM events
)
SELECT f.first_date AS cohort_date,
  COUNT(DISTINCT f.visitor_hash) AS cohort_size,
  COUNT(DISTINCT CASE WHEN a.event_date_jst = date(f.first_date, '+1 day') THEN f.visitor_hash END) AS d1,
  COUNT(DISTINCT CASE WHEN a.event_date_jst = date(f.first_date, '+7 days') THEN f.visitor_hash END) AS d7,
  COUNT(DISTINCT CASE WHEN a.event_date_jst = date(f.first_date, '+30 days') THEN f.visitor_hash END) AS d30
FROM first_seen f LEFT JOIN active a ON a.visitor_hash = f.visitor_hash
GROUP BY f.first_date ORDER BY f.first_date;

-- 5. Save rate: savers / visitors, and saves per session.
SELECT
  COUNT(DISTINCT CASE WHEN event_name = 'progression_save' THEN visitor_hash END) * 1.0
    / NULLIF(COUNT(DISTINCT CASE WHEN event_name = 'page_view' THEN visitor_hash END), 0) AS saver_rate,
  SUM(event_name = 'progression_save') * 1.0
    / NULLIF(COUNT(DISTINCT session_hash), 0) AS saves_per_session
FROM events
WHERE event_date_jst BETWEEN '2026-12-21' AND '2027-01-19';

-- 6. Feature use counts.
SELECT event_name, COUNT(*) AS events, COUNT(DISTINCT visitor_hash) AS users
FROM events
WHERE event_date_jst BETWEEN '2026-12-21' AND '2027-01-19'
GROUP BY event_name ORDER BY events DESC;

-- 7. Breakdowns: language, country, referrer, UTM, device, tab, instrument.
SELECT language, COUNT(DISTINCT visitor_hash) AS users FROM events GROUP BY language;
SELECT country, COUNT(DISTINCT visitor_hash) AS users FROM events GROUP BY country ORDER BY users DESC;
SELECT referrer_domain, COUNT(DISTINCT visitor_hash) AS users FROM events
  WHERE referrer_domain IS NOT NULL GROUP BY referrer_domain ORDER BY users DESC;
SELECT utm_source, utm_medium, utm_campaign, COUNT(DISTINCT visitor_hash) AS users
  FROM events WHERE utm_source IS NOT NULL GROUP BY 1, 2, 3 ORDER BY users DESC;
SELECT device_class, COUNT(DISTINCT visitor_hash) AS users FROM events GROUP BY device_class;
SELECT prop_tab, COUNT(*) AS views FROM events WHERE event_name = 'tab_view' GROUP BY prop_tab;
SELECT prop_instrument, COUNT(*) AS switches FROM events
  WHERE event_name = 'instrument_switch' GROUP BY prop_instrument;

-- 8. Feedback funnel: opens, sends, send rate, by category.
SELECT
  SUM(event_name = 'feedback_open') AS opens,
  SUM(event_name = 'feedback_send') AS sends,
  SUM(event_name = 'feedback_send') * 1.0
    / NULLIF(SUM(event_name = 'feedback_open'), 0) AS send_rate
FROM events;
SELECT prop_category, COUNT(*) AS sends FROM events
  WHERE event_name = 'feedback_send' GROUP BY prop_category;

-- 9. Monthly rollup into daily_aggregates (run before raw retention
--    deletes rows older than 400 days).
INSERT OR REPLACE INTO daily_aggregates (event_date_jst, event_name, event_count, visitor_count)
SELECT event_date_jst, event_name, COUNT(*), COUNT(DISTINCT visitor_hash)
FROM events GROUP BY event_date_jst, event_name;

-- Popular chords in a month (publishable material; threshold 20)
SELECT chord, count FROM chord_stats
WHERE month = '2026-12' AND count >= 20
ORDER BY count DESC LIMIT 30;

-- Popular shared progressions in a month (opt-in only; threshold 20)
SELECT progression, count FROM progression_stats
WHERE month = '2026-12' AND count >= 20
ORDER BY count DESC LIMIT 30;

-- 10. Tutorial funnel: starts, completes, skips, and the step shown
-- when skipped ("0" = declined the first-visit prompt).
SELECT event_name, COUNT(*) AS n FROM events
WHERE event_name IN ('tutorial_start', 'tutorial_complete', 'tutorial_skip')
GROUP BY event_name;
SELECT prop_tutorial_step, COUNT(*) AS skips FROM events
WHERE event_name = 'tutorial_skip'
GROUP BY prop_tutorial_step ORDER BY prop_tutorial_step;
