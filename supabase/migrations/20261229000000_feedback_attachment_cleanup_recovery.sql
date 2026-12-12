-- NINH XA SO V1: durable post-commit feedback attachment cleanup and recovery.
BEGIN;
CREATE TABLE public.feedback_attachment_cleanup_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id uuid NOT NULL,
  delete_event_id uuid NOT NULL UNIQUE REFERENCES public.feedback_events(id) ON DELETE RESTRICT,
  attachment_paths text[] NOT NULL CHECK (cardinality(attachment_paths) BETWEEN 1 AND 3),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','retry','completed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0),
  lease_token uuid,
  lease_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT feedback_attachment_cleanup_lease_consistent CHECK (
    (status='processing' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (status<>'processing' AND lease_token IS NULL AND lease_until IS NULL)
  )
);
ALTER TABLE public.feedback_attachment_cleanup_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.feedback_attachment_cleanup_jobs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.feedback_attachment_cleanup_jobs TO service_role;
CREATE INDEX feedback_attachment_cleanup_retry_idx ON public.feedback_attachment_cleanup_jobs(status,lease_until,created_at);

CREATE OR REPLACE FUNCTION public.nx_capture_feedback_attachment_cleanup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_paths text[]; v_event_id uuid;
BEGIN
  IF OLD.archive_status IS DISTINCT FROM 'Đã lưu trữ' THEN RETURN OLD; END IF;
  SELECT coalesce(array_agg(DISTINCT p.path),ARRAY[]::text[]) INTO v_paths
  FROM unnest(coalesce(OLD.image_paths,ARRAY[]::text[])) AS p(path)
  WHERE p.path IS NOT NULL AND p.path<>'';
  IF cardinality(v_paths)=0 AND OLD.image_path IS NOT NULL AND OLD.image_path<>'' THEN v_paths:=ARRAY[OLD.image_path]; END IF;
  IF cardinality(v_paths)=0 THEN RETURN OLD; END IF;
  IF cardinality(v_paths)>3 OR EXISTS(
    SELECT 1 FROM unnest(v_paths) AS p(path)
    WHERE left(p.path,length(OLD.id::text)+1)<>OLD.id::text||'/'
      OR split_part(p.path,'/',2)=''
      OR p.path LIKE '%/%/%'
      OR p.path ~ '(^|/)\.\.?(/|$)'
      OR position(chr(92) in p.path)>0
  ) THEN
    RAISE EXCEPTION 'Feedback attachment paths are invalid; refusing permanent deletion.' USING ERRCODE='22023';
  END IF;
  SELECT e.id INTO v_event_id FROM public.feedback_events e
  WHERE e.feedback_id=OLD.id AND e.event_type='permanent_delete_started'
  ORDER BY e.created_at DESC,e.id DESC LIMIT 1;
  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'Permanent-delete event is missing; refusing to discard attachment references.' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.feedback_attachment_cleanup_jobs(feedback_id,delete_event_id,attachment_paths)
  VALUES(OLD.id,v_event_id,v_paths);
  RETURN OLD;
END;
$function$;
CREATE TRIGGER nx_capture_feedback_attachment_cleanup_before_delete
BEFORE DELETE ON public.feedbacks FOR EACH ROW
EXECUTE FUNCTION public.nx_capture_feedback_attachment_cleanup();

CREATE OR REPLACE FUNCTION public.nx_claim_feedback_attachment_cleanup(p_job_id uuid,p_actor_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_job public.feedback_attachment_cleanup_jobs%ROWTYPE; v_now timestamptz:=clock_timestamp();
BEGIN
  IF p_actor_user_id IS DISTINCT FROM '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid
    THEN RETURN jsonb_build_object('success',false,'status',403,'error','Không có quyền quản trị.'); END IF;
  IF p_job_id IS NULL THEN RETURN jsonb_build_object('success',false,'status',400,'error','Mã tác vụ dọn tệp không hợp lệ.'); END IF;
  UPDATE public.feedback_attachment_cleanup_jobs
  SET status='processing',attempts=attempts+1,lease_token=gen_random_uuid(),
      lease_until=v_now+interval '5 minutes',updated_at=v_now
  WHERE id=p_job_id AND (status IN ('pending','retry') OR (status='processing' AND lease_until<=v_now))
  RETURNING * INTO v_job;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'status',409,'error','Tác vụ đang được xử lý hoặc không còn cần dọn tệp.'); END IF;
  INSERT INTO public.audit_logs(id,actor_user_id,action,detail,module,entity_type,entity_id,before_data,after_data,result,source,created_at)
  VALUES(gen_random_uuid(),p_actor_user_id,'BAT_DAU_DON_DEP_TEP_PHAN_ANH',
    'Phản ánh #'||v_job.feedback_id::text,'feedbacks','feedback_attachment_cleanup',v_job.feedback_id::text,
    jsonb_build_object('status','pending','attempts',v_job.attempts-1),
    jsonb_build_object('status','processing','attempts',v_job.attempts),'initiated','web',v_now);
  RETURN jsonb_build_object('success',true,'job_id',v_job.id,'feedback_id',v_job.feedback_id,
    'delete_event_id',v_job.delete_event_id,'attachment_paths',to_jsonb(v_job.attachment_paths),
    'lease_token',v_job.lease_token,'attempts',v_job.attempts);
END;
$function$;

CREATE OR REPLACE FUNCTION public.nx_finish_feedback_attachment_cleanup(
  p_job_id uuid,p_actor_user_id uuid,p_actor_email text,p_lease_token uuid,p_success boolean,p_error text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_job public.feedback_attachment_cleanup_jobs%ROWTYPE; v_now timestamptz:=clock_timestamp();
  v_status text; v_error text;
BEGIN
  IF p_actor_user_id IS DISTINCT FROM '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid
    THEN RETURN jsonb_build_object('success',false,'status',403,'error','Không có quyền quản trị.'); END IF;
  IF p_job_id IS NULL OR p_lease_token IS NULL OR p_success IS NULL
    THEN RETURN jsonb_build_object('success',false,'status',400,'error','Thông tin hoàn tất dọn tệp không hợp lệ.'); END IF;
  v_status:=CASE WHEN p_success THEN 'completed' ELSE 'retry' END;
  v_error:=CASE WHEN p_success THEN NULL ELSE left(coalesce(nullif(btrim(p_error),''),'Storage cleanup failed'),1000) END;
  UPDATE public.feedback_attachment_cleanup_jobs
  SET status=v_status,last_error=v_error,lease_token=NULL,lease_until=NULL,
      completed_at=CASE WHEN p_success THEN v_now ELSE NULL END,updated_at=v_now
  WHERE id=p_job_id AND status='processing' AND lease_token=p_lease_token
  RETURNING * INTO v_job;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'status',409,'error','Lease dọn tệp đã hết hạn hoặc tác vụ đã được nhận bởi phiên khác.'); END IF;
  UPDATE public.feedback_events
  SET event_type='permanently_deleted',
      details=coalesce(details,'{}'::jsonb)||jsonb_build_object(
        'attachmentCount',cardinality(v_job.attachment_paths),'attachmentCleanupPending',NOT p_success,
        'attachmentCleanupStatus',v_status,'attachmentCleanupAttempts',v_job.attempts,
        'attachmentCleanupLastError',v_error)
  WHERE id=v_job.delete_event_id;
  INSERT INTO public.audit_logs(id,actor_user_id,actor_email,action,detail,module,entity_type,entity_id,
    before_data,after_data,reason,result,source,created_at)
  VALUES(gen_random_uuid(),p_actor_user_id,p_actor_email,
    CASE WHEN p_success THEN 'DON_DEP_TEP_PHAN_ANH' ELSE 'DON_DEP_TEP_PHAN_ANH_THAT_BAI' END,
    'Phản ánh #'||v_job.feedback_id::text,'feedbacks','feedback_attachment_cleanup',v_job.feedback_id::text,
    jsonb_build_object('status','processing','attempts',v_job.attempts),
    jsonb_build_object('status',v_status,'attempts',v_job.attempts,'last_error',v_error),
    v_error,CASE WHEN p_success THEN 'success' ELSE 'failure' END,'web',v_now);
  RETURN jsonb_build_object('success',true,'status',v_status,'attempts',v_job.attempts,'completed_at',v_job.completed_at);
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.nx_claim_feedback_attachment_cleanup(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.nx_finish_feedback_attachment_cleanup(uuid,uuid,text,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nx_claim_feedback_attachment_cleanup(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.nx_finish_feedback_attachment_cleanup(uuid,uuid,text,uuid,boolean,text) TO service_role;
COMMENT ON TABLE public.feedback_attachment_cleanup_jobs IS 'Durable post-commit Storage cleanup queue; attachment paths survive feedback deletion and are retried under expiring leases.';
COMMIT;
