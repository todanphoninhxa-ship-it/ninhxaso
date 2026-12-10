-- NINH XA SO V1 - READ-ONLY post-migration idempotency contract check
-- Run on STAGING after 20261216010000_feedback_idempotency.sql and before
-- deploying the current feedback-create Edge Function.
-- Every output column must be true. This script performs SELECTs only.

begin read only;

select
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'feedbacks'
      and column_name = 'idempotency_key'
      and data_type = 'uuid'
  ) as idempotency_uuid_column_present,
  exists (
    select 1
    from pg_catalog.pg_index i
    join pg_catalog.pg_class idx on idx.oid = i.indexrelid
    join pg_catalog.pg_class tbl on tbl.oid = i.indrelid
    join pg_catalog.pg_namespace n on n.oid = tbl.relnamespace
    where n.nspname = 'public'
      and tbl.relname = 'feedbacks'
      and idx.relname = 'feedbacks_idempotency_key_uidx'
      and i.indisunique
      and i.indpred is not null
      and pg_get_indexdef(i.indexrelid) ilike '%idempotency_key%'
      and pg_get_expr(i.indpred, i.indrelid) ilike '%idempotency_key IS NOT NULL%'
  ) as unique_partial_idempotency_index_present,
  exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'nx_create_feedback_with_push_link'
      and p.pronargs = 5
      and pg_catalog.oidvectortypes(p.proargtypes) = 'text, text, text, text, uuid'
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and has_function_privilege('service_role', p.oid, 'EXECUTE')
  ) as hardened_five_argument_rpc_present,
  not exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'nx_create_feedback_with_push_link'
      and p.pronargs = 4
  ) as legacy_four_argument_rpc_absent;

commit;
