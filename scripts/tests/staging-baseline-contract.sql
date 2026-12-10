-- Contract checks for the staging-only V1 baseline. No writes.
\set ON_ERROR_STOP on
BEGIN READ ONLY;

DO $test$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r'
    AND c.relname IN ('announcements','feedbacks','tasks','public_info','audit_logs');
  IF v_count <> 5 THEN RAISE EXCEPTION 'Expected five V1 base tables, found %',v_count; END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('announcements','feedbacks','tasks','public_info','audit_logs')
      AND c.relkind='r' AND NOT c.relrowsecurity
  ) THEN RAISE EXCEPTION 'RLS is not enabled on every V1 base table'; END IF;

  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public'
      AND qual LIKE '%96770e00-51d0-494e-91f9-12d2f2dd58fa%') <> 5
  THEN RAISE EXCEPTION 'Expected fixed-admin UID policy on all five V1 base tables'; END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='feedbacks' AND cmd='SELECT')
  THEN RAISE EXCEPTION 'Feedbacks must not have a public/client SELECT policy'; END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='feedbacks' AND cmd='INSERT')
  THEN RAISE EXCEPTION 'Feedback creation must not bypass the Edge Function'; END IF;

  IF NOT has_table_privilege('anon','public.announcements','SELECT')
     OR NOT has_table_privilege('anon','public.public_info','SELECT')
  THEN RAISE EXCEPTION 'Anonymous public read grants are missing'; END IF;

  IF has_table_privilege('anon','public.feedbacks','SELECT')
     OR has_table_privilege('anon','public.feedbacks','INSERT')
     OR has_table_privilege('anon','public.tasks','SELECT')
     OR has_table_privilege('anon','public.audit_logs','SELECT')
  THEN RAISE EXCEPTION 'Anonymous role has an unexpected private-table privilege'; END IF;

  IF NOT has_table_privilege('authenticated','public.feedbacks','SELECT')
     OR NOT has_table_privilege('authenticated','public.tasks','UPDATE')
     OR NOT has_table_privilege('service_role','public.feedbacks','INSERT')
  THEN RAISE EXCEPTION 'Required authenticated/service-role grants are missing'; END IF;

  IF EXISTS (
    SELECT 1 FROM pg_default_acl d
    JOIN pg_roles r ON r.oid=d.defaclrole
    WHERE r.rolname IN ('postgres','supabase_admin')
      AND d.defaclnamespace='public'::regnamespace
      AND d.defaclobjtype IN ('r','S','f')
      AND (coalesce(array_to_string(d.defaclacl,','),'') LIKE '%anon%'
        OR coalesce(array_to_string(d.defaclacl,','),'') LIKE '%authenticated%')
  ) THEN RAISE EXCEPTION 'Future public objects still have anon/authenticated default privileges'; END IF;

  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='public' AND table_name='audit_logs' AND column_name='id') <> 'uuid'
  THEN RAISE EXCEPTION 'audit_logs.id does not match verified production schema'; END IF;

  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='public' AND table_name='tasks' AND column_name='id') <> 'uuid'
  THEN RAISE EXCEPTION 'tasks.id does not match verified production schema'; END IF;
END
$test$;

ROLLBACK;
