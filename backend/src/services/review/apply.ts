import { getAdminClient } from '../../lib/supabase.js';
import { Policy } from '../../types/index.js';

export interface ApplyResult {
  applied: boolean;
  action: string;
  service_id?: string;
  rules_created?: number;
}

const VALID_POLICIES: Policy[] = ['allow', 'block', 'schedule_only', 'ask_parent', 'log_only'];

function validPolicy(value: unknown): Policy | null {
  return VALID_POLICIES.includes(value as Policy) ? (value as Policy) : null;
}

/**
 * Apply the suggestion inside a parent review item.
 *
 * - new_service: create (or reuse) the service, add domains and risk tags,
 *   apply the AI profile policy recommendations, and link the domain cluster.
 * - policy_suggestion: set a device rule from the suggested policy or action.
 *
 * Other review types (new_device, anomaly) have no automatic rule to apply.
 * The caller marks the item approved and triggers rule sync when `applied` is true.
 */
export async function applyReviewItem(tenantId: string, item: any): Promise<ApplyResult> {
  const data = (item?.data ?? {}) as Record<string, any>;

  if (item?.review_type === 'new_service') {
    return applyNewService(tenantId, data);
  }
  if (item?.review_type === 'policy_suggestion') {
    return applyPolicySuggestion(tenantId, data);
  }
  return { applied: false, action: 'none' };
}

async function applyNewService(tenantId: string, data: Record<string, any>): Promise<ApplyResult> {
  const db = getAdminClient();
  const classification = (data.classification ?? {}) as Record<string, any>;

  const name = String(classification.service_name ?? classification.suggested_service_name ?? '').trim();
  if (!name) return { applied: false, action: 'none' };

  const category = String(classification.service_type ?? classification.suggested_category ?? 'other');
  const maturityLevel = Math.min(5, Math.max(0, Number(classification.maturity_level ?? classification.suggested_maturity_level ?? 3) || 0));
  const confidence = Math.min(1, Math.max(0, Number(classification.confidence ?? 0.5) || 0.5));
  const risks: string[] = Array.isArray(classification.risks)
    ? classification.risks.map(String)
    : Array.isArray(classification.suggested_risks)
      ? classification.suggested_risks.map(String)
      : [];

  // Reuse a service with the same name (this family's or a global one)
  const { data: services } = await db
    .from('services')
    .select('id, name, tenant_id')
    .or(`tenant_id.eq.${tenantId},tenant_id.is.null`);
  const existing = (services ?? []).find(
    (s: any) => String(s.name).toLowerCase() === name.toLowerCase()
  );

  let serviceId: string;
  let created = false;

  if (existing) {
    serviceId = existing.id;
  } else {
    const { data: newService, error } = await db
      .from('services')
      .insert({
        tenant_id: tenantId,
        name,
        category,
        maturity_level: maturityLevel,
        source: 'ai',
        confidence,
      })
      .select()
      .single();
    if (error || !newService) return { applied: false, action: 'error' };
    serviceId = newService.id;
    created = true;
  }

  // Add domains and risk tags only to this family's own service.
  const canEditService = created || existing?.tenant_id === tenantId;
  if (canEditService) {
    const patterns = new Set<string>();
    if (Array.isArray(classification.domain_patterns)) {
      for (const p of classification.domain_patterns) if (String(p).trim()) patterns.add(String(p).trim());
    }
    if (Array.isArray(data.domains)) {
      for (const d of data.domains) if (String(d).trim()) patterns.add(String(d).trim());
    }

    if (patterns.size > 0) {
      const { data: existingDomains } = await db
        .from('service_domains')
        .select('domain_pattern')
        .eq('service_id', serviceId);
      const have = new Set((existingDomains ?? []).map((d: any) => d.domain_pattern));
      const missing = Array.from(patterns).filter(p => !have.has(p));
      if (missing.length > 0) {
        await db.from('service_domains').insert(
          missing.map(pattern => ({
            service_id: serviceId,
            domain_pattern: pattern,
            match_type: pattern.includes('*') ? 'wildcard' : 'exact',
            source: 'ai',
            confidence,
          }))
        );
      }
    }

    const uniqueRisks = Array.from(new Set(risks.filter(Boolean)));
    if (uniqueRisks.length > 0) {
      const { data: existingTags } = await db
        .from('service_risk_tags')
        .select('risk_tag')
        .eq('service_id', serviceId);
      const have = new Set((existingTags ?? []).map((t: any) => t.risk_tag));
      const missing = uniqueRisks.filter(r => !have.has(r));
      if (missing.length > 0) {
        await db.from('service_risk_tags').insert(
          missing.map(risk_tag => ({ service_id: serviceId, risk_tag }))
        );
      }
    }
  }

  // Apply the AI profile policy recommendations to matching profiles
  let rulesCreated = 0;
  const recommendations = Array.isArray(classification.recommended_policy_by_profile)
    ? classification.recommended_policy_by_profile
    : [];
  if (recommendations.length > 0) {
    const { data: profiles } = await db
      .from('profiles')
      .select('id, name')
      .eq('tenant_id', tenantId);
    const byName = new Map<string, any>(
      (profiles ?? []).map((p: any) => [String(p.name).trim().toLowerCase(), p])
    );

    for (const rec of recommendations) {
      const profile = byName.get(String(rec?.profile_name ?? '').trim().toLowerCase());
      if (!profile) continue;

      let policy = validPolicy(rec?.suggested_policy);
      if (!policy) continue;

      let scheduleId: string | null = null;
      if (policy === 'schedule_only') {
        scheduleId = await pickSchedule(tenantId);
        if (!scheduleId) policy = 'block'; // schedule_only with no schedule does nothing
      }

      await db.from('profile_service_rules').upsert({
        tenant_id: tenantId,
        profile_id: profile.id,
        service_id: serviceId,
        policy,
        schedule_id: scheduleId,
      }, { onConflict: 'tenant_id,profile_id,service_id' });
      rulesCreated++;
    }
  }

  // Mark the suggestion and cluster as applied
  const now = new Date().toISOString();
  if (data.suggestion_id) {
    await db
      .from('ai_domain_suggestions')
      .update({ status: 'approved', updated_at: now })
      .eq('id', data.suggestion_id)
      .eq('tenant_id', tenantId);
  }
  if (data.cluster_id) {
    await db
      .from('domain_clusters')
      .update({ matched_service_id: serviceId, status: 'matched', updated_at: now })
      .eq('id', data.cluster_id)
      .eq('tenant_id', tenantId);
  }

  return {
    applied: true,
    action: created ? 'created_service' : 'updated_service',
    service_id: serviceId,
    rules_created: rulesCreated,
  };
}

async function applyPolicySuggestion(tenantId: string, data: Record<string, any>): Promise<ApplyResult> {
  const db = getAdminClient();
  const deviceId = typeof data.device_id === 'string' ? data.device_id : null;
  const serviceId = typeof data.service_id === 'string' ? data.service_id : null;
  if (!deviceId || !serviceId) return { applied: false, action: 'none' };

  // The device must belong to this family
  const { data: device } = await db
    .from('devices')
    .select('id')
    .eq('id', deviceId)
    .eq('tenant_id', tenantId)
    .single();
  if (!device) return { applied: false, action: 'none' };

  let policy = validPolicy(data.suggested_policy);
  if (!policy && data.suggested_action === 'add_to_bedtime_mode') {
    policy = 'schedule_only';
  }
  if (!policy) return { applied: false, action: 'none' };

  let scheduleId: string | null = null;
  if (policy === 'schedule_only') {
    scheduleId = await pickSchedule(tenantId);
    if (!scheduleId) policy = 'block'; // no schedule exists, so a plain block is the only working rule
  }

  const { error } = await db.from('device_service_rules').upsert({
    tenant_id: tenantId,
    device_id: deviceId,
    service_id: serviceId,
    policy,
    schedule_id: scheduleId,
  }, { onConflict: 'tenant_id,device_id,service_id' });
  if (error) return { applied: false, action: 'error' };

  return {
    applied: true,
    action: 'set_device_rule',
    service_id: serviceId,
    rules_created: 1,
  };
}

/**
 * Schedule to attach to a schedule_only suggestion: the Bedtime Mode schedule
 * when one exists, otherwise the first enabled family schedule.
 */
async function pickSchedule(tenantId: string): Promise<string | null> {
  const db = getAdminClient();

  const { data: bedtimeModes } = await db
    .from('modes')
    .select('schedule_id')
    .eq('tenant_id', tenantId)
    .eq('mode_type', 'bedtime');
  const bedtimeScheduleId = (bedtimeModes ?? []).find((m: any) => m.schedule_id)?.schedule_id;
  if (bedtimeScheduleId) return bedtimeScheduleId;

  const { data: schedules } = await db
    .from('schedules')
    .select('id, enabled')
    .eq('tenant_id', tenantId);
  const enabled = (schedules ?? []).find((s: any) => s.enabled !== false);
  return enabled?.id ?? null;
}
