// ─────────────────────────────────────────────────────────────
// ShepherdDNS — Core Types
// These mirror the Supabase schema exactly.
// ─────────────────────────────────────────────────────────────

// ── Enums ─────────────────────────────────────────────────────

export type UserRole = 'owner' | 'admin' | 'viewer';
export type PersonRole = 'parent' | 'child' | 'guest';
export type AgeRange = 'little_kid' | 'younger_child' | 'preteen' | 'teen';
export type ProfileType = 'parent' | 'teen' | 'younger_child' | 'family_room_tv' | 'guest' | 'whole_home' | 'custom';
export type ProtectionStyle = 'light' | 'balanced' | 'strict' | 'custom';
export type DeviceType = 'iphone' | 'ipad' | 'android_phone' | 'android_tablet' | 'windows_pc' | 'mac' | 'chromebook' | 'smart_tv' | 'roku' | 'xbox' | 'playstation' | 'nintendo_switch' | 'router' | 'other';
export type DeviceStatus = 'active' | 'inactive' | 'needs_setup' | 'bypass_risk';
export type Policy = 'allow' | 'block' | 'schedule_only' | 'ask_parent' | 'log_only';
export type ModeType = 'bedtime' | 'school' | 'family_time' | 'reward' | 'custom';
export type DnsAction = 'allowed' | 'blocked' | 'filtered';
export type ClusterStatus = 'pending' | 'matched' | 'ai_reviewed' | 'ignored';
export type AiSuggestionStatus = 'pending' | 'approved' | 'rejected' | 'auto_applied';
export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'ignored';
export type ReviewType = 'new_service' | 'new_device' | 'policy_suggestion' | 'anomaly';
export type ServiceSource = 'system' | 'ai' | 'parent' | 'community';
export type RiskTag = 'adult' | 'violence' | 'mature_content' | 'gambling' | 'social_media' | 'chat' | 'user_generated_content' | 'video' | 'streaming' | 'gaming' | 'addictive_design' | 'shopping' | 'education' | 'school' | 'music' | 'malware' | 'phishing' | 'proxy' | 'vpn' | 'anonymizer' | 'unknown';

// ── Database Row Types ─────────────────────────────────────────

export interface Tenant {
  id: string;
  name: string;
  timezone: string;
  protection_style: ProtectionStyle;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  tenant_id: string;
  auth_user_id: string;
  name: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Person {
  id: string;
  tenant_id: string;
  name: string;
  role: PersonRole;
  age_range: AgeRange | null;
  profile_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  tenant_id: string;
  name: string;
  profile_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  tenant_id: string;
  name: string;
  profile_type: ProfileType;
  max_maturity_level: number; // 0-5
  default_policy: Policy;
  created_at: string;
  updated_at: string;
}

export interface Device {
  id: string;
  tenant_id: string;
  name: string;
  device_type: DeviceType;
  person_id: string | null;
  room_id: string | null;
  profile_id: string | null;
  dns_identity: string; // e.g. "device-a92lm1" — random, secure
  client_id: string | null; // AdGuard client identifier
  status: DeviceStatus;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  tenant_id: string | null; // null = global system service
  name: string;
  category: string;
  maturity_level: number; // 0-5
  description: string | null;
  icon: string | null;
  source: ServiceSource;
  confidence: number; // 0.0-1.0
  created_at: string;
  updated_at: string;
}

export interface ServiceDomain {
  id: string;
  service_id: string;
  domain_pattern: string; // e.g. "*.roblox.com"
  match_type: 'exact' | 'wildcard' | 'regex';
  source: ServiceSource;
  confidence: number;
  created_at: string;
}

export interface ServiceRiskTag {
  id: string;
  service_id: string;
  risk_tag: RiskTag;
  created_at: string;
}

export interface ProfileServiceRule {
  id: string;
  tenant_id: string;
  profile_id: string;
  service_id: string;
  policy: Policy;
  schedule_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeviceServiceRule {
  id: string;
  tenant_id: string;
  device_id: string;
  service_id: string;
  policy: Policy;
  schedule_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoomServiceRule {
  id: string;
  tenant_id: string;
  room_id: string;
  service_id: string;
  policy: Policy;
  schedule_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Schedule {
  id: string;
  tenant_id: string;
  name: string;
  days_of_week: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  start_time: string; // "HH:MM"
  end_time: string;   // "HH:MM"
  timezone: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface Mode {
  id: string;
  tenant_id: string;
  name: string;
  mode_type: ModeType;
  priority: number; // lower = higher priority
  enabled: boolean;
  schedule_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DnsQuery {
  id: string;
  tenant_id: string;
  device_id: string | null;
  client_id: string | null;
  domain: string;
  root_domain: string;
  matched_service_id: string | null;
  action: DnsAction;
  reason: string | null;
  timestamp: string;
  raw_data: Record<string, unknown> | null;
}

export interface DomainCluster {
  id: string;
  tenant_id: string;
  device_id: string | null;
  root_domain: string;
  domains: string[];
  status: ClusterStatus;
  matched_service_id: string | null;
  ai_suggestion_id: string | null;
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface AiDomainSuggestion {
  id: string;
  tenant_id: string;
  domain_cluster_id: string;
  suggested_service_name: string;
  suggested_category: string;
  suggested_maturity_level: number;
  suggested_risks: RiskTag[];
  confidence: number;
  review_required: boolean;
  reasoning_summary: string;
  status: AiSuggestionStatus;
  created_at: string;
  updated_at: string;
}

export interface ParentReviewQueue {
  id: string;
  tenant_id: string;
  review_type: ReviewType;
  title: string;
  description: string;
  data: Record<string, unknown>;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  tenant_id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  tenant_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: string;
  status: string;
  created_at: string;
  updated_at: string;
}

// ── API Request/Response Types ─────────────────────────────────

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface ApiResponse<T> {
  data: T;
  error: null;
}

export interface ApiError {
  data: null;
  error: {
    code: string;
    message: string;
  };
}

// ── Rule Resolution ────────────────────────────────────────────

export interface ResolvedRule {
  policy: Policy;
  reason: string;
  source: 'emergency' | 'security' | 'parent_override' | 'active_mode' | 'device' | 'person' | 'room' | 'family_default' | 'global_default';
  active_mode?: string;
  normal_rule?: Policy;
}

// ── AI Types ──────────────────────────────────────────────────

export interface AiServiceClassification {
  service_name: string;
  service_type: string;
  domain_patterns: string[];
  maturity_level: number;
  content_categories: string[];
  risks: RiskTag[];
  confidence: number;
  review_required: boolean;
  recommended_policy_by_profile: {
    profile_name: string;
    suggested_policy: Policy;
    reason: string;
  }[];
  reasoning_summary: string;
}

export interface AiDeviceDetection {
  device_type_guess: DeviceType;
  confidence: number;
  evidence: string[];
  suggested_assignment: string;
  review_required: boolean;
}

// ── AdGuard Types ─────────────────────────────────────────────

export interface AdGuardQueryLog {
  data: AdGuardQueryEntry[];
  oldest: string;
}

export interface AdGuardQueryEntry {
  answer: unknown[];
  answer_dnssec: boolean;
  client: string;
  client_info: {
    ids: string[];
    name: string;
  };
  elapsedMs: string;
  question: {
    class: string;
    name: string;
    type: string;
  };
  reason: string;
  status: string;
  time: string;
  upstream: string;
}

export interface AdGuardFilteringRule {
  rules: string[];
  whitelist_rules: string[];
}

// ── Auth Context (attached to each request) ───────────────────

export interface AuthContext {
  user_id: string;
  tenant_id: string;
  role: UserRole;
}
