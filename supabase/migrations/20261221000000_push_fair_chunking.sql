-- NINH XA SO V1 - Fair, resumable push fan-out slices
-- Draft migration. Apply only in staging after review and CI.
begin;

alter table public.push_outbox
  add column if not exists lease_expirations integer not null default 0
    check (lease_expirations >= 0),
  add column if not exists last_yielded_at timestamptz null;

-- Claim count is no longer the delivery failure count. A clean yield must not
-- consume the 12-failure budget. Expired leases are counted independently.
drop function if exists public.nx_claim_push_outbox(integer);

create or replace function public.nx_claim_push_outbox(
  p_limit integer default 20,
  p_exclude_ids bigint[] default '{}'::bigint[]
)
returns table(id bigint, event_type text, feedback_id uuid, announcement_id uuid, lease_token uuid)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;

  -- Count a crashed/abandoned worker lease once, then release it. A deliberate
  -- yield uses nx_yield_push_outbox and never increments this counter.
  update public.push_outbox o
  set lease_expirations = o.lease_expirations + 1,
      dead_lettered_at = case
        when o.lease_expirations + 1 >= 12 then now()
        else null
      end,
      locked_at = null,
      lease_token = null,
      next_attempt_at = now(),
      last_error = left(
        coalesce(nullif(o.last_error, '') || '; ', '') ||
        'Worker lease expired',
        500
      )
  where o.processed_at is null
    and o.dead_lettered_at is null
    and o.locked_at < now() - interval '15 minutes';

  return query
  with candidates as (
    select o.id
    from public.push_outbox o
    where o.processed_at is null
      and o.dead_lettered_at is null
      and o.attempts < 12
      and o.lease_expirations < 12
      and o.next_attempt_at <= now()
      and (o.locked_at is null or o.locked_at < now() - interval '15 minutes')
      and not (o.id = any(coalesce(p_exclude_ids, '{}'::bigint[])))
    order by coalesce(o.last_yielded_at, o.created_at) asc, o.created_at asc, o.id asc
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  ),
  claimed as (
    update public.push_outbox o
    set locked_at = now(),
        lease_token = gen_random_uuid()
    from candidates c
    where o.id = c.id
    returning o.id, o.event_type, o.feedback_id, o.announcement_id, o.lease_token
  )
  select c.id, c.event_type, c.feedback_id, c.announcement_id, c.lease_token
  from claimed c;
end;
$function$;

create or replace function public.nx_yield_push_outbox(
  p_id bigint,
  p_lease_token uuid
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
  if p_id is null or p_lease_token is null then
    raise exception 'Outbox id and lease token are required';
  end if;

  update public.push_outbox
  set locked_at = null,
      lease_token = null,
      last_yielded_at = now(),
      next_attempt_at = now()
  where id = p_id
    and lease_token = p_lease_token
    and processed_at is null
    and dead_lettered_at is null
    and locked_at >= now() - interval '15 minutes';

  if not found then
    raise exception 'Outbox lease is missing, expired, or no longer owned by this worker';
  end if;
end;
$function$;

-- Preserve both failure and expired-lease counters in manual recovery audit.
alter table public.push_outbox_recovery_log
  add column if not exists prior_lease_expirations integer not null default 0
    check (prior_lease_expirations >= 0);

create or replace function public.nx_requeue_dead_push_outbox(
  p_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attempts integer;
  v_lease_expirations integer;
  v_prior_error text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_reason is null
     or length(trim(p_reason)) < 10 or length(trim(p_reason)) > 500 then
    raise exception 'A recovery reason between 10 and 500 characters is required';
  end if;

  select attempts, lease_expirations, last_error
  into v_attempts, v_lease_expirations, v_prior_error
  from public.push_outbox
  where id = p_id
    and processed_at is null
    and dead_lettered_at is not null
    and locked_at is null
  for update;

  if not found then
    raise exception 'Dead-letter event not found or not eligible for recovery';
  end if;

  insert into public.push_outbox_recovery_log(
    event_id, prior_attempts, prior_error, reason, prior_lease_expirations
  )
  values (
    p_id, v_attempts, v_prior_error, trim(p_reason), v_lease_expirations
  );

  update public.push_outbox
  set attempts = 0,
      lease_expirations = 0,
      dead_lettered_at = null,
      locked_at = null,
      lease_token = null,
      next_attempt_at = now(),
      last_error = left('Manually requeued: ' || trim(p_reason), 500)
  where id = p_id;
end;
$function$;

-- attempts now means failed processing attempts only. Claims and clean yields
-- do not consume the failure budget; worker crashes use lease_expirations.
create or replace function public.nx_complete_push_outbox(
  p_id bigint,
  p_lease_token uuid,
  p_success boolean,
  p_error text default null,
  p_retry_after_seconds integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_snapshot_at timestamptz;
  v_attempts integer;
  v_next_attempt integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_lease_token is null or p_success is null then
    raise exception 'Outbox id, lease token and result are required';
  end if;
  if p_retry_after_seconds is not null
     and (p_retry_after_seconds < 0 or p_retry_after_seconds > 2592000) then
    raise exception 'Retry-After must be between 0 and 2592000 seconds';
  end if;

  select recipients_snapshotted_at, attempts
  into v_snapshot_at, v_attempts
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

  if p_success then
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

  v_next_attempt := v_attempts + case when p_success then 0 else 1 end;

  update public.push_outbox
  set processed_at = case when p_success then now() else null end,
      attempts = v_next_attempt,
      locked_at = null,
      lease_token = null,
      next_attempt_at = case
        when p_success then now()
        else now() + make_interval(secs => greatest(
          least(3600, (30 * power(2, greatest(v_next_attempt - 1, 0)))::integer),
          coalesce(p_retry_after_seconds, 0)
        ))
      end,
      last_error = case
        when p_success then null
        else left(coalesce(p_error, 'Delivery failed'), 500)
      end,
      dead_lettered_at = case
        when p_success then null
        when v_next_attempt >= 12 then now()
        else null
      end
  where id = p_id and lease_token = p_lease_token;

  if not found then
    raise exception 'Outbox completion lost its lease';
  end if;
end;
$function$;

revoke all on function public.nx_claim_push_outbox(integer, bigint[])
  from public, anon, authenticated;
revoke all on function public.nx_yield_push_outbox(bigint, uuid)
  from public, anon, authenticated;
revoke all on function public.nx_complete_push_outbox(bigint, uuid, boolean, text, integer)
  from public, anon, authenticated;

grant execute on function public.nx_claim_push_outbox(integer, bigint[])
  to service_role;
grant execute on function public.nx_yield_push_outbox(bigint, uuid)
  to service_role;
grant execute on function public.nx_complete_push_outbox(bigint, uuid, boolean, text, integer)
  to service_role;

commit;
