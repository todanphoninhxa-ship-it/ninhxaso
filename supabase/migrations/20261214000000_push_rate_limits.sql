-- NINH XA SO V1 - Atomic rate limiting for public Edge Function endpoints
-- Draft only. Apply in staging after verifying Supabase gateway client-IP headers.
begin;

create table if not exists public.push_rate_limits (
  ip_hash text not null,
  action text not null check (action in ('citizen_register', 'admin_register', 'feedback_create', 'citizen_unregister')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, action)
);

create index if not exists push_rate_limits_updated_at_idx on public.push_rate_limits(updated_at);

alter table public.push_rate_limits enable row level security;
revoke all on public.push_rate_limits from anon, authenticated;
grant all on public.push_rate_limits to service_role;

create or replace function public.nx_check_push_rate_limit(
  p_ip_hash text, p_action text, p_limit integer, p_window_seconds integer
)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_ip_hash is null or length(p_ip_hash) <> 64
     or p_ip_hash !~ '^[0-9a-f]{64}$'
     or p_action not in ('citizen_register', 'admin_register', 'feedback_create', 'citizen_unregister')
     or p_limit < 1 or p_limit > 100
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;

  -- Keep only a short rolling history of keyed IP hashes.
  delete from public.push_rate_limits where updated_at < now() - interval '7 days';

  insert into public.push_rate_limits(ip_hash, action, window_started_at, request_count)
  values (p_ip_hash, p_action, now(), 1)
  on conflict (ip_hash, action) do update
  set window_started_at = case
        when public.push_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
        else public.push_rate_limits.window_started_at end,
      request_count = case
        when public.push_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
        else public.push_rate_limits.request_count + 1 end,
      updated_at = now()
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$function$;

revoke all on function public.nx_check_push_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.nx_check_push_rate_limit(text, text, integer, integer)
  to service_role;

commit;
