-- NINH XA SO V1 - Idempotent feedback creation for double-clicks and uncertain network retries
-- Additive migration. Apply in staging only after review; do not apply to production without approval.
begin;

alter table public.feedbacks
  add column if not exists idempotency_key uuid null;

create unique index if not exists feedbacks_idempotency_key_uidx
  on public.feedbacks(idempotency_key)
  where idempotency_key is not null;

-- Remove the previous four-argument overload so PostgREST cannot select a
-- legacy non-idempotent RPC when the client omits the new argument.
drop function if exists public.nx_create_feedback_with_push_link(text, text, text, text);

create or replace function public.nx_create_feedback_with_push_link(
  p_type text,
  p_author text,
  p_content text,
  p_device_token_hash text default null,
  p_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_feedback_id uuid;
  v_subscription_id uuid;
  v_request_id uuid := coalesce(p_request_id, gen_random_uuid());
  v_type text := trim(coalesce(p_type, ''));
  v_author text := nullif(trim(coalesce(p_author, '')), '');
  v_content text := trim(coalesce(p_content, ''));
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_type is null or length(v_type) < 2 or length(v_type) > 100 then
    raise exception 'Invalid feedback type';
  end if;
  if p_content is null or length(v_content) < 5 or length(v_content) > 2000 then
    raise exception 'Feedback content must be 5 to 2000 characters';
  end if;
  if p_author is not null and length(v_author) > 120 then
    raise exception 'Author label too long';
  end if;
  if p_device_token_hash is not null and (length(p_device_token_hash) <> 64 or p_device_token_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'Invalid device token hash';
  end if;

  insert into public.feedbacks(type, author, content, idempotency_key)
  values (v_type, v_author, v_content, v_request_id)
  on conflict (idempotency_key) where idempotency_key is not null do nothing
  returning id into v_feedback_id;

  if v_feedback_id is null then
    select f.id into v_feedback_id
    from public.feedbacks f
    where f.idempotency_key = v_request_id;
    if not found then
      raise exception 'Idempotent feedback request could not be resolved';
    end if;
    if exists (
      select 1 from public.feedbacks f
      where f.id = v_feedback_id
        and (f.type is distinct from v_type
          or f.author is distinct from v_author
          or f.content is distinct from v_content)
    ) then
      raise exception using
        errcode = '22023',
        message = 'Idempotency key was already used for a different feedback payload';
    end if;
    -- A duplicate request returns the original ID. Its insert trigger and
    -- optional device link are not executed a second time.
    return v_feedback_id;
  end if;

  if p_device_token_hash is not null then
    select ps.id into v_subscription_id
    from public.push_subscriptions ps
    where ps.device_token_hash = p_device_token_hash
      and ps.audience = 'citizen'
      and ps.is_active = true
    limit 1;
    if v_subscription_id is not null then
      insert into public.feedback_push_links(feedback_id, subscription_id)
      values (v_feedback_id, v_subscription_id);
    end if;
  end if;

  return v_feedback_id;
end;
$function$;

revoke all on function public.nx_create_feedback_with_push_link(text, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.nx_create_feedback_with_push_link(text, text, text, text, uuid)
  to service_role;

commit;
