-- Migration 008: Daily time limits and active usage tracking
-- Adds parent-defined daily limits (per device/profile/whole home, per service
-- or all entertainment) and the daily active-minute counters used to enforce them.
--
-- Enforced by the background scheduler: every 5 minutes it recalculates active
-- minutes from DNS queries, then the next rule sync blocks services for devices
-- that have reached their limit for the day.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '008') THEN

    CREATE TABLE IF NOT EXISTS time_limits (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK (target_type IN ('device', 'profile', 'whole_home')),
      target_id UUID,
      service_id UUID REFERENCES services(id) ON DELETE CASCADE,
      daily_minutes INT NOT NULL CHECK (daily_minutes BETWEEN 1 AND 1440),
      days_of_week INT[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (target_type = 'whole_home' OR target_id IS NOT NULL)
    );

    CREATE INDEX IF NOT EXISTS idx_time_limits_tenant ON time_limits(tenant_id);

    CREATE TABLE IF NOT EXISTS device_usage_daily (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      service_id UUID REFERENCES services(id) ON DELETE CASCADE,
      day DATE NOT NULL,
      minutes INT NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE NULLS NOT DISTINCT (tenant_id, device_id, service_id, day)
    );

    CREATE INDEX IF NOT EXISTS idx_device_usage_tenant_day ON device_usage_daily(tenant_id, day);

    ALTER TABLE time_limits ENABLE ROW LEVEL SECURITY;
    ALTER TABLE device_usage_daily ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Tenant isolation on time limits" ON time_limits;
    CREATE POLICY "Tenant isolation on time limits" ON time_limits
      FOR ALL
      USING (tenant_id = current_tenant_id())
      WITH CHECK (tenant_id = current_tenant_id());

    -- Usage counters are written by the server (service role) and read by the family.
    DROP POLICY IF EXISTS "Tenant read on device usage" ON device_usage_daily;
    CREATE POLICY "Tenant read on device usage" ON device_usage_daily
      FOR SELECT
      USING (tenant_id = current_tenant_id());

    INSERT INTO schema_migrations (version, description) VALUES ('008', 'Daily time limits and usage tracking');
  END IF;
END $$;
