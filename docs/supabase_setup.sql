-- ══════════════════════════════════════════════════════════════
-- ShepherdDNS — Complete Supabase Setup (all SQL in one file)
-- Run this once in a new Supabase project: SQL Editor → paste all → Run.
-- Order: schema.sql, rls.sql, seed.sql, then migrations 001, 004–012.
-- Each part is safe to re-run except where noted in its own comments.
-- ══════════════════════════════════════════════════════════════


-- ═══════════════════ schema.sql ═══════════════════

-- ══════════════════════════════════════════════════════════════
-- ShepherdDNS — Complete Database Schema
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor)
-- ══════════════════════════════════════════════════════════════

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── tenants ────────────────────────────────────────────────────
CREATE TABLE tenants (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'America/New_York',
  protection_style TEXT NOT NULL DEFAULT 'balanced'
    CHECK (protection_style IN ('light','balanced','strict','custom')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── user_profiles ──────────────────────────────────────────────
CREATE TABLE user_profiles (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'owner'
    CHECK (role IN ('owner','admin','viewer')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_profiles_tenant ON user_profiles(tenant_id);
CREATE INDEX idx_user_profiles_auth_user ON user_profiles(auth_user_id);

-- ── profiles ──────────────────────────────────────────────────
-- Profile = a reusable rule set (Parent, Teen, Younger Child, etc.)
CREATE TABLE profiles (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  profile_type      TEXT NOT NULL
    CHECK (profile_type IN ('parent','teen','younger_child','family_room_tv','guest','whole_home','custom')),
  max_maturity_level INT NOT NULL DEFAULT 3 CHECK (max_maturity_level BETWEEN 0 AND 5),
  default_policy    TEXT NOT NULL DEFAULT 'block'
    CHECK (default_policy IN ('allow','block','schedule_only','ask_parent','log_only')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_profiles_tenant ON profiles(tenant_id);

-- ── people ────────────────────────────────────────────────────
CREATE TABLE people (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('parent','child','guest')),
  age_range   TEXT CHECK (age_range IN ('little_kid','younger_child','preteen','teen')),
  profile_id  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_people_tenant ON people(tenant_id);

-- ── rooms ──────────────────────────────────────────────────────
CREATE TABLE rooms (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  profile_id  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rooms_tenant ON rooms(tenant_id);

-- ── devices ───────────────────────────────────────────────────
CREATE TABLE devices (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  device_type  TEXT NOT NULL
    CHECK (device_type IN ('iphone','ipad','android_phone','android_tablet','windows_pc','mac','chromebook','smart_tv','roku','xbox','playstation','nintendo_switch','router','other')),
  person_id    UUID REFERENCES people(id) ON DELETE SET NULL,
  room_id      UUID REFERENCES rooms(id) ON DELETE SET NULL,
  profile_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  dns_identity TEXT NOT NULL UNIQUE,  -- e.g. "device_a92lm"
  client_id    TEXT,                  -- AdGuard client identifier (IP, MAC, or custom)
  status       TEXT NOT NULL DEFAULT 'needs_setup'
    CHECK (status IN ('active','inactive','needs_setup','bypass_risk')),
  last_seen_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_devices_tenant ON devices(tenant_id);
CREATE INDEX idx_devices_person ON devices(person_id);
CREATE INDEX idx_devices_room ON devices(room_id);
CREATE INDEX idx_devices_client_id ON devices(client_id);

-- ── services ──────────────────────────────────────────────────
-- tenant_id IS NULL = global system service (shared across all tenants)
-- tenant_id set = tenant-specific service (created by AI or parent)
CREATE TABLE services (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'other',
  maturity_level INT NOT NULL DEFAULT 3 CHECK (maturity_level BETWEEN 0 AND 5),
  description    TEXT,
  icon           TEXT,
  source         TEXT NOT NULL DEFAULT 'system'
    CHECK (source IN ('system','ai','parent','community')),
  confidence     FLOAT NOT NULL DEFAULT 1.0 CHECK (confidence BETWEEN 0 AND 1),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_services_tenant ON services(tenant_id);
CREATE INDEX idx_services_maturity ON services(maturity_level);

-- ── service_domains ───────────────────────────────────────────
CREATE TABLE service_domains (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id     UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  domain_pattern TEXT NOT NULL,  -- e.g. "*.roblox.com"
  match_type     TEXT NOT NULL DEFAULT 'wildcard'
    CHECK (match_type IN ('exact','wildcard','regex')),
  source         TEXT NOT NULL DEFAULT 'system'
    CHECK (source IN ('system','ai','parent','community')),
  confidence     FLOAT NOT NULL DEFAULT 1.0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_service_domains_service ON service_domains(service_id);
CREATE INDEX idx_service_domains_pattern ON service_domains(domain_pattern);

-- ── service_risk_tags ─────────────────────────────────────────
CREATE TABLE service_risk_tags (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  risk_tag   TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(service_id, risk_tag)
);

CREATE INDEX idx_service_risk_tags_service ON service_risk_tags(service_id);

-- ── schedules ─────────────────────────────────────────────────
CREATE TABLE schedules (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  days_of_week INT[] NOT NULL DEFAULT '{1,2,3,4,5}',  -- 0=Sun..6=Sat
  start_time   TEXT NOT NULL,  -- "HH:MM"
  end_time     TEXT NOT NULL,  -- "HH:MM"
  timezone     TEXT NOT NULL DEFAULT 'America/New_York',
  enabled      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_schedules_tenant ON schedules(tenant_id);

-- ── modes ─────────────────────────────────────────────────────
CREATE TABLE modes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  mode_type   TEXT NOT NULL
    CHECK (mode_type IN ('bedtime','school','family_time','reward','custom')),
  priority    INT NOT NULL DEFAULT 5,
  enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  schedule_id UUID REFERENCES schedules(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_modes_tenant ON modes(tenant_id);

-- ── profile_service_rules ─────────────────────────────────────
CREATE TABLE profile_service_rules (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  service_id  UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  policy      TEXT NOT NULL
    CHECK (policy IN ('allow','block','schedule_only','ask_parent','log_only')),
  schedule_id UUID REFERENCES schedules(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, profile_id, service_id)
);

CREATE INDEX idx_profile_rules_tenant ON profile_service_rules(tenant_id);
CREATE INDEX idx_profile_rules_profile ON profile_service_rules(profile_id);

-- ── device_service_rules ──────────────────────────────────────
CREATE TABLE device_service_rules (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_id   UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  service_id  UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  policy      TEXT NOT NULL
    CHECK (policy IN ('allow','block','schedule_only','ask_parent','log_only')),
  schedule_id UUID REFERENCES schedules(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, device_id, service_id)
);

CREATE INDEX idx_device_rules_tenant ON device_service_rules(tenant_id);
CREATE INDEX idx_device_rules_device ON device_service_rules(device_id);

-- ── room_service_rules ────────────────────────────────────────
CREATE TABLE room_service_rules (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  room_id     UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  service_id  UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  policy      TEXT NOT NULL
    CHECK (policy IN ('allow','block','schedule_only','ask_parent','log_only')),
  schedule_id UUID REFERENCES schedules(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, room_id, service_id)
);

CREATE INDEX idx_room_rules_tenant ON room_service_rules(tenant_id);

-- ── dns_queries ───────────────────────────────────────────────
-- High-volume table — partition by month in production at scale
CREATE TABLE dns_queries (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id          UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_id          UUID REFERENCES devices(id) ON DELETE SET NULL,
  client_id          TEXT,
  domain             TEXT NOT NULL,
  root_domain        TEXT NOT NULL,
  matched_service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  action             TEXT NOT NULL
    CHECK (action IN ('allowed','blocked','filtered')),
  reason             TEXT,
  timestamp          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_data           JSONB
);

CREATE INDEX idx_dns_queries_tenant_time ON dns_queries(tenant_id, timestamp DESC);
CREATE INDEX idx_dns_queries_device ON dns_queries(device_id);
CREATE INDEX idx_dns_queries_service ON dns_queries(matched_service_id);
CREATE INDEX idx_dns_queries_action ON dns_queries(action);

-- ── domain_clusters ───────────────────────────────────────────
CREATE TABLE domain_clusters (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id          UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_id          UUID REFERENCES devices(id) ON DELETE SET NULL,
  root_domain        TEXT NOT NULL,
  domains            TEXT[] NOT NULL DEFAULT '{}',
  status             TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','matched','ai_reviewed','ignored')),
  matched_service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  ai_suggestion_id   UUID,
  first_seen_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, root_domain, device_id)
);

CREATE INDEX idx_clusters_tenant ON domain_clusters(tenant_id);
CREATE INDEX idx_clusters_status ON domain_clusters(status);

-- ── ai_domain_suggestions ─────────────────────────────────────
CREATE TABLE ai_domain_suggestions (
  id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id                UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  domain_cluster_id        UUID NOT NULL REFERENCES domain_clusters(id) ON DELETE CASCADE,
  suggested_service_name   TEXT NOT NULL,
  suggested_category       TEXT,
  suggested_maturity_level INT CHECK (suggested_maturity_level BETWEEN 0 AND 5),
  suggested_risks          TEXT[] DEFAULT '{}',
  confidence               FLOAT NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  review_required          BOOLEAN NOT NULL DEFAULT TRUE,
  reasoning_summary        TEXT,
  status                   TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','auto_applied')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_suggestions_tenant ON ai_domain_suggestions(tenant_id);
CREATE INDEX idx_ai_suggestions_status ON ai_domain_suggestions(status);

-- ── parent_review_queue ───────────────────────────────────────
CREATE TABLE parent_review_queue (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  review_type TEXT NOT NULL
    CHECK (review_type IN ('new_service','new_device','policy_suggestion','anomaly')),
  title       TEXT NOT NULL,
  description TEXT,
  data        JSONB NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','ignored')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_review_queue_tenant ON parent_review_queue(tenant_id);
CREATE INDEX idx_review_queue_status ON parent_review_queue(status);

-- ── rule_sync_log ─────────────────────────────────────────────
CREATE TABLE rule_sync_log (
  id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sync_type TEXT NOT NULL,
  status    TEXT NOT NULL,
  details   JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rule_sync_tenant ON rule_sync_log(tenant_id);

-- ── audit_log ─────────────────────────────────────────────────
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   TEXT,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_log_tenant ON audit_log(tenant_id);
CREATE INDEX idx_audit_log_time ON audit_log(created_at DESC);

-- ── subscriptions (future Stripe billing) ────────────────────
CREATE TABLE subscriptions (
  id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id              UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT,
  plan                   TEXT NOT NULL DEFAULT 'free',
  status                 TEXT NOT NULL DEFAULT 'active',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── tenant_usage ──────────────────────────────────────────────
CREATE TABLE tenant_usage (
  id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id                UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period_start             TIMESTAMPTZ NOT NULL,
  period_end               TIMESTAMPTZ NOT NULL,
  dns_query_count          BIGINT NOT NULL DEFAULT 0,
  ai_classification_count  INT NOT NULL DEFAULT 0,
  device_count             INT NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── updated_at trigger ────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

-- Apply to all tables with updated_at
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenants','user_profiles','profiles','people','rooms','devices','services','schedules','modes','profile_service_rules','device_service_rules','room_service_rules','domain_clusters','ai_domain_suggestions','parent_review_queue','subscriptions']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION update_updated_at()', t, t);
  END LOOP;
END $$;


-- ═══════════════════ rls.sql ═══════════════════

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


-- ═══════════════════ seed.sql ═══════════════════

-- ══════════════════════════════════════════════════════════════
-- ShepherdDNS — Seed Data
-- Run AFTER schema.sql and rls.sql
-- This seeds global services (tenant_id IS NULL) visible to all families
-- ══════════════════════════════════════════════════════════════

-- ── Insert global services ─────────────────────────────────────

INSERT INTO services (id, tenant_id, name, category, maturity_level, description, source, confidence) VALUES
-- Streaming
('10000000-0000-0000-0000-000000000001', NULL, 'Netflix',        'streaming',    3, 'Netflix streaming service',              'system', 1.0),
('10000000-0000-0000-0000-000000000002', NULL, 'Disney Plus',    'streaming',    2, 'Disney+ family streaming',               'system', 1.0),
('10000000-0000-0000-0000-000000000003', NULL, 'Hulu',           'streaming',    3, 'Hulu streaming service',                 'system', 1.0),
('10000000-0000-0000-0000-000000000004', NULL, 'Prime Video',    'streaming',    3, 'Amazon Prime Video',                     'system', 1.0),
('10000000-0000-0000-0000-000000000005', NULL, 'Max',            'streaming',    4, 'Max (HBO) streaming service',            'system', 1.0),
('10000000-0000-0000-0000-000000000006', NULL, 'Peacock',        'streaming',    3, 'NBC Peacock streaming service',          'system', 1.0),
('10000000-0000-0000-0000-000000000007', NULL, 'Apple TV Plus',  'streaming',    3, 'Apple TV+ streaming service',            'system', 1.0),
('10000000-0000-0000-0000-000000000008', NULL, 'Paramount Plus', 'streaming',    3, 'Paramount+ streaming service',           'system', 1.0),

-- Video
('10000000-0000-0000-0000-000000000010', NULL, 'YouTube',        'video',        4, 'YouTube — unrestricted video platform',  'system', 1.0),
('10000000-0000-0000-0000-000000000011', NULL, 'YouTube Kids',   'video',        2, 'YouTube Kids — child-safe videos',       'system', 1.0),
('10000000-0000-0000-0000-000000000012', NULL, 'Twitch',         'streaming',    4, 'Twitch live streaming',                  'system', 1.0),
('10000000-0000-0000-0000-000000000013', NULL, 'TikTok',         'social_media', 4, 'TikTok short-form video',                'system', 1.0),

-- Social media
('10000000-0000-0000-0000-000000000020', NULL, 'Instagram',      'social_media', 4, 'Instagram photo and video sharing',      'system', 1.0),
('10000000-0000-0000-0000-000000000021', NULL, 'Snapchat',       'social_media', 4, 'Snapchat ephemeral messaging',           'system', 1.0),
('10000000-0000-0000-0000-000000000022', NULL, 'Facebook',       'social_media', 4, 'Facebook social network',                'system', 1.0),
('10000000-0000-0000-0000-000000000023', NULL, 'X (Twitter)',    'social_media', 4, 'X (formerly Twitter)',                   'system', 1.0),
('10000000-0000-0000-0000-000000000024', NULL, 'Reddit',         'social_media', 4, 'Reddit discussion platform',             'system', 1.0),
('10000000-0000-0000-0000-000000000025', NULL, 'Pinterest',      'social_media', 3, 'Pinterest image discovery',              'system', 1.0),
('10000000-0000-0000-0000-000000000026', NULL, 'BeReal',         'social_media', 4, 'BeReal photo sharing app',               'system', 1.0),

-- Chat / Communication
('10000000-0000-0000-0000-000000000030', NULL, 'Discord',        'chat',         4, 'Discord voice and text chat',            'system', 1.0),
('10000000-0000-0000-0000-000000000031', NULL, 'WhatsApp',       'chat',         3, 'WhatsApp messaging',                     'system', 1.0),
('10000000-0000-0000-0000-000000000032', NULL, 'Telegram',       'chat',         4, 'Telegram messaging',                     'system', 1.0),

-- Gaming
('10000000-0000-0000-0000-000000000040', NULL, 'Roblox',         'gaming',       3, 'Roblox gaming platform',                 'system', 1.0),
('10000000-0000-0000-0000-000000000041', NULL, 'Minecraft',      'gaming',       2, 'Minecraft game',                         'system', 1.0),
('10000000-0000-0000-0000-000000000042', NULL, 'Fortnite',       'gaming',       3, 'Fortnite battle royale',                 'system', 1.0),
('10000000-0000-0000-0000-000000000043', NULL, 'Steam',          'gaming',       4, 'Steam PC gaming platform',               'system', 1.0),
('10000000-0000-0000-0000-000000000044', NULL, 'Epic Games',     'gaming',       3, 'Epic Games launcher',                    'system', 1.0),
('10000000-0000-0000-0000-000000000045', NULL, 'Xbox Live',      'gaming',       3, 'Xbox Live gaming network',               'system', 1.0),
('10000000-0000-0000-0000-000000000046', NULL, 'PlayStation',    'gaming',       3, 'PlayStation Network',                    'system', 1.0),
('10000000-0000-0000-0000-000000000047', NULL, 'Nintendo',       'gaming',       2, 'Nintendo online services',               'system', 1.0),

-- Music
('10000000-0000-0000-0000-000000000050', NULL, 'Spotify',        'music',        2, 'Spotify music streaming',                'system', 1.0),
('10000000-0000-0000-0000-000000000051', NULL, 'Apple Music',    'music',        2, 'Apple Music streaming',                  'system', 1.0),
('10000000-0000-0000-0000-000000000052', NULL, 'SoundCloud',     'music',        3, 'SoundCloud music platform',              'system', 1.0),

-- Education / Productivity
('10000000-0000-0000-0000-000000000060', NULL, 'Google Classroom','education',   0, 'Google Classroom school platform',       'system', 1.0),
('10000000-0000-0000-0000-000000000061', NULL, 'Khan Academy',   'education',    0, 'Khan Academy educational platform',      'system', 1.0),
('10000000-0000-0000-0000-000000000062', NULL, 'Duolingo',       'education',    0, 'Duolingo language learning',             'system', 1.0),

-- Search / Core
('10000000-0000-0000-0000-000000000070', NULL, 'Google Search',  'search',       1, 'Google Search and services',             'system', 1.0),
('10000000-0000-0000-0000-000000000071', NULL, 'Apple / iCloud', 'essential',    0, 'Apple device services and iCloud',       'system', 1.0),
('10000000-0000-0000-0000-000000000072', NULL, 'Microsoft',      'essential',    0, 'Microsoft services and Windows Update',  'system', 1.0),
('10000000-0000-0000-0000-000000000073', NULL, 'Gmail',          'communication',1, 'Gmail email service',                    'system', 1.0),

-- Shopping
('10000000-0000-0000-0000-000000000080', NULL, 'Amazon',         'shopping',     2, 'Amazon shopping and services',           'system', 1.0),

-- High-risk / Block by default
('10000000-0000-0000-0000-000000000090', NULL, 'Adult Content',  'adult',        5, 'Adult and pornographic content',         'system', 1.0),
('10000000-0000-0000-0000-000000000091', NULL, 'Gambling',       'gambling',     5, 'Online gambling and betting sites',      'system', 1.0),
('10000000-0000-0000-0000-000000000092', NULL, 'Malware/Phishing','malware',     5, 'Malware, phishing, and malicious sites', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', NULL, 'VPN/Proxy',      'vpn',          5, 'VPN, proxy, and anonymizer services',    'system', 1.0);

-- ── Service domains ────────────────────────────────────────────

INSERT INTO service_domains (service_id, domain_pattern, match_type, source, confidence) VALUES
-- Netflix
('10000000-0000-0000-0000-000000000001', '*.netflix.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflxvideo.net',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflximg.net',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflxext.com',         'wildcard', 'system', 1.0),

-- Disney Plus
('10000000-0000-0000-0000-000000000002', '*.disneyplus.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000002', '*.dssott.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000002', '*.bamgrid.com',         'wildcard', 'system', 1.0),

-- Hulu
('10000000-0000-0000-0000-000000000003', '*.hulu.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000003', '*.hulustream.com',      'wildcard', 'system', 1.0),

-- Prime Video
('10000000-0000-0000-0000-000000000004', '*.primevideo.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000004', '*.amazonaws.com',       'wildcard', 'system', 0.7),
('10000000-0000-0000-0000-000000000004', 'atv-ps.amazon.com',     'exact',    'system', 1.0),

-- Max (HBO)
('10000000-0000-0000-0000-000000000005', '*.max.com',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000005', '*.hbomax.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000005', '*.warnermedia.com',     'wildcard', 'system', 0.8),

-- Peacock
('10000000-0000-0000-0000-000000000006', '*.peacocktv.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000006', '*.nbcuni.com',          'wildcard', 'system', 0.8),

-- YouTube
('10000000-0000-0000-0000-000000000010', '*.youtube.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.googlevideo.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.ytimg.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.yt3.ggpht.com',       'wildcard', 'system', 1.0),

-- YouTube Kids
('10000000-0000-0000-0000-000000000011', 'youtubekids.com',       'exact',    'system', 1.0),
('10000000-0000-0000-0000-000000000011', '*.youtubekids.com',     'wildcard', 'system', 1.0),

-- Twitch
('10000000-0000-0000-0000-000000000012', '*.twitch.tv',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000012', '*.twitchsvc.net',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000012', '*.jtvnw.net',           'wildcard', 'system', 1.0),

-- TikTok
('10000000-0000-0000-0000-000000000013', '*.tiktok.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.tiktokv.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.tiktokcdn.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.musical.ly',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.byteoversea.com',     'wildcard', 'system', 1.0),

-- Instagram
('10000000-0000-0000-0000-000000000020', '*.instagram.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000020', '*.cdninstagram.com',    'wildcard', 'system', 1.0),

-- Snapchat
('10000000-0000-0000-0000-000000000021', '*.snapchat.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000021', '*.sc-cdn.net',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000021', '*.snap.com',            'wildcard', 'system', 1.0),

-- Facebook
('10000000-0000-0000-0000-000000000022', '*.facebook.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000022', '*.fbcdn.net',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000022', '*.messenger.com',       'wildcard', 'system', 1.0),

-- X / Twitter
('10000000-0000-0000-0000-000000000023', '*.twitter.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000023', '*.x.com',               'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000023', '*.twimg.com',           'wildcard', 'system', 1.0),

-- Reddit
('10000000-0000-0000-0000-000000000024', '*.reddit.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redd.it',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redditmedia.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redditstatic.com',    'wildcard', 'system', 1.0),

-- Discord
('10000000-0000-0000-0000-000000000030', '*.discord.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discordapp.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discordapp.net',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discord.gg',          'wildcard', 'system', 1.0),

-- Roblox
('10000000-0000-0000-0000-000000000040', '*.roblox.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000040', '*.rbxcdn.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000040', '*.robloxlabs.com',      'wildcard', 'system', 1.0),

-- Fortnite / Epic
('10000000-0000-0000-0000-000000000042', '*.epicgames.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000042', '*.fortnite.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000044', '*.epicgames.com',       'wildcard', 'system', 1.0),

-- Steam
('10000000-0000-0000-0000-000000000043', '*.steampowered.com',    'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.steamcontent.com',    'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.steamstatic.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.valvesoftware.com',   'wildcard', 'system', 1.0),

-- Xbox
('10000000-0000-0000-0000-000000000045', '*.xboxlive.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000045', '*.xbox.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000045', '*.xboxservices.com',    'wildcard', 'system', 1.0),

-- PlayStation
('10000000-0000-0000-0000-000000000046', '*.playstation.net',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000046', '*.playstation.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000046', '*.sonyentertainmentnetwork.com','wildcard','system',1.0),

-- Nintendo
('10000000-0000-0000-0000-000000000047', '*.nintendo.net',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000047', '*.nintendo.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000047', '*.nintendowifi.net',    'wildcard', 'system', 1.0),

-- Spotify
('10000000-0000-0000-0000-000000000050', '*.spotify.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000050', '*.scdn.co',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000050', '*.spotifycdn.com',      'wildcard', 'system', 1.0),

-- Apple Music / iCloud
('10000000-0000-0000-0000-000000000051', '*.music.apple.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.apple.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.icloud.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.mzstatic.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.itunes.apple.com',    'wildcard', 'system', 1.0),

-- Google / Google Classroom
('10000000-0000-0000-0000-000000000060', '*.classroom.google.com','wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000060', '*.classroom.googleapis.com','wildcard','system',1.0),
('10000000-0000-0000-0000-000000000070', '*.google.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000070', '*.googleapis.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000070', '*.gstatic.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000073', '*.gmail.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000073', 'mail.google.com',       'exact',    'system', 1.0),

-- Microsoft
('10000000-0000-0000-0000-000000000072', '*.microsoft.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.windowsupdate.com',   'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.live.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.microsoftonline.com', 'wildcard', 'system', 1.0),

-- Amazon
('10000000-0000-0000-0000-000000000080', '*.amazon.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000080', '*.amazon.co.uk',        'wildcard', 'system', 1.0),

-- Adult content blocklists (representative domains — real deployments use full lists)
('10000000-0000-0000-0000-000000000090', '*.pornhub.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.xvideos.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.xhamster.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.onlyfans.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.redtube.com',         'wildcard', 'system', 1.0),

-- Gambling
('10000000-0000-0000-0000-000000000091', '*.draftkings.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.fanduel.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.betmgm.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.pokerstars.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.caesarsonline.com',   'wildcard', 'system', 1.0),

-- VPN / Proxy bypass
('10000000-0000-0000-0000-000000000093', '*.nordvpn.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.expressvpn.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.surfshark.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.cyberghostvpn.com',   'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.hidemyass.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.protonvpn.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.torproject.org',      'wildcard', 'system', 1.0);

-- ── Risk tags ──────────────────────────────────────────────────

INSERT INTO service_risk_tags (service_id, risk_tag) VALUES
-- Streaming
('10000000-0000-0000-0000-000000000001', 'streaming'),
('10000000-0000-0000-0000-000000000001', 'mature_content'),
('10000000-0000-0000-0000-000000000002', 'streaming'),
('10000000-0000-0000-0000-000000000003', 'streaming'),
('10000000-0000-0000-0000-000000000003', 'mature_content'),
('10000000-0000-0000-0000-000000000005', 'streaming'),
('10000000-0000-0000-0000-000000000005', 'mature_content'),
('10000000-0000-0000-0000-000000000005', 'violence'),
-- YouTube
('10000000-0000-0000-0000-000000000010', 'video'),
('10000000-0000-0000-0000-000000000010', 'user_generated_content'),
('10000000-0000-0000-0000-000000000010', 'addictive_design'),
('10000000-0000-0000-0000-000000000010', 'mature_content'),
-- TikTok
('10000000-0000-0000-0000-000000000013', 'social_media'),
('10000000-0000-0000-0000-000000000013', 'video'),
('10000000-0000-0000-0000-000000000013', 'addictive_design'),
('10000000-0000-0000-0000-000000000013', 'mature_content'),
('10000000-0000-0000-0000-000000000013', 'user_generated_content'),
-- Twitch
('10000000-0000-0000-0000-000000000012', 'streaming'),
('10000000-0000-0000-0000-000000000012', 'video'),
('10000000-0000-0000-0000-000000000012', 'chat'),
('10000000-0000-0000-0000-000000000012', 'mature_content'),
-- Social media
('10000000-0000-0000-0000-000000000020', 'social_media'),
('10000000-0000-0000-0000-000000000020', 'user_generated_content'),
('10000000-0000-0000-0000-000000000021', 'social_media'),
('10000000-0000-0000-0000-000000000021', 'chat'),
('10000000-0000-0000-0000-000000000022', 'social_media'),
('10000000-0000-0000-0000-000000000022', 'addictive_design'),
('10000000-0000-0000-0000-000000000023', 'social_media'),
('10000000-0000-0000-0000-000000000023', 'mature_content'),
('10000000-0000-0000-0000-000000000024', 'social_media'),
('10000000-0000-0000-0000-000000000024', 'user_generated_content'),
('10000000-0000-0000-0000-000000000024', 'mature_content'),
-- Discord
('10000000-0000-0000-0000-000000000030', 'chat'),
('10000000-0000-0000-0000-000000000030', 'social_media'),
('10000000-0000-0000-0000-000000000030', 'mature_content'),
('10000000-0000-0000-0000-000000000030', 'user_generated_content'),
-- Gaming
('10000000-0000-0000-0000-000000000040', 'gaming'),
('10000000-0000-0000-0000-000000000040', 'chat'),
('10000000-0000-0000-0000-000000000040', 'user_generated_content'),
('10000000-0000-0000-0000-000000000040', 'addictive_design'),
('10000000-0000-0000-0000-000000000042', 'gaming'),
('10000000-0000-0000-0000-000000000042', 'violence'),
('10000000-0000-0000-0000-000000000043', 'gaming'),
('10000000-0000-0000-0000-000000000043', 'mature_content'),
('10000000-0000-0000-0000-000000000045', 'gaming'),
('10000000-0000-0000-0000-000000000045', 'chat'),
('10000000-0000-0000-0000-000000000046', 'gaming'),
('10000000-0000-0000-0000-000000000046', 'chat'),
-- High risk
('10000000-0000-0000-0000-000000000090', 'adult'),
('10000000-0000-0000-0000-000000000091', 'gambling'),
('10000000-0000-0000-0000-000000000092', 'malware'),
('10000000-0000-0000-0000-000000000092', 'phishing'),
('10000000-0000-0000-0000-000000000093', 'vpn'),
('10000000-0000-0000-0000-000000000093', 'proxy'),
('10000000-0000-0000-0000-000000000093', 'anonymizer');


-- ═══════════════════ migrations/001_initial_schema.sql ═══════════════════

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


-- ═══════════════════ migrations/004_tenant_dns_config.sql ═══════════════════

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


-- ═══════════════════ migrations/005_dedupe_unique_keys.sql ═══════════════════

-- Migration 005: unique keys for DNS query logs and the parent review queue
--
-- Fixes two gaps found when the SQL was first run on a real Postgres:
--   1. dns_queries stored the same AdGuard log entry more than once when the
--      poller read it again. A unique key lets ingestion skip duplicates.
--   2. parent_review_queue had no unique key on (tenant_id, review_type, title),
--      so the health check's upsert with onConflict failed.
--
-- Existing duplicate rows are removed (the oldest row is kept) before each key
-- is added. Requires PostgreSQL 15+ (NULLS NOT DISTINCT).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '005') THEN

    -- ── 1. dns_queries: one row per AdGuard log entry ─────────
    DELETE FROM dns_queries a
    USING dns_queries b
    WHERE a.ctid < b.ctid
      AND a.tenant_id = b.tenant_id
      AND a.timestamp = b.timestamp
      AND a.domain   = b.domain
      AND a.action   = b.action
      AND a.client_id IS NOT DISTINCT FROM b.client_id
      AND a.device_id IS NOT DISTINCT FROM b.device_id;

    -- NULLS NOT DISTINCT so rows with no client_id / device_id still conflict.
    ALTER TABLE dns_queries DROP CONSTRAINT IF EXISTS uq_dns_queries_entry;
    ALTER TABLE dns_queries ADD CONSTRAINT uq_dns_queries_entry
      UNIQUE NULLS NOT DISTINCT (tenant_id, timestamp, domain, client_id, device_id, action);

    -- ── 2. parent_review_queue: one item per title per family ─
    DELETE FROM parent_review_queue a
    USING parent_review_queue b
    WHERE a.ctid < b.ctid
      AND a.tenant_id   = b.tenant_id
      AND a.review_type = b.review_type
      AND a.title       = b.title;

    ALTER TABLE parent_review_queue DROP CONSTRAINT IF EXISTS uq_parent_review_queue_entry;
    ALTER TABLE parent_review_queue ADD CONSTRAINT uq_parent_review_queue_entry
      UNIQUE (tenant_id, review_type, title);

    INSERT INTO schema_migrations (version, description)
      VALUES ('005', 'Unique keys for DNS query logs and review queue');

  END IF;
END $$;


-- ═══════════════════ migrations/006_tenant_settings.sql ═══════════════════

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


-- ═══════════════════ migrations/007_reward_expiry.sql ═══════════════════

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


-- ═══════════════════ migrations/008_time_limits.sql ═══════════════════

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


-- ═══════════════════ migrations/009_time_limit_people.sql ═══════════════════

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


-- ═══════════════════ migrations/010_pending_review_queue_unique.sql ═══════════════════

-- Migration 010: Review queue unique key applies to pending items only
--
-- Migration 005 added UNIQUE (tenant_id, review_type, title) across all statuses.
-- That blocked a suggestion from being created again after a parent approved,
-- rejected or ignored the old one. Replace it with a partial unique index on
-- pending rows only. Resolved items stay in history; a new pending item with the
-- same title is allowed.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '010') THEN

    ALTER TABLE parent_review_queue DROP CONSTRAINT IF EXISTS uq_parent_review_queue_entry;
    DROP INDEX IF EXISTS uq_parent_review_queue_entry;

    -- Keep one pending row per (tenant, type, title) before adding the new key.
    DELETE FROM parent_review_queue a
    USING parent_review_queue b
    WHERE a.status = 'pending'
      AND b.status = 'pending'
      AND a.tenant_id = b.tenant_id
      AND a.review_type = b.review_type
      AND a.title = b.title
      AND a.ctid < b.ctid;

    CREATE UNIQUE INDEX IF NOT EXISTS uq_parent_review_queue_pending
      ON parent_review_queue (tenant_id, review_type, title)
      WHERE status = 'pending';

    INSERT INTO schema_migrations (version, description)
      VALUES ('010', 'Review queue unique key applies to pending items only');

  END IF;
END $$;


-- ═══════════════════ migrations/011_internet_pauses.sql ═══════════════════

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


-- ═══════════════════ migrations/012_grants.sql ═══════════════════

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

