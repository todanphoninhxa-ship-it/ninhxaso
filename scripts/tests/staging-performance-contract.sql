-- Post-migration contract for RLS performance and FK index coverage.
-- Read-only; run after 20261224000000_optimize_rls_and_fk_indexes.sql.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $test$
DECLARE
  v_count integer;
BEGIN
  -- Every policy expression using auth.uid() must use the initplan-safe scalar SELECT.
  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND position('auth.uid()' in lower(coalesce(qual, '') || ' ' || coalesce(with_check, ''))) > 0
      AND position('select auth.uid()' in lower(coalesce(qual, '') || ' ' || coalesce(with_check, ''))) = 0
  ) THEN
    RAISE EXCEPTION 'A public RLS policy still calls auth.uid() without scalar SELECT: %',
      (SELECT string_agg(tablename || '.' || policyname, ', ' ORDER BY tablename, policyname)
       FROM pg_policies
       WHERE schemaname = 'public'
         AND position('auth.uid()' in lower(coalesce(qual, '') || ' ' || coalesce(with_check, ''))) > 0
         AND position('select auth.uid()' in lower(coalesce(qual, '') || ' ' || coalesce(with_check, ''))) = 0);
  END IF;
  -- One effective permissive SELECT policy per role/action on each public-read table.
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'announcements'
    AND cmd IN ('SELECT', 'ALL')
    AND permissive = 'PERMISSIVE'
    AND roles @> ARRAY['authenticated']::name[];
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'announcements must have exactly one permissive authenticated SELECT-capable policy; found %', v_count;
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'public_info'
    AND cmd IN ('SELECT', 'ALL')
    AND permissive = 'PERMISSIVE'
    AND roles @> ARRAY['authenticated']::name[];
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'public_info must have exactly one permissive authenticated SELECT-capable policy; found %', v_count;
  END IF;
  -- Preserve admin write operations without an ALL policy that overlaps SELECT.
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('announcements', 'public_info')
      AND cmd = 'ALL'
  ) THEN
    RAISE EXCEPTION 'Public-read tables must not retain overlapping admin ALL policies';
  END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='announcements' AND policyname='Quan tri them thong bao' AND cmd='INSERT')
      OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='announcements' AND policyname='Quan tri sua thong bao' AND cmd='UPDATE')
      OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='announcements' AND policyname='Quan tri xoa thong bao' AND cmd='DELETE')
      OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='public_info' AND policyname='Quan tri them thong tin chung' AND cmd='INSERT')
      OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='public_info' AND policyname='Quan tri sua thong tin chung' AND cmd='UPDATE')
      OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='public_info' AND policyname='Quan tri xoa thong tin chung' AND cmd='DELETE')
    THEN
      RAISE EXCEPTION 'One or more explicit admin write policies are missing';
    END IF;
  -- All four previously unindexed FK constraints must now have a valid leading-key index.
  SELECT count(*) INTO v_count
  FROM pg_constraint c
  WHERE c.contype = 'f'
    AND c.connamespace = 'public'::regnamespace
    AND c.conname IN (
      'feedback_push_links_subscription_id_fkey',
      'push_outbox_announcement_id_fkey',
      'push_outbox_feedback_id_fkey',
      'push_outbox_recovery_log_event_id_fkey'
    );
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Expected four target foreign keys, found %', v_count;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.contype = 'f'
      AND c.connamespace = 'public'::regnamespace
      AND c.conname IN (
        'feedback_push_links_subscription_id_fkey',
        'push_outbox_announcement_id_fkey',
        'push_outbox_feedback_id_fkey',
        'push_outbox_recovery_log_event_id_fkey'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND i.indisvalid
          AND i.indisready
          AND i.indnkeyatts >= cardinality(c.conkey)
          AND (
            SELECT array_agg(k.attnum ORDER BY k.ord)
            FROM unnest(i.indkey::smallint[]) WITH ORDINALITY k(attnum, ord)
            WHERE k.ord <= cardinality(c.conkey)
          ) = c.conkey
      )
  ) THEN
    RAISE EXCEPTION 'At least one target foreign key still lacks a valid leading-key index';
  END IF;
END
$test$;
ROLLBACK;