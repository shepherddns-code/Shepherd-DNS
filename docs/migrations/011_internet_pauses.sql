-- Migration 011: Temporary internet pauses
-- A parent can pause all internet for one device or one family member for a
-- preset time (30 minutes, 1 hour or until morning). Rule sync blocks all DNS
-- for the paused devices while pause_until is in the future.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '011') THEN

    CREATE TABLE IF NOT EXISTS internet_pauses (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK (target_type IN ('device', 'person')),
      target_id UUID NOT NULL,
      pause_until TIMESTAMPTZ NOT NULL,
      created_by UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (tenant_id, target_type, target_id)
    );

    CREATE INDEX IF NOT EXISTS idx_internet_pauses_tenant ON internet_pauses(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_internet_pauses_until ON internet_pauses(pause_until);

    ALTER TABLE internet_pauses ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Tenant isolation on internet pauses" ON internet_pauses;
    CREATE POLICY "Tenant isolation on internet pauses" ON internet_pauses
      FOR ALL
      USING (tenant_id = current_tenant_id())
      WITH CHECK (tenant_id = current_tenant_id());

    INSERT INTO schema_migrations (version, description) VALUES ('011', 'Temporary internet pauses');
  END IF;
END $$;
