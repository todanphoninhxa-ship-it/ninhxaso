-- NINH XA SO V1 - READ-ONLY outbox and delivery-ledger runtime audit
-- Run only after migrations 20261218000000 through 20261221000000 have been applied.
-- All statements are SELECT-only; no rows, leases or retry counters are changed.

-- 1) Aggregate event state.
select
  count(*) as total_events,
  count(*) filter (where processed_at is not null) as processed_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null) as open_events,
  count(*) filter (where dead_lettered_at is not null) as dead_lettered_events,
  count(*) filter (where locked_at is not null and locked_at < now() - interval '15 minutes') as expired_leases,
  coalesce(sum(attempts), 0) as cumulative_delivery_failures,
  coalesce(sum(lease_expirations), 0) as cumulative_expired_worker_leases
from public.push_outbox;

-- 2) Dead-letter events requiring operator review.
select id, event_type, attempts, lease_expirations, last_yielded_at, created_at, dead_lettered_at, last_error
from public.push_outbox
where dead_lettered_at is not null
order by dead_lettered_at desc, id desc
limit 100;

-- 3) Per-event recipient outcomes.
select
  event_id,
  count(*) as recipient_count,
  count(*) filter (where status = 'pending') as pending,
  count(*) filter (where status = 'delivered') as delivered,
  count(*) filter (where status = 'expired') as expired,
  count(*) filter (where status = 'skipped') as skipped,
  max(updated_at) as last_delivery_update
from public.push_outbox_deliveries
group by event_id
order by event_id desc
limit 200;

-- 4) This query must return zero rows: a processed event cannot retain pending deliveries.
select o.id as event_id, o.event_type, d.id as delivery_id, d.subscription_id
from public.push_outbox o
join public.push_outbox_deliveries d on d.event_id = o.id
where o.processed_at is not null
  and d.status = 'pending'
order by o.id desc;

-- 5) This query must return zero rows: a processed event must have a recipient snapshot.
select id, event_type, processed_at
from public.push_outbox
where processed_at is not null
  and recipients_snapshotted_at is null
order by id desc;

-- 6) Pending deliveries whose subscription was deleted (FK set subscription_id to NULL).
-- They should be marked skipped by the next worker attempt.
select id, event_id, attempts, last_error, updated_at
from public.push_outbox_deliveries
where status = 'pending'
  and subscription_id is null
order by updated_at;

-- 7) Recent manual dead-letter recovery actions, including the original error.
select id, event_id, prior_attempts, prior_lease_expirations, prior_error, reason, created_at
from public.push_outbox_recovery_log
order by created_at desc
limit 100;

-- 8) Leases currently held or expired.
select id, event_type, attempts, lease_expirations, last_yielded_at, locked_at, lease_token is not null as has_lease_token
from public.push_outbox
where processed_at is null
  and dead_lettered_at is null
  and locked_at is not null
order by locked_at;


-- 9) Queue pressure and age. Review oldest pending age and due-vs-backoff state.
select
  count(*) filter (where processed_at is null and dead_lettered_at is null) as open_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and next_attempt_at <= now() and locked_at is null) as ready_unlocked_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and next_attempt_at > now()) as backoff_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and locked_at >= now() - interval '15 minutes') as actively_leased_events,
  min(created_at) filter (where processed_at is null and dead_lettered_at is null) as oldest_open_event_at,
  now() - (min(created_at) filter (where processed_at is null and dead_lettered_at is null)) as oldest_open_event_age
from public.push_outbox;

-- 10) Largest recipient fan-out and delivery completion latency.
select
  d.event_id,
  count(*) as recipient_count,
  min(d.created_at) as snapshot_created_at,
  max(d.updated_at) as last_delivery_update,
  max(d.updated_at) - min(d.created_at) as observed_fanout_duration,
  count(*) filter (where d.status = 'pending') as pending
from public.push_outbox_deliveries d
group by d.event_id
order by recipient_count desc, d.event_id desc
limit 50;

-- 11) Backlog and oldest-event age by event type for fair scheduling review.
select
  event_type,
  count(*) filter (where processed_at is null and dead_lettered_at is null) as open_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and next_attempt_at <= now() and locked_at is null) as ready_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and next_attempt_at > now()) as backoff_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and locked_at is not null) as leased_events,
  now() - (min(created_at) filter (where processed_at is null and dead_lettered_at is null)) as oldest_open_age
from public.push_outbox
group by event_type
order by open_events desc, event_type;

-- 12) Pending delivery age and retry pressure. Error values are bounded and
-- contain provider status summaries, not subscription endpoints or payloads.
select
  count(*) as pending_deliveries,
  count(*) filter (where attempts > 0) as pending_after_retry,
  count(*) filter (where updated_at < now() - interval '15 minutes') as pending_older_than_15m,
  max(attempts) as highest_pending_attempt_count,
  now() - min(created_at) as oldest_pending_delivery_age
from public.push_outbox_deliveries
where status = 'pending';

select
  left(coalesce(last_error, 'no recorded error'), 100) as bounded_error_summary,
  count(*) as affected_deliveries,
  max(attempts) as highest_attempt_count,
  max(updated_at) as last_seen_at
from public.push_outbox_deliveries
where attempts > 0
group by left(coalesce(last_error, 'no recorded error'), 100)
order by affected_deliveries desc, last_seen_at desc
limit 20;

-- 14) Fair-scheduling state. Yielded events should continue to make progress
-- while new and older waiting events share the queue; investigate high lease
-- expiration counts separately from provider/delivery failures.
select
  event_type,
  count(*) filter (where processed_at is null and dead_lettered_at is null) as open_events,
  count(*) filter (where processed_at is null and dead_lettered_at is null and last_yielded_at is not null) as yielded_events,
  max(lease_expirations) as max_lease_expirations,
  max(attempts) as max_delivery_failures,
  min(coalesce(last_yielded_at, created_at)) filter (where processed_at is null and dead_lettered_at is null) as oldest_scheduling_ticket
from public.push_outbox
group by event_type
order by open_events desc, event_type;

-- 13) Observed end-to-end ledger completion distribution for completed events.
-- This is historical DB-side duration, not a provider-confirmed delivery SLA.
with event_durations as (
  select
    d.event_id,
    max(d.updated_at) - min(d.created_at) as duration
  from public.push_outbox_deliveries d
  join public.push_outbox o on o.id = d.event_id
  where o.processed_at is not null
  group by d.event_id
)
select
  count(*) as completed_events_with_recipients,
  percentile_cont(0.50) within group (order by extract(epoch from duration)) as p50_seconds,
  percentile_cont(0.95) within group (order by extract(epoch from duration)) as p95_seconds,
  percentile_cont(0.99) within group (order by extract(epoch from duration)) as p99_seconds,
  max(extract(epoch from duration)) as max_seconds
from event_durations;
