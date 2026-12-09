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

# Hold a row lock in an independent PostgreSQL session while the claim RPC runs.
psql -X -v ON_ERROR_STOP=1 -q -c "begin; select id from public.push_outbox where id = ${EVENT_ID} for update; select pg_sleep(4); commit;" >/tmp/ninhxa-push-lock.log 2>&1 &
LOCK_PID=$!
cleanup() {
  if kill -0 "$LOCK_PID" 2>/dev/null; then
    kill "$LOCK_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

sleep 1
CLAIMED_WHILE_LOCKED="$(psqlq -c "set request.jwt.claim.role = 'service_role'; select count(*) from public.nx_claim_push_outbox(50) where id = ${EVENT_ID};")"
if [[ "$CLAIMED_WHILE_LOCKED" != "0" ]]; then
  echo "A second worker claimed an event while another transaction held its row lock" >&2
  exit 1
fi

wait "$LOCK_PID"
trap - EXIT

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
