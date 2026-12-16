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
