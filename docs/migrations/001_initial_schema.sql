-- Migration 001: Initial schema tracking
-- Run this AFTER schema.sql, rls.sql, and seed.sql to start migration tracking

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lock the table down: Supabase exposes every public table to the anon key by default.
-- RLS enabled with NO policies = only the service role / SQL editor can touch it.
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

-- Mark all initial migrations as applied
INSERT INTO schema_migrations (version, description) VALUES
  ('001', 'Initial schema'),
  ('002', 'RLS policies'),
  ('003', 'Seed global services')
ON CONFLICT (version) DO NOTHING;
