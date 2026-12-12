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

-- A single advisory lock serializes image-path and document-path count checks.
-- The application creates images first and then uses the same feedback ID for document uploads.
create or replace function public.nx_enforce_feedback_attachments_total_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_feedback_id uuid;
  v_image_count integer := 0;
  v_document_count integer := 0;
begin
  if tg_table_name = 'feedbacks' then
    v_feedback_id := new.id;
  else
    v_feedback_id := new.feedback_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_feedback_id::text, 0));

  select coalesce(cardinality(f.image_paths), case when f.image_path is not null then 1 else 0 end, 0)
    into v_image_count
  from public.feedbacks f
  where f.id = v_feedback_id;

  if tg_table_name = 'feedbacks' then
    v_image_count := coalesce(cardinality(new.image_paths), case when new.image_path is not null then 1 else 0 end, 0);
  end if;

  select count(*) into v_document_count
  from public.feedback_attachments a
  where a.feedback_id = v_feedback_id;
  if tg_table_name = 'feedback_attachments' and tg_op = 'INSERT' then
    v_document_count := v_document_count + 1;
  end if;

  if v_image_count + v_document_count > 5 then
    raise exception 'A feedback may have at most five files.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

drop trigger if exists feedbacks_total_attachment_limit_insert on public.feedbacks;
create trigger feedbacks_total_attachment_limit_insert
before insert on public.feedbacks
for each row execute function public.nx_enforce_feedback_attachments_total_limit();

drop trigger if exists feedbacks_total_attachment_limit_update on public.feedbacks;
create trigger feedbacks_total_attachment_limit_update
before update of image_paths, image_path on public.feedbacks
for each row execute function public.nx_enforce_feedback_attachments_total_limit();

drop trigger if exists feedback_attachments_total_limit on public.feedback_attachments;
create trigger feedback_attachments_total_limit
before insert or update of feedback_id on public.feedback_attachments
for each row execute function public.nx_enforce_feedback_attachments_total_limit();

revoke all on function public.nx_enforce_feedback_attachments_total_limit() from public, anon, authenticated;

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
