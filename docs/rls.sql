-- ══════════════════════════════════════════════════════════════
-- ShepherdDNS — Row Level Security Policies
-- Run AFTER schema.sql in the Supabase SQL editor
-- ══════════════════════════════════════════════════════════════

-- Helper function: get the tenant_id for the current authenticated user
CREATE OR REPLACE FUNCTION current_tenant_id()
RETURNS UUID AS $$
  SELECT tenant_id FROM user_profiles
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ── Enable RLS on every table ──────────────────────────────────
ALTER TABLE tenants               ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles              ENABLE ROW LEVEL SECURITY;
ALTER TABLE people                ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices               ENABLE ROW LEVEL SECURITY;
ALTER TABLE services              ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_domains       ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_risk_tags     ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedules             ENABLE ROW LEVEL SECURITY;
ALTER TABLE modes                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_service_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_service_rules  ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_service_rules    ENABLE ROW LEVEL SECURITY;
ALTER TABLE dns_queries           ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_clusters       ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_domain_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE parent_review_queue   ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_sync_log         ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log             ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_usage          ENABLE ROW LEVEL SECURITY;

-- ── tenants ────────────────────────────────────────────────────
CREATE POLICY "Users can view their own tenant"
  ON tenants FOR SELECT
  USING (id = current_tenant_id());

CREATE POLICY "Owners and admins can update their tenant"
  ON tenants FOR UPDATE
  USING (id = current_tenant_id())
  WITH CHECK (id = current_tenant_id());

-- ── user_profiles ──────────────────────────────────────────────
CREATE POLICY "Users can view profiles in their tenant"
  ON user_profiles FOR SELECT
  USING (tenant_id = current_tenant_id());

CREATE POLICY "Users can update their own profile"
  ON user_profiles FOR UPDATE
  USING (auth_user_id = auth.uid());

-- ── profiles ──────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on profiles"
  ON profiles FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── people ────────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on people"
  ON people FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── rooms ─────────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on rooms"
  ON rooms FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── devices ───────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on devices"
  ON devices FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── services ──────────────────────────────────────────────────
-- Users can see global services (tenant_id IS NULL) + their own
CREATE POLICY "Users can view global and own services"
  ON services FOR SELECT
  USING (tenant_id IS NULL OR tenant_id = current_tenant_id());

CREATE POLICY "Users can manage own tenant services"
  ON services FOR INSERT WITH CHECK (tenant_id = current_tenant_id());

CREATE POLICY "Users can update own tenant services"
  ON services FOR UPDATE
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE POLICY "Users can delete own tenant services"
  ON services FOR DELETE
  USING (tenant_id = current_tenant_id());

-- ── service_domains ───────────────────────────────────────────
-- Allow reading domains for services visible to this tenant
CREATE POLICY "Users can view service domains for visible services"
  ON service_domains FOR SELECT
  USING (
    service_id IN (
      SELECT id FROM services
      WHERE tenant_id IS NULL OR tenant_id = current_tenant_id()
    )
  );

CREATE POLICY "Users can manage domains for own services"
  ON service_domains FOR INSERT
  WITH CHECK (
    service_id IN (SELECT id FROM services WHERE tenant_id = current_tenant_id())
  );

-- ── service_risk_tags ─────────────────────────────────────────
CREATE POLICY "Users can view risk tags for visible services"
  ON service_risk_tags FOR SELECT
  USING (
    service_id IN (
      SELECT id FROM services
      WHERE tenant_id IS NULL OR tenant_id = current_tenant_id()
    )
  );

-- ── schedules ─────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on schedules"
  ON schedules FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── modes ─────────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on modes"
  ON modes FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── profile_service_rules ─────────────────────────────────────
CREATE POLICY "Tenant isolation on profile rules"
  ON profile_service_rules FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── device_service_rules ──────────────────────────────────────
CREATE POLICY "Tenant isolation on device rules"
  ON device_service_rules FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── room_service_rules ────────────────────────────────────────
CREATE POLICY "Tenant isolation on room rules"
  ON room_service_rules FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── dns_queries ───────────────────────────────────────────────
CREATE POLICY "Tenant isolation on DNS queries"
  ON dns_queries FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── domain_clusters ───────────────────────────────────────────
CREATE POLICY "Tenant isolation on domain clusters"
  ON domain_clusters FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── ai_domain_suggestions ─────────────────────────────────────
CREATE POLICY "Tenant isolation on AI suggestions"
  ON ai_domain_suggestions FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── parent_review_queue ───────────────────────────────────────
CREATE POLICY "Tenant isolation on review queue"
  ON parent_review_queue FOR ALL
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── rule_sync_log ─────────────────────────────────────────────
CREATE POLICY "Tenant isolation on rule sync log"
  ON rule_sync_log FOR SELECT
  USING (tenant_id = current_tenant_id());

-- ── audit_log ─────────────────────────────────────────────────
CREATE POLICY "Tenant isolation on audit log"
  ON audit_log FOR SELECT
  USING (tenant_id = current_tenant_id());

-- ── subscriptions ─────────────────────────────────────────────
CREATE POLICY "Tenant isolation on subscriptions"
  ON subscriptions FOR SELECT
  USING (tenant_id = current_tenant_id());

-- ── tenant_usage ──────────────────────────────────────────────
CREATE POLICY "Tenant isolation on usage"
  ON tenant_usage FOR SELECT
  USING (tenant_id = current_tenant_id());
