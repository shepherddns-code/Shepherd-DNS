export type Policy = 'allow' | 'block' | 'schedule_only' | 'ask_parent' | 'log_only';
export type ProfileType = 'parent' | 'teen' | 'younger_child' | 'family_room_tv' | 'guest' | 'whole_home' | 'custom';
export type DeviceType = 'iphone' | 'ipad' | 'android_phone' | 'android_tablet' | 'windows_pc' | 'mac' | 'chromebook' | 'smart_tv' | 'roku' | 'xbox' | 'playstation' | 'nintendo_switch' | 'router' | 'other';
export type ModeType = 'bedtime' | 'school' | 'family_time' | 'reward' | 'custom';

export interface Tenant { id: string; name: string; timezone: string; protection_style: string; ai_classification_enabled?: boolean; ai_auto_label_enabled?: boolean; ai_auto_block_high_risk?: boolean; ai_suggestions_enabled?: boolean; dns_log_retention_days?: number; summary_retention_days?: number; }
export interface Person { id: string; name: string; role: string; age_range?: string; profile_id?: string; profiles?: { name: string; profile_type: string }; }
export interface Room { id: string; name: string; profile_id?: string; profiles?: { name: string }; devices?: Device[]; }
export interface Profile { id: string; name: string; profile_type: ProfileType; max_maturity_level: number; default_policy: Policy; }
export interface Device { id: string; name: string; device_type: DeviceType; person_id?: string; room_id?: string; profile_id?: string; dns_identity: string; client_id?: string; status: string; last_seen_at?: string; people?: { name: string; role: string; profile_id?: string | null }; rooms?: { name: string; profile_id?: string | null }; profiles?: { name: string; profile_type: string }; }
export interface Service { id: string; name: string; category: string; maturity_level: number; description?: string; source: string; confidence: number; service_domains?: { domain_pattern: string }[]; service_risk_tags?: { risk_tag: string }[]; }
export interface Schedule { id: string; name: string; days_of_week: number[]; start_time: string; end_time: string; timezone: string; enabled: boolean; }
export interface Mode { id: string; name: string; mode_type: ModeType; priority: number; enabled: boolean; schedule_id?: string; schedules?: Schedule; expires_at?: string | null; reward_config?: { service_id: string; device_ids: string[] } | null; }
export interface ProfileRule { id: string; profile_id: string; service_id: string; policy: Policy; profiles?: { name: string }; services?: { name: string; category: string; maturity_level: number }; }
export interface DeviceRule { id: string; device_id: string; service_id: string; policy: Policy; devices?: { name: string }; services?: { name: string; category: string }; }
export interface DnsQuery { id: string; domain: string; root_domain: string; action: string; reason?: string; timestamp: string; device_id?: string; client_id?: string; matched_service_id?: string; devices?: { name: string; device_type: string }; services?: { name: string; category: string }; }
export interface ReviewItem { id: string; review_type: string; title: string; description: string; data: Record<string, unknown>; status: string; created_at: string; }
export interface TimeLimit { id: string; name: string; target_type: 'device' | 'profile' | 'person' | 'whole_home'; target_id?: string | null; service_id?: string | null; daily_minutes: number; days_of_week: number[]; enabled: boolean; created_at?: string; }
export interface DailyUsage { device_id: string; service_id: string | null; day: string; minutes: number; updated_at?: string; }
export type PausePreset = '30m' | '1h' | 'until_morning';
export interface InternetPause { id: string; target_type: 'device' | 'person'; target_id: string; pause_until: string; created_at?: string; }
export interface WeeklyReport {
  period: { start: string; end: string };
  summary: { total_requests: number; blocked: number; allowed: number; block_rate: number };
  top_services: { id: string; name: string; category: string; count: number }[];
  top_blocked: { id: string; name: string; category: string; count: number }[];
  top_devices: { id: string; name: string; device_type: string; count: number }[];
  new_services: { id: string; name: string; category: string; maturity_level: number; source?: string }[];
  review_pending: number;
}

export const DEVICE_ICONS: Record<string, string> = {
  iphone: '📱', ipad: '📱', android_phone: '📱', android_tablet: '📱',
  windows_pc: '💻', mac: '💻', chromebook: '💻',
  smart_tv: '📺', roku: '📺',
  xbox: '🎮', playstation: '🎮', nintendo_switch: '🎮',
  router: '🌐', other: '📡',
};

export const DEVICE_LABELS: Record<string, string> = {
  iphone: 'iPhone', ipad: 'iPad', android_phone: 'Android Phone',
  android_tablet: 'Android Tablet', windows_pc: 'Windows PC', mac: 'Mac',
  chromebook: 'Chromebook', smart_tv: 'Smart TV', roku: 'Roku',
  xbox: 'Xbox', playstation: 'PlayStation', nintendo_switch: 'Nintendo Switch',
  router: 'Router / Whole Home', other: 'Other',
};

export const AGE_LABELS: Record<string, string> = {
  little_kid: 'Little Kid (5–7)',
  younger_child: 'Younger Child (8–10)',
  preteen: 'Preteen (11–12)',
  teen: 'Teen (13–17)',
};

export const MODE_ICONS: Record<string, string> = {
  bedtime: '🌙', school: '📚', family_time: '👨‍👩‍👧', reward: '⭐', custom: '⚙️',
};

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
