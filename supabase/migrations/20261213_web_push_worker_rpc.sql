-- NINH XA SO V1 - Outbox worker claim/complete RPC with retry backoff
-- Draft only. Review and test in staging before production.
begin;

alter table public.push_outbox
  add column if not exists locked_at timestamptz null,
  add column if not exists next_attempt_at timestamptz not null default now(),\n  add column if not exists dead_lettered_at timestamptz null;

create or replace function public.nx_claim_push_outbox(p_limit integer default 20)
returns table(id bigint, event_type text, feedback_id uuid, announcement_id uuid)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;

  return query
  with candidates as (
    select o.id
    from public.push_outbox o
    where o.processed_at is null
      and o.attempts < 12
      and o.next_attempt_at <= now()
      and (o.locked_at is null or o.locked_at < now() - interval '5 minutes')
    order by o.created_at, o.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  ),
  claimed as (
    update public.push_outbox o
    set locked_at = now(), attempts = o.attempts + 1
    from candidates c
    where o.id = c.id
    returning o.id, o.event_type, o.feedback_id, o.announcement_id
  )
  select c.id, c.event_type, c.feedback_id, c.announcement_id from claimed c;
end;
$function$;

create or replace function public.nx_complete_push_outbox(
  p_id bigint,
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

  update public.push_outbox
  set processed_at = case when p_success then now() else null end,
      locked_at = null,
      next_attempt_at = case
        when p_success then now()
        else now() + make_interval(secs =>
          least(3600, (30 * power(2, greatest(attempts - 1, 0)))::integer)
        )
      end,
      last_error = case when p_success then null else left(coalesce(p_error, 'Delivery failed'), 500) end,\n      dead_lettered_at = case when p_success then null when attempts >= 12 then now() else null end
  where id = p_id and processed_at is null;

  if not found then
    raise exception 'Outbox item not found or already processed';
  end if;
end;
$function$;

revoke all on function public.nx_claim_push_outbox(integer) from public, anon, authenticated;
revoke all on function public.nx_complete_push_outbox(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.nx_claim_push_outbox(integer) to service_role;
grant execute on function public.nx_complete_push_outbox(bigint, boolean, text) to service_role;

commit;
