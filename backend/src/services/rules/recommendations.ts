import { getAdminClient } from '../../lib/supabase.js';
import { logger } from '../../lib/logger.js';
import { resolveEffectiveProfile } from '../../lib/device-profile.js';
import { enqueuePendingReviewItem } from '../../lib/review-queue.js';

/**
 * RecommendationEngine
 *
 * Analyzes DNS activity patterns and generates parent-friendly suggestions.
 * Runs after log ingestion — never in the DNS request path.
 *
 * Generates suggestions like:
 *   - "Roblox used 3+ hours/day this week on Noa's iPad — consider a schedule"
 *   - "YouTube accessed after Bedtime Mode on Sam's phone — add to bedtime block"
 *   - "TikTok detected on a Younger Child profile — suggest blocking"
 *   - "New device not yet assigned to anyone"
 */
export class RecommendationEngine {

  async run(tenantId: string): Promise<number> {
    const db = getAdminClient();
    let generated = 0;

    // Per-family setting: the "AI suggestions" toggle (migration 006)
    const { data: settings } = await db
      .from('tenants')
      .select('ai_suggestions_enabled')
      .eq('id', tenantId)
      .single();
    if (settings && settings.ai_suggestions_enabled === false) return 0;

    const since = new Date();
    since.setDate(since.getDate() - 7); // last 7 days

    // ── 1. Heavy usage of scheduled-only services ─────────────
    generated += await this.checkHeavyUsage(tenantId, since);

    // ── 2. After-hours access (post-bedtime) ──────────────────
    generated += await this.checkAfterHoursAccess(tenantId, since);

    // ── 3. High-maturity services on child profiles ───────────
    generated += await this.checkMatureContentOnChildren(tenantId);

    // ── 4. Unassigned devices ──────────────────────────────────
    generated += await this.checkUnassignedDevices(tenantId);

    if (generated > 0) {
      logger.info({ tenantId, generated }, 'Recommendations generated');
    }

    return generated;
  }

  // ── Heavy usage detection ──────────────────────────────────────

  private async checkHeavyUsage(tenantId: string, since: Date): Promise<number> {
    const db = getAdminClient();

    // Get DNS query counts per service per device over the last 7 days
    const { data: queries } = await db
      .from('dns_queries')
      .select('device_id, matched_service_id, timestamp')
      .eq('tenant_id', tenantId)
      .eq('action', 'allowed')
      .gte('timestamp', since.toISOString())
      .not('matched_service_id', 'is', null)
      .not('device_id', 'is', null);

    if (!queries?.length) return 0;

    // Count by device + service
    const counts: Record<string, { device_id: string; service_id: string; count: number }> = {};
    for (const q of queries) {
      const key = `${q.device_id}::${q.matched_service_id}`;
      if (!counts[key]) counts[key] = { device_id: q.device_id, service_id: q.matched_service_id, count: 0 };
      counts[key].count++;
    }

    // High usage threshold: > 500 requests/week for a single service on one device
    const HIGH_USAGE_THRESHOLD = 500;
    let generated = 0;

    const { data: profiles } = await db
      .from('profiles')
      .select('id, profile_type')
      .eq('tenant_id', tenantId);
    const profilesById = new Map<string, any>(
      (profiles ?? []).map((p: any) => [p.id, p])
    );

    for (const entry of Object.values(counts)) {
      if (entry.count < HIGH_USAGE_THRESHOLD) continue;

      // Check if there's already a schedule rule for this service+device
      const { data: existingRule } = await db
        .from('device_service_rules')
        .select('id, policy')
        .eq('tenant_id', tenantId)
        .eq('device_id', entry.device_id)
        .eq('service_id', entry.service_id)
        .single();

      // Only suggest if no schedule exists
      if (existingRule?.policy === 'schedule_only') continue;

      // Get device and service details
      const { data: device } = await db
        .from('devices')
        .select('name, profile_id, people(profile_id), rooms(profile_id)')
        .eq('id', entry.device_id)
        .single();
      const { data: service } = await db.from('services').select('name, category, maturity_level').eq('id', entry.service_id).single();

      if (!device || !service) continue;

      const profile = resolveEffectiveProfile(device as any, profilesById);
      const isChildProfile = !!profile && ['younger_child', 'preteen', 'teen'].includes(profile.profile_type);
      if (!isChildProfile) continue;

      if (await enqueuePendingReviewItem(tenantId, {
        review_type: 'policy_suggestion',
        title: `${service.name} used heavily on ${device.name}`,
        description: `${device.name} made ${entry.count} requests to ${service.name} in the last 7 days. Consider setting a daily time limit to maintain healthy boundaries.`,
        data: {
          device_id: entry.device_id,
          service_id: entry.service_id,
          request_count: entry.count,
          suggested_policy: 'schedule_only',
          reason: 'High weekly usage on a child profile device.',
        },
      })) generated++;
    }

    return generated;
  }

  // ── After-hours access ────────────────────────────────────────

  private async checkAfterHoursAccess(tenantId: string, since: Date): Promise<number> {
    const db = getAdminClient();

    // Get bedtime mode with its schedule
    const { data: bedtimeMode } = await db
      .from('modes')
      .select('*, schedules(*)')
      .eq('tenant_id', tenantId)
      .eq('mode_type', 'bedtime')
      .single();

    if (!bedtimeMode?.schedules) return 0;

    const schedule = (bedtimeMode as any).schedules;
    const [startH, startM] = schedule.start_time.split(':').map(Number);
    const bedtimeMinutes = startH * 60 + startM;

    // Find allowed queries that happened after bedtime
    const { data: afterHoursQueries } = await db
      .from('dns_queries')
      .select('device_id, matched_service_id, timestamp, devices(id, name, profile_id, people(profile_id), rooms(profile_id))')
      .eq('tenant_id', tenantId)
      .eq('action', 'allowed')
      .gte('timestamp', since.toISOString())
      .not('matched_service_id', 'is', null)
      .not('device_id', 'is', null);

    if (!afterHoursQueries?.length) return 0;

    const { data: profiles } = await db
      .from('profiles')
      .select('id, profile_type')
      .eq('tenant_id', tenantId);
    const profilesById = new Map<string, any>(
      (profiles ?? []).map((p: any) => [p.id, p])
    );

    // Filter to only after-bedtime queries on child devices
    const violations: Record<string, { device: any; service_id: string; count: number }> = {};

    for (const q of afterHoursQueries) {
      const device = (q as any).devices;
      if (!device) continue;
      const profile = resolveEffectiveProfile(device, profilesById);
      if (!profile || !['younger_child', 'preteen', 'teen'].includes(profile.profile_type)) continue;

      const ts = new Date(q.timestamp);
      const queryMinutes = ts.getHours() * 60 + ts.getMinutes();

      const isAfterBedtime = queryMinutes >= bedtimeMinutes || queryMinutes < 360; // after 10pm or before 6am
      if (!isAfterBedtime) continue;

      const key = `${q.device_id}::${q.matched_service_id}`;
      if (!violations[key]) violations[key] = { device, service_id: q.matched_service_id, count: 0 };
      violations[key].count++;
    }

    let generated = 0;
    for (const [, v] of Object.entries(violations)) {
      if (v.count < 3) continue; // Only suggest if it happened 3+ times

      const { data: service } = await db.from('services').select('name').eq('id', v.service_id).single();
      if (!service) continue;

      if (await enqueuePendingReviewItem(tenantId, {
        review_type: 'policy_suggestion',
        title: `${service.name} used after bedtime on ${v.device.name}`,
        description: `${service.name} was accessed ${v.count} times after your Bedtime Mode schedule on ${v.device.name}. Adding it to Bedtime Mode blocks would close this gap.`,
        data: {
          device_id: v.device.id,
          service_id: v.service_id,
          after_hours_count: v.count,
          suggested_action: 'add_to_bedtime_mode',
        },
      })) generated++;
    }

    return generated;
  }

  // ── Mature content on children ────────────────────────────────

  private async checkMatureContentOnChildren(tenantId: string): Promise<number> {
    const db = getAdminClient();

    // Find allowed queries to mature services (level >= 4) on child profiles
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    const { data: matureQueries } = await db
      .from('dns_queries')
      .select('device_id, matched_service_id, devices(name, profile_id, people(profile_id), rooms(profile_id)), services(name, maturity_level)')
      .eq('tenant_id', tenantId)
      .eq('action', 'allowed')
      .gte('timestamp', yesterday.toISOString())
      .not('matched_service_id', 'is', null);

    if (!matureQueries?.length) return 0;

    const { data: profiles } = await db
      .from('profiles')
      .select('id, profile_type, max_maturity_level')
      .eq('tenant_id', tenantId);
    const profilesById = new Map<string, any>(
      (profiles ?? []).map((p: any) => [p.id, p])
    );

    const flagged = new Set<string>();
    let generated = 0;

    for (const q of matureQueries) {
      const device = (q as any).devices;
      const service = (q as any).services;
      if (!device || !service) continue;

      const profile = resolveEffectiveProfile(device, profilesById);
      if (!profile || !['younger_child', 'preteen', 'teen'].includes(profile.profile_type)) continue;
      if (service.maturity_level <= (profile.max_maturity_level ?? 3)) continue;

      const key = `${q.device_id}::${q.matched_service_id}`;
      if (flagged.has(key)) continue;
      flagged.add(key);

      const profileType = String(profile.profile_type).replace('_', ' ');
      if (await enqueuePendingReviewItem(tenantId, {
        review_type: 'policy_suggestion',
        title: `${service.name} detected on a ${profileType} profile`,
        description: `${service.name} (maturity level ${service.maturity_level}) was accessed on ${device.name}, which uses a ${profileType} profile. Consider blocking it for this profile.`,
        data: {
          device_id: q.device_id,
          service_id: q.matched_service_id,
          service_maturity: service.maturity_level,
          profile_max_maturity: profile.max_maturity_level,
          suggested_policy: 'block',
        },
      })) generated++;
    }

    return generated;
  }

  // ── Unassigned devices ────────────────────────────────────────

  private async checkUnassignedDevices(tenantId: string): Promise<number> {
    const db = getAdminClient();

    const { data: unassigned } = await db
      .from('devices')
      .select('id, name, device_type, last_seen_at')
      .eq('tenant_id', tenantId)
      .is('person_id', null)
      .is('room_id', null)
      .not('last_seen_at', 'is', null); // Only flag devices we've actually seen

    if (!unassigned?.length) return 0;

    let generated = 0;
    for (const device of unassigned) {
      if (await enqueuePendingReviewItem(tenantId, {
        review_type: 'new_device',
        title: `${device.name} is not assigned to anyone`,
        description: `This device has been seen on your network but hasn't been assigned to a person or room. Unassigned devices use your family's default protection settings instead of person-specific rules.`,
        data: {
          device_id: device.id,
          device_type: device.device_type,
          last_seen_at: device.last_seen_at,
          suggested_action: 'assign_device',
        },
      })) generated++;
    }

    return generated;
  }
}

let _engine: RecommendationEngine | null = null;
export function getRecommendationEngine(): RecommendationEngine {
  if (!_engine) _engine = new RecommendationEngine();
  return _engine;
}
