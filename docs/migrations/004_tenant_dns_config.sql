-- Migration 002: Per-tenant DNS config and log retention settings
-- Adds columns so each family can customize their own retention period

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '004') THEN

    -- Add per-tenant log retention override
    ALTER TABLE tenants
      ADD COLUMN IF NOT EXISTS dns_log_retention_days  INT NOT NULL DEFAULT 7,
      ADD COLUMN IF NOT EXISTS summary_retention_days  INT NOT NULL DEFAULT 30;

    -- Add per-tenant DNS config (primary/secondary addresses shown in setup)
    ALTER TABLE tenants
      ADD COLUMN IF NOT EXISTS primary_dns   TEXT,
      ADD COLUMN IF NOT EXISTS secondary_dns TEXT,
      ADD COLUMN IF NOT EXISTS doh_url       TEXT,
      ADD COLUMN IF NOT EXISTS dot_hostname  TEXT;

    -- Add device bypass_reason for more detailed health status
    ALTER TABLE devices
      ADD COLUMN IF NOT EXISTS bypass_reason TEXT;

    -- Index on dns_queries for faster tenant+time range queries (used by activity log)
    CREATE INDEX IF NOT EXISTS idx_dns_queries_tenant_service
      ON dns_queries(tenant_id, matched_service_id, timestamp DESC);

    INSERT INTO schema_migrations (version, description)
      VALUES ('004', 'Per-tenant DNS config and log retention');

  END IF;
END $$;
