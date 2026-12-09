-- NINH XA SO V1 - Notify the submitting device when feedback is marked resolved
-- Draft only. Apply after the base Web Push migrations in staging.
begin;

alter table public.push_outbox
  drop constraint if exists push_outbox_event_type_check;
alter table public.push_outbox
  add constraint push_outbox_event_type_check
  check (event_type in ('feedback_created', 'feedback_replied', 'feedback_resolved', 'announcement_published'));

alter table public.push_outbox
  drop constraint if exists push_outbox_target_chk;
alter table public.push_outbox
  add constraint push_outbox_target_chk check (
    (event_type in ('feedback_created', 'feedback_replied', 'feedback_resolved')
      and feedback_id is not null and announcement_id is null)
    or
    (event_type = 'announcement_published'
      and announcement_id is not null and feedback_id is null)
  );

create or replace function public.nx_enqueue_feedback_replied()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.admin_reply, '') <> coalesce(old.admin_reply, '')
     and length(trim(coalesce(new.admin_reply, ''))) > 0 then
    insert into public.push_outbox(event_type, feedback_id)
    values ('feedback_replied', new.id);
  end if;

  if coalesce(new.status, '') <> coalesce(old.status, '')
     and new.status = 'Đã xử lý' then
    insert into public.push_outbox(event_type, feedback_id)
    values ('feedback_resolved', new.id);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_nx_feedback_replied_push on public.feedbacks;
create trigger trg_nx_feedback_replied_push
after update of admin_reply, status on public.feedbacks
for each row execute function public.nx_enqueue_feedback_replied();

revoke all on function public.nx_enqueue_feedback_replied() from public, anon, authenticated;

commit;
