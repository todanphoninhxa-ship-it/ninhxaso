-- NINH XA SO V1 - Indexes for fair outbox claims and pending delivery cursors
-- Apply only in staging first; compare EXPLAIN (ANALYZE, BUFFERS) on realistic data.
begin;

-- Keep the fair queue ORDER BY on an indexed scheduling ticket instead of
-- sorting every unprocessed event on each worker claim.
create index if not exists push_outbox_fair_claim_idx
  on public.push_outbox (
    (coalesce(last_yielded_at, created_at)),
    created_at,
    id
  )
  where processed_at is null
    and dead_lettered_at is null;

-- Expired-lease recovery should find stale leases without scanning the whole
-- open outbox as the event history grows.
create index if not exists push_outbox_expired_lease_idx
  on public.push_outbox (locked_at)
  where processed_at is null
    and dead_lettered_at is null
    and locked_at is not null;

-- Dispatcher cursor query: event_id + pending status + monotonically increasing
-- delivery ID. A partial index avoids carrying delivered/expired/skipped rows.
create index if not exists push_outbox_deliveries_pending_cursor_idx
  on public.push_outbox_deliveries (event_id, id)
  where status = 'pending';

commit;
