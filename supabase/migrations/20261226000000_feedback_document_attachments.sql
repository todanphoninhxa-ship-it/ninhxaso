-- NINH XA SO V1: private document attachments for public feedback.
-- Existing image_paths/image_path remain intact for backward compatibility.
create table if not exists public.feedback_attachments (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  status text not null default 'pending' check (status in ('pending','uploaded')),
  created_at timestamptz not null default now(),
  uploaded_at timestamptz,
  constraint feedback_attachments_allowed_mime_chk check (
    mime_type in (
      'application/pdf',
      'image/jpeg',
      'image/png',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  )
);
create index if not exists feedback_attachments_feedback_id_idx
  on public.feedback_attachments(feedback_id, created_at);
alter table public.feedback_attachments enable row level security;
revoke all on public.feedback_attachments from public, anon, authenticated;
grant all on public.feedback_attachments to service_role;
drop policy if exists feedback_attachments_service_role_all on public.feedback_attachments;
create policy feedback_attachments_service_role_all on public.feedback_attachments
  for all to service_role using (true) with check (true);

update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array[
      'image/jpeg','image/png','image/webp',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
where id = 'feedback-attachments';

-- Enforce the combined five-file limit under a per-feedback transaction lock.
-- The existing image limit remains three; images and documents share the total cap.
create or replace function public.nx_enforce_feedback_attachment_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_image_count integer;
  v_document_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.feedback_id::text, 0)
  );


  select coalesce(cardinality(image_paths), 0)
    into v_image_count
  from public.feedbacks
  where id = new.feedback_id
  for update;

  select count(*)::integer
    into v_document_count
  from public.feedback_attachments
  where feedback_id = new.feedback_id;

  if coalesce(v_image_count, 0) + coalesce(v_document_count, 0) >= 5 then
    raise exception 'A feedback item may contain at most five files';
  end if;
  return new;
end;
$function$;

revoke all on function public.nx_enforce_feedback_attachment_total() from public, anon, authenticated;\n\ndrop trigger if exists feedback_attachments_total_limit on public.feedback_attachments;
create trigger feedback_attachments_total_limit
before insert on public.feedback_attachments
for each row execute function public.nx_enforce_feedback_attachment_total();
