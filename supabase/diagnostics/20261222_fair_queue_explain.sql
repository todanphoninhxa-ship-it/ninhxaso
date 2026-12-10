-- NINH XA SO V1 - Read-only plan checks for fair push queue indexes
-- Run only on staging after migration 20261222000000_push_fair_queue_indexes.sql.
-- Use a representative 3,000-5,000 subscription dataset. No rows are modified.
begin read only;
set local statement_timeout = '30s';

-- 1) Fair outbox claim candidate ordering.
-- Expected useful index: push_outbox_fair_claim_idx.
explain (analyze, buffers, verbose)
select id
from public.push_outbox
where processed_at is null
  and dead_lettered_at is null
  and attempts < 12
  and lease_expirations < 12
  and next_attempt_at <= now()
  and (locked_at is null or locked_at < now() - interval '15 minutes')
order by coalesce(last_yielded_at, created_at) asc, created_at asc, id asc
limit 1;

-- 2) Expired worker lease discovery.
-- Expected useful index: push_outbox_expired_lease_idx.
explain (analyze, buffers, verbose)
select id
from public.push_outbox
where processed_at is null
  and dead_lettered_at is null
  and locked_at is not null
  and locked_at < now() - interval '15 minutes'
order by locked_at asc
limit 100;

-- 3) Pending delivery cursor pagination.
-- Expected useful index: push_outbox_deliveries_pending_cursor_idx.
explain (analyze, buffers, verbose)
select id
from public.push_outbox_deliveries
where event_id = (
    select id
    from public.push_outbox
    where recipients_snapshotted_at is not null
    order by id desc
    limit 1
  )
  and status = 'pending'
  and id > 0
order by id asc
limit 500;

rollback;
