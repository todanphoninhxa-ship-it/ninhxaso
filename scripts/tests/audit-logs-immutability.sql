\\set ON_ERROR_STOP on
BEGIN;

-- Check the effective ACL, not only the direct GRANT statements.
DO $acl$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.audit_logs', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must retain SELECT';
  END IF;
  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'DELETE')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'TRUNCATE') THEN
    RAISE EXCEPTION 'authenticated has an unexpected audit_logs write privilege';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.audit_logs', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.audit_logs', 'INSERT') THEN
    RAISE EXCEPTION 'service_role must retain SELECT and INSERT for audit-write';
  END IF;
  IF has_table_privilege('service_role', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('service_role', 'public.audit_logs', 'DELETE')
     OR has_table_privilege('service_role', 'public.audit_logs', 'TRUNCATE') THEN
    RAISE EXCEPTION 'service_role has an unexpected audit_logs mutation privilege';
  END IF;

  IF has_table_privilege('anon', 'public.audit_logs', 'SELECT')
     OR has_table_privilege('anon', 'public.audit_logs', 'INSERT')
     OR has_table_privilege('anon', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('anon', 'public.audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'anon must have no audit_logs privileges';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'audit_logs'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'audit_logs RLS must remain enabled';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'audit_logs'
      AND policyname = 'Quan tri xem va ghi nhat ky'
      AND cmd = 'SELECT'
      AND roles = ARRAY['authenticated']::name[]
      AND qual IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'The administrator SELECT policy was not preserved';
  END IF;
END
$acl$;

-- Prove the exact service_role path used by audit-write: INSERT, then SELECT
-- after a duplicate primary key (the Edge Function's idempotency read).
SET LOCAL ROLE service_role;

INSERT INTO public.audit_logs (id, action, detail)
VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'AUDIT_APPEND_ONLY_TEST',
  'append-only-test'
);

DO $service_role$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id = 'a0000000-0000-4000-8000-000000000001';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'service_role could not read the inserted audit event';
  END IF;

  BEGIN
    INSERT INTO public.audit_logs (id, action, detail)
    VALUES (
      'a0000000-0000-4000-8000-000000000001',
      'AUDIT_APPEND_ONLY_TEST',
      'duplicate'
    );
    RAISE EXCEPTION 'Duplicate audit event unexpectedly inserted';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;

  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id = 'a0000000-0000-4000-8000-000000000001';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'service_role could not SELECT after duplicate-key conflict';
  END IF;

  BEGIN
    UPDATE public.audit_logs
    SET detail = 'tampered'
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'service_role UPDATE unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    DELETE FROM public.audit_logs
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'service_role DELETE unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'TRUNCATE TABLE public.audit_logs';
    RAISE EXCEPTION 'service_role TRUNCATE unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END
$service_role$;

RESET ROLE;

-- The fixture's administrator UID is used only in this isolated CI database.
-- The migration preserves the actual UID predicate in the target environment.
SET LOCAL request.jwt.claim.sub = '96770e00-51d0-494e-91f9-12d2f2dd58fa';
SET LOCAL ROLE authenticated;

DO $authenticated$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id = 'a0000000-0000-4000-8000-000000000001';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Administrator SELECT access was not preserved';
  END IF;

  BEGIN
    INSERT INTO public.audit_logs (action, detail)
    VALUES ('AUDIT_APPEND_ONLY_TEST', 'authenticated-insert');
    RAISE EXCEPTION 'authenticated INSERT unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    UPDATE public.audit_logs
    SET detail = 'tampered'
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'authenticated UPDATE unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    DELETE FROM public.audit_logs
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'authenticated DELETE unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END
$authenticated$;

RESET ROLE;

-- Even the table owner is stopped by the row and statement-level triggers.
DO $owner_guard$
DECLARE
  v_detail text;
BEGIN
  BEGIN
    UPDATE public.audit_logs
    SET detail = 'tampered'
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Owner UPDATE unexpectedly succeeded';
  EXCEPTION
    WHEN SQLSTATE '55000' THEN
      NULL;
  END;

  BEGIN
    DELETE FROM public.audit_logs
    WHERE id = 'a0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Owner DELETE unexpectedly succeeded';
  EXCEPTION
    WHEN SQLSTATE '55000' THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'TRUNCATE TABLE public.audit_logs';
    RAISE EXCEPTION 'Owner TRUNCATE unexpectedly succeeded';
  EXCEPTION
    WHEN SQLSTATE '55000' THEN
      NULL;
  END;

  SELECT detail INTO v_detail
  FROM public.audit_logs
  WHERE id = 'a0000000-0000-4000-8000-000000000001';

  IF v_detail IS DISTINCT FROM 'append-only-test' THEN
    RAISE EXCEPTION 'Audit history changed during immutability tests';
  END IF;
END
$owner_guard$;

ROLLBACK;
