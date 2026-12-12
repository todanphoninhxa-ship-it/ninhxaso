\set ON_ERROR_STOP on
BEGIN;

DO $privileges$
BEGIN
  IF has_function_privilege('anon',
      'public.nx_admin_feedback_mutation(text,uuid,uuid,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated',
      'public.nx_admin_feedback_mutation(text,uuid,uuid,text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Untrusted API roles must not execute the privileged feedback RPC';
  END IF;
  IF NOT has_function_privilege('service_role',
      'public.nx_admin_feedback_mutation(text,uuid,uuid,text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute the feedback RPC';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'nx_admin_feedback_mutation'
      AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'Feedback RPC must pin an empty search_path';
  END IF;

  IF has_function_privilege('anon','public.nx_claim_feedback_attachment_cleanup(uuid,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.nx_claim_feedback_attachment_cleanup(uuid,uuid)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.nx_claim_feedback_attachment_cleanup(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Attachment cleanup claim RPC grants are incorrect';
  END IF;
  IF has_function_privilege('anon','public.nx_finish_feedback_attachment_cleanup(uuid,uuid,text,uuid,boolean,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.nx_finish_feedback_attachment_cleanup(uuid,uuid,text,uuid,boolean,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.nx_finish_feedback_attachment_cleanup(uuid,uuid,text,uuid,boolean,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Attachment cleanup finish RPC grants are incorrect';
  END IF;
  IF has_table_privilege('anon','public.feedback_attachment_cleanup_jobs','SELECT')
     OR has_table_privilege('authenticated','public.feedback_attachment_cleanup_jobs','SELECT')
     OR NOT has_table_privilege('service_role','public.feedback_attachment_cleanup_jobs','SELECT') THEN
    RAISE EXCEPTION 'Attachment cleanup queue SELECT must be limited to service_role';
  END IF;
  IF has_table_privilege('service_role','public.feedback_attachment_cleanup_jobs','INSERT')
     OR has_table_privilege('service_role','public.feedback_attachment_cleanup_jobs','UPDATE')
     OR has_table_privilege('service_role','public.feedback_attachment_cleanup_jobs','DELETE') THEN
    RAISE EXCEPTION 'service_role must not directly mutate the cleanup queue';
  END IF;
END
$privileges$;

DO $atomic_success$
DECLARE
  v_feedback_id uuid := 'a2800000-0000-4000-8000-000000000001';
  v_request_id uuid;
  v_result jsonb;
  v_status text;
  v_cycle integer;
  v_action_count integer;
  v_event_id uuid;
  v_paths jsonb;
  v_cleanup_job_id uuid;
  v_lease_token uuid;
  v_previous_lease_token uuid;
  v_attempts integer;
BEGIN
  INSERT INTO public.feedbacks (
    id, type, author, content, status, archive_status, resolution_cycle, image_paths
  ) VALUES (
    v_feedback_id, 'Kiểm thử', 'Người gửi kiểm thử', 'Nội dung phản ánh dùng cho kiểm thử nguyên tử.',
    'Chờ xử lý', 'Đang quản lý', 1, ARRAY[v_feedback_id::text || '/attachment-1.jpg']::text[]
  );

  v_result := public.nx_admin_feedback_mutation(
    'admin_status', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('status', 'Đang xử lý', 'reason', 'Kiểm thử chuyển trạng thái')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Status start failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_status', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('status', 'Đã xử lý', 'reason', 'Kiểm thử hoàn thành')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Status completion failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_status', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('status', 'Đang xử lý', 'reason', 'Kiểm thử mở lại')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Status reopen failed: %', v_result; END IF;

  SELECT status, resolution_cycle INTO v_status, v_cycle
  FROM public.feedbacks WHERE id = v_feedback_id;
  IF v_status <> 'Đang xử lý' OR v_cycle <> 2 THEN
    RAISE EXCEPTION 'Status/reopen cycle mismatch: status %, cycle %', v_status, v_cycle;
  END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_reply', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('response', 'Đã tiếp nhận và đang xử lý.')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Reply failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_archive', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('reason', 'Lưu hồ sơ kiểm thử')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Archive failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_restore', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('reason', 'Khôi phục hồ sơ kiểm thử')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Restore failed: %', v_result; END IF;

  INSERT INTO public.feedback_change_requests (
    id, feedback_id, request_type, proposed_values, reason
  ) VALUES (
    'a2800000-0000-4000-8000-000000000011', v_feedback_id, 'correction',
    jsonb_build_object('type', 'Góp ý đã đính chính'),
    'Người gửi đề nghị sửa loại phản ánh.'
  ) RETURNING id INTO v_request_id;

  v_result := public.nx_admin_feedback_mutation(
    'admin_review_request', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object(
      'requestId', v_request_id, 'decision', 'approve',
      'reviewReason', 'Chấp thuận theo nội dung kiểm tra.'
    )
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Correction approval failed: %', v_result; END IF;

  SELECT type INTO v_status FROM public.feedbacks WHERE id = v_feedback_id;
  IF v_status <> 'Góp ý đã đính chính' THEN
    RAISE EXCEPTION 'Approved correction was not applied';
  END IF;

  INSERT INTO public.feedback_change_requests (
    id, feedback_id, request_type, proposed_values, reason
  ) VALUES (
    'a2800000-0000-4000-8000-000000000012', v_feedback_id, 'withdrawal',
    NULL, 'Người gửi đề nghị thu hồi phản ánh.'
  ) RETURNING id INTO v_request_id;

  v_result := public.nx_admin_feedback_mutation(
    'admin_review_request', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object(
      'requestId', v_request_id, 'decision', 'reject',
      'reviewReason', 'Chưa đủ căn cứ để chấp thuận.'
    )
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Withdrawal rejection failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_archive', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('reason', 'Lưu trữ trước khi xóa kiểm thử')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Final archive failed: %', v_result; END IF;

  v_result := public.nx_admin_feedback_mutation(
    'admin_delete', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test', jsonb_build_object('reason', 'Xóa dữ liệu fixture kiểm thử')
  );
  IF v_result->>'success' <> 'true' THEN RAISE EXCEPTION 'Delete failed: %', v_result; END IF;

  v_event_id := (v_result->>'delete_event_id')::uuid;
  v_paths := v_result->'attachment_paths';
  IF v_event_id IS NULL OR v_paths <> jsonb_build_array(v_feedback_id::text || '/attachment-1.jpg') THEN
    RAISE EXCEPTION 'Delete did not return cleanup metadata: %', v_result;
  END IF;
  IF EXISTS (SELECT 1 FROM public.feedbacks WHERE id = v_feedback_id) THEN
    RAISE EXCEPTION 'Feedback row still exists after atomic delete';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feedback_events WHERE id = v_event_id AND feedback_id = v_feedback_id) THEN
    RAISE EXCEPTION 'Permanent-delete event was not retained';
  END IF;

  SELECT id INTO v_cleanup_job_id FROM public.feedback_attachment_cleanup_jobs WHERE delete_event_id = v_event_id;
  IF v_cleanup_job_id IS NULL THEN RAISE EXCEPTION 'Cleanup job was not created atomically with feedback deletion'; END IF;

  v_result := public.nx_claim_feedback_attachment_cleanup(v_cleanup_job_id,'2f555bd7-d87e-4f02-9ac4-553745e5ba3b');
  IF v_result->>'success'<>'true' THEN RAISE EXCEPTION 'Initial cleanup claim failed: %',v_result; END IF;
  v_lease_token := (v_result->>'lease_token')::uuid;
  IF v_lease_token IS NULL OR (v_result->>'attempts')::integer<>1 THEN RAISE EXCEPTION 'Initial cleanup lease invalid: %',v_result; END IF;

  -- Simulate a crashed Edge Function: the old lease expires while the job is processing.
  v_previous_lease_token := v_lease_token;
  UPDATE public.feedback_attachment_cleanup_jobs
  SET lease_until=clock_timestamp()-interval '1 second'
  WHERE id=v_cleanup_job_id;
  v_result := public.nx_claim_feedback_attachment_cleanup(v_cleanup_job_id,'2f555bd7-d87e-4f02-9ac4-553745e5ba3b');
  IF v_result->>'success'<>'true' THEN RAISE EXCEPTION 'Expired lease was not recovered: %',v_result; END IF;
  v_lease_token := (v_result->>'lease_token')::uuid;
  IF (v_result->>'attempts')::integer<>2 OR v_lease_token=v_previous_lease_token THEN
    RAISE EXCEPTION 'Expired lease was not replaced safely: %',v_result;
  END IF;

  v_result := public.nx_finish_feedback_attachment_cleanup(v_cleanup_job_id,'2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test',v_lease_token,false,'Injected Storage failure for SQL state-machine test');
  IF v_result->>'success'<>'true' OR v_result->>'status'<>'retry' THEN RAISE EXCEPTION 'Storage failure was not queued for retry: %',v_result; END IF;

  v_result := public.nx_claim_feedback_attachment_cleanup(v_cleanup_job_id,'2f555bd7-d87e-4f02-9ac4-553745e5ba3b');
  IF v_result->>'success'<>'true' THEN RAISE EXCEPTION 'Retry claim failed: %',v_result; END IF;
  v_lease_token := (v_result->>'lease_token')::uuid;
  IF (v_result->>'attempts')::integer<>3 THEN RAISE EXCEPTION 'Retry counter did not increment: %',v_result; END IF;

  v_result := public.nx_finish_feedback_attachment_cleanup(v_cleanup_job_id,'2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
    'admin@example.test',v_lease_token,true,NULL);
  IF v_result->>'success'<>'true' OR v_result->>'status'<>'completed' THEN RAISE EXCEPTION 'Successful retry did not complete: %',v_result; END IF;

  SELECT status,attempts INTO v_status,v_attempts FROM public.feedback_attachment_cleanup_jobs WHERE id=v_cleanup_job_id;
  IF v_status<>'completed' OR v_attempts<>3 THEN RAISE EXCEPTION 'Final cleanup state invalid: %, %',v_status,v_attempts; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feedback_events WHERE id=v_event_id
    AND event_type='permanently_deleted' AND details->>'attachmentCleanupStatus'='completed') THEN
    RAISE EXCEPTION 'Delete event does not show completed cleanup';
  END IF;

  SELECT count(*) INTO v_action_count
  FROM public.audit_logs
  WHERE entity_id = v_feedback_id::text
    AND action IN (
      'DOI_TRANG_THAI_PHAN_ANH', 'PHAN_HOI_PHAN_ANH',
      'LUU_TRU_PHAN_ANH', 'KHOI_PHUC_PHAN_ANH',
      'DUYET_YEU_CAU_DINH_CHINH', 'TU_CHOI_YEU_CAU_THU_HOI',
      'BAT_DAU_XOA_PHAN_ANH', 'XOA_PHAN_ANH_VINH_VIEN'
    );
  IF v_action_count <> 11 THEN
    RAISE EXCEPTION 'Expected 11 central audit events for the successful scenario, found %', v_action_count;
  END IF;
  SELECT count(*) INTO v_action_count FROM public.audit_logs
  WHERE entity_id=v_feedback_id::text
    AND action IN ('BAT_DAU_DON_DEP_TEP_PHAN_ANH','DON_DEP_TEP_PHAN_ANH_THAT_BAI','DON_DEP_TEP_PHAN_ANH');
  IF v_action_count<>5 THEN RAISE EXCEPTION 'Expected five cleanup audit rows, found %',v_action_count; END IF;
END
$atomic_success$;

-- Inject a central audit failure. The RPC must roll back the business update,
-- module history and feedback event as one transaction.
CREATE OR REPLACE FUNCTION public.nx_test_reject_feedback_audit_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $test$
BEGIN
  IF NEW.action = 'DOI_TRANG_THAI_PHAN_ANH' THEN
    RAISE EXCEPTION 'Injected central audit failure' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$test$;

CREATE TRIGGER nx_test_reject_feedback_audit_insert
BEFORE INSERT ON public.audit_logs
FOR EACH ROW
EXECUTE FUNCTION public.nx_test_reject_feedback_audit_insert();

DO $atomic_failure$
DECLARE
  v_feedback_id uuid := 'a2800000-0000-4000-8000-000000000002';
  v_result jsonb;
  v_status text;
  v_count integer;
BEGIN
  INSERT INTO public.feedbacks (
    id, type, author, content, status, archive_status, resolution_cycle
  ) VALUES (
    v_feedback_id, 'Kiểm thử lỗi', 'Người gửi kiểm thử', 'Nội dung kiểm thử rollback giao dịch.',
    'Chờ xử lý', 'Đang quản lý', 1
  );

  BEGIN
    PERFORM public.nx_admin_feedback_mutation(
      'admin_status', v_feedback_id, '2f555bd7-d87e-4f02-9ac4-553745e5ba3b',
      'admin@example.test', jsonb_build_object('status', 'Đang xử lý', 'reason', 'Kiểm thử lỗi nhật ký')
    );
    RAISE EXCEPTION 'Expected injected audit failure did not occur' USING ERRCODE = 'P0002';
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN NULL;
    WHEN SQLSTATE 'P0002' THEN RAISE;
  END;

  SELECT status INTO v_status FROM public.feedbacks WHERE id = v_feedback_id;
  IF v_status <> 'Chờ xử lý' THEN
    RAISE EXCEPTION 'Business update was not rolled back after audit failure';
  END IF;

  SELECT count(*) INTO v_count FROM public.feedback_status_history WHERE feedback_id = v_feedback_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Status history survived failed atomic transaction'; END IF;

  SELECT count(*) INTO v_count FROM public.feedback_events WHERE feedback_id = v_feedback_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Feedback event survived failed atomic transaction'; END IF;

  SELECT count(*) INTO v_count FROM public.audit_logs
  WHERE entity_id = v_feedback_id::text AND action = 'DOI_TRANG_THAI_PHAN_ANH';
  IF v_count <> 0 THEN RAISE EXCEPTION 'Unexpected audit row exists after injected failure'; END IF;
END
$atomic_failure$;

DROP TRIGGER nx_test_reject_feedback_audit_insert ON public.audit_logs;
DROP FUNCTION public.nx_test_reject_feedback_audit_insert();

ROLLBACK;
