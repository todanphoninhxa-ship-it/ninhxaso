#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:?PGHOST is required}"
: "${PGPORT:?PGPORT is required}"
: "${PGUSER:?PGUSER is required}"
: "${PGPASSWORD:?PGPASSWORD is required}"
: "${PGDATABASE:?PGDATABASE is required}"

psqlq() {
  psql -X -v ON_ERROR_STOP=1 -Atq "$@"
}

FEEDBACK_ID="$(psqlq -c "set request.jwt.claim.role = 'service_role'; select public.nx_create_feedback_with_push_link('Góp ý', 'Concurrency test', 'Kiểm thử hai worker nhận cùng sự kiện', null);")"
EVENT_ID="$(psqlq -c "select id from public.push_outbox where feedback_id = '${FEEDBACK_ID}' and event_type = 'feedback_created';")"
if [[ -z "$EVENT_ID" ]]; then
  echo "Concurrency test event was not created" >&2
  exit 1
fi

# Submit independent feedback records concurrently. Each successful feedback
# must commit exactly one corresponding outbox event (no lost/double enqueue).
TMP_DIR="$(mktemp -d)"
cleanup() {
  if [[ -n "${LOCK_PID:-}" ]] && kill -0 "$LOCK_PID" 2>/dev/null; then
    kill "$LOCK_PID" 2>/dev/null || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

PIDS=()
for i in $(seq 1 20); do
  (
    psqlq -c "set request.jwt.claim.role = 'service_role'; select public.nx_create_feedback_with_push_link('Góp ý', 'Concurrent user $i', 'Concurrent feedback transaction $i', null);" > "$TMP_DIR/feedback-$i.id"
  ) &
  PIDS+=("$!")
done
for pid in "${PIDS[@]}"; do
  wait "$pid"
done

mapfile -t FEEDBACK_IDS < <(cat "$TMP_DIR"/feedback-*.id)
ID_LIST="$(printf "'%s'," "${FEEDBACK_IDS[@]}")"
ID_LIST="${ID_LIST%,}"
CREATED_COUNT="$(psqlq -c "select count(*) from public.feedbacks where id in ($ID_LIST);")"
BAD_EVENT_COUNT="$(psqlq -c "select count(*) from (select f.id from public.feedbacks f left join public.push_outbox o on o.feedback_id = f.id and o.event_type = 'feedback_created' where f.id in ($ID_LIST) group by f.id having count(o.id) <> 1) bad;")"
if [[ "$CREATED_COUNT" != "20" || "$BAD_EVENT_COUNT" != "0" ]]; then
  echo "Concurrent feedback atomicity failed: created=$CREATED_COUNT, missing_or_duplicate_outbox=$BAD_EVENT_COUNT" >&2
  exit 1
fi

# Race 20 submissions carrying the same request ID. All calls must resolve to one row and one outbox event.
IDEMPOTENCY_KEY="$(psqlq -c "select gen_random_uuid();")"
PIDS=()
for i in $(seq 1 20); do
  (
    psqlq -c "set request.jwt.claim.role = 'service_role'; select public.nx_create_feedback_with_push_link('Góp ý', 'Idempotency concurrency test', 'Hai mươi yêu cầu cùng một nội dung và mã duy nhất', null, '${IDEMPOTENCY_KEY}'::uuid);" > "$TMP_DIR/idempotency-$i.result"
  ) &
  PIDS+=("$!")
done
for pid in "${PIDS[@]}"; do
  wait "$pid"
done
mapfile -t IDEMPOTENT_IDS < <(cat "$TMP_DIR"/idempotency-*.result | sort -u)
if [[ "${#IDEMPOTENT_IDS[@]}" != "1" ]]; then
  echo "Concurrent idempotency failed: requests resolved to ${#IDEMPOTENT_IDS[@]} distinct feedback IDs" >&2
  exit 1
fi
IDEMPOTENT_ID="${IDEMPOTENT_IDS[0]}"
IDEMPOTENT_ROWS="$(psqlq -c "select count(*) from public.feedbacks where idempotency_key = '${IDEMPOTENCY_KEY}' and id = '${IDEMPOTENT_ID}';")"
IDEMPOTENT_EVENTS="$(psqlq -c "select count(*) from public.push_outbox where feedback_id = '${IDEMPOTENT_ID}' and event_type = 'feedback_created';")"
if [[ "$IDEMPOTENT_ROWS" != "1" || "$IDEMPOTENT_EVENTS" != "1" ]]; then
  echo "Concurrent idempotency created duplicate feedback/outbox rows: feedback=$IDEMPOTENT_ROWS events=$IDEMPOTENT_EVENTS" >&2
  exit 1
fi

# Race 20 requests against one rate-limit key; exactly the configured five
# requests may pass, proving the upsert counter is atomic under concurrency.
RATE_HASH="$(printf '%s' "concurrent-rate-limit-$RANDOM-$" | sha256sum | awk '{print $1}')"
PIDS=()
for i in $(seq 1 20); do
  (
    psqlq -c "set request.jwt.claim.role = 'service_role'; select public.nx_check_push_rate_limit('$RATE_HASH', 'feedback_create', 5, 600);" > "$TMP_DIR/rate-$i.result"
  ) &
  PIDS+=("$!")
done
for pid in "${PIDS[@]}"; do
  wait "$pid"
done
ALLOWED_COUNT="$(cat "$TMP_DIR"/rate-*.result | awk '$0 == "t" {n++} END {print n+0}')"
if [[ "$ALLOWED_COUNT" != "5" ]]; then
  echo "Concurrent rate limit failed: expected 5 allowed requests, found $ALLOWED_COUNT" >&2
  exit 1
fi

# Hold a row lock in an independent PostgreSQL session while the claim RPC runs.
psql -X -v ON_ERROR_STOP=1 -q -c "begin; select id from public.push_outbox where id = ${EVENT_ID} for update; select pg_sleep(4); commit;" >/tmp/ninhxa-push-lock.log 2>&1 &
LOCK_PID=$!
sleep 1
CLAIMED_WHILE_LOCKED="$(psqlq -c "set request.jwt.claim.role = 'service_role'; select count(*) from public.nx_claim_push_outbox(50) where id = ${EVENT_ID};")"
if [[ "$CLAIMED_WHILE_LOCKED" != "0" ]]; then
  echo "A second worker claimed an event while another transaction held its row lock" >&2
  exit 1
fi

wait "$LOCK_PID"

LEASE_TOKEN="$(psqlq -c "set request.jwt.claim.role = 'service_role'; select lease_token::text from public.nx_claim_push_outbox(50) where id = ${EVENT_ID};")"
if [[ -z "$LEASE_TOKEN" ]]; then
  echo "Event was not claimable after the competing row lock was released" >&2
  exit 1
fi

ACTIVE_LEASE_RECLAIMS="$(psqlq -c "set request.jwt.claim.role = 'service_role'; select count(*) from public.nx_claim_push_outbox(50) where id = ${EVENT_ID};")"
if [[ "$ACTIVE_LEASE_RECLAIMS" != "0" ]]; then
  echo "A second worker reclaimed an event whose lease was still active" >&2
  exit 1
fi

psql -X -v ON_ERROR_STOP=1 -q -c "set request.jwt.claim.role = 'service_role'; select public.nx_complete_push_outbox(${EVENT_ID}, '${LEASE_TOKEN}'::uuid, false, 'Concurrency integration test complete');"
echo "Concurrent outbox claim test passed."
