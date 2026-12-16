-- Migration 006: per-family AI settings
-- These four switches back the Settings page toggles.
-- They default to true, which matches the previous behaviour.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '006') THEN

    ALTER TABLE tenants
      ADD COLUMN IF NOT EXISTS ai_classification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS ai_auto_label_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS ai_auto_block_high_risk  BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS ai_suggestions_enabled   BOOLEAN NOT NULL DEFAULT TRUE;

    INSERT INTO schema_migrations (version, description)
      VALUES ('006', 'Per-family AI settings');

  END IF;
END $$;
