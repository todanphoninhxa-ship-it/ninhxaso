-- NINH XA SO V1 - Outbox lease ownership, crash recovery and audited dead-letter requeue
-- Draft only. Apply in staging after reviewing the existing outbox schema.
begin;

alter table public.push_outbox
  add column if not exists lease_token uuid null;

-- Replace the old RPC signatures so completion is tied to the exact claim owner.
drop function if exists public.nx_claim_push_outbox(integer);
drop function if exists public.nx_complete_push_outbox(bigint, boolean, text);

create or replace function public.nx_claim_push_outbox(p_limit integer default 20)
returns table(id bigint, event_type text, feedback_id uuid, announcement_id uuid, lease_token uuid)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;

  -- A worker may crash on its final allowed attempt. Once its lease expires,
  -- make that exhausted event visible as dead-lettered instead of leaving it stuck.
  update public.push_outbox o
  set dead_lettered_at = now(),
      locked_at = null,
      lease_token = null,
      last_error = left(coalesce(nullif(o.last_error, '') || '; ', '') || 'Worker lease expired after final attempt', 500)
  where o.processed_at is null
    and o.dead_lettered_at is null
    and o.attempts >= 12
    and (o.locked_at is null or o.locked_at < now() - interval '15 minutes');

  return query
  with candidates as (
    select o.id
    from public.push_outbox o
    where o.processed_at is null
      and o.dead_lettered_at is null
      and o.attempts < 12
      and o.next_attempt_at <= now()
      and (o.locked_at is null or o.locked_at < now() - interval '15 minutes')
    order by o.created_at, o.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  ),
  claimed as (
    update public.push_outbox o
    set locked_at = now(),
        lease_token = gen_random_uuid(),
        attempts = o.attempts + 1
    from candidates c
    where o.id = c.id
    returning o.id, o.event_type, o.feedback_id, o.announcement_id, o.lease_token
  )
  select c.id, c.event_type, c.feedback_id, c.announcement_id, c.lease_token
  from claimed c;
end;
$function$;

create or replace function public.nx_renew_push_outbox(
  p_id bigint,
  p_lease_token uuid
)
returns boolean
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
  set locked_at = now()
  where id = p_id
    and lease_token = p_lease_token
    and processed_at is null
    and dead_lettered_at is null
    and locked_at >= now() - interval '15 minutes';

  return found;
end;
$function$;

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
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_lease_token is null or p_success is null then
    raise exception 'Outbox id, lease token and result are required';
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

-- Every manual dead-letter recovery is recorded separately and is atomic with requeue.
create table if not exists public.push_outbox_recovery_log (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.push_outbox(id) on delete cascade,
  prior_attempts integer not null,
  prior_error text null,
  reason text not null check (length(trim(reason)) between 10 and 500),
  created_at timestamptz not null default now()
);

alter table public.push_outbox_recovery_log enable row level security;
revoke all on public.push_outbox_recovery_log from anon, authenticated;
grant all on public.push_outbox_recovery_log to service_role;
grant usage, select on sequence public.push_outbox_recovery_log_id_seq to service_role;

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
  v_prior_error text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_reason is null
     or length(trim(p_reason)) < 10 or length(trim(p_reason)) > 500 then
    raise exception 'A recovery reason between 10 and 500 characters is required';
  end if;

  select attempts, last_error into v_attempts, v_prior_error
  from public.push_outbox
  where id = p_id
    and processed_at is null
    and dead_lettered_at is not null
    and locked_at is null
  for update;

  if not found then
    raise exception 'Dead-letter event not found or not eligible for recovery';
  end if;

  insert into public.push_outbox_recovery_log(event_id, prior_attempts, prior_error, reason)
  values (p_id, v_attempts, v_prior_error, trim(p_reason));

  update public.push_outbox
  set attempts = 0,
      dead_lettered_at = null,
      locked_at = null,
      lease_token = null,
      next_attempt_at = now(),
      last_error = left('Manually requeued: ' || trim(p_reason), 500)
  where id = p_id;
end;
$function$;

revoke all on function public.nx_claim_push_outbox(integer) from public, anon, authenticated;
revoke all on function public.nx_renew_push_outbox(bigint, uuid) from public, anon, authenticated;
revoke all on function public.nx_complete_push_outbox(bigint, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.nx_requeue_dead_push_outbox(bigint, text) from public, anon, authenticated;
grant execute on function public.nx_claim_push_outbox(integer) to service_role;
grant execute on function public.nx_renew_push_outbox(bigint, uuid) to service_role;
grant execute on function public.nx_complete_push_outbox(bigint, uuid, boolean, text) to service_role;
grant execute on function public.nx_requeue_dead_push_outbox(bigint, text) to service_role;

commit;
