-- STAGING-ONLY corrective hardening applied after auditing live Supabase grants.
-- Supabase-managed default ACLs grant USAGE on new public sequences to client roles.
-- This revokes current client access; future public-schema sequence migrations
-- must repeat this revocation because ALTER DEFAULT PRIVILEGES is not permitted
-- for the managed object owner in this project.
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
