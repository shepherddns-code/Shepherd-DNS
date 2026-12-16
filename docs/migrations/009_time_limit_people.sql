-- Migration 009: Allow time limits for a family member (person)
-- A person limit is one shared budget across all devices assigned to that person.
-- Requires migration 008.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '009') THEN

    ALTER TABLE time_limits DROP CONSTRAINT IF EXISTS time_limits_target_type_check;
    ALTER TABLE time_limits
      ADD CONSTRAINT time_limits_target_type_check
      CHECK (target_type IN ('device', 'profile', 'person', 'whole_home'));

    CREATE INDEX IF NOT EXISTS idx_time_limits_target
      ON time_limits(tenant_id, target_type, target_id);

    INSERT INTO schema_migrations (version, description) VALUES ('009', 'Allow time limits for a family member');
  END IF;
END $$;
