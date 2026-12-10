\set ON_ERROR_STOP on
set request.jwt.claim.role = 'service_role';

-- Seed one admin device and one citizen device.
insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
values (
  'https://fcm.googleapis.com/fcm/send/admin-test',
  '01234567890123456789012345678901234567890',
  'abcdefghijklmnop',
  'admin',
  '96770e00-51d0-494e-91f9-12d2f2dd58fa'
);
insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, device_token_hash)
values (
  'https://fcm.googleapis.com/fcm/send/citizen-test',
  '01234567890123456789012345678901234567890',
  'abcdefghijklmnop',
  'citizen',
  repeat('a', 64)
);

do $feedback_test$
declare
  v_feedback_id uuid;
begin
  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Nội dung phản ánh thử nghiệm hợp lệ',
    repeat('a', 64)
  );
  if not exists (select 1 from public.feedback_push_links where feedback_id = v_feedback_id) then
    raise exception 'Feedback device link was not created';
  end if;
  if not exists (select 1 from public.push_outbox where feedback_id = v_feedback_id and event_type = 'feedback_created') then
    raise exception 'Feedback-created outbox event was not enqueued';
  end if;

  update public.feedbacks set admin_reply = 'Đã tiếp nhận phản ánh', status = 'Đã xử lý'
  where id = v_feedback_id;

  if not exists (select 1 from public.push_outbox where feedback_id = v_feedback_id and event_type = 'feedback_replied') then
    raise exception 'Feedback-replied outbox event was not enqueued';
  end if;
  if not exists (select 1 from public.push_outbox where feedback_id = v_feedback_id and event_type = 'feedback_resolved') then
    raise exception 'Feedback-resolved outbox event was not enqueued';
  end if;
end
$feedback_test$;

insert into public.announcements(title, category, content, is_published)
values ('Thông báo thử nghiệm', 'Chung', 'Nội dung thử nghiệm', true);

do $announcement_test$
begin
  if not exists (select 1 from public.push_outbox where event_type = 'announcement_published') then
    raise exception 'Announcement-published outbox event was not enqueued';
  end if;
end
$announcement_test$;

do $rate_limit_test$
declare
  v_hash text := repeat('b', 64);
begin
  if public.nx_check_push_rate_limit(v_hash, 'feedback_create', 2, 600) is not true then
    raise exception 'First rate-limit request should pass';
  end if;
  if public.nx_check_push_rate_limit(v_hash, 'feedback_create', 2, 600) is not true then
    raise exception 'Second rate-limit request should pass';
  end if;
  if public.nx_check_push_rate_limit(v_hash, 'feedback_create', 2, 600) is not false then
    raise exception 'Third rate-limit request should be blocked';
  end if;
end
$rate_limit_test$;

create temporary table test_claimed_jobs as
select * from public.nx_claim_push_outbox(20);

do $delivery_test$
declare
  job record;
  v_delivery_id bigint;
  v_status text;
begin
  for job in select * from test_claimed_jobs loop
    perform public.nx_snapshot_push_recipients_from_db(job.id, job.lease_token);

    if not exists (select 1 from public.push_outbox_deliveries where event_id = job.id) then
      raise exception 'Expected recipient snapshot rows for event %', job.id;
    end if;

    select id, status into v_delivery_id, v_status
    from public.push_outbox_deliveries where event_id = job.id limit 1;
    if v_status <> 'pending' then
      raise exception 'New recipient delivery must start pending';
    end if;

    perform public.nx_record_push_delivery(job.id, job.lease_token, v_delivery_id, 'delivered', null, true);
    perform public.nx_complete_push_outbox(job.id, job.lease_token, true, null);
  end loop;
end
$delivery_test$;

do $assertions$
begin
  if exists (select 1 from public.push_outbox where processed_at is null) then
    raise exception 'All seeded outbox events should be processed';
  end if;
  if exists (select 1 from public.push_outbox_deliveries where status = 'pending') then
    raise exception 'No pending deliveries should remain after completion';
  end if;
  if exists (select 1 from public.push_outbox where processed_at is not null and recipients_snapshotted_at is null) then
    raise exception 'Processed events must have a recipient snapshot';
  end if;
  if exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'feedbacks' and policyname = 'Dan gui phan anh') then
    raise exception 'Direct public feedback INSERT policy should be removed by final migration';
  end if;
end
$assertions$;

-- Verify database-side recipient snapshot rejects more than 10,000 candidates
-- atomically, without leaving a partial delivery ledger or a snapshot marker.
do $snapshot_limit_test$
declare
  v_feedback_id uuid;
  v_event_id bigint;
  v_lease_token uuid;
  v_rejected boolean := false;
begin
  insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
  select
    'https://fcm.googleapis.com/fcm/send/admin-limit-' || n,
    '01234567890123456789012345678901234567890',
    'abcdefghijklmnop',
    'admin',
    '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid
  from generate_series(1, 10000) as n;

  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm tra giới hạn snapshot 10000 thiết bị', null
  );

  select id into v_event_id
  from public.push_outbox
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  select lease_token into v_lease_token
  from public.nx_claim_push_outbox(1);

  if v_lease_token is null then
    raise exception 'Expected to claim the over-limit feedback event';
  end if;

  begin
    perform public.nx_snapshot_push_recipients_from_db(v_event_id, v_lease_token);
  exception when others then
    if sqlerrm like '%exceeds the 10000-device safety limit%' then
      v_rejected := true;
    else
      raise;
    end if;
  end;

  if not v_rejected then
    raise exception 'Recipient snapshot over 10,000 candidates was not rejected';
  end if;

  if exists (select 1 from public.push_outbox_deliveries where event_id = v_event_id) then
    raise exception 'Over-limit recipient snapshot left partial delivery rows';
  end if;

  if exists (
    select 1 from public.push_outbox
    where id = v_event_id and recipients_snapshotted_at is not null
  ) then
    raise exception 'Over-limit recipient snapshot was incorrectly marked complete';
  end if;

  -- Keep the overflow fixture isolated: later fan-out tests must not inherit
  -- these 10,000 deliberately over-limit admin subscriptions.
  delete from public.push_subscriptions
  where endpoint like 'https://fcm.googleapis.com/fcm/send/admin-limit-%';
end
$snapshot_limit_test$;

-- Verify the final anonymous feedback policies actually protect the table.
create or replace function public.test_anon_feedback_is_private()
returns void language plpgsql
as $test$
begin
  if exists (select 1 from public.feedbacks) then
    raise exception 'Anonymous role can read private feedback rows';
  end if;
  begin
    insert into public.feedbacks(type, content)
    values ('Góp ý', 'Nội dung gửi thử từ anon');
    raise exception 'Anonymous feedback INSERT unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;

create or replace function public.test_admin_feedback_can_read()
returns void language plpgsql
as $test$
begin
  if not exists (select 1 from public.feedbacks) then
    raise exception 'Authorized admin cannot read feedback rows';
  end if;
end
$test$;

grant execute on function public.test_anon_feedback_is_private() to anon;
grant execute on function public.test_admin_feedback_can_read() to authenticated;

create or replace function public.test_other_authenticated_cannot_read_feedback()
returns void language plpgsql
as $test$
begin
  if exists (select 1 from public.feedbacks) then
    raise exception 'Non-admin authenticated role can read private feedback rows';
  end if;
end
$test$;

grant execute on function public.test_other_authenticated_cannot_read_feedback() to authenticated;



set role anon;
set request.jwt.claim.role = 'anon';
select public.test_anon_feedback_is_private();
reset role;

set role authenticated;
set request.jwt.claim.role = 'authenticated';
set request.jwt.claim.sub = '96770e00-51d0-494e-91f9-12d2f2dd58fa';
select public.test_admin_feedback_can_read();
reset role;

set role authenticated;
set request.jwt.claim.role = 'authenticated';
set request.jwt.claim.sub = '11111111-2222-4333-8444-555555555555';
select public.test_other_authenticated_cannot_read_feedback();
reset role;




-- Restore the simulated service-role JWT after the anon/admin RLS tests.
set request.jwt.claim.role = 'service_role';

-- Verify snapshot immutability, pending-delivery completion guard and stale-worker rejection.
do $lease_ledger_test$
declare
  v_feedback_id uuid;
  v_job record;
  v_reclaimed_job record;
  v_first_admin uuid;
  v_second_admin uuid;
  v_delivery_id bigint;
  v_delivery_count integer;
begin
  insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
  values (
    'https://fcm.googleapis.com/fcm/send/admin-second-test',
    '01234567890123456789012345678901234567890',
    'abcdefghijklmnop',
    'admin',
    '96770e00-51d0-494e-91f9-12d2f2dd58fa'
  )
  returning id into v_second_admin;

  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm thử tính bất biến của snapshot', null
  );

  select * into v_job from public.nx_claim_push_outbox(1) limit 1;
  if v_job.id is null then
    raise exception 'Expected a newly created outbox event to be claimable';
  end if;

  select id into v_first_admin
  from public.push_subscriptions
  where audience = 'admin' and id <> v_second_admin
  limit 1;

  perform public.nx_snapshot_push_recipients(v_job.id, v_job.lease_token, array[v_first_admin]::uuid[]);
  perform public.nx_snapshot_push_recipients(v_job.id, v_job.lease_token, array[v_first_admin, v_second_admin]::uuid[]);

  select count(*) into v_delivery_count
  from public.push_outbox_deliveries where event_id = v_job.id;
  if v_delivery_count <> 1 then
    raise exception 'Recipient snapshot changed after it was first recorded';
  end if;

  select id into v_delivery_id
  from public.push_outbox_deliveries where event_id = v_job.id limit 1;

  begin
    perform public.nx_complete_push_outbox(v_job.id, v_job.lease_token, true, null);
    raise exception 'Expected completion to reject pending recipient deliveries';
  exception when raise_exception then
    if sqlerrm <> 'Cannot complete while recipient deliveries remain pending' then
      raise;
    end if;
  end;

  update public.push_outbox
  set locked_at = now() - interval '16 minutes'
  where id = v_job.id;

  begin
    perform public.nx_record_push_delivery(v_job.id, v_job.lease_token, v_delivery_id, 'delivered', null, true);
    raise exception 'Expected stale worker ledger update to be rejected';
  exception when raise_exception then
    if sqlerrm <> 'Outbox lease is missing, expired, or no longer owned by this worker' then
      raise;
    end if;
  end;

  -- A second worker must reclaim the expired lease with a different token.
  select * into v_reclaimed_job
  from public.nx_claim_push_outbox(1)
  where id = v_job.id;

  if v_reclaimed_job.id is null or v_reclaimed_job.lease_token is null
     or v_reclaimed_job.lease_token = v_job.lease_token then
    raise exception 'Expired event was not reclaimed with a fresh lease token';
  end if;

  -- The former worker remains fenced out after the new claim.
  begin
    perform public.nx_complete_push_outbox(v_job.id, v_job.lease_token, false, 'stale worker');
    raise exception 'Old worker unexpectedly completed after lease takeover';
  exception when raise_exception then
    if sqlerrm <> 'Outbox lease is missing, expired, or no longer owned by this worker' then
      raise;
    end if;
  end;

  perform public.nx_record_push_delivery(
    v_reclaimed_job.id, v_reclaimed_job.lease_token, v_delivery_id, 'skipped',
    'Lease takeover integration test', false
  );
  perform public.nx_complete_push_outbox(
    v_reclaimed_job.id, v_reclaimed_job.lease_token, true, null
  );
end
$lease_ledger_test$;


-- Simulate a worker that committed one delivered ledger row but lost its
-- response/crashed before continuing. A replacement worker must retain that
-- terminal row and resume only the still-pending recipients.
do $resume_after_committed_delivery_test$
declare
  v_feedback_id uuid;
  v_event_id bigint;
  v_first_job record;
  v_reclaimed_job record;
  v_first_delivery_id bigint;
  v_delivered_count integer;
  v_pending_count integer;
  v_final_delivered_count integer;
begin
  insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
  values
    ('https://fcm.googleapis.com/fcm/send/resume-test-a',
     '01234567890123456789012345678901234567890',
     'abcdefghijklmnop', 'admin',
     '96770e00-51d0-494e-91f9-12d2f2dd58fa'),
    ('https://fcm.googleapis.com/fcm/send/resume-test-b',
     '01234567890123456789012345678901234567890',
     'abcdefghijklmnop', 'admin',
     '96770e00-51d0-494e-91f9-12d2f2dd58fa');

  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Recovery test', 'Simulate lost worker response after ledger commit', null
  );

  select id into v_event_id
  from public.push_outbox
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  select * into v_first_job
  from public.nx_claim_push_outbox(50)
  where id = v_event_id;

  if v_first_job.id is null or v_first_job.lease_token is null then
    raise exception 'Recovery test event was not claimed by the first worker';
  end if;

  perform public.nx_snapshot_push_recipients_from_db(v_event_id, v_first_job.lease_token);

  select id into v_first_delivery_id
  from public.push_outbox_deliveries
  where event_id = v_event_id
  order by id
  limit 1;

  if v_first_delivery_id is null then
    raise exception 'Recovery test did not create recipient ledger rows';
  end if;

  -- This transaction models the provider having accepted the push and the
  -- database having committed delivered, while the worker never received
  -- confirmation and stops before processing the next recipient.
  perform public.nx_record_push_delivery(
    v_event_id, v_first_job.lease_token, v_first_delivery_id, 'delivered', null, true
  );

  update public.push_outbox
  set locked_at = now() - interval '16 minutes'
  where id = v_event_id;

  select * into v_reclaimed_job
  from public.nx_claim_push_outbox(50)
  where id = v_event_id;

  if v_reclaimed_job.id is null or v_reclaimed_job.lease_token is null
     or v_reclaimed_job.lease_token = v_first_job.lease_token then
    raise exception 'Replacement worker did not receive a fresh lease token';
  end if;

  select count(*) into v_delivered_count
  from public.push_outbox_deliveries
  where event_id = v_event_id and status = 'delivered';

  select count(*) into v_pending_count
  from public.push_outbox_deliveries
  where event_id = v_event_id and status = 'pending';

  if v_delivered_count <> 1 or v_pending_count < 1 then
    raise exception 'Resume state is incorrect: delivered %, pending %',
      v_delivered_count, v_pending_count;
  end if;

  if exists (
    select 1 from public.push_outbox_deliveries
    where id = v_first_delivery_id and status = 'pending'
  ) then
    raise exception 'A committed delivered recipient was incorrectly returned to pending';
  end if;

  -- The replacement worker completes only rows that remain pending.
  for v_first_delivery_id in
    select id from public.push_outbox_deliveries
    where event_id = v_event_id and status = 'pending'
    order by id
  loop
    perform public.nx_record_push_delivery(
      v_event_id, v_reclaimed_job.lease_token, v_first_delivery_id, 'delivered', null, true
    );
  end loop;

  perform public.nx_complete_push_outbox(
    v_event_id, v_reclaimed_job.lease_token, true, null
  );

  select count(*) into v_final_delivered_count
  from public.push_outbox_deliveries
  where event_id = v_event_id and status = 'delivered';

  if v_final_delivered_count <> v_delivered_count + v_pending_count then
    raise exception 'Replacement worker did not finish every snapshotted recipient';
  end if;

  if exists (
    select 1 from public.push_outbox
    where id = v_event_id and processed_at is null
  ) then
    raise exception 'Recovery event was not completed after all pending recipients finished';
  end if;
end
$resume_after_committed_delivery_test$;


-- Stress-test a 3,000+ device fan-out across multiple PostgREST-sized pages.
-- Exercise stable 500-row cursor pages and retry accounting without sending real pushes.
do $large_fanout_test$
declare
  v_feedback_id uuid;
  v_job_id bigint;
  v_lease_token uuid;
  v_subscription_ids uuid[];
  v_page_ids bigint[];
  v_delivery_id bigint;
  v_last_id bigint := 0;
  v_page_count integer;
  v_total integer;
  v_pending integer;
  v_attempts integer;
  v_event_attempts integer;
  v_first_delivery_id bigint;
  v_slice_count integer;
  v_pending_after_cursor integer;
  v_exclude_ids bigint[];
  v_reclaimed_job record;
begin
  insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
  select
    'https://fcm.googleapis.com/fcm/send/stress-' || gs::text,
    '01234567890123456789012345678901234567890',
    'abcdefghijklmnop',
    'admin',
    '96770e00-51d0-494e-91f9-12d2f2dd58fa'
  from generate_series(1, 3001) as gs;

  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm thử phân trang trên một nghìn thiết bị nhận', null
  );

  create temporary table stress_claimed_jobs as
  select * from public.nx_claim_push_outbox(50);

  select id, lease_token into v_job_id, v_lease_token
  from stress_claimed_jobs
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  if v_job_id is null or v_lease_token is null then
    raise exception 'Large fan-out event was not claimed';
  end if;

  select array_agg(id order by id) into v_subscription_ids
  from public.push_subscriptions
  where audience = 'admin' and is_active;

  v_total := coalesce(cardinality(v_subscription_ids), 0);
  if v_total <= 3000 then
    raise exception 'Stress test did not create more than 3000 recipients (found %)', v_total;
  end if;

  perform public.nx_snapshot_push_recipients(v_job_id, v_lease_token, v_subscription_ids);

  if (select count(*) from public.push_outbox_deliveries where event_id = v_job_id) <> v_total then
    raise exception 'Recipient snapshot count does not match the active admin device count';
  end if;

  select coalesce(array_agg(id), '{}'::bigint[])
  into v_exclude_ids
  from public.push_outbox
  where id <> v_job_id
    and processed_at is null
    and dead_lettered_at is null;

  while true loop
    select array_agg(page.id order by page.id) into v_page_ids
    from (
      select id
      from public.push_outbox_deliveries
      where event_id = v_job_id
        and status = 'pending'
        and id > v_last_id
      order by id
      limit 500
    ) page;

    v_page_count := coalesce(cardinality(v_page_ids), 0);
    if v_page_count = 0 then
      exit;
    end if;

    v_slice_count := 0;
    foreach v_delivery_id in array v_page_ids loop
      if v_slice_count >= 25 then
        exit;
      end if;

      if v_first_delivery_id is null then
        v_first_delivery_id := v_delivery_id;
        -- Simulate a transient attempt, then a successful retry for this device.
        perform public.nx_record_push_delivery(
          v_job_id, v_lease_token, v_delivery_id, 'pending', 'HTTP 503', true
        );
        perform public.nx_record_push_delivery(
          v_job_id, v_lease_token, v_delivery_id, 'delivered', null, true
        );
      else
        perform public.nx_record_push_delivery(
          v_job_id, v_lease_token, v_delivery_id, 'skipped', 'Stress test: no provider call', false
        );
      end if;

      v_last_id := v_delivery_id;
      v_slice_count := v_slice_count + 1;
    end loop;

    select count(*) into v_pending_after_cursor
    from public.push_outbox_deliveries
    where event_id = v_job_id
      and status = 'pending'
      and id > v_last_id;

    if v_pending_after_cursor > 0 then
      perform public.nx_yield_push_outbox(v_job_id, v_lease_token);
      select * into v_reclaimed_job
      from public.nx_claim_push_outbox(1, v_exclude_ids)
      where id = v_job_id;

      if v_reclaimed_job.id is null or v_reclaimed_job.lease_token is null then
        raise exception 'Large fan-out event could not resume after a clean slice yield';
      end if;
      v_lease_token := v_reclaimed_job.lease_token;
    end if;
  end loop;

  select count(*) into v_pending
  from public.push_outbox_deliveries
  where event_id = v_job_id and status = 'pending';

  select attempts into v_attempts
  from public.push_outbox_deliveries
  where id = v_first_delivery_id;

  if v_pending <> 0 then
    raise exception 'Large fan-out pagination left % pending recipients', v_pending;
  end if;
  if v_attempts <> 2 then
    raise exception 'Transient retry should count exactly two attempts (found %)', v_attempts;
  end if;

  select attempts into v_event_attempts
  from public.push_outbox
  where id = v_job_id;
  if v_event_attempts <> 0 then
    raise exception 'Clean 25-recipient slice yields must not consume delivery failure attempts (found %)', v_event_attempts;
  end if;

  perform public.nx_complete_push_outbox(v_job_id, v_lease_token, true, null);
end
$large_fanout_test$;


-- Verify dead-letter recovery is atomic, audited, and claimable again.
do $dead_letter_recovery_test$
declare
  v_feedback_id uuid;
  v_event_id bigint;
  v_job record;
  v_logged_attempts integer;
  v_logged_lease_expirations integer;
  v_logged_error text;
  v_attempts integer;
  v_lease_expirations integer;
  v_dead_lettered_at timestamptz;
begin
  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm thử phục hồi sự kiện dead-letter', null
  );

  select id into v_event_id
  from public.push_outbox
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  update public.push_outbox
  set attempts = 12,
      lease_expirations = 7,
      dead_lettered_at = now(),
      locked_at = null,
      lease_token = null,
      last_error = 'Simulated terminal delivery failure'
  where id = v_event_id;

  perform public.nx_requeue_dead_push_outbox(
    v_event_id,
    'Đã kiểm tra nguyên nhân và xác nhận có thể thử lại'
  );

  select prior_attempts, prior_lease_expirations, prior_error
  into v_logged_attempts, v_logged_lease_expirations, v_logged_error
  from public.push_outbox_recovery_log
  where event_id = v_event_id
  order by id desc
  limit 1;

  if v_logged_attempts <> 12
     or v_logged_lease_expirations <> 7
     or v_logged_error <> 'Simulated terminal delivery failure' then
    raise exception 'Dead-letter recovery did not preserve failure count, lease expirations and prior error';
  end if;

  select attempts, lease_expirations, dead_lettered_at
  into v_attempts, v_lease_expirations, v_dead_lettered_at
  from public.push_outbox
  where id = v_event_id;

  if v_attempts <> 0 or v_lease_expirations <> 0 or v_dead_lettered_at is not null then
    raise exception 'Dead-letter event was not reset to a claimable state';
  end if;

  create temporary table recovery_claimed_jobs as
  select * from public.nx_claim_push_outbox(50);

  select * into v_job
  from recovery_claimed_jobs
  where id = v_event_id;

  if v_job.id is null or v_job.lease_token is null then
    raise exception 'Recovered event was not claimable';
  end if;

  perform public.nx_complete_push_outbox(
    v_job.id, v_job.lease_token, false, 'Simulated retry scheduled by integration test'
  );

  if not exists (
    select 1 from public.push_outbox
    where id = v_event_id
      and processed_at is null
      and locked_at is null
      and next_attempt_at > now()
      and dead_lettered_at is null
  ) then
    raise exception 'Failed retry did not release its lease and schedule backoff';
  end if;
end
$dead_letter_recovery_test$;


-- A worker crash on the twelfth expired lease is dead-lettered independently
-- from actual delivery failures and deliberate chunk yields.
do $final_attempt_lease_expiry_test$
declare
  v_feedback_id uuid;
  v_event_id bigint;
  v_job record;
  v_attempts integer;
  v_lease_expirations integer;
  v_dead_lettered_at timestamptz;
  v_locked_at timestamptz;
  v_lease_token uuid;
  v_last_error text;
begin
  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm thử worker chết sau nhiều lần lease hết hạn', null
  );

  select * into v_job
  from public.nx_claim_push_outbox(50)
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  if v_job.id is null or v_job.lease_token is null then
    raise exception 'Expired-lease event was not claimed';
  end if;
  v_event_id := v_job.id;

  update public.push_outbox
  set lease_expirations = 11,
      locked_at = now() - interval '16 minutes',
      last_error = 'Simulated worker crash after eleven expired leases'
  where id = v_event_id;

  perform public.nx_claim_push_outbox(50);

  select attempts, lease_expirations, dead_lettered_at, locked_at, lease_token, last_error
  into v_attempts, v_lease_expirations, v_dead_lettered_at, v_locked_at, v_lease_token, v_last_error
  from public.push_outbox
  where id = v_event_id;

  if v_attempts <> 0
     or v_lease_expirations <> 12
     or v_dead_lettered_at is null
     or v_locked_at is not null
     or v_lease_token is not null
     or position('Worker lease expired' in v_last_error) = 0 then
    raise exception 'Expired final lease was not safely dead-lettered independently of delivery failures';
  end if;
end
$final_attempt_lease_expiry_test$;

-- A large event yields after a slice; untouched events must be claimable first,
-- and a clean yield must not consume the delivery failure budget.
do $fair_fanout_yield_test$
declare
  v_big_feedback uuid;
  v_small_one_feedback uuid;
  v_small_two_feedback uuid;
  v_big_id bigint;
  v_small_one_id bigint;
  v_small_two_id bigint;
  v_big_job record;
  v_small_one_job record;
  v_small_two_job record;
  v_resume_job record;
  v_sub_id uuid;
  v_delivery_id bigint;
  v_attempts_before integer;
  v_attempts_after integer;
  v_exclude_ids bigint[];
begin
  v_big_feedback := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Fairness test', 'Large event used to test fair fan-out yielding', null
  );
  v_small_one_feedback := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Fairness test', 'Small event one used to test fair fan-out', null
  );
  v_small_two_feedback := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Fairness test', 'Small event two used to test fair fan-out', null
  );

  select id into v_big_id from public.push_outbox
  where feedback_id = v_big_feedback and event_type = 'feedback_created';
  select id into v_small_one_id from public.push_outbox
  where feedback_id = v_small_one_feedback and event_type = 'feedback_created';
  select id into v_small_two_id from public.push_outbox
  where feedback_id = v_small_two_feedback and event_type = 'feedback_created';

  update public.push_outbox set created_at = now() - interval '3 hours' where id = v_big_id;
  update public.push_outbox set created_at = now() - interval '2 hours' where id = v_small_one_id;
  update public.push_outbox set created_at = now() - interval '1 hour' where id = v_small_two_id;

  select coalesce(array_agg(id), '{}'::bigint[]) into v_exclude_ids
  from public.push_outbox
  where id not in (v_big_id, v_small_one_id, v_small_two_id)
    and processed_at is null
    and dead_lettered_at is null;

  select * into v_big_job
  from public.nx_claim_push_outbox(1, v_exclude_ids)
  where id = v_big_id;
  if v_big_job.id is null or v_big_job.lease_token is null then
    raise exception 'Oldest large event was not claimed first';
  end if;

  select id into v_sub_id
  from public.push_subscriptions
  where audience = 'admin' and is_active = true
  order by id
  limit 1;
  if v_sub_id is null then
    raise exception 'Fairness lease-fencing test requires an active admin subscription';
  end if;
  perform public.nx_snapshot_push_recipients(v_big_id, v_big_job.lease_token, array[v_sub_id]::uuid[]);
  select id into v_delivery_id
  from public.push_outbox_deliveries
  where event_id = v_big_id and subscription_id = v_sub_id;

  select attempts into v_attempts_before from public.push_outbox where id = v_big_id;
  perform public.nx_yield_push_outbox(v_big_id, v_big_job.lease_token);
  select attempts into v_attempts_after from public.push_outbox where id = v_big_id;

  if v_attempts_after <> v_attempts_before
     or exists (select 1 from public.push_outbox where id = v_big_id and lease_token is not null) then
    raise exception 'A clean yield consumed a failure attempt or retained its lease';
  end if;

  begin
    perform public.nx_record_push_delivery(
      v_big_id, v_big_job.lease_token, v_delivery_id, 'delivered', null, true
    );
    raise exception 'Stale worker unexpectedly wrote delivery after yielding its lease';
  exception when others then
    if sqlerrm <> 'Outbox lease is missing, expired, or no longer owned by this worker' then
      raise;
    end if;
  end;

  select * into v_small_one_job
  from public.nx_claim_push_outbox(1, v_exclude_ids || array[v_big_id]::bigint[])
  where id = v_small_one_id;
  if v_small_one_job.id is null then
    raise exception 'First untouched event did not get priority over the yielded large event';
  end if;
  perform public.nx_snapshot_push_recipients(v_small_one_id, v_small_one_job.lease_token, '{}'::uuid[]);
  perform public.nx_complete_push_outbox(v_small_one_id, v_small_one_job.lease_token, true, null);

  select * into v_small_two_job
  from public.nx_claim_push_outbox(1, v_exclude_ids || array[v_big_id, v_small_one_id]::bigint[])
  where id = v_small_two_id;
  if v_small_two_job.id is null then
    raise exception 'Second untouched event did not get priority over the yielded large event';
  end if;
  perform public.nx_snapshot_push_recipients(v_small_two_id, v_small_two_job.lease_token, '{}'::uuid[]);
  perform public.nx_complete_push_outbox(v_small_two_id, v_small_two_job.lease_token, true, null);

  select * into v_resume_job
  from public.nx_claim_push_outbox(1, v_exclude_ids || array[v_small_one_id, v_small_two_id]::bigint[])
  where id = v_big_id;
  if v_resume_job.id is null then
    raise exception 'Yielded large event was not resumable after smaller events';
  end if;
  perform public.nx_record_push_delivery(
    v_big_id, v_resume_job.lease_token, v_delivery_id, 'skipped',
    'Fairness test completed without provider call', false
  );
  perform public.nx_complete_push_outbox(v_big_id, v_resume_job.lease_token, true, null);
end
$fair_fanout_yield_test$;

-- Verify event audience isolation and exact feedback-device targeting.
do $recipient_isolation_test$
declare
  v_feedback_id uuid;
  v_created_job record;
  v_reply_job record;
  v_announcement_job record;
  v_announcement_id uuid;
  v_ids uuid[];
  v_unlinked_citizen_id uuid;
  v_linked_citizen_id uuid;
  v_count integer;
begin
  -- The schema must reject an admin subscription owned by any other UID.
  begin
    insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, admin_user_id)
    values (
      'https://fcm.googleapis.com/fcm/send/non-admin-device',
      '01234567890123456789012345678901234567890',
      'abcdefghijklmnop',
      'admin',
      '11111111-2222-4333-8444-555555555555'
    );
    raise exception 'Non-approved admin UID unexpectedly passed the ownership constraint';
  exception
    when check_violation then
      null;
  end;

  insert into public.push_subscriptions(endpoint, p256dh, auth_key, audience, device_token_hash)
  values (
    'https://fcm.googleapis.com/fcm/send/unlinked-citizen-device',
    '01234567890123456789012345678901234567890',
    'abcdefghijklmnop',
    'citizen',
    repeat('c', 64)
  )
  returning id into v_unlinked_citizen_id;

  select id into v_linked_citizen_id
  from public.push_subscriptions
  where audience = 'citizen' and device_token_hash = repeat('a', 64) and is_active;

  if v_linked_citizen_id is null then
    raise exception 'Linked citizen test device is missing';
  end if;

  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Người dân thử nghiệm', 'Kiểm thử cách ly người nhận thông báo', repeat('a', 64)
  );

  select * into v_created_job
  from public.nx_claim_push_outbox(50)
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  if v_created_job.id is null then
    raise exception 'Feedback-created event was not claimed';
  end if;

  select array_agg(id) into v_ids
  from public.push_subscriptions where is_active;

  perform public.nx_snapshot_push_recipients(v_created_job.id, v_created_job.lease_token, coalesce(v_ids, '{}'::uuid[]));

  select count(*) into v_count
  from public.push_outbox_deliveries
  where event_id = v_created_job.id;

  if v_count <> (
    select count(*) from public.push_subscriptions
    where audience = 'admin'
      and admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid
      and is_active
  ) or exists (
    select 1 from public.push_outbox_deliveries d
    join public.push_subscriptions s on s.id = d.subscription_id
    where d.event_id = v_created_job.id
      and (s.audience <> 'admin' or s.admin_user_id <> '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  ) then
    raise exception 'Feedback-created event included a citizen device or missed an approved admin device';
  end if;

  update public.feedbacks set admin_reply = 'Đã tiếp nhận phản ánh'
  where id = v_feedback_id;

  select * into v_reply_job
  from public.nx_claim_push_outbox(50)
  where feedback_id = v_feedback_id and event_type = 'feedback_replied';

  if v_reply_job.id is null then
    raise exception 'Feedback-replied event was not claimed';
  end if;

  perform public.nx_snapshot_push_recipients(v_reply_job.id, v_reply_job.lease_token, coalesce(v_ids, '{}'::uuid[]));

  select count(*) into v_count
  from public.push_outbox_deliveries
  where event_id = v_reply_job.id;

  if v_count <> 1 or not exists (
    select 1 from public.push_outbox_deliveries
    where event_id = v_reply_job.id and subscription_id = v_linked_citizen_id
  ) or exists (
    select 1 from public.push_outbox_deliveries
    where event_id = v_reply_job.id and subscription_id = v_unlinked_citizen_id
  ) then
    raise exception 'Feedback-replied event was not restricted to the device linked to that feedback';
  end if;

  insert into public.announcements(title, category, content, is_published)
  values ('Kiểm thử cách ly thông báo công khai', 'Chung', 'Nội dung kiểm thử', true)
  returning id into v_announcement_id;

  select * into v_announcement_job
  from public.nx_claim_push_outbox(50)
  where announcement_id = v_announcement_id and event_type = 'announcement_published';

  if v_announcement_job.id is null then
    raise exception 'Announcement-published event was not claimed';
  end if;

  perform public.nx_snapshot_push_recipients(v_announcement_job.id, v_announcement_job.lease_token, coalesce(v_ids, '{}'::uuid[]));

  select count(*) into v_count
  from public.push_outbox_deliveries
  where event_id = v_announcement_job.id;

  if v_count <> (
    select count(*) from public.push_subscriptions
    where audience = 'citizen' and is_active
  ) or exists (
    select 1 from public.push_outbox_deliveries d
    join public.push_subscriptions s on s.id = d.subscription_id
    where d.event_id = v_announcement_job.id and s.audience <> 'citizen'
  ) then
    raise exception 'Published announcement was not isolated to opted-in citizen devices';
  end if;
end
$recipient_isolation_test$;

-- Provider Retry-After must extend, never shorten, the normal exponential backoff.
do $retry_after_test$
declare
  v_feedback_id uuid;
  v_event_id bigint;
  v_job record;
  v_next_attempt_at timestamptz;
begin
  v_feedback_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Retry-After test', 'Kiểm thử thời gian chờ nhà cung cấp', null
  );
  select id into v_event_id
  from public.push_outbox
  where feedback_id = v_feedback_id and event_type = 'feedback_created';

  select * into v_job
  from public.nx_claim_push_outbox(1)
  where id = v_event_id;

  if v_job.id is null or v_job.lease_token is null then
    raise exception 'Retry-After test event was not claimed';
  end if;

  perform public.nx_snapshot_push_recipients(v_job.id, v_job.lease_token, '{}'::uuid[]);
  perform public.nx_complete_push_outbox(
    v_job.id, v_job.lease_token, false, 'HTTP 429', 120
  );

  select next_attempt_at into v_next_attempt_at
  from public.push_outbox where id = v_event_id;

  if v_next_attempt_at < now() + interval '115 seconds'
     or v_next_attempt_at > now() + interval '125 seconds' then
    raise exception 'Provider Retry-After was not honored (next attempt at %)', v_next_attempt_at;
  end if;
end
$retry_after_test$;


-- Duplicate submissions and uncertain network retries must resolve to one feedback row and one outbox event.
do $feedback_idempotency_test$
declare
  v_request_id uuid := gen_random_uuid();
  v_first_id uuid;
  v_retry_id uuid;
  v_feedback_count integer;
  v_event_count integer;
begin
  v_first_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Idempotency test', 'Nội dung kiểm thử gửi lại cùng mã yêu cầu', null, v_request_id
  );
  v_retry_id := public.nx_create_feedback_with_push_link(
    'Góp ý', 'Idempotency test', 'Nội dung kiểm thử gửi lại cùng mã yêu cầu', null, v_request_id
  );
  if v_first_id <> v_retry_id then
    raise exception 'A retry with the same request ID returned a different feedback ID';
  end if;
  select count(*) into v_feedback_count from public.feedbacks where idempotency_key = v_request_id;
  select count(*) into v_event_count from public.push_outbox where feedback_id = v_first_id and event_type = 'feedback_created';
  if v_feedback_count <> 1 or v_event_count <> 1 then
    raise exception 'Idempotent retry created duplicate feedback rows or push events';
  end if;
  begin
    perform public.nx_create_feedback_with_push_link(
      'Góp ý', 'Idempotency test', 'Nội dung khác nhưng dùng lại mã yêu cầu cũ', null, v_request_id
    );
    raise exception 'Reusing a request ID with a different payload unexpectedly succeeded';
  exception when sqlstate '22023' then
    null;
  end;
end
$feedback_idempotency_test$;

select 'push migration integration tests passed' as result;

-- Regression checks for queue and ledger indexes used by the fair dispatcher.
do $fair_queue_indexes_test$
begin
  if not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public' and indexname = 'push_outbox_fair_claim_idx'
  ) then
    raise exception 'Fair outbox claim expression index is missing';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public' and indexname = 'push_outbox_expired_lease_idx'
  ) then
    raise exception 'Expired lease recovery index is missing';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public' and indexname = 'push_outbox_deliveries_pending_cursor_idx'
  ) then
    raise exception 'Pending delivery cursor index is missing';
  end if;
end;
$fair_queue_indexes_test$;

-- Effective ACL regression checks: private data and privileged RPCs must not
-- become callable by anon/authenticated through direct or inherited grants.
do $effective_acl_test$
declare
  signature text;
  private_table text;
begin
  foreach signature in array array[
    'public.nx_validate_feedback_push_link()',
    'public.nx_enqueue_feedback_created()',
    'public.nx_enqueue_feedback_replied()',
    'public.nx_enqueue_announcement_published()',
    'public.nx_create_feedback_with_push_link(text,text,text,text,uuid)',
    'public.nx_claim_push_outbox(integer,bigint[])',
    'public.nx_yield_push_outbox(bigint,uuid)',
    'public.nx_complete_push_outbox(bigint,uuid,boolean,text,integer)',
    'public.nx_renew_push_outbox(bigint,uuid)',
    'public.nx_requeue_dead_push_outbox(bigint,text)',
    'public.nx_snapshot_push_recipients(bigint,uuid,uuid[])',
    'public.nx_snapshot_push_recipients_from_db(bigint,uuid)',
    'public.nx_record_push_delivery(bigint,uuid,bigint,text,text,boolean)',
    'public.nx_check_push_rate_limit(text,text,integer,integer)'
  ] loop
    if to_regprocedure(signature) is null then
      raise exception 'Expected protected function is missing: %', signature;
    end if;
    if has_function_privilege('anon', to_regprocedure(signature), 'EXECUTE')
       or has_function_privilege('authenticated', to_regprocedure(signature), 'EXECUTE') then
      raise exception 'Client role unexpectedly has EXECUTE on protected function: %', signature;
    end if;
    if signature not in (
      'public.nx_validate_feedback_push_link()',
      'public.nx_enqueue_feedback_created()',
      'public.nx_enqueue_feedback_replied()',
      'public.nx_enqueue_announcement_published()'
    ) and not has_function_privilege('service_role', to_regprocedure(signature), 'EXECUTE') then
      raise exception 'service_role is missing EXECUTE on protected RPC: %', signature;
    end if;
  end loop;

  -- SECURITY DEFINER functions must have a locked empty search_path and a
  -- privileged, non-client owner. This catches unsafe ownership/config drift.
  foreach signature in array array[
    'public.nx_validate_feedback_push_link()',
    'public.nx_enqueue_feedback_created()',
    'public.nx_enqueue_feedback_replied()',
    'public.nx_enqueue_announcement_published()',
    'public.nx_create_feedback_with_push_link(text,text,text,text,uuid)',
    'public.nx_claim_push_outbox(integer,bigint[])',
    'public.nx_yield_push_outbox(bigint,uuid)',
    'public.nx_complete_push_outbox(bigint,uuid,boolean,text,integer)',
    'public.nx_renew_push_outbox(bigint,uuid)',
    'public.nx_requeue_dead_push_outbox(bigint,text)',
    'public.nx_snapshot_push_recipients(bigint,uuid,uuid[])',
    'public.nx_snapshot_push_recipients_from_db(bigint,uuid)',
    'public.nx_record_push_delivery(bigint,uuid,bigint,text,text,boolean)',
    'public.nx_check_push_rate_limit(text,text,integer,integer)'
  ] loop
    if not exists (
      select 1
      from pg_catalog.pg_proc p
      join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
      where p.oid = to_regprocedure(signature)
        and p.prosecdef
        and owner_role.rolname not in ('anon', 'authenticated')
        and (owner_role.rolsuper or owner_role.rolbypassrls)
        and exists (
          select 1
          from unnest(coalesce(p.proconfig, array[]::text[])) setting
          where setting = 'search_path=""'
        )
    ) then
      raise exception 'SECURITY DEFINER function has unsafe owner or search_path: %', signature;
    end if;
  end loop;

  foreach private_table in array array[
    'push_subscriptions',
    'feedback_push_links',
    'push_outbox',
    'push_rate_limits',
    'push_outbox_recovery_log',
    'push_outbox_deliveries'
  ] loop
    if has_table_privilege('anon', to_regclass('public.' || private_table), 'SELECT')
       or has_table_privilege('anon', to_regclass('public.' || private_table), 'INSERT')
       or has_table_privilege('anon', to_regclass('public.' || private_table), 'UPDATE')
       or has_table_privilege('anon', to_regclass('public.' || private_table), 'DELETE')
       or has_table_privilege('authenticated', to_regclass('public.' || private_table), 'SELECT')
       or has_table_privilege('authenticated', to_regclass('public.' || private_table), 'INSERT')
       or has_table_privilege('authenticated', to_regclass('public.' || private_table), 'UPDATE')
       or has_table_privilege('authenticated', to_regclass('public.' || private_table), 'DELETE') then
      raise exception 'Client role unexpectedly has table access to private table: %', private_table;
    end if;
    if not has_table_privilege('service_role', to_regclass('public.' || private_table), 'SELECT')
       or not has_table_privilege('service_role', to_regclass('public.' || private_table), 'INSERT')
       or not has_table_privilege('service_role', to_regclass('public.' || private_table), 'UPDATE') then
      raise exception 'service_role is missing required table privileges: %', private_table;
    end if;
  end loop;
end
$effective_acl_test$;

select 'effective RLS and ACL regression tests passed' as result;

