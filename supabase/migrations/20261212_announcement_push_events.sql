-- NINH XA SO V1 - Published announcement push events
-- Additive draft. Apply only after base Web Push migrations in staging.
begin;

alter table public.push_outbox
  alter column feedback_id drop not null,
  add column if not exists announcement_id uuid null references public.announcements(id) on delete cascade;

alter table public.push_outbox
  drop constraint if exists push_outbox_event_type_check;
alter table public.push_outbox
  add constraint push_outbox_event_type_check
  check (event_type in ('feedback_created', 'feedback_replied', 'announcement_published'));

alter table public.push_outbox
  drop constraint if exists push_outbox_target_chk;
alter table public.push_outbox
  add constraint push_outbox_target_chk check (
    (event_type in ('feedback_created', 'feedback_replied')
      and feedback_id is not null and announcement_id is null)
    or
    (event_type = 'announcement_published'
      and announcement_id is not null and feedback_id is null)
  );

create or replace function public.nx_enqueue_announcement_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.is_published is true then
      insert into public.push_outbox(event_type, announcement_id)
      values ('announcement_published', new.id);
    end if;
  elsif new.is_published is true and old.is_published is distinct from true then
    insert into public.push_outbox(event_type, announcement_id)
    values ('announcement_published', new.id);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_nx_announcement_published_push on public.announcements;
create trigger trg_nx_announcement_published_push
after insert or update of is_published on public.announcements
for each row execute function public.nx_enqueue_announcement_published();

revoke all on function public.nx_enqueue_announcement_published() from public, anon, authenticated;

commit;
