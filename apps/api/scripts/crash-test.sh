#!/usr/bin/env bash
# Crash-test script for Story 5.3 AC6.
#
# Asserts FR14 / NFR Reliability: across 10 cycles of SIGKILL-mid-write +
# restart, every confirmed (HTTP 2xx) write is retained and the DB is not
# corrupted. NOT part of `npm test` — invoke manually.
#
# Hermetic: uses a temp DB and port 4001 to avoid colliding with `npm run dev`
# on :3000. macOS bash 3.2-compatible (no `mapfile`, no `[[ =~ ]]` captures).
set -euo pipefail

CYCLES=10
BURST_SIZE=20
HOST=127.0.0.1
PORT=4001
TS=$(date +%s)
DB_PATH="${TMPDIR:-/tmp}/todo-crash-test-$$-$TS.db"
CONFIRMED_DIR="${TMPDIR:-/tmp}/todo-crash-test-$$-$TS.confirmed.d"
mkdir -p "$CONFIRMED_DIR"

API_PID=

# `npm run start` spawns a wrapper shell → npm → tsx → node tree. Killing
# only $API_PID leaves grandchildren orphaned and bound to $PORT. We must walk
# the tree.
kill_tree() {
  local pid=$1
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null); do
    kill_tree "$child"
  done
  kill -9 "$pid" 2>/dev/null || true
}

# After SIGKILL, descendants may have been re-parented to PID 1 and become
# invisible to pgrep. Sweep anything still bound to $PORT and kill it too.
kill_port_stragglers() {
  local stragglers
  stragglers=$(lsof -ti:"$PORT" -sTCP:LISTEN 2>/dev/null || true)
  if [ -n "$stragglers" ]; then
    # shellcheck disable=SC2086
    kill -9 $stragglers 2>/dev/null || true
  fi
}

wait_port_free() {
  local i
  for i in $(seq 1 40); do
    if ! lsof -ti:"$PORT" -sTCP:LISTEN > /dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done
  echo "WARN: port $PORT still bound after kill — sweeping stragglers" >&2
  kill_port_stragglers
  sleep 0.5
  return 0
}

cleanup() {
  if [ -n "${API_PID:-}" ]; then
    kill_tree "$API_PID"
    wait "$API_PID" 2>/dev/null || true
  fi
  kill_port_stragglers
  rm -f "$DB_PATH" "$DB_PATH-wal" "$DB_PATH-shm"
  rm -rf "$CONFIRMED_DIR"
}
trap cleanup EXIT

start_api() {
  HOST="$HOST" PORT="$PORT" DB_PATH="$DB_PATH" \
    npm -w apps/api run start > /dev/null 2>&1 &
  API_PID=$!
  local i
  for i in $(seq 1 60); do
    if curl -sf "http://$HOST:$PORT/api/health" > /dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  echo "FAIL: API failed to start within 30 s" >&2
  exit 1
}

stop_api_graceful() {
  if [ -n "${API_PID:-}" ]; then
    # SIGTERM first to exercise the server's graceful-close + WAL checkpoint
    # path. Wait up to 5 s, then escalate to SIGKILL via kill_tree.
    kill -TERM "$API_PID" 2>/dev/null || true
    local i
    for i in $(seq 1 50); do
      if ! kill -0 "$API_PID" 2>/dev/null; then
        break
      fi
      sleep 0.1
    done
    if kill -0 "$API_PID" 2>/dev/null; then
      echo "WARN: graceful SIGTERM timed out after 5 s; escalating to SIGKILL" >&2
      kill_tree "$API_PID"
    fi
    wait "$API_PID" 2>/dev/null || true
    API_PID=
    wait_port_free || true
  fi
}

kill_api_abrupt() {
  if [ -n "${API_PID:-}" ]; then
    kill_tree "$API_PID"
    wait "$API_PID" 2>/dev/null || true
    API_PID=
    wait_port_free || true
  fi
}

count_rows() {
  local body
  if ! body=$(curl -sf "http://$HOST:$PORT/api/todos" 2>/dev/null); then
    echo "FAIL: GET /api/todos failed (API unreachable on :$PORT)" >&2
    return 1
  fi
  if [ -z "$body" ]; then
    echo "FAIL: GET /api/todos returned empty body" >&2
    return 1
  fi
  printf '%s\n' "$body" | jq 'length'
}

# Fire BURST_SIZE concurrent POSTs in the background. Each curl writes its
# confirmation to a per-curl file (atomic create — no shared-file append race).
# This function backgrounds itself in cycles where we kill the API mid-burst:
# concurrent curls in flight return 5xx / connect-refused and are excluded.
fire_burst() {
  local cycle=$1
  local i pid
  local pids=""
  for i in $(seq 1 "$BURST_SIZE"); do
    (
      payload=$(printf '{"text":"cycle-%s-row-%s"}' "$cycle" "$i")
      code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 \
        -X POST "http://$HOST:$PORT/api/todos" \
        -H 'Content-Type: application/json' \
        -d "$payload" 2>/dev/null || echo "000")
      if [ "$code" = "201" ]; then
        printf 'cycle-%s-row-%s\n' "$cycle" "$i" > "$CONFIRMED_DIR/c$cycle-r$i"
      fi
    ) &
    pids="$pids $!"
  done
  for pid in $pids; do
    wait "$pid" 2>/dev/null || true
  done
}

confirmed_count() {
  find "$CONFIRMED_DIR" -type f -name 'c*-r*' 2>/dev/null | wc -l | tr -d '[:space:]'
}

verify_all_confirmed() {
  local got want missing
  got=$(curl -sf "http://$HOST:$PORT/api/todos" | jq -r '.[].text' | sort)
  want=$(cat "$CONFIRMED_DIR"/c*-r* 2>/dev/null | sort)
  missing=$(comm -23 <(printf '%s\n' "$want") <(printf '%s\n' "$got"))
  if [ -n "$missing" ]; then
    echo "FAIL: missing confirmed writes:" >&2
    echo "$missing" >&2
    exit 1
  fi
}

# Random sleep in {0.05, 0.10, 0.15, 0.20, 0.25} seconds (50–250 ms).
random_sleep_ms() {
  local pick=$(( RANDOM % 5 ))
  case $pick in
    0) sleep 0.05 ;;
    1) sleep 0.10 ;;
    2) sleep 0.15 ;;
    3) sleep 0.20 ;;
    4) sleep 0.25 ;;
  esac
}

# Verify the SQLite database file is not corrupted. Requires sqlite3 CLI.
integrity_check() {
  if ! command -v sqlite3 > /dev/null 2>&1; then
    echo "WARN: sqlite3 CLI not found — skipping integrity_check" >&2
    return 0
  fi
  local result
  result=$(sqlite3 "$DB_PATH" 'pragma integrity_check' 2>&1 || true)
  if [ "$result" != "ok" ]; then
    echo "FAIL: sqlite integrity_check failed:" >&2
    echo "$result" >&2
    exit 1
  fi
}

for cycle in $(seq 1 "$CYCLES"); do
  start_api
  BEFORE=$(count_rows)
  echo "cycle $cycle: starting at $BEFORE rows"
  # Background the burst so the kill below lands while writes are in flight.
  fire_burst "$cycle" &
  BURST_PID=$!
  random_sleep_ms
  kill_api_abrupt
  wait "$BURST_PID" 2>/dev/null || true
  CONFIRMED=$(confirmed_count)
  echo "cycle $cycle: kill mid-burst, $CONFIRMED total confirmed so far"
  start_api
  verify_all_confirmed
  AFTER=$(count_rows)
  echo "cycle $cycle: $AFTER rows after restart"
  stop_api_graceful
  integrity_check
done

start_api
FINAL=$(count_rows)
EXPECTED=$(confirmed_count)
if [ "$FINAL" != "$EXPECTED" ]; then
  echo "FAIL: final $FINAL != expected $EXPECTED" >&2
  exit 1
fi
stop_api_graceful
integrity_check

echo "PASS: $CYCLES cycles, $FINAL confirmed writes retained, 0 corruption detected."
