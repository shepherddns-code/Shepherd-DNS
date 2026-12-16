import { getAdminClient } from '../../lib/supabase.js';
import { logger } from '../../lib/logger.js';

/**
 * Reward Mode with server-side expiry.
 *
 * Starting a reward temporarily sets device rules to `allow` for one service.
 * The mode row stores `expires_at` and the previous rules in `reward_config`.
 * When the timer ends (scheduler) or a parent ends it early, the previous
 * rules are restored and the mode is disabled.
 *
 * reward_config shape:
 * {
 *   service_id: string,
 *   device_ids: string[],
 *   previous_rules: { device_id: string, rule: { policy: string, schedule_id: string | null } | null }[]
 * }
 */

export interface StartRewardParams {
  serviceId: string;
  deviceIds?: string[];
  minutes: number;
}

export interface StartRewardResult {
  mode: any;
  expires_at: string;
  device_ids: string[];
}

export async function startRewardMode(
  tenantId: string,
  params: StartRewardParams
): Promise<StartRewardResult> {
  const db = getAdminClient();
  const { serviceId, deviceIds = [], minutes } = params;

  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error('Reward duration must be between 1 and 1440 minutes');
  }

  // Service must exist and be visible to this family. Never reward adult/security-level services.
  const { data: service } = await db
    .from('services')
    .select('id, tenant_id, maturity_level')
    .eq('id', serviceId)
    .single();
  if (!service || (service.tenant_id !== null && service.tenant_id !== tenantId)) {
    throw new Error('Service not found');
  }
  if (Number(service.maturity_level) >= 5) {
    throw new Error('This service cannot be unlocked with Reward Mode');
  }

  // Pick target devices (all family devices if none were named)
  const { data: familyDevices } = await db
    .from('devices')
    .select('id')
    .eq('tenant_id', tenantId);
  const allDeviceIds: string[] = (familyDevices ?? []).map((d: any) => d.id);
  let targetDeviceIds: string[];
  if (deviceIds.length > 0) {
    const unknown = deviceIds.filter(id => !allDeviceIds.includes(id));
    if (unknown.length > 0) throw new Error('Device not found in this family');
    targetDeviceIds = Array.from(new Set(deviceIds));
  } else {
    targetDeviceIds = allDeviceIds;
  }
  if (targetDeviceIds.length === 0) throw new Error('Add a device before using Reward Mode');

  // Find (or create) this family's Reward Mode
  const { data: existingMode } = await db
    .from('modes')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('mode_type', 'reward')
    .single();

  let rewardMode = existingMode;
  if (!rewardMode) {
    const { data: created, error } = await db
      .from('modes')
      .insert({ tenant_id: tenantId, name: 'Reward Mode', mode_type: 'reward', priority: 4, enabled: false })
      .select()
      .single();
    if (error || !created) throw new Error('Could not create Reward Mode');
    rewardMode = created;
  } else if (rewardMode.reward_config) {
    // A previous reward is still active: restore it first so its rules are not lost
    await endRewardMode(tenantId, rewardMode);
  }

  // Save the current device rules so they can be restored later
  const { data: currentRules } = await db
    .from('device_service_rules')
    .select('device_id, policy, schedule_id')
    .eq('tenant_id', tenantId)
    .eq('service_id', serviceId);
  const ruleByDevice = new Map<string, any>(
    (currentRules ?? []).map((r: any) => [r.device_id, r])
  );

  const previousRules = targetDeviceIds.map(deviceId => {
    const rule = ruleByDevice.get(deviceId);
    return {
      device_id: deviceId,
      rule: rule ? { policy: rule.policy, schedule_id: rule.schedule_id ?? null } : null,
    };
  });

  // Temporary allow rule for each target device
  const { error: upsertError } = await db
    .from('device_service_rules')
    .upsert(
      targetDeviceIds.map(deviceId => ({
        tenant_id: tenantId,
        device_id: deviceId,
        service_id: serviceId,
        policy: 'allow',
        schedule_id: null,
      })),
      { onConflict: 'tenant_id,device_id,service_id' }
    );
  if (upsertError) throw new Error(upsertError.message ?? 'Could not set reward rule');

  const expiresAt = new Date(Date.now() + minutes * 60 * 1000).toISOString();
  const rewardConfig = {
    service_id: serviceId,
    device_ids: targetDeviceIds,
    previous_rules: previousRules,
  };

  const { data: mode, error: modeError } = await db
    .from('modes')
    .update({
      enabled: true,
      expires_at: expiresAt,
      reward_config: rewardConfig,
      updated_at: new Date().toISOString(),
    })
    .eq('id', rewardMode.id)
    .eq('tenant_id', tenantId)
    .select()
    .single();
  if (modeError || !mode) throw new Error(modeError?.message ?? 'Could not activate Reward Mode');

  return { mode, expires_at: expiresAt, device_ids: targetDeviceIds };
}

/**
 * End a reward mode now: restore the rules saved in reward_config and clear it.
 * Safe to call more than once (for example when the browser timer and the
 * server scheduler both try to end the same reward).
 */
export async function endRewardMode(
  tenantId: string,
  mode: any
): Promise<{ restored: number }> {
  const db = getAdminClient();
  const config = mode?.reward_config;
  let restored = 0;

  if (config && typeof config === 'object' && config.service_id && Array.isArray(config.previous_rules)) {
    for (const entry of config.previous_rules) {
      if (entry?.rule) {
        await db
          .from('device_service_rules')
          .upsert({
            tenant_id: tenantId,
            device_id: entry.device_id,
            service_id: config.service_id,
            policy: entry.rule.policy,
            schedule_id: entry.rule.schedule_id ?? null,
          }, { onConflict: 'tenant_id,device_id,service_id' });
      } else if (entry?.device_id) {
        await db
          .from('device_service_rules')
          .delete()
          .eq('tenant_id', tenantId)
          .eq('device_id', entry.device_id)
          .eq('service_id', config.service_id);
      }
      restored++;
    }
  }

  await db
    .from('modes')
    .update({
      enabled: false,
      expires_at: null,
      reward_config: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', mode.id)
    .eq('tenant_id', tenantId);

  return { restored };
}

/**
 * End every enabled Reward Mode whose expires_at has passed.
 * Called by the scheduler every minute. Returns the tenants that changed so
 * the caller can sync rules once for all families.
 */
export async function expireDueRewards(
  now: Date = new Date()
): Promise<{ expired: number; tenants: string[] }> {
  const db = getAdminClient();

  const { data: modes } = await db
    .from('modes')
    .select('*')
    .eq('enabled', true)
    .not('expires_at', 'is', null);

  const due = (modes ?? []).filter((m: any) =>
    m.mode_type === 'reward' &&
    m.reward_config &&
    m.expires_at &&
    new Date(m.expires_at).getTime() <= now.getTime()
  );

  const tenants = new Set<string>();
  for (const mode of due) {
    try {
      await endRewardMode(mode.tenant_id, mode);
      tenants.add(mode.tenant_id);
      logger.info({ tenantId: mode.tenant_id, modeId: mode.id }, 'Reward Mode expired and rules restored');
    } catch (err) {
      logger.error({ err, tenantId: mode.tenant_id, modeId: mode.id }, 'Could not expire Reward Mode');
    }
  }

  return { expired: due.length, tenants: Array.from(tenants) };
}
