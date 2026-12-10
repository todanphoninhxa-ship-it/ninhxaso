-- NINH XA SO V1 - STAGING-ONLY baseline for the five existing application tables.
-- Source: read-only pg_catalog metadata from production project ninhxaso-v1.
-- Intentionally outside supabase/migrations to prevent automatic production deployment.
-- Apply ONLY to the new, empty ninhxaso-staging project after review. Never copy rows or secrets.
-- Guard: refuse to run if any baseline table already exists.
-- Public access: published announcements and public_info only.
-- Feedback creation must use the rate-limited Edge Function; no direct INSERT policy.

BEGIN;

DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN ('announcements','feedbacks','tasks','public_info','audit_logs')
      AND c.relkind IN ('r','p')
  ) THEN
    RAISE EXCEPTION 'Staging baseline refused: one or more V1 base tables already exist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='anon')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='service_role')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='supabase_admin') THEN
    RAISE EXCEPTION 'Staging baseline requires Supabase anon/authenticated/service_role/supabase_admin roles';
  END IF;
END
$guard$;

-- Harden only future objects created in public; leave other Supabase schemas untouched.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL DEFAULT 'Thông báo',
  title text NOT NULL,
  content text NOT NULL,
  is_published boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.feedbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  author text DEFAULT 'Người dân Ninh Xá',
  content text NOT NULL,
  status text DEFAULT 'Chờ xử lý',
  admin_reply text,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  assignee text DEFAULT 'Ban điều hành TDP',
  deadline text DEFAULT '[CẦN BỔ SUNG]',
  status text DEFAULT 'Chưa bắt đầu',
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.public_info (
  key text PRIMARY KEY,
  content text NOT NULL,
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email text,
  action text NOT NULL,
  detail text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Dan xem thong bao cong khai" ON public.announcements
  FOR SELECT TO anon, authenticated USING (is_published IS TRUE);
CREATE POLICY "Dan xem thong tin chung" ON public.public_info
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Quan tri toan quyen thong bao" ON public.announcements
  FOR ALL TO authenticated
  USING (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  WITH CHECK (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
CREATE POLICY "Quan tri toan quyen phan anh" ON public.feedbacks
  FOR ALL TO authenticated
  USING (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  WITH CHECK (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
CREATE POLICY "Quan tri toan quyen cong viec" ON public.tasks
  FOR ALL TO authenticated
  USING (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  WITH CHECK (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
CREATE POLICY "Quan tri toan quyen thong tin chung" ON public.public_info
  FOR ALL TO authenticated
  USING (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  WITH CHECK (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);
CREATE POLICY "Quan tri xem va ghi nhat ky" ON public.audit_logs
  FOR ALL TO authenticated
  USING (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  WITH CHECK (auth.uid()='96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

REVOKE ALL ON TABLE public.announcements, public.feedbacks, public.tasks, public.public_info, public.audit_logs
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.announcements, public.public_info TO anon;
-- SELECT is granted on feedbacks so clients receive an empty result under RLS, not a table-privilege error.
-- No SELECT policy exists for anon, so feedback rows remain inaccessible.
GRANT SELECT ON TABLE public.feedbacks TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.announcements, public.feedbacks, public.tasks, public.public_info, public.audit_logs
  TO authenticated;
GRANT ALL ON TABLE
  public.announcements, public.feedbacks, public.tasks, public.public_info, public.audit_logs
  TO service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

COMMIT;
