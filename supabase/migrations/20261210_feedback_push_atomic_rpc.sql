-- NINH XA SO V1 - Atomic anonymous feedback creation and optional device link
-- Draft only. Requires push_subscriptions, feedback_push_links, push_outbox migrations first.
begin;

create unique index if not exists push_subscriptions_device_token_hash_uidx
  on public.push_subscriptions(device_token_hash)
  where device_token_hash is not null;

create or replace function public.nx_create_feedback_with_push_link(
  p_type text,
  p_author text,
  p_content text,
  p_device_token_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_feedback_id uuid;
  v_subscription_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;

  if p_type is null or length(trim(p_type)) < 2 or length(p_type) > 100 then
    raise exception 'Invalid feedback type';
  end if;
  if p_content is null or length(trim(p_content)) < 5 or length(p_content) > 2000 then
    raise exception 'Feedback content must be 5 to 2000 characters';
  end if;
  if p_author is not null and length(p_author) > 120 then
    raise exception 'Author label too long';
  end if;

  insert into public.feedbacks(type, author, content)
  values (trim(p_type), nullif(trim(p_author), ''), trim(p_content))
  returning id into v_feedback_id;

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

revoke all on function public.nx_create_feedback_with_push_link(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.nx_create_feedback_with_push_link(text, text, text, text)
  to service_role;

commit;
