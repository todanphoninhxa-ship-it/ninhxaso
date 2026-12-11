update public.feedbacks f
set completed_at = null
where f.status = 'Đã xử lý'
  and f.completed_at = f.created_at
  and not exists (
    select 1 from public.feedback_status_history h
    where h.feedback_id = f.id and h.new_status = 'Đã xử lý'
  );

insert into public.feedback_status_history (
  feedback_id, old_status, new_status, old_archive_status, new_archive_status,
  actor_type, actor_user_id, reason, created_at
)
select
  f.id, null, f.status, null, f.archive_status,
  'system', null,
  'Ghi nhận trạng thái hiện có tại thời điểm nâng cấp; phiên bản trước chưa lưu lịch sử và thời điểm xử lý thực tế.',
  now()
from public.feedbacks f
where not exists (
  select 1 from public.feedback_status_history h where h.feedback_id = f.id
);