# GAR CHORD LAB analytics

Anonymous, allowlisted event counting for the cycle
awareness -> use -> creation -> feedback -> quality improvement.
Nothing here identifies a person, and no musical content is collected.

Principle: in an age when anyone can build a convenient tool with AI,
the differentiator is whether people keep using it and how they rate
that use. Raw usage data is the most important asset. Feature lists
are not the moat; continued use, real creation (saves), user voices,
and the improvement history are. Aggregates cannot be recreated later,
so definitions are fixed from the start, missing-data periods and
definition changes are recorded, and published numbers always carry
their period, definition and denominator.

## What is counted

Events: `page_view`, `session_start`, `tab_view`, `instrument_switch`,
`chord_add`, `progression_play`, `progression_save`, `progression_load`,
`reverse_lookup`, `share`, `share_prompt_show/close/click`,
`feedback_open`, `feedback_send`, `language_switch`,
`piano_size_switch`, `whimsy`.

From these, `queries.sql` produces: PV, visitors, unique users,
new vs returning, DAU/WAU/MAU, D1/D7/D30 cohort retention, save count,
savers, save rate, playback / reverse-lookup / share / feature use,
language, country, referrer domain, UTM, device class, and feedback
opens/sends. Revenue is a future server-to-server design only (see
`schema.sql`); it is not collected now.

## What is never collected

Names, email addresses, saved names, memos, chord names, chord
progressions, feedback text, IP addresses, raw User-Agents, precise
location, or activity on other sites. Callers may pass a chord name to
`track()`; `js/analytics.js` drops it before sending and the Worker
drops it again. Only allowlisted coarse properties survive (tab,
instrument, share method, feedback category, language, piano size,
bar-count bucket, saved-count bucket).

## Identity, sessions, opt-out

- Visitor ID: a random UUID created in the browser, kept in
  localStorage, sent only to the analytics Worker, and stored in D1
  only as a salted SHA-256 hash. It is pseudonymous: it links visits
  from the same browser so repeat rate and retention can be counted.
  Clearing browser data or switching devices starts a new visitor.
- Session ID: random UUID in sessionStorage, rotated after 30 minutes
  of inactivity. Stored hashed, same as above.
- Opt-out: the footer toggle stops sending and deletes the local IDs.
  Do Not Track and Global Privacy Control are also honoured. Past
  events are hashed aggregates and cannot be traced back to a person,
  so they cannot be individually deleted; the privacy note says so.
- Country comes from Cloudflare request metadata. Referrer is reduced
  to a domain. UTM source/medium/campaign are cleaned to
  `[a-z0-9_-]`, max 64 chars.

## Definitions (fixed; record any change with its date)

- PV: `page_view` events. Visitor: distinct visitor hash with a
  `page_view`. Unique user: distinct visitor hash with any event.
- New visitor: first day that visitor hash appears. Returning: seen on
  an earlier day. DAU/WAU/MAU: distinct visitor hashes active on the
  day / trailing 7 days / trailing 30 days (Asia/Tokyo dates).
- D1/D7/D30 retention: share of a first-seen cohort active again
  exactly 1/7/30 days later.
- Save rate: savers (distinct visitors with `progression_save`)
  divided by visitors in the same period.
- Baseline starts the day the endpoint is connected and verified.
  Earlier periods are unverifiable and must not be backfilled.

## Retention

Raw events: 400 days (Worker cron deletes older rows). Run query 9 in
`queries.sql` monthly so `daily_aggregates` keeps the long view.
Aggregates are kept indefinitely.

## Deploy (owner approval required — not done yet)

1. Create the D1 database:
   `npx wrangler d1 create gar-chord-lab-analytics`
2. Put the returned `database_id` into `analytics/wrangler.jsonc`.
3. Apply the schema:
   `npx wrangler d1 execute gar-chord-lab-analytics --remote --file analytics/schema.sql`
4. Set the salt secret once and never rotate it:
   `npx wrangler secret put ANALYTICS_SALT`
5. Deploy the Worker: `npx wrangler deploy --config analytics/wrangler.jsonc`
6. Set `GAR_ANALYTICS_ENDPOINT` in `js/config.js` to the Worker URL
   plus `/events`, then publish the site. Leave
   `GAR_CF_BEACON_TOKEN` empty unless Cloudflare Web Analytics is
   wanted as a second, separate count — running both double-counts PV
   across systems, so pick this system as the source of truth.
7. Verify: open the site, use features, then run query 1 and confirm
   the numbers move and no chord names appear anywhere in D1.

Local test: `node --test tests/*.test.mjs` from the repo root.

## Chord popularity stats (decided 2026-12-20)

Popular chords and progressions are release material, collected
without breaking the promise that progressions stay in the browser:

- Single chords: name only (e.g. Cmaj7), counted monthly in
  `chord_stats`, never linked to visitor/session IDs. Sent on
  chord_add, reverse_lookup and progression_save.
- Progressions: sent only when the user ticks the opt-in box at save
  time; chord names only, no saved name or memo. Counted monthly in
  `progression_stats`.
- Publication threshold: only rows with count >= 20 are used as
  release material, always with period and definition.
- Opt-out, Do Not Track and Global Privacy Control stop this too.
  Empty endpoint sends nothing.
- Counts are directional (no per-visitor dedupe by design); say so
  when publishing.
