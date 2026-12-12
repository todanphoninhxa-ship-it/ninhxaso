alter table public.announcements
  add column if not exists content_edited_at timestamptz;

create or replace function public.nx_announcement_guard()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_op = 'DELETE' then
    if old.ever_published is true or old.is_published is true
       or old.status in ('published','scheduled','expired','withdrawn','archived') then
      raise exception 'Thong bao da cong khai khong duoc xoa vinh vien; hay thu hoi hoac luu tru.';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'scheduled' and new.starts_at is null then
      raise exception 'Thong bao len lich phai co thoi diem bat dau.';
    end if;
    if new.status in ('draft','expired','withdrawn','archived') and new.is_published is true then
      raise exception 'Trang thai nay khong duoc cong khai.';
    end if;
    if new.is_published is true then
      new.ever_published := true;
      if new.published_at is null and new.status = 'published' then new.published_at := now(); end if;
    end if;
    if new.created_by is null then new.created_by := auth.uid(); end if;
  else
    if old.withdrawn_at is null and new.withdrawn_at is not null
       and length(trim(coalesce(new.withdraw_reason,''))) < 5 then
      raise exception 'Thu hoi thong bao phai co ly do tu 5 ky tu.';
    end if;
    if old.archived_at is null and new.archived_at is not null
       and length(trim(coalesce(new.archive_reason,''))) < 5 then
      raise exception 'Luu tru thong bao phai co ly do tu 5 ky tu.';
    end if;
    if new.status = 'scheduled' and new.starts_at is null then
      raise exception 'Thong bao len lich phai co thoi diem bat dau.';
    end if;
    if new.status in ('draft','expired','withdrawn','archived') and new.is_published is true then
      raise exception 'Trang thai nay khong duoc cong khai.';
    end if;
    if new.is_published is true then
      new.ever_published := old.ever_published or true;
      if new.published_at is null and new.status = 'published' then new.published_at := now(); end if;
    else
      new.ever_published := old.ever_published;
    end if;
    new.updated_at := now();
    if old.title is distinct from new.title
       or old.content is distinct from new.content
       or old.category is distinct from new.category then
      new.content_edited_at := now();
    end if;
    if new.updated_by is null then new.updated_by := auth.uid(); end if;
  end if;
  return new;
end;
$function$;

-- Backfill only when the optional history table exists in this schema.
-- Fresh environments without announcement_history still get the timestamp column
-- and trigger; future edits are recorded by nx_announcement_guard().
do $migration$
begin
  if to_regclass('public.announcement_history') is not null then
    begin
      execute $backfill$
        update public.announcements a
        set content_edited_at = h.last_content_edit
        from (
          select announcement_id, max(created_at) as last_content_edit
          from public.announcement_history
          where action = 'content_edited'
          group by announcement_id
        ) h
        where a.id = h.announcement_id
          and a.content_edited_at is null
      $backfill$;
    exception when undefined_table then
      -- The optional history table may be removed between the existence check and backfill.
      null;
    end;
  end if;
end;
$migration$;
