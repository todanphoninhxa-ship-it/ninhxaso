alter table public.feedbacks
  add column if not exists archive_status text not null default 'Đang quản lý',
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists citizen_withdrawn_at timestamptz,
  add column if not exists citizen_withdrawal_reason text,
  add column if not exists resolution_cycle integer not null default 1;

update public.feedbacks
set completed_at = coalesce(completed_at, created_at)
where status = 'Đã xử lý' and completed_at is null;

alter table public.feedbacks
  add constraint feedbacks_processing_status_check
    check (status in ('Chờ xử lý','Đang xử lý','Đã xử lý')) not valid,
  add constraint feedbacks_archive_status_check
    check (archive_status in ('Đang quản lý','Đã lưu trữ')) not valid,
  add constraint feedbacks_resolution_cycle_check
    check (resolution_cycle >= 1) not valid;

alter table public.feedbacks validate constraint feedbacks_processing_status_check;
alter table public.feedbacks validate constraint feedbacks_archive_status_check;
alter table public.feedbacks validate constraint feedbacks_resolution_cycle_check;

create table if not exists public.feedback_access_tokens (
  feedback_id uuid primary key references public.feedbacks(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists public.feedback_content_history (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  action text not null check (action in ('citizen_edit','admin_approved_correction')),
  actor_type text not null check (actor_type in ('citizen','admin')),
  actor_user_id uuid,
  old_values jsonb not null,
  new_values jsonb not null,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists feedback_content_history_feedback_idx
  on public.feedback_content_history(feedback_id, created_at desc);

create table if not exists public.feedback_status_history (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  old_status text,
  new_status text,
  old_archive_status text,
  new_archive_status text,
  actor_type text not null check (actor_type in ('citizen','admin','system')),
  actor_user_id uuid,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists feedback_status_history_feedback_idx
  on public.feedback_status_history(feedback_id, created_at desc);

create table if not exists public.feedback_responses (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  response text not null check (length(trim(response)) between 2 and 2000),
  cycle_no integer not null default 1 check (cycle_no >= 1),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists feedback_responses_feedback_idx
  on public.feedback_responses(feedback_id, created_at desc);

create table if not exists public.feedback_change_requests (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  request_type text not null check (request_type in ('correction','withdrawal')),
  proposed_values jsonb,
  reason text not null check (length(trim(reason)) between 5 and 1000),
  status text not null default 'Chờ xem xét'
    check (status in ('Chờ xem xét','Đã chấp thuận','Đã từ chối')),
  review_reason text,
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists feedback_change_requests_feedback_idx
  on public.feedback_change_requests(feedback_id, requested_at desc);
create index if not exists feedback_change_requests_pending_idx
  on public.feedback_change_requests(status, requested_at);

create table if not exists public.feedback_events (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null,
  event_type text not null,
  actor_type text not null check (actor_type in ('citizen','admin','system')),
  actor_user_id uuid,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists feedback_events_feedback_idx
  on public.feedback_events(feedback_id, created_at desc);

create table if not exists public.feedback_access_rate_limits (
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  action text not null check (action in ('access','edit','withdraw','request')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, action)
);

create or replace function public.nx_check_feedback_rate_limit(
  p_ip_hash text, p_action text, p_limit integer, p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_count integer;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'service_role required';
  end if;
  if p_ip_hash is null or length(p_ip_hash) <> 64
     or p_ip_hash !~ '^[0-9a-f]{64}$'
     or p_action not in ('access','edit','withdraw','request')
     or p_limit < 1 or p_limit > 100
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;
  delete from public.feedback_access_rate_limits
  where updated_at < pg_catalog.now() - interval '7 days';
  insert into public.feedback_access_rate_limits(ip_hash, action, window_started_at, request_count)
  values (p_ip_hash, p_action, pg_catalog.now(), 1)
  on conflict (ip_hash, action) do update
  set window_started_at = case
        when public.feedback_access_rate_limits.window_started_at <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
          then pg_catalog.now()
        else public.feedback_access_rate_limits.window_started_at end,
      request_count = case
        when public.feedback_access_rate_limits.window_started_at <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
          then 1
        else public.feedback_access_rate_limits.request_count + 1 end,
      updated_at = pg_catalog.now()
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$function$;

alter table public.feedback_access_tokens enable row level security;
alter table public.feedback_content_history enable row level security;
alter table public.feedback_status_history enable row level security;
alter table public.feedback_responses enable row level security;
alter table public.feedback_change_requests enable row level security;
alter table public.feedback_events enable row level security;
alter table public.feedback_access_rate_limits enable row level security;

revoke all on public.feedback_access_tokens, public.feedback_content_history,
  public.feedback_status_history, public.feedback_responses,
  public.feedback_change_requests, public.feedback_events,
  public.feedback_access_rate_limits from anon, authenticated;
grant select, insert, update, delete on public.feedback_access_tokens,
  public.feedback_content_history, public.feedback_status_history,
  public.feedback_responses, public.feedback_change_requests,
  public.feedback_events, public.feedback_access_rate_limits to service_role;
revoke all on function public.nx_check_feedback_rate_limit(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.nx_check_feedback_rate_limit(text,text,integer,integer) to service_role;