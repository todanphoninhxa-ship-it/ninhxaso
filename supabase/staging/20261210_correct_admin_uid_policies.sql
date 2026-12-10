-- NINH XA SO V1 — STAGING ONLY
-- Fix mismatch between the Staging app ADMIN_UID and the RLS admin UID.
-- Applied only to Supabase project myxzhantovuukuxqldah.
-- DO NOT apply this file to Production. It intentionally references the Staging admin UID.
-- Keeps existing policy operations and public access boundaries unchanged.

begin;

alter policy "Dan xem thong bao cong khai"
  on public.announcements
  using (is_published IS TRUE OR (select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri sua thong bao"
  on public.announcements
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid)
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri them thong bao"
  on public.announcements
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri xoa thong bao"
  on public.announcements
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri xem va ghi nhat ky"
  on public.audit_logs
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid)
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri toan quyen phan anh"
  on public.feedbacks
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid)
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri sua thong tin chung"
  on public.public_info
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid)
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri them thong tin chung"
  on public.public_info
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri xoa thong tin chung"
  on public.public_info
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

alter policy "Quan tri toan quyen cong viec"
  on public.tasks
  using ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid)
  with check ((select auth.uid()) = '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid);

commit;
