import { getAdGuardClient } from './client.js';
import { getAdminClient } from '../../lib/supabase.js';
import { logger } from '../../lib/logger.js';
import { isScheduleActive } from '../../lib/schedule.js';
import { localDateString, ENTERTAINMENT_CATEGORIES } from '../../lib/usage.js';
import { effectiveProfileId } from '../../lib/device-profile.js';
import { Policy } from '../../types/index.js';

/**
 * RuleSyncService
 *
 * Translates all parent-configured rules into AdGuard Home filter syntax
 * and pushes a complete rule set to AdGuard.
 *
 * Priority order (highest first):
 *   1. Security blocks (malware/phishing/adult — always on)
 *   2. Temporary internet pauses (block all internet for the target)
 *   3. Active mode blocks (bedtime, school, etc.)
 *   4. Daily time limit blocks (device reached its active-minute budget)
 *   5. Device-specific rules
 *   6. Person/profile rules
 *   7. Room rules
 *   8. Family default rules
 *
 * Parents never write DNS syntax — this service does the translation.
 */
export class RuleSyncService {
  /**
   * Rebuild the rule set for EVERY tenant and push it to AdGuard in ONE call.
   *
   * AdGuard's set_rules replaces the whole custom rule list, so a per-family
   * push would wipe the other families' rules. All families must be in the
   * same push.
   */
  async syncAllTenants(): Promise<{ tenants: number; rules_count: number; failed: number }> {
    const result = await this.rebuildAll();
    let failed = 0;
    for (const info of result.perTenant.values()) if (info.error) failed++;
    return { tenants: result.perTenant.size, rules_count: result.rules_count, failed };
  }

  /**
   * Sync requested from one tenant's side (manual "sync now", mode on/off).
   * Other families' rules are rebuilt and kept too, so nothing is overwritten.
   */
  async syncForTenant(tenantId: string): Promise<{ rules_count: number }> {
    const result = await this.rebuildAll();
    const mine = result.perTenant.get(tenantId);
    if (mine?.error) throw new Error(mine.error);
    return { rules_count: mine?.rules_count ?? 0 };
  }

  private async rebuildAll(): Promise<{
    rules_count: number;
    perTenant: Map<string, { rules_count: number; error?: string }>;
  }> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();
    const now = new Date();

    const { data: tenants, error } = await db.from('tenants').select('id, timezone');
    if (error) throw new Error(error.message);
    const tenantRows: any[] = tenants ?? [];

    const perTenant = new Map<string, { rules_count: number; error?: string }>();
    const allRules: string[] = [];

    // Build every family's rules. If one family fails, keep the others.
    for (const tenant of tenantRows) {
      try {
        const rules = await this.buildTenantRules(tenant.id, now, tenant.timezone);
        allRules.push(...rules);
        perTenant.set(tenant.id, { rules_count: rules.length });
      } catch (err: any) {
        logger.error({ err, tenantId: tenant.id }, 'Rule build failed for tenant');
        perTenant.set(tenant.id, { rules_count: 0, error: err?.message ?? 'Rule build failed' });
      }
    }

    const deduplicated = dedupeRules(allRules);

    // Single push for all families
    await adguard.setFilteringRules(deduplicated);

    // Log the sync for each tenant
    for (const [tenantId, info] of perTenant) {
      await db.from('rule_sync_log').insert({
        tenant_id: tenantId,
        sync_type: 'full',
        status: info.error ? 'failed' : 'success',
        details: {
          rules_count: info.rules_count,
          total_rules: deduplicated.length,
          ...(info.error ? { error: info.error } : {}),
        },
      });
    }

    logger.info(
      { tenants: perTenant.size, rules_count: deduplicated.length },
      'Rule sync complete for all tenants'
    );
    return { rules_count: deduplicated.length, perTenant };
  }

  private async buildTenantRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    logger.debug({ tenantId }, 'Building rules for tenant');
    const allRules: string[] = [];

    // Family timezone for mode schedules and schedule_only rules. If the tenant
    // has no timezone, isScheduleActive uses the schedule's own timezone, then UTC.

    // ── 1. Always-on security rules ──────────────────────────
    allRules.push(...await this.buildSecurityRules(tenantId));

    // ── 2. Temporary internet pauses ─────────────────────────
    const pause = await this.buildPauseRules(tenantId, now);
    allRules.push(...pause.rules);

    // ── 3. Active mode rules ─────────────────────────────────
    allRules.push(...await this.buildActiveModeRules(tenantId, now, tz));

    // ── 4. Daily time limit rules ────────────────────────────
    allRules.push(...await this.buildTimeLimitRules(tenantId, now, tz));

    // ── 5. Device-specific rules ─────────────────────────────
    allRules.push(...await this.buildDeviceRules(tenantId, now, tz));

    // ── 6. Profile rules (person → profile) ──────────────────
    allRules.push(...await this.buildProfileRules(tenantId, now, tz));

    // ── 7. Room rules ─────────────────────────────────────────
    allRules.push(...await this.buildRoomRules(tenantId, now, tz));

    // ── 8. Family default rules ───────────────────────────────
    allRules.push(...await this.buildFamilyDefaultRules(tenantId, now, tz));

    // A DNS allow rule beats a block rule in AdGuard, so remove allow rules
    // for paused clients. A paused device stays fully offline.
    const finalRules = pause.clientIds.length > 0
      ? allRules.filter(rule => !isAllowRuleForClients(rule, pause.clientIds))
      : allRules;

    // Deduplicate while preserving priority order (first wins)
    return dedupeRules(finalRules);
  }

  // ── Rule Builders ──────────────────────────────────────────

  private async buildSecurityRules(tenantId: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    // Get all services with maturity_level 5 (adult/malware/phishing/gambling)
    const { data: services } = await db
      .from('services')
      .select('id, name, maturity_level')
      .or(`tenant_id.eq.${tenantId},tenant_id.is.null`)
      .gte('maturity_level', 5);

    if (!services?.length) return [];

    const serviceIds = services.map(s => s.id);
    const { data: domains } = await db
      .from('service_domains')
      .select('domain_pattern')
      .in('service_id', serviceIds);

    return (domains ?? []).map(d =>
      adguard.buildRule({ domain_pattern: d.domain_pattern, action: 'block' })
    );
  }

  /**
   * Temporary internet pauses.
   * A pause blocks all DNS for every device of the target while pause_until is
   * in the future. A device target covers that device; a person target covers
   * all devices assigned to that family member.
   */
  private async buildPauseRules(tenantId: string, now: Date): Promise<{ rules: string[]; clientIds: string[] }> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    const { data: pauseRows } = await db
      .from('internet_pauses')
      .select('target_type, target_id, pause_until')
      .eq('tenant_id', tenantId);
    const pauses = (pauseRows ?? []).filter((p: any) =>
      p.pause_until && new Date(p.pause_until).getTime() > now.getTime()
    );
    if (pauses.length === 0) return { rules: [], clientIds: [] };

    const { data: devices } = await db
      .from('devices')
      .select('id, client_id, person_id')
      .eq('tenant_id', tenantId)
      .not('client_id', 'is', null);

    const clientIds: string[] = [];
    for (const pause of pauses) {
      const targets = (devices ?? []).filter((d: any) => {
        if (!d.client_id) return false;
        if (pause.target_type === 'device') return d.id === pause.target_id;
        if (pause.target_type === 'person') return d.person_id === pause.target_id;
        return false;
      });
      for (const device of targets) {
        if (!clientIds.includes(device.client_id)) clientIds.push(device.client_id);
      }
    }

    const rules = clientIds.map(clientId => adguard.buildRule({
      domain_pattern: '*',
      action: 'block',
      client_id: clientId,
    }));
    return { rules, clientIds };
  }

  private async buildActiveModeRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    // Get enabled modes with their schedules
    const { data: modes } = await db
      .from('modes')
      .select('*, schedules(*)')
      .eq('tenant_id', tenantId)
      .eq('enabled', true);

    if (!modes?.length) return [];

    const rules: string[] = [];

    // Devices that AdGuard can identify (have a client_id) and that are not
    // parent devices. A device without its own profile uses the profile of
    // its family member or room.
    const { data: profiles } = await db
      .from('profiles')
      .select('id, profile_type')
      .eq('tenant_id', tenantId);
    const profileTypes = new Map<string, string>(
      (profiles ?? []).map((p: any) => [p.id, p.profile_type])
    );

    const { data: devices } = await db
      .from('devices')
      .select('client_id, profile_id, people(profile_id), rooms(profile_id)')
      .eq('tenant_id', tenantId)
      .not('client_id', 'is', null);

    const childDevices = (devices ?? []).filter((d: any) => {
      if (!d.client_id) return false;
      const profileId = effectiveProfileId(d);
      const profileType = profileId ? profileTypes.get(profileId) : undefined;
      return !!profileType && profileType !== 'parent';
    });
    if (childDevices.length === 0) return rules;

    for (const mode of modes) {
      const schedule = (mode as any).schedules;
      // A mode with no schedule is active while it is enabled.
      // A mode with a schedule follows that schedule in the family's timezone.
      if (schedule) {
        if (schedule.enabled === false) continue;
        if (!isScheduleActive(schedule, now, tz)) continue;
      }

      // Block entertainment services during active modes for child devices
      const blockedCategories = getModeBlockedCategories(mode.mode_type);
      if (blockedCategories.length === 0) continue;

      const { data: services } = await db
        .from('services')
        .select('id')
        .or(`tenant_id.eq.${tenantId},tenant_id.is.null`)
        .in('category', blockedCategories);

      if (!services?.length) continue;
      const serviceIds = services.map((s: any) => s.id);

      const { data: domains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .in('service_id', serviceIds);

      for (const device of childDevices) {
        for (const domain of domains ?? []) {
          rules.push(adguard.buildRule({
            domain_pattern: domain.domain_pattern,
            action: 'block',
            client_id: device.client_id,
          }));
        }
      }
    }

    return rules;
  }

  /**
   * Daily time limits.
   * A limit blocks its service (or all entertainment services when service_id
   * is null) once today's active minutes reach daily_minutes.
   *
   * Device limits use that device's budget. Profile, person and whole-home
   * limits use ONE shared budget across all target devices: the minutes from
   * every device are added together, so 3 hours means 3 hours in total.
   */
  private async buildTimeLimitRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    const { data: limits } = await db
      .from('time_limits')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('enabled', true);
    if (!limits?.length) return [];

    const day = localDateString(now, tz || 'UTC');
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();

    const { data: usage } = await db
      .from('device_usage_daily')
      .select('device_id, service_id, minutes')
      .eq('tenant_id', tenantId)
      .eq('day', day);
    if (!usage?.length) return [];

    const { data: devices } = await db
      .from('devices')
      .select('id, client_id, profile_id, person_id, people(profile_id), rooms(profile_id)')
      .eq('tenant_id', tenantId);
    const familyDevices: any[] = devices ?? [];

    const rules: string[] = [];
    const domainsByService = new Map<string, string[]>();
    const domainsForService = async (serviceId: string): Promise<string[]> => {
      if (!domainsByService.has(serviceId)) {
        const { data: domains } = await db
          .from('service_domains')
          .select('domain_pattern')
          .eq('service_id', serviceId);
        domainsByService.set(serviceId, (domains ?? []).map((d: any) => d.domain_pattern));
      }
      return domainsByService.get(serviceId)!;
    };

    let allEntertainmentDomains: string[] | null = null;
    const getEntertainmentDomains = async (): Promise<string[]> => {
      if (allEntertainmentDomains) return allEntertainmentDomains;
      const categories = [...ENTERTAINMENT_CATEGORIES];
      const { data: services } = await db
        .from('services')
        .select('id')
        .or(`tenant_id.eq.${tenantId},tenant_id.is.null`)
        .in('category', categories);
      const serviceIds = (services ?? []).map((s: any) => s.id);
      if (serviceIds.length === 0) {
        allEntertainmentDomains = [];
        return [];
      }
      const { data: domains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .in('service_id', serviceIds);
      allEntertainmentDomains = (domains ?? []).map((d: any) => d.domain_pattern);
      return allEntertainmentDomains;
    };

    for (const limit of limits) {
      if (!Array.isArray(limit.days_of_week) || !limit.days_of_week.includes(weekday)) continue;

      let targets: any[] = [];
      if (limit.target_type === 'device') {
        targets = familyDevices.filter(d => d.id === limit.target_id);
      } else if (limit.target_type === 'profile') {
        targets = familyDevices.filter(d => effectiveProfileId(d) === limit.target_id);
      } else if (limit.target_type === 'person') {
        targets = familyDevices.filter(d => d.person_id === limit.target_id);
      } else if (limit.target_type === 'whole_home') {
        targets = familyDevices;
      }
      if (targets.length === 0) continue;

      const usedByDevice = (deviceId: string) =>
        (usage ?? []).find((u: any) =>
          u.device_id === deviceId &&
          (limit.service_id ? u.service_id === limit.service_id : u.service_id === null)
        )?.minutes ?? 0;

      let blockedDevices: any[];
      if (limit.target_type === 'device') {
        const device = targets[0];
        if (usedByDevice(device.id) < limit.daily_minutes) continue;
        blockedDevices = [device];
      } else {
        // Profile, person and whole-home limits share one total budget.
        const totalUsed = targets.reduce((sum, device) => sum + usedByDevice(device.id), 0);
        if (totalUsed < limit.daily_minutes) continue;
        blockedDevices = targets;
      }

      const domains = limit.service_id
        ? await domainsForService(limit.service_id)
        : await getEntertainmentDomains();
      if (domains.length === 0) continue;

      for (const device of blockedDevices) {
        for (const domain of domains) {
          if (device.client_id) {
            rules.push(adguard.buildRule({
              domain_pattern: domain,
              action: 'block',
              client_id: device.client_id,
            }));
          } else if (limit.target_type === 'whole_home') {
            // Whole-home fallback when no device has a client_id yet.
            rules.push(adguard.buildRule({ domain_pattern: domain, action: 'block' }));
          }
        }
      }
    }

    return rules;
  }

  private async buildDeviceRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    const { data: deviceRules } = await db
      .from('device_service_rules')
      .select('policy, schedules(*), devices(client_id), service_domains(domain_pattern)')
      .eq('tenant_id', tenantId);

    return buildRulesFromRows(deviceRules ?? [], adguard, (row: any) => row.devices?.client_id, now, tz);
  }

  private async buildProfileRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    const { data: profileRules } = await db
      .from('profile_service_rules')
      .select('policy, profile_id, service_id, schedules(*)')
      .eq('tenant_id', tenantId);

    if (!profileRules?.length) return [];

    // For each profile rule, find devices that use that profile. A device's own
    // profile override wins; otherwise it uses its family member's or room's profile.
    const { data: devices } = await db
      .from('devices')
      .select('id, client_id, profile_id, people(profile_id), rooms(profile_id)')
      .eq('tenant_id', tenantId)
      .not('client_id', 'is', null);

    const rules: string[] = [];

    for (const rule of profileRules) {
      const action = ruleAction(rule.policy, (rule as any).schedules, now, tz);
      if (!action) continue;

      // Get domains for this service
      const { data: domains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .eq('service_id', rule.service_id);

      // Apply to all devices with this effective profile
      const profileDevices = (devices ?? []).filter(d => effectiveProfileId(d) === rule.profile_id);
      for (const device of profileDevices) {
        for (const domain of domains ?? []) {
          rules.push(adguard.buildRule({
            domain_pattern: domain.domain_pattern,
            action,
            client_id: device.client_id!,
          }));
        }
      }
    }

    return rules;
  }

  private async buildRoomRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    const { data: roomRules } = await db
      .from('room_service_rules')
      .select('policy, room_id, service_id, schedules(*)')
      .eq('tenant_id', tenantId);

    if (!roomRules?.length) return [];

    const { data: roomDevices } = await db
      .from('devices')
      .select('room_id, client_id')
      .eq('tenant_id', tenantId)
      .not('client_id', 'is', null)
      .not('room_id', 'is', null);

    const rules: string[] = [];

    for (const rule of roomRules) {
      const action = ruleAction(rule.policy, (rule as any).schedules, now, tz);
      if (!action) continue;

      const { data: domains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .eq('service_id', rule.service_id);

      const devicesInRoom = (roomDevices ?? []).filter(d => d.room_id === rule.room_id);
      for (const device of devicesInRoom) {
        for (const domain of domains ?? []) {
          rules.push(adguard.buildRule({
            domain_pattern: domain.domain_pattern,
            action,
            client_id: device.client_id!,
          }));
        }
      }
    }

    return rules;
  }

  private async buildFamilyDefaultRules(tenantId: string, now: Date, tz?: string): Promise<string[]> {
    const db = getAdminClient();
    const adguard = getAdGuardClient();

    // Get the whole_home profile for this tenant
    const { data: wholeHomeProfile } = await db
      .from('profiles')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('profile_type', 'whole_home')
      .single();

    if (!wholeHomeProfile) return [];

    const { data: rules } = await db
      .from('profile_service_rules')
      .select('policy, service_id, schedules(*)')
      .eq('tenant_id', tenantId)
      .eq('profile_id', wholeHomeProfile.id);

    if (!rules?.length) return [];

    // Devices of this family that AdGuard can identify by client_id.
    // If the family has any, every family-wide rule is scoped to those clients
    // so it cannot affect another family on the same AdGuard instance.
    // If none are set yet (for example devices created before client_id was set),
    // the rule stays unscoped so the family is not left unprotected.
    const { data: devices } = await db
      .from('devices')
      .select('client_id')
      .eq('tenant_id', tenantId)
      .not('client_id', 'is', null);

    const clientIds: string[] = Array.from(new Set(
      (devices ?? [])
        .map((d: any) => d.client_id)
        .filter((id: any) => typeof id === 'string' && id.length > 0)
    ));

    const familyRules: string[] = [];

    for (const rule of rules) {
      const action = ruleAction(rule.policy, (rule as any).schedules, now, tz);
      if (!action) continue;

      const { data: domains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .eq('service_id', rule.service_id);

      for (const domain of domains ?? []) {
        if (clientIds.length === 0) {
          // No device client_id yet — keep the rule family-wide (unscoped)
          familyRules.push(adguard.buildRule({
            domain_pattern: domain.domain_pattern,
            action,
          }));
        } else {
          // Scope the rule to this family's devices only
          for (const clientId of clientIds) {
            familyRules.push(adguard.buildRule({
              domain_pattern: domain.domain_pattern,
              action,
              client_id: clientId,
            }));
          }
        }
      }
    }

    return familyRules;
  }
}

// ── Utility Functions ──────────────────────────────────────────

function dedupeRules(rules: string[]): string[] {
  const seen = new Set<string>();
  return rules.filter(r => {
    if (seen.has(r)) return false;
    seen.add(r);
    return true;
  });
}

function isAllowRuleForClients(rule: string, clientIds: string[]): boolean {
  if (!rule.startsWith('@@')) return false;
  return clientIds.some(id => rule.endsWith(`$client=${id}`));
}

function buildRulesFromRows(
  rows: any[],
  adguard: ReturnType<typeof getAdGuardClient>,
  getClientId: (row: any) => string | undefined,
  now: Date,
  tz?: string
): string[] {
  const rules: string[] = [];
  for (const row of rows) {
    const action = ruleAction(row.policy, row.schedules, now, tz);
    if (!action) continue;
    const clientId = getClientId(row);
    const domains = row.service_domains;
    if (!domains) continue;
    const domainList = Array.isArray(domains) ? domains : [domains];
    for (const domain of domainList) {
      rules.push(adguard.buildRule({
        domain_pattern: domain.domain_pattern,
        action,
        client_id: clientId,
      }));
    }
  }
  return rules;
}

/**
 * DNS action for a rule at this moment.
 * - allow → allow
 * - block → block
 * - schedule_only → block only while its attached schedule is active (in the
 *   family timezone). No schedule, or a disabled schedule, means no block.
 * - ask_parent / log_only → no DNS rule
 */
function ruleAction(
  policy: Policy,
  schedule: any,
  now: Date,
  tz?: string
): 'allow' | 'block' | null {
  if (policy === 'allow') return 'allow';
  if (policy === 'block') return 'block';
  if (policy === 'schedule_only') {
    if (!schedule || schedule.enabled === false) return null;
    return isScheduleActive(schedule, now, tz) ? 'block' : null;
  }
  return null;
}

function getModeBlockedCategories(modeType: string): string[] {
  switch (modeType) {
    case 'bedtime':
      return ['gaming', 'streaming', 'social_media', 'video', 'entertainment'];
    case 'school':
      return ['gaming', 'social_media', 'video', 'entertainment'];
    case 'family_time':
      return ['gaming', 'social_media', 'entertainment'];
    default:
      return [];
  }
}

// Singleton
let _service: RuleSyncService | null = null;
export function getRuleSyncService(): RuleSyncService {
  if (!_service) _service = new RuleSyncService();
  return _service;
}
