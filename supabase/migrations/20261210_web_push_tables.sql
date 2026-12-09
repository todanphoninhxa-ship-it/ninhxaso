-- NINH XÁ SỐ V1 — Web Push subscriptions and feedback-device links
-- DRAFT ONLY: deploy to a staging Supabase project and test RLS before production.
-- All writes/reads are intended to go through Edge Functions using service_role.
begin;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (endpoint like 'https://%'),
  p256dh text not null check (length(p256dh) between 20 and 256),
  auth_key text not null check (length(auth_key) between 10 and 128),
  audience text not null check (audience in ('citizen', 'admin')),
  admin_user_id uuid null references auth.users(id) on delete cascade,
  device_token_hash text null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint push_subscription_audience_owner_chk check (
    (audience = 'admin' and admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid and device_token_hash is null)
    or
    (audience = 'citizen' and admin_user_id is null and device_token_hash is not null)
  )
);

drop trigger if exists trg_nx_validate_feedback_push_link on public.feedback_push_links;
create trigger trg_nx_validate_feedback_push_link
before insert or update on public.feedback_push_links
for each row execute function public.nx_validate_feedback_push_link();

create index if not exists push_subscriptions_audience_active_idx
  on public.push_subscriptions (audience, is_active);
create index if not exists push_subscriptions_admin_user_idx
  on public.push_subscriptions (admin_user_id)
  where admin_user_id is not null;

create or replace function public.nx_validate_feedback_push_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if not exists (
    select 1
    from public.push_subscriptions ps
    where ps.id = new.subscription_id
      and ps.audience = 'citizen'
      and ps.is_active = true
  ) then
    raise exception 'Feedback push link must reference an active citizen subscription';
  end if;
  return new;
end;
$;

create table if not exists public.feedback_push_links (
  feedback_id uuid primary key references public.feedbacks(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.feedback_push_links enable row level security;

-- No anon/authenticated policies are intentionally created.
-- Edge Functions use the service_role key, which bypasses RLS. Never expose it client-side.
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.feedback_push_links from anon, authenticated;
revoke all on function public.nx_validate_feedback_push_link() from public, anon, authenticated;
grant all on public.push_subscriptions to service_role;
grant all on public.feedback_push_links to service_role;

commit;
