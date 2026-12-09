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
create index if not exists push_outbox_deliveries_subscription_idx
  on public.push_outbox_deliveries(subscription_id);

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
  v_event_type text;
  v_feedback_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_lease_token is null
     or coalesce(cardinality(p_subscription_ids), 0) > 10000 then
    raise exception 'Invalid recipient snapshot parameters';
  end if;

  select recipients_snapshotted_at, event_type, feedback_id
  into v_snapshot_at, v_event_type, v_feedback_id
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
  where
    (v_event_type = 'feedback_created'
      and ps.audience = 'admin'
      and ps.admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
    or (v_event_type = 'announcement_published' and ps.audience = 'citizen')
    or (v_event_type in ('feedback_replied', 'feedback_resolved')
      and ps.audience = 'citizen'
      and exists (
        select 1 from public.feedback_push_links fpl
        where fpl.feedback_id = v_feedback_id
          and fpl.subscription_id = ps.id
      ))
  on conflict (event_id, subscription_id) do nothing;

  update public.push_outbox
  set recipients_snapshotted_at = now()
  where id = p_id and lease_token = p_lease_token;
end;
$function$;


create or replace function public.nx_record_push_delivery(
  p_event_id bigint,
  p_lease_token uuid,
  p_delivery_id bigint,
  p_status text,
  p_error text default null,
  p_attempted boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_event_id is null or p_lease_token is null or p_delivery_id is null
     or p_status is null
     or p_status not in ('pending', 'delivered', 'expired', 'skipped')
     or p_attempted is null then
    raise exception 'Invalid recipient delivery update';
  end if;

  -- Lock and renew the event lease in the same transaction as the ledger write.
  perform 1
  from public.push_outbox
  where id = p_event_id
    and lease_token = p_lease_token
    and processed_at is null
    and dead_lettered_at is null
    and locked_at >= now() - interval '15 minutes'
  for update;

  if not found then
    raise exception 'Outbox lease is missing, expired, or no longer owned by this worker';
  end if;

  update public.push_outbox
  set locked_at = now()
  where id = p_event_id and lease_token = p_lease_token;

  update public.push_outbox_deliveries
  set status = p_status,
      attempts = attempts + case when p_attempted then 1 else 0 end,
      last_attempt_at = case when p_attempted then now() else last_attempt_at end,
      delivered_at = case when p_status = 'delivered' then now() else null end,
      last_error = case when p_error is null then null else left(p_error, 500) end,
      updated_at = now()
  where id = p_delivery_id
    and event_id = p_event_id
    and status = 'pending';

  if not found then
    raise exception 'Pending recipient delivery not found';
  end if;
end;
$function$;


-- Once recipient snapshots exist, success cannot be declared while any device remains pending.
create or replace function public.nx_complete_push_outbox(
  p_id bigint,
  p_lease_token uuid,
  p_success boolean,
  p_error text default null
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
  if p_id is null or p_lease_token is null or p_success is null then
    raise exception 'Outbox id, lease token and result are required';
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

  if p_success is true then
    if v_snapshot_at is null then
      raise exception 'Cannot complete before recipient snapshot is recorded';
    end if;
    if exists (
      select 1 from public.push_outbox_deliveries
      where event_id = p_id and status = 'pending'
    ) then
      raise exception 'Cannot complete while recipient deliveries remain pending';
    end if;
  end if;

  update public.push_outbox
  set processed_at = case when p_success then now() else null end,
      locked_at = null,
      lease_token = null,
      next_attempt_at = case
        when p_success then now()
        else now() + make_interval(secs =>
          least(3600, (30 * power(2, greatest(attempts - 1, 0)))::integer)
        )
      end,
      last_error = case
        when p_success then null
        else left(coalesce(p_error, 'Delivery failed'), 500)
      end,
      dead_lettered_at = case
        when p_success then null
        when attempts >= 12 then now()
        else null
      end
  where id = p_id and lease_token = p_lease_token;

  if not found then
    raise exception 'Outbox completion lost its lease';
  end if;
end;
$function$;

revoke all on function public.nx_complete_push_outbox(bigint, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.nx_complete_push_outbox(bigint, uuid, boolean, text)
  to service_role;
revoke all on function public.nx_snapshot_push_recipients(bigint, uuid, uuid[])
  from public, anon, authenticated;
revoke all on function public.nx_record_push_delivery(bigint, uuid, bigint, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.nx_snapshot_push_recipients(bigint, uuid, uuid[])
  to service_role;
grant execute on function public.nx_record_push_delivery(bigint, uuid, bigint, text, text, boolean)
  to service_role;

commit;
