-- NINH XA SO V1: support up to three compressed private feedback images.
-- Preserve the legacy image_path column and backfill it into image_paths.
alter table public.feedbacks
  add column if not exists image_paths text[];

update public.feedbacks
set image_paths = array[image_path]
where image_path is not null
  and image_paths is null;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.feedbacks'::regclass
      and conname = 'feedbacks_image_paths_max_three_chk'
  ) then
    alter table public.feedbacks
      add constraint feedbacks_image_paths_max_three_chk
      check (image_paths is null or cardinality(image_paths) <= 3);
  end if;
end
$migration$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-attachments', 'feedback-attachments', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Keep private access policy unchanged; only authorized admins can read objects.
