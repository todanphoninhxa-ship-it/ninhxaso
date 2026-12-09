-- NINH XA SO V1 - RLS hardening draft
-- Preview/staging only. Review before running in Supabase SQL Editor.
-- Admin Supabase Auth UID supplied by project owner:
-- 96770e00-51d0-494e-91f9-12d2f2dd58fa
--
-- This migration preserves public reads for published announcements and public_info,
-- preserves anonymous feedback submission with the existing 5-2000 character rule,
-- and restricts private feedback reads plus all admin operations to this one UID.
-- Do not run on production until tested against the preview app and a rollback plan.

begin;

-- ANNOUNCEMENTS: public can read published notices; only the designated admin manages rows.
drop policy if exists "Dan xem thong bao cong khai" on public.announcements;
drop policy if exists "Quan tri toan quyen thong bao" on public.announcements;

create policy "Dan xem thong bao cong khai"
on public.announcements
for select
to anon, authenticated
using (is_published is true);

create policy "Quan tri toan quyen thong bao"
on public.announcements
for all
to authenticated
using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- AUDIT LOGS: only the designated admin can read or write audit records.
drop policy if exists "Quan tri xem va ghi nhat ky" on public.audit_logs;

create policy "Quan tri xem va ghi nhat ky"
on public.audit_logs
for all
to authenticated
using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- FEEDBACKS: anyone may submit a valid feedback; only the designated admin can read/manage it.
drop policy if exists "Dan gui phan anh" on public.feedbacks;
drop policy if exists "Dan xem phan anh" on public.feedbacks;
drop policy if exists "Quan tri toan quyen phan anh" on public.feedbacks;

create policy "Dan gui phan anh"
on public.feedbacks
for insert
to anon, authenticated
with check (
  char_length(content) >= 5
  and char_length(content) <= 2000
);

create policy "Quan tri toan quyen phan anh"
on public.feedbacks
for all
to authenticated
using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- PUBLIC INFO: everyone may read; only the designated admin can manage it.
drop policy if exists "Dan xem thong tin chung" on public.public_info;
drop policy if exists "Quan tri toan quyen thong tin chung" on public.public_info;

create policy "Dan xem thong tin chung"
on public.public_info
for select
to anon, authenticated
using (true);

create policy "Quan tri toan quyen thong tin chung"
on public.public_info
for all
to authenticated
using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- TASKS: only the designated admin can read or manage tasks.
drop policy if exists "Quan tri toan quyen cong viec" on public.tasks;

create policy "Quan tri toan quyen cong viec"
on public.tasks
for all
to authenticated
using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

commit;
