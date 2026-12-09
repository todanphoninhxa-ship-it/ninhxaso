-- NINH XA SO V1 - Per-recipient delivery ledger for retry-safe fan-out
-- Draft only. Apply in staging after the lease/recovery migration.
begin;

alter table public.push_outbox
  add column if not exists recipients_snapshotted_at timestamptz null;

create table if not exists public.push_outbox_deliveries (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.push_outbox(id) on delete cascade,
  subscription_id uuid null references public.push_subscriptions(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'delivered', 'expired', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz null,
  delivered_at timestamptz null,
  last_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_outbox_deliveries_delivered_at_chk
    check ((status = 'delivered' and delivered_at is not null)
      or (status <> 'delivered' and delivered_at is null)),
  constraint push_outbox_deliveries_event_subscription_uidx
    unique (event_id, subscription_id)
);

create index if not exists push_outbox_deliveries_pending_idx
  on public.push_outbox_deliveries(event_id, status);

alter table public.push_outbox_deliveries enable row level security;
revoke all on public.push_outbox_deliveries from anon, authenticated;
grant all on public.push_outbox_deliveries to service_role;
grant usage, select on sequence public.push_outbox_deliveries_id_seq to service_role;

create or replace function public.nx_snapshot_push_recipients(
  p_id bigint,
  p_lease_token uuid,
  p_subscription_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_snapshot_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_lease_token is null
     or coalesce(cardinality(p_subscription_ids), 0) > 10000 then
    raise exception 'Invalid recipient snapshot parameters';
  end if;

  select recipients_snapshotted_at into v_snapshot_at
  from public.push_outbox
  where id = p_id
    and lease_token = p_lease_token
    and processed_at is null
    and dead_lettered_at is null
    and locked_at >= now() - interval '15 minutes'
  for update;

  if not found then
    raise exception 'Outbox lease is missing, expired, or no longer owned by this worker';
  end if;

  -- A snapshot is immutable across retries. This prevents newly registered
  -- devices from being added halfway through delivery of an older event.
  if v_snapshot_at is not null then
    return;
  end if;

  insert into public.push_outbox_deliveries(event_id, subscription_id)
  select p_id, ps.id
  from unnest(coalesce(p_subscription_ids, '{}'::uuid[])) as requested(id)
  join public.push_subscriptions ps on ps.id = requested.id and ps.is_active = true
  on conflict (event_id, subscription_id) do nothing;

  update public.push_outbox
  set recipients_snapshotted_at = now()
  where id = p_id and lease_token = p_lease_token;
end;
$function$;

revoke all on function public.nx_snapshot_push_recipients(bigint, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.nx_snapshot_push_recipients(bigint, uuid, uuid[])
  to service_role;

commit;
