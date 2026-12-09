-- NINH XÁ SỐ V1 — Web Push subscriptions and feedback-device links
-- DRAFT ONLY: deploy to a staging Supabase project and test RLS before production.
-- All writes/reads are intended to go through Edge Functions using service_role.
begin;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  audience text not null check (audience in ('citizen', 'admin')),
  admin_user_id uuid null references auth.users(id) on delete cascade,
  device_token_hash text null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint push_subscription_audience_owner_chk check (
    (audience = 'admin' and admin_user_id is not null and device_token_hash is null)
    or
    (audience = 'citizen' and admin_user_id is null and device_token_hash is not null)
  )
);

create index if not exists push_subscriptions_audience_active_idx
  on public.push_subscriptions (audience, is_active);
create index if not exists push_subscriptions_admin_user_idx
  on public.push_subscriptions (admin_user_id)
  where admin_user_id is not null;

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
grant all on public.push_subscriptions to service_role;
grant all on public.feedback_push_links to service_role;

commit;
