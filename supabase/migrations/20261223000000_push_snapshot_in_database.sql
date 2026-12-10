-- NINH XA SO V1 - Snapshot push recipients inside PostgreSQL
-- Keep the Edge Function memory bounded and cap candidate materialization at 10,001 rows.
begin;

create or replace function public.nx_snapshot_push_recipients_from_db(
  p_id bigint,
  p_lease_token uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_snapshot_at timestamptz;
  v_event_type text;
  v_feedback_id uuid;
  v_candidate_count integer;
  v_recipient_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_id is null or p_lease_token is null then
    raise exception 'Outbox id and lease token are required';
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

  -- Snapshot is immutable. A retry resumes the existing ledger and never adds
  -- subscriptions registered after the original event was enqueued.
  if v_snapshot_at is not null then
    select count(*)::integer into v_recipient_count
    from public.push_outbox_deliveries
    where event_id = p_id;
    return coalesce(v_recipient_count, 0);
  end if;

  -- Each branch materializes at most 10,001 candidate IDs in one SQL statement.
  -- Counting and insertion share one MVCC statement snapshot, so a concurrent
  -- registration cannot slip between a separate count and insert.
  if v_event_type = 'feedback_created' then
    with candidates as materialized (
      select ps.id
      from public.push_subscriptions ps
      where ps.is_active = true
        and ps.audience = 'admin'
        and ps.admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid
      order by ps.id
      limit 10001
    ),
    candidate_count as (
      select count(*)::integer as total from candidates
    ),
    inserted as (
      insert into public.push_outbox_deliveries(event_id, subscription_id)
      select p_id, candidates.id
      from candidates
      cross join candidate_count
      where candidate_count.total <= 10000
      on conflict (event_id, subscription_id) do nothing
      returning 1
    )
    select candidate_count.total, (select count(*)::integer from inserted)
    into v_candidate_count, v_recipient_count
    from candidate_count;
  elsif v_event_type = 'announcement_published' then
    with candidates as materialized (
      select ps.id
      from public.push_subscriptions ps
      where ps.is_active = true and ps.audience = 'citizen'
      order by ps.id
      limit 10001
    ),
    candidate_count as (
      select count(*)::integer as total from candidates
    ),
    inserted as (
      insert into public.push_outbox_deliveries(event_id, subscription_id)
      select p_id, candidates.id
      from candidates
      cross join candidate_count
      where candidate_count.total <= 10000
      on conflict (event_id, subscription_id) do nothing
      returning 1
    )
    select candidate_count.total, (select count(*)::integer from inserted)
    into v_candidate_count, v_recipient_count
    from candidate_count;
  elsif v_event_type in ('feedback_replied', 'feedback_resolved') then
    with candidates as materialized (
      select ps.id
      from public.feedback_push_links fpl
      join public.push_subscriptions ps on ps.id = fpl.subscription_id
      where fpl.feedback_id = v_feedback_id
        and ps.is_active = true
        and ps.audience = 'citizen'
      order by ps.id
      limit 10001
    ),
    candidate_count as (
      select count(*)::integer as total from candidates
    ),
    inserted as (
      insert into public.push_outbox_deliveries(event_id, subscription_id)
      select p_id, candidates.id
      from candidates
      cross join candidate_count
      where candidate_count.total <= 10000
      on conflict (event_id, subscription_id) do nothing
      returning 1
    )
    select candidate_count.total, (select count(*)::integer from inserted)
    into v_candidate_count, v_recipient_count
    from candidate_count;
  else
    raise exception 'Unsupported push event type for recipient snapshot';
  end if;

  if v_candidate_count > 10000 then
    raise exception 'Recipient snapshot exceeds the 10000-device safety limit';
  end if;

  update public.push_outbox
  set recipients_snapshotted_at = now()
  where id = p_id and lease_token = p_lease_token;

  return coalesce(v_recipient_count, 0);
end;
$function$;

revoke all on function public.nx_snapshot_push_recipients_from_db(bigint, uuid)
  from public, anon, authenticated;

-- Supabase managed default ACLs grant sequence access to client roles;
-- remove it from every public-schema sequence after all push sequences exist.
revoke all on all sequences in schema public from anon, authenticated;
grant execute on function public.nx_snapshot_push_recipients_from_db(bigint, uuid)
  to service_role;

commit;
