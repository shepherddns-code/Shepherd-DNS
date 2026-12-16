-- Migration 007: server-side Reward Mode expiry
-- Reward Mode now stores when it ends and which rules to restore when it ends.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '007') THEN

    ALTER TABLE modes
      ADD COLUMN IF NOT EXISTS expires_at    TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS reward_config JSONB;

    INSERT INTO schema_migrations (version, description)
      VALUES ('007', 'Reward mode expiry and restore data');

  END IF;
END $$;
