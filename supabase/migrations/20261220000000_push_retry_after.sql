-- NINH XA SO V1 - Honor push provider Retry-After for retryable events
-- Draft only. Apply in staging after reviewing existing outbox retry behavior.
begin;

-- Replace the current completion RPC with an optional provider-requested delay.
drop function if exists public.nx_complete_push_outbox(bigint, uuid, boolean, text);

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
  v_backoff_seconds integer;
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

  v_backoff_seconds := greatest(
    least(3600, (30 * power(2, greatest((select attempts from public.push_outbox where id = p_id) - 1, 0)))::integer),
    coalesce(p_retry_after_seconds, 0)
  );

  update public.push_outbox
  set processed_at = case when p_success then now() else null end,
      locked_at = null,
      lease_token = null,
      next_attempt_at = case
        when p_success then now()
        else now() + make_interval(secs => v_backoff_seconds)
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

revoke all on function public.nx_complete_push_outbox(bigint, uuid, boolean, text, integer)
  from public, anon, authenticated;
grant execute on function public.nx_complete_push_outbox(bigint, uuid, boolean, text, integer)
  to service_role;

commit;
