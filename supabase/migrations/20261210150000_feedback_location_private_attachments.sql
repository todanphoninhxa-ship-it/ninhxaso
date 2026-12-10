-- NINH XA SO V1: optional feedback location and private image attachments.
-- Staging migration; private bucket is writable only by the feedback-create Edge Function (service role).
alter table public.feedbacks
  add column if not exists location text,
  add column if not exists image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-attachments', 'feedback-attachments', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "feedback attachments readable by admins" on storage.objects;
create policy "feedback attachments readable by admins"
on storage.objects for select to authenticated
using (
  bucket_id = 'feedback-attachments'
  and (select auth.uid()) in (
    '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid,
    '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid
  )
);
