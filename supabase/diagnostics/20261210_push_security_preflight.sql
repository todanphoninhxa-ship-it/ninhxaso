-- NINH XA SO V1 - READ-ONLY Supabase security preflight
-- Run in the STAGING project only before applying any migration.
-- This script performs SELECTs only. It does not modify schema or data.

-- 1) Every policy on tables involved in public/admin access.
select
  schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public'
  and tablename in (
    'announcements',
    'audit_logs',
    'feedbacks',
    'feedback_access_tokens',
    'feedback_content_history',
    'feedback_status_history',
    'feedback_responses',
    'feedback_change_requests',
    'feedback_events',
    'feedback_attachment_cleanup_jobs',
    'feedback_access_rate_limits',
    'public_info',
    'tasks',
    'push_subscriptions',
    'feedback_push_links',
    'push_outbox',
    'push_rate_limits',
    'push_outbox_recovery_log',
    'push_outbox_deliveries'
  )
order by tablename, policyname;

-- 2) RLS flags. Private feedback lifecycle and push tables must have RLS enabled.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'announcements',
    'audit_logs',
    'feedbacks',
    'feedback_access_tokens',
    'feedback_content_history',
    'feedback_status_history',
    'feedback_responses',
    'feedback_change_requests',
    'feedback_events',
    'feedback_attachment_cleanup_jobs',
    'feedback_access_rate_limits',
    'public_info',
    'tasks',
    'push_subscriptions',
    'feedback_push_links',
    'push_outbox',
    'push_rate_limits',
    'push_outbox_recovery_log',
    'push_outbox_deliveries'
  )
order by c.relname;

-- 3) Explicit table privileges for client and server roles.
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
  and table_name in (
    'announcements',
    'audit_logs',
    'feedbacks',
    'feedback_access_tokens',
    'feedback_content_history',
    'feedback_status_history',
    'feedback_responses',
    'feedback_change_requests',
    'feedback_events',
    'feedback_attachment_cleanup_jobs',
    'feedback_access_rate_limits',
    'public_info',
    'tasks',
    'push_subscriptions',
    'feedback_push_links',
    'push_outbox',
    'push_rate_limits',
    'push_outbox_recovery_log',
    'push_outbox_deliveries'
  )
order by table_name, grantee, privilege_type;


-- Effective table privileges include grants inherited through PUBLIC.
select
  table_name,
  has_table_privilege('anon', to_regclass('public.' || quote_ident(table_name)), 'SELECT') as anon_select,
  has_table_privilege('anon', to_regclass('public.' || quote_ident(table_name)), 'INSERT') as anon_insert,
  has_table_privilege('authenticated', to_regclass('public.' || quote_ident(table_name)), 'SELECT') as authenticated_select,
  has_table_privilege('authenticated', to_regclass('public.' || quote_ident(table_name)), 'INSERT') as authenticated_insert,
  has_table_privilege('authenticated', to_regclass('public.' || quote_ident(table_name)), 'UPDATE') as authenticated_update,
  has_table_privilege('service_role', to_regclass('public.' || quote_ident(table_name)), 'SELECT') as service_role_select,
  has_table_privilege('service_role', to_regclass('public.' || quote_ident(table_name)), 'INSERT') as service_role_insert,
  has_table_privilege('service_role', to_regclass('public.' || quote_ident(table_name)), 'UPDATE') as service_role_update
from (values
  ('announcements'),
  ('audit_logs'),
  ('feedbacks'),
  ('feedback_access_tokens'),
  ('feedback_content_history'),
  ('feedback_status_history'),
  ('feedback_responses'),
  ('feedback_change_requests'),
  ('feedback_events'),
  ('feedback_access_rate_limits'),
  ('public_info'),
  ('tasks'),
  ('push_subscriptions'),
  ('feedback_push_links'),
  ('push_outbox'),
  ('push_rate_limits'),
  ('push_outbox_recovery_log'),
  ('push_outbox_deliveries')
) as target_tables(table_name)
order by table_name;

-- 4) Security-definer functions: owner, search_path and execute ACL.
select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.proacl as function_acl
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'nx_validate_feedback_push_link',
    'nx_enqueue_feedback_created',
    'nx_enqueue_feedback_replied',
    'nx_enqueue_announcement_published',
    'nx_create_feedback_with_push_link',
    'nx_claim_push_outbox',
    'nx_complete_push_outbox',
    'nx_renew_push_outbox',
    'nx_requeue_dead_push_outbox',
    'nx_snapshot_push_recipients',
    'nx_snapshot_push_recipients_from_db',
    'nx_record_push_delivery',
    'nx_check_feedback_rate_limit',
    'nx_check_push_rate_limit',
    'nx_yield_push_outbox',
    'nx_admin_feedback_mutation',
    'nx_capture_feedback_attachment_cleanup',
    'nx_claim_feedback_attachment_cleanup',
    'nx_finish_feedback_attachment_cleanup'
  )
order by p.proname;

-- 5) Trigger definitions on feedbacks and announcements.
select
  event_object_table as table_name,
  trigger_name,
  action_timing,
  event_manipulation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in ('feedbacks', 'announcements', 'feedback_push_links')
order by event_object_table, trigger_name, event_manipulation;

-- 6) Confirm migration history. The expected timestamps should appear
-- only after the corresponding migrations have intentionally been applied.
select version, name
from supabase_migrations.schema_migrations
where version in (
  '20261210000000',
  '20261210144024',
  '20261211000000',
  '20261211002608',
  '20261211002910',
  '20261211003222',
  '20261211150000',
  '20261212000000',
  '20261213000000',
  '20261214000000',
  '20261215000000',
  '20261216000000',
  '20261216010000',
  '20261217000000',
  '20261218000000',
  '20261219000000',
  '20261220000000',
  '20261221000000',
  '20261222000000',
  '20261223000000',
  '20261224000000',
  '20261225000000',
  '20261226000000',
  '20261227000000',
  '20261228000000',
  '20261229000000'
)
order by version;


-- 7) Schema and sequence privileges, including identity sequences.
select
  role_name,
  has_schema_privilege(role_name, 'public', 'USAGE') as public_schema_usage,
  has_schema_privilege(role_name, 'public', 'CREATE') as public_schema_create
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
order by role_name;

select
  c.relname as sequence_name,
  r.rolname as role_name,
  has_sequence_privilege(r.rolname, c.oid, 'USAGE') as can_use,
  has_sequence_privilege(r.rolname, c.oid, 'SELECT') as can_select,
  has_sequence_privilege(r.rolname, c.oid, 'UPDATE') as can_update
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
cross join pg_catalog.pg_roles r
where n.nspname = 'public'
  and c.relkind = 'S'
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.relname, r.rolname;

-- 8) Effective EXECUTE privilege on privileged functions.
select
  p.oid::regprocedure as function_signature,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname like 'nx_%'
order by p.proname;
