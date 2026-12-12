-- NINH XA SO V1
-- Atomically apply administrator feedback mutations and append central audit events.
-- Storage object cleanup remains an external post-commit operation.

BEGIN;

CREATE OR REPLACE FUNCTION public.nx_admin_feedback_mutation(
  p_action text,
  p_feedback_id uuid,
  p_actor_user_id uuid,
  p_actor_email text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_feedback public.feedbacks%ROWTYPE;
  v_updated public.feedbacks%ROWTYPE;
  v_request public.feedback_change_requests%ROWTYPE;
  v_reason text;
  v_review_reason text;
  v_next_status text;
  v_next_archive text;
  v_request_action text;
  v_request_status text;
  v_proposed jsonb;
  v_old_values jsonb;
  v_new_values jsonb;
  v_paths text[];
  v_delete_event_id uuid;
  v_now timestamptz;
BEGIN
  -- The Edge Function independently verifies the bearer JWT. This fixed-UID
  -- guard prevents a service-role caller from attributing an event to another user.
  IF p_actor_user_id IS DISTINCT FROM '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid THEN
    RETURN jsonb_build_object('success', false, 'status', 403, 'error', 'Không có quyền quản trị.');
  END IF;

  IF p_feedback_id IS NULL OR p_action IS NULL OR p_action NOT IN (
    'admin_status', 'admin_reply', 'admin_archive', 'admin_restore',
    'admin_delete', 'admin_review_request'
  ) OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Thông tin thao tác không hợp lệ.');
  END IF;

  -- Serialize all administrator mutations for a feedback row.
  SELECT * INTO v_feedback
  FROM public.feedbacks
  WHERE id = p_feedback_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 404, 'error', 'Không tìm thấy phản ánh.');
  END IF;

  v_now := clock_timestamp();
  v_reason := nullif(btrim(p_payload->>'reason'), '');

  IF p_action = 'admin_status' THEN
    v_next_status := p_payload->>'status';
    IF v_next_status IS NULL OR v_next_status NOT IN ('Chờ xử lý', 'Đang xử lý', 'Đã xử lý') THEN
      RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Trạng thái xử lý không hợp lệ.');
    END IF;
    IF v_next_status = v_feedback.status THEN
      RETURN jsonb_build_object('success', true, 'unchanged', true);
    END IF;
    IF v_feedback.status IS NULL OR NOT (
      (v_feedback.status = 'Chờ xử lý' AND v_next_status = 'Đang xử lý')
      OR (v_feedback.status = 'Đang xử lý' AND v_next_status = 'Đã xử lý')
      OR (v_feedback.status = 'Đã xử lý' AND v_next_status = 'Đang xử lý')
    ) THEN
      RETURN jsonb_build_object('success', false, 'status', 409, 'error',
        'Không thể chuyển trạng thái theo chiều này. Chỉ được bắt đầu xử lý, xác nhận hoàn thành hoặc mở lại phản ánh đã xử lý.');
    END IF;
    IF v_feedback.archive_status <> 'Đang quản lý' THEN
      RETURN jsonb_build_object('success', false, 'status', 409, 'error', 'Không thể đổi trạng thái phản ánh đã lưu trữ.');
    END IF;

    UPDATE public.feedbacks
    SET status = v_next_status,
        started_at = CASE WHEN v_next_status = 'Đang xử lý' THEN v_now ELSE started_at END,
        completed_at = CASE
          WHEN v_next_status = 'Đã xử lý' THEN v_now
          WHEN v_next_status = 'Đang xử lý' AND v_feedback.status = 'Đã xử lý' THEN NULL
          ELSE completed_at
        END,
        resolution_cycle = CASE
          WHEN v_next_status = 'Đang xử lý' AND v_feedback.status = 'Đã xử lý'
            THEN coalesce(v_feedback.resolution_cycle, 1) + 1
          ELSE coalesce(v_feedback.resolution_cycle, 1)
        END
    WHERE id = p_feedback_id
    RETURNING * INTO v_updated;

    INSERT INTO public.feedback_status_history (
      feedback_id, old_status, new_status, old_archive_status, new_archive_status,
      actor_type, actor_user_id, reason
    ) VALUES (
      p_feedback_id, v_feedback.status, v_updated.status,
      v_feedback.archive_status, v_updated.archive_status,
      'admin', p_actor_user_id, v_reason
    );

    INSERT INTO public.feedback_events (
      feedback_id, event_type, actor_type, actor_user_id, reason, details
    ) VALUES (
      p_feedback_id,
      CASE WHEN v_feedback.status = 'Đã xử lý' AND v_next_status = 'Đang xử lý'
        THEN 'reopened' ELSE 'status_changed' END,
      'admin', p_actor_user_id, v_reason,
      jsonb_build_object('from', v_feedback.status, 'to', v_updated.status,
        'cycle', v_updated.resolution_cycle)
    );

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, reason, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email, 'DOI_TRANG_THAI_PHAN_ANH',
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('status', v_feedback.status, 'resolution_cycle', v_feedback.resolution_cycle),
      jsonb_build_object('status', v_updated.status, 'resolution_cycle', v_updated.resolution_cycle),
      v_reason, 'success', 'web', v_now
    );

    RETURN jsonb_build_object('success', true);
  END IF;

  IF p_action = 'admin_reply' THEN
    v_reason := NULL;
    IF length(btrim(coalesce(p_payload->>'response', ''))) < 2
       OR length(btrim(coalesce(p_payload->>'response', ''))) > 2000 THEN
      RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Nội dung phản hồi phải từ 2 đến 2.000 ký tự.');
    END IF;

    INSERT INTO public.feedback_responses (feedback_id, response, cycle_no, created_by)
    VALUES (p_feedback_id, btrim(p_payload->>'response'),
      coalesce(v_feedback.resolution_cycle, 1), p_actor_user_id);

    UPDATE public.feedbacks
    SET admin_reply = btrim(p_payload->>'response')
    WHERE id = p_feedback_id;

    INSERT INTO public.feedback_events (
      feedback_id, event_type, actor_type, actor_user_id, details
    ) VALUES (
      p_feedback_id, 'admin_replied', 'admin', p_actor_user_id,
      jsonb_build_object('cycle', coalesce(v_feedback.resolution_cycle, 1))
    );

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email, 'PHAN_HOI_PHAN_ANH',
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('has_admin_reply', v_feedback.admin_reply IS NOT NULL,
        'resolution_cycle', coalesce(v_feedback.resolution_cycle, 1)),
      jsonb_build_object('has_admin_reply', true,
        'resolution_cycle', coalesce(v_feedback.resolution_cycle, 1)),
      'success', 'web', v_now
    );

    RETURN jsonb_build_object('success', true);
  END IF;

  IF p_action IN ('admin_archive', 'admin_restore') THEN
    v_next_archive := CASE WHEN p_action = 'admin_archive' THEN 'Đã lưu trữ' ELSE 'Đang quản lý' END;
    IF v_feedback.archive_status = v_next_archive THEN
      RETURN jsonb_build_object('success', false, 'status', 409,
        'error', CASE WHEN p_action = 'admin_archive'
          THEN 'Phản ánh đã được lưu trữ.' ELSE 'Phản ánh không nằm trong lưu trữ.' END);
    END IF;

    UPDATE public.feedbacks
    SET archive_status = v_next_archive,
        archived_at = CASE WHEN v_next_archive = 'Đã lưu trữ' THEN v_now ELSE NULL END
    WHERE id = p_feedback_id
    RETURNING * INTO v_updated;

    INSERT INTO public.feedback_status_history (
      feedback_id, old_status, new_status, old_archive_status, new_archive_status,
      actor_type, actor_user_id, reason
    ) VALUES (
      p_feedback_id, v_feedback.status, v_feedback.status,
      v_feedback.archive_status, v_updated.archive_status,
      'admin', p_actor_user_id, v_reason
    );

    INSERT INTO public.feedback_events (
      feedback_id, event_type, actor_type, actor_user_id, reason
    ) VALUES (
      p_feedback_id,
      CASE WHEN p_action = 'admin_archive' THEN 'archived' ELSE 'restored' END,
      'admin', p_actor_user_id, v_reason
    );

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, reason, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email,
      CASE WHEN p_action = 'admin_archive' THEN 'LUU_TRU_PHAN_ANH' ELSE 'KHOI_PHUC_PHAN_ANH' END,
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('archive_status', v_feedback.archive_status),
      jsonb_build_object('archive_status', v_updated.archive_status),
      v_reason, 'success', 'web', v_now
    );

    RETURN jsonb_build_object('success', true);
  END IF;

  IF p_action = 'admin_review_request' THEN
    IF p_payload->>'decision' IS NULL OR p_payload->>'decision' NOT IN ('approve', 'reject')
       OR length(btrim(coalesce(p_payload->>'reviewReason', ''))) < 5
       OR length(btrim(coalesce(p_payload->>'reviewReason', ''))) > 1000
       OR coalesce(p_payload->>'requestId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Thông tin xét duyệt không hợp lệ hoặc lý do chưa đủ 5 ký tự.');
    END IF;
    v_review_reason := btrim(p_payload->>'reviewReason');

    SELECT * INTO v_request
    FROM public.feedback_change_requests
    WHERE id = (p_payload->>'requestId')::uuid
      AND feedback_id = p_feedback_id
    FOR UPDATE;

    IF NOT FOUND OR v_request.status <> 'Chờ xem xét' THEN
      RETURN jsonb_build_object('success', false, 'status', 409, 'error', 'Yêu cầu không còn chờ xem xét.');
    END IF;

    IF p_payload->>'decision' = 'approve' AND v_request.request_type = 'correction' THEN
      v_proposed := v_request.proposed_values;
      IF v_proposed IS NULL OR jsonb_typeof(v_proposed) <> 'object'
         OR NOT (v_proposed ?| ARRAY['type', 'author', 'content', 'location'])
         OR EXISTS (
           SELECT 1 FROM jsonb_object_keys(v_proposed) AS item(key)
           WHERE item.key NOT IN ('type', 'author', 'content', 'location')
         ) THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Nội dung đính chính không hợp lệ.');
      END IF;
      IF (v_proposed ? 'type' AND (jsonb_typeof(v_proposed->'type') <> 'string'
            OR length(btrim(v_proposed->>'type')) NOT BETWEEN 2 AND 100))
         OR (v_proposed ? 'author' AND (jsonb_typeof(v_proposed->'author') <> 'string'
            OR length(btrim(v_proposed->>'author')) > 120))
         OR (v_proposed ? 'content' AND (jsonb_typeof(v_proposed->'content') <> 'string'
            OR length(btrim(v_proposed->>'content')) NOT BETWEEN 5 AND 2000))
         OR (v_proposed ? 'location' AND jsonb_typeof(v_proposed->'location') NOT IN ('string', 'null'))
         OR (v_proposed ? 'location' AND jsonb_typeof(v_proposed->'location') = 'string'
            AND length(btrim(v_proposed->>'location')) > 250) THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Nội dung đính chính không hợp lệ.');
      END IF;

      v_old_values := jsonb_build_object(
        'type', v_feedback.type, 'author', v_feedback.author,
        'content', v_feedback.content, 'location', v_feedback.location
      );

      UPDATE public.feedbacks
      SET type = CASE WHEN v_proposed ? 'type' THEN btrim(v_proposed->>'type') ELSE type END,
          author = CASE WHEN v_proposed ? 'author'
            THEN coalesce(nullif(btrim(v_proposed->>'author'), ''), 'Người dân Ninh Xá') ELSE author END,
          content = CASE WHEN v_proposed ? 'content' THEN btrim(v_proposed->>'content') ELSE content END,
          location = CASE WHEN v_proposed ? 'location' THEN nullif(btrim(v_proposed->>'location'), '') ELSE location END
      WHERE id = p_feedback_id
      RETURNING * INTO v_updated;

      v_new_values := jsonb_build_object(
        'type', v_updated.type, 'author', v_updated.author,
        'content', v_updated.content, 'location', v_updated.location
      );

      INSERT INTO public.feedback_content_history (
        feedback_id, action, actor_type, actor_user_id, old_values, new_values, reason
      ) VALUES (
        p_feedback_id, 'admin_approved_correction', 'admin', p_actor_user_id,
        v_old_values, v_new_values, v_request.reason
      );
    ELSIF p_payload->>'decision' = 'approve' AND v_request.request_type = 'withdrawal' THEN
      UPDATE public.feedbacks
      SET citizen_withdrawn_at = v_now,
          citizen_withdrawal_reason = v_request.reason
      WHERE id = p_feedback_id;
    END IF;

    v_request_status := CASE WHEN p_payload->>'decision' = 'approve'
      THEN 'Đã chấp thuận' ELSE 'Đã từ chối' END;

    UPDATE public.feedback_change_requests
    SET status = v_request_status,
        review_reason = v_review_reason,
        reviewed_at = v_now,
        reviewed_by = p_actor_user_id
    WHERE id = v_request.id AND status = 'Chờ xem xét';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Yêu cầu vừa được xử lý ở phiên khác; hủy toàn bộ giao dịch.'
        USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.feedback_events (
      feedback_id, event_type, actor_type, actor_user_id, reason, details
    ) VALUES (
      p_feedback_id, 'change_request_' || (p_payload->>'decision'),
      'admin', p_actor_user_id, v_review_reason,
      jsonb_build_object('requestId', v_request.id, 'requestType', v_request.request_type)
    );

    v_request_action := CASE
      WHEN v_request.request_type = 'correction' AND p_payload->>'decision' = 'approve' THEN 'DUYET_YEU_CAU_DINH_CHINH'
      WHEN v_request.request_type = 'correction' THEN 'TU_CHOI_YEU_CAU_DINH_CHINH'
      WHEN p_payload->>'decision' = 'approve' THEN 'DUYET_YEU_CAU_THU_HOI'
      ELSE 'TU_CHOI_YEU_CAU_THU_HOI'
    END;

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, reason, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email, v_request_action,
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('request_status', v_request.status, 'request_type', v_request.request_type),
      jsonb_build_object('request_status', v_request_status, 'request_type', v_request.request_type),
      v_review_reason, 'success', 'web', v_now
    );

    RETURN jsonb_build_object('success', true);
  END IF;

  IF p_action = 'admin_delete' THEN
    IF v_feedback.archive_status <> 'Đã lưu trữ' THEN
      RETURN jsonb_build_object('success', false, 'status', 409,
        'error', 'Chỉ được xóa vĩnh viễn phản ánh đã lưu trữ.');
    END IF;

    v_paths := coalesce(v_feedback.image_paths, ARRAY[]::text[]);
    IF cardinality(v_paths) = 0 AND v_feedback.image_path IS NOT NULL THEN
      v_paths := ARRAY[v_feedback.image_path];
    END IF;
    IF cardinality(v_paths) > 3 THEN
      RETURN jsonb_build_object('success', false, 'status', 409, 'error', 'Số lượng tệp đính kèm vượt giới hạn dữ liệu.');
    END IF;

    v_reason := CASE
      WHEN length(btrim(coalesce(p_payload->>'reason', ''))) BETWEEN 5 AND 1000
        THEN btrim(p_payload->>'reason')
      ELSE 'Xóa vĩnh viễn theo xác nhận quản trị'
    END;

    INSERT INTO public.feedback_events (
      feedback_id, event_type, actor_type, actor_user_id, reason, details
    ) VALUES (
      p_feedback_id, 'permanent_delete_started', 'admin', p_actor_user_id,
      v_reason, jsonb_build_object('attachmentCount', cardinality(v_paths))
    ) RETURNING id INTO v_delete_event_id;

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, reason, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email, 'BAT_DAU_XOA_PHAN_ANH',
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('archive_status', v_feedback.archive_status,
        'attachment_count', cardinality(v_paths)),
      jsonb_build_object('deletion_started', true),
      v_reason, 'initiated', 'web', v_now
    );

    DELETE FROM public.feedbacks
    WHERE id = p_feedback_id AND archive_status = 'Đã lưu trữ';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Phản ánh vừa được thay đổi; hủy toàn bộ giao dịch.'
        USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.audit_logs (
      id, actor_user_id, actor_email, action, detail, module, entity_type, entity_id,
      before_data, after_data, reason, result, source, created_at
    ) VALUES (
      gen_random_uuid(), p_actor_user_id, p_actor_email, 'XOA_PHAN_ANH_VINH_VIEN',
      'Phản ánh #' || p_feedback_id::text, 'feedbacks', 'feedback', p_feedback_id::text,
      jsonb_build_object('archive_status', v_feedback.archive_status,
        'attachment_count', cardinality(v_paths)),
      jsonb_build_object('deleted', true),
      v_reason, 'success', 'web', v_now
    );

    RETURN jsonb_build_object(
      'success', true,
      'delete_event_id', v_delete_event_id,
      'attachment_paths', to_jsonb(v_paths)
    );
  END IF;

  RETURN jsonb_build_object('success', false, 'status', 400, 'error', 'Thao tác không hợp lệ.');
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.nx_admin_feedback_mutation(text, uuid, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.nx_admin_feedback_mutation(text, uuid, uuid, text, jsonb)
  TO service_role;

COMMENT ON FUNCTION public.nx_admin_feedback_mutation(text, uuid, uuid, text, jsonb)
  IS 'Atomically applies an authorized administrator feedback mutation with its feedback history, event and immutable central audit record. Storage cleanup is performed after commit by feedback-portal.';

COMMIT;
