#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export CI=true
W="npx --yes wrangler"
CFG="analytics/wrangler.jsonc"
DBNAME="gar-chord-lab-analytics"

echo "== d1 list =="
LIST_JSON="$($W d1 list --json 2>/dev/null || echo '[]')"
DB_ID="$(printf '%s' "$LIST_JSON" | python3 -c '
import json,sys
try:
    rows=json.load(sys.stdin)
except Exception:
    rows=[]
for r in rows:
    if r.get("name")=="gar-chord-lab-analytics":
        print(r.get("uuid") or r.get("id") or "")
        break
')"
if [ -z "$DB_ID" ]; then
  echo "== d1 create =="
  CREATE_OUT="$($W d1 create "$DBNAME" --location apac 2>&1)"
  echo "$CREATE_OUT" | grep -v -i "database_id" || true
  DB_ID="$(printf '%s' "$CREATE_OUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1 || true)"
fi
if [ -z "$DB_ID" ]; then
  LIST_JSON="$($W d1 list --json 2>/dev/null || echo '[]')"
  DB_ID="$(printf '%s' "$LIST_JSON" | python3 -c '
import json,sys
rows=json.load(sys.stdin)
for r in rows:
    if r.get("name")=="gar-chord-lab-analytics":
        print(r.get("uuid") or r.get("id") or "")
        break
')"
fi
echo "DB_ID=$DB_ID"
python3 - "$DB_ID" <<'PY'
import re,sys
db=sys.argv[1]
p="analytics/wrangler.jsonc"
s=open(p).read()
s=re.sub(r'"database_id":\s*"[^"]*"', f'"database_id": "{db}"', s)
open(p,"w").write(s)
PY

echo "== schema =="
$W d1 execute "$DBNAME" --remote --file analytics/schema.sql -y -c "$CFG" 2>&1 | tail -5

# Column added 2026-12-26 (tutorial drop-off step). CREATE TABLE IF NOT
# EXISTS above does not add it to an existing database, and the Worker
# insert names it, so add it before deploying when it is missing.
COLS="$($W d1 execute "$DBNAME" --remote --command "PRAGMA table_info(events);" -y -c "$CFG" 2>/dev/null || echo '')"
if printf '%s' "$COLS" | grep -q prop_tutorial_step; then
  echo "prop_tutorial_step already present"
else
  echo "== add prop_tutorial_step column =="
  $W d1 execute "$DBNAME" --remote --command "ALTER TABLE events ADD COLUMN prop_tutorial_step TEXT;" -y -c "$CFG" 2>&1 | tail -5
fi

# Table added 2026-12-29 (letters box). The schema run above creates
# it (CREATE TABLE IF NOT EXISTS), so this is only a verification that
# the table really landed before the Worker that reads it deploys.
TABLES="$($W d1 execute "$DBNAME" --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name='inbox_messages';" -y -c "$CFG" 2>/dev/null || echo '')"
if printf '%s' "$TABLES" | grep -q inbox_messages; then
  echo "inbox_messages table present"
else
  echo "ERROR: inbox_messages table missing after schema run" >&2
  exit 1
fi

# Table added 2027-01-02 (song requests). Same pattern: the schema
# run creates it, this only verifies it landed before the Worker
# that reads and writes it deploys.
TABLES2="$($W d1 execute "$DBNAME" --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name='song_requests';" -y -c "$CFG" 2>/dev/null || echo '')"
if printf '%s' "$TABLES2" | grep -q song_requests; then
  echo "song_requests table present"
else
  echo "ERROR: song_requests table missing after schema run" >&2
  exit 1
fi

echo "== secret =="
SECRETS="$($W secret list -c "$CFG" 2>/dev/null || echo '[]')"
if printf '%s' "$SECRETS" | grep -q ANALYTICS_SALT; then
  echo "ANALYTICS_SALT already set, keeping it"
else
  openssl rand -hex 32 | $W secret put ANALYTICS_SALT -c "$CFG" 2>&1 | tail -3
fi

echo "== deploy =="
DEPLOY_OUT="$($W deploy -c "$CFG" 2>&1)"
echo "$DEPLOY_OUT" | tail -15
URL="$(printf '%s' "$DEPLOY_OUT" | grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' | head -1 || true)"
echo "WORKER_URL=$URL"
