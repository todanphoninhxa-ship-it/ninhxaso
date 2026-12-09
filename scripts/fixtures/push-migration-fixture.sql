-- Minimal Supabase-compatible PostgreSQL fixture for migration integration tests.
\set ON_ERROR_STOP on
create extension if not exists pgcrypto;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then execute 'create role anon nologin'; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'create role authenticated nologin'; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then execute 'create role service_role nologin bypassrls'; end if;
end
$roles$;

create schema if not exists auth;
create schema if not exists supabase_migrations;
create table if not exists auth.users (id uuid primary key);
insert into auth.users(id) values ('96770e00-51d0-494e-91f9-12d2f2dd58fa') on conflict do nothing;
insert into auth.users(id) values ('11111111-2222-4333-8444-555555555555') on conflict do nothing;

create or replace function auth.role()
returns text language sql stable
as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  name text not null
);

create table public.feedbacks (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  author text,
  content text not null,
  status text default 'Chưa xử lý',
  admin_reply text,
  created_at timestamptz not null default now()
);
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text,
  content text,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  action text,
  created_at timestamptz not null default now()
);
create table public.public_info (
  key text primary key,
  content text not null,
  updated_at timestamptz default now()
);
create table public.tasks (
  id bigint generated always as identity primary key,
  title text,
  status text,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;
alter table public.audit_logs enable row level security;
alter table public.feedbacks enable row level security;
alter table public.public_info enable row level security;
alter table public.tasks enable row level security;

create policy "Quan tri toan quyen thong bao" on public.announcements
  for all to authenticated using (true) with check (true);
create policy "Dan xem thong bao cong khai" on public.announcements
  for select to anon, authenticated using (is_published is true);
create policy "Quan tri xem va ghi nhat ky" on public.audit_logs
  for all to authenticated using (true) with check (true);
create policy "Dan xem phan anh" on public.feedbacks
  for select to anon, authenticated using (true);
create policy "Dan gui phan anh" on public.feedbacks
  for insert to anon with check (length(trim(content)) between 5 and 2000);
create policy "Quan tri toan quyen phan anh" on public.feedbacks
  for all to authenticated using (true) with check (true);
create policy "Dan xem thong tin chung" on public.public_info
  for select to anon, authenticated using (true);
create policy "Quan tri toan quyen thong tin chung" on public.public_info
  for all to authenticated using (true) with check (true);
create policy "Quan tri toan quyen cong viec" on public.tasks
  for all to authenticated using (true) with check (true);

grant usage on schema public, auth to anon, authenticated, service_role;
grant select on public.announcements, public.public_info to anon, authenticated;
grant select, insert on public.feedbacks to anon;
grant all on public.feedbacks to authenticated;
grant all on all tables in schema public to service_role;
grant usage on schema supabase_migrations to postgres;
