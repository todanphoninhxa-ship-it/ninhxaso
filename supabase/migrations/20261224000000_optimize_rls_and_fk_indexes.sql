-- NINH XA SO V1 - Staging-reviewed RLS initplan and FK index corrections
-- Safe, additive correction: preserves public read behavior and the fixed admin UID.
-- Apply after 20261223000000_push_snapshot_in_database.sql.
begin;

-- Replace FOR ALL with one SELECT policy plus explicit write policies.
-- This prevents authenticated SELECT policy overlap while retaining admin access
-- to unpublished announcements.
drop policy if exists "Quan tri toan quyen thong bao" on public.announcements;
drop policy if exists "Dan xem thong bao cong khai" on public.announcements;
create policy "Dan xem thong bao cong khai"
  on public.announcements
  for select to anon, authenticated
  using (
    is_published is true
    or (select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid
  );
create policy "Quan tri them thong bao"
  on public.announcements
  for insert to authenticated
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
create policy "Quan tri sua thong bao"
  on public.announcements
  for update to authenticated
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
create policy "Quan tri xoa thong bao"
  on public.announcements
  for delete to authenticated
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- Public information is already readable by everyone; admin needs write access only.
drop policy if exists "Quan tri toan quyen thong tin chung" on public.public_info;
create policy "Quan tri them thong tin chung"
  on public.public_info
  for insert to authenticated
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
create policy "Quan tri sua thong tin chung"
  on public.public_info
  for update to authenticated
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
create policy "Quan tri xoa thong tin chung"
  on public.public_info
  for delete to authenticated
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- Wrap auth.uid() in a scalar SELECT so PostgreSQL can evaluate it once per statement.
alter policy "Quan tri xem va ghi nhat ky"
  on public.audit_logs
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
alter policy "Quan tri toan quyen phan anh"
  on public.feedbacks
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
alter policy "Quan tri toan quyen cong viec"
  on public.tasks
  using ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check ((select auth.uid()) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- Add the four missing FK-leading indexes. No data is changed.
create index if not exists feedback_push_links_subscription_id_idx
  on public.feedback_push_links (subscription_id);
create index if not exists push_outbox_announcement_id_idx
  on public.push_outbox (announcement_id);
create index if not exists push_outbox_feedback_id_idx
  on public.push_outbox (feedback_id);
create index if not exists push_outbox_recovery_log_event_id_idx
  on public.push_outbox_recovery_log (event_id);

commit;
