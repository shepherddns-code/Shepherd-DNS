-- Migration 012: Table privileges for Supabase API roles
-- RLS decides which rows a role can see. These grants let the roles reach the
-- tables at all. Without them, Supabase returns "permission denied for table".
-- Safe to run more than once.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- The backend uses the service role key for log ingestion, rule sync and AI.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Signed-in users go through RLS with the authenticated role.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Functions (current_tenant_id and trigger helpers).
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- Future tables created by the SQL editor user get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

DO $$
BEGIN
  INSERT INTO schema_migrations (version, description)
  VALUES ('012', 'Table privileges for Supabase API roles')
  ON CONFLICT (version) DO NOTHING;
END $$;
