-- NINH XA SO V1
-- Make audit_logs append-only for application roles.
-- Preserve the existing administrator UID predicate for SELECT.
-- Keep service_role INSERT + SELECT for audit-write idempotency checks.

BEGIN;

-- Fail closed unless the known administrator policy is present exactly once.
DO $policy_guard$
DECLARE
  v_policy_count integer;
  v_using text;
BEGIN
  SELECT count(*)
    INTO v_policy_count
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'audit_logs'
    AND policyname = 'Quan tri xem va ghi nhat ky'
    AND cmd = 'ALL'
    AND roles = ARRAY['authenticated']::name[]
    AND qual IS NOT NULL;

  IF v_policy_count <> 1 THEN
    RAISE EXCEPTION
      'Expected exactly one authenticated ALL policy with a USING predicate on public.audit_logs; found %',
      v_policy_count;
  END IF;

  SELECT qual
    INTO v_using
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'audit_logs'
    AND policyname = 'Quan tri xem va ghi nhat ky';

  EXECUTE
    'DROP POLICY "Quan tri xem va ghi nhat ky" ON public.audit_logs';

  EXECUTE format(
    'CREATE POLICY "Quan tri xem va ghi nhat ky"
     ON public.audit_logs
     FOR SELECT TO authenticated
     USING (%s)',
    v_using
  );
END
$policy_guard$;

-- Remove every application-role table privilege, then grant only what is needed.
REVOKE ALL PRIVILEGES ON TABLE public.audit_logs
  FROM PUBLIC, anon, authenticated, service_role;

-- Admin UI can read only rows allowed by the preserved UID-based RLS predicate.
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

-- audit-write uses service_role for INSERT and SELECT after duplicate-key conflicts.
GRANT SELECT, INSERT ON TABLE public.audit_logs TO service_role;

-- Row-level protection also blocks UPDATE/DELETE if a future grant is added by mistake.
CREATE OR REPLACE FUNCTION public.nx_reject_audit_logs_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION
    'audit_logs is append-only; record a compensating event instead'
    USING ERRCODE = '55000';

  RETURN NULL;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.nx_reject_audit_logs_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS nx_audit_logs_append_only_rows
  ON public.audit_logs;

CREATE TRIGGER nx_audit_logs_append_only_rows
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW
EXECUTE FUNCTION public.nx_reject_audit_logs_mutation();

ALTER TABLE public.audit_logs
  ENABLE ALWAYS TRIGGER nx_audit_logs_append_only_rows;

-- TRUNCATE does not fire row triggers, so protect it separately.
DROP TRIGGER IF EXISTS nx_audit_logs_append_only_truncate
  ON public.audit_logs;

CREATE TRIGGER nx_audit_logs_append_only_truncate
BEFORE TRUNCATE ON public.audit_logs
FOR EACH STATEMENT
EXECUTE FUNCTION public.nx_reject_audit_logs_mutation();

ALTER TABLE public.audit_logs
  ENABLE ALWAYS TRIGGER nx_audit_logs_append_only_truncate;

COMMIT;
