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
revoke all on public.feedback_attachments from anon, authenticated;
grant all on public.feedback_attachments to service_role;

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
