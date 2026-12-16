import { getAdminClient } from './supabase.js';

// Default family setup — created once by the setup wizard (POST /api/tenant/setup).
export const DEFAULT_PROFILES = [
  { name: 'Parent', profile_type: 'parent', max_maturity_level: 5, default_policy: 'allow' },
  { name: 'Teen', profile_type: 'teen', max_maturity_level: 3, default_policy: 'block' },
  { name: 'Younger Child', profile_type: 'younger_child', max_maturity_level: 2, default_policy: 'block' },
  { name: 'Family Room TV', profile_type: 'family_room_tv', max_maturity_level: 2, default_policy: 'block' },
  { name: 'Guest', profile_type: 'guest', max_maturity_level: 2, default_policy: 'block' },
  { name: 'Whole Home', profile_type: 'whole_home', max_maturity_level: 3, default_policy: 'block' },
];

export const DEFAULT_MODES = [
  { name: 'Bedtime Mode', mode_type: 'bedtime', priority: 1, enabled: false },
  { name: 'School Mode', mode_type: 'school', priority: 2, enabled: false },
  { name: 'Family Time Mode', mode_type: 'family_time', priority: 3, enabled: false },
  { name: 'Reward Mode', mode_type: 'reward', priority: 4, enabled: false },
];

/**
 * Create the default profiles, modes and base rules for a tenant.
 * Idempotent: if the tenant already has profiles, nothing is created and the
 * existing profiles are returned.
 */
export async function provisionTenantDefaults(
  tenantId: string
): Promise<{ created: boolean; profiles: any[] }> {
  const db = getAdminClient();

  // Already set up? Return the existing profiles and do nothing.
  const { data: existing, error: existingError } = await db
    .from('profiles')
    .select('*')
    .eq('tenant_id', tenantId);
  if (existingError) throw new Error(existingError.message);
  if (existing && existing.length > 0) {
    return { created: false, profiles: existing };
  }

  const { data: profiles, error: profileError } = await db
    .from('profiles')
    .insert(DEFAULT_PROFILES.map(p => ({ ...p, tenant_id: tenantId })))
    .select();
  if (profileError || !profiles) {
    throw new Error(profileError?.message ?? 'Failed to create default profiles');
  }

  const { error: modeError } = await db
    .from('modes')
    .insert(DEFAULT_MODES.map(m => ({ ...m, tenant_id: tenantId })));
  if (modeError) throw new Error(modeError.message);

  // Base rules: block adult content + malware on the Whole Home profile
  const wholeHome = profiles.find((p: any) => p.profile_type === 'whole_home');
  if (wholeHome) {
    const { data: highRiskServices, error: serviceError } = await db
      .from('services')
      .select('id')
      .is('tenant_id', null)
      .gte('maturity_level', 5);
    if (serviceError) throw new Error(serviceError.message);

    if (highRiskServices?.length) {
      const { error: ruleError } = await db.from('profile_service_rules').insert(
        highRiskServices.map((s: any) => ({
          tenant_id: tenantId,
          profile_id: wholeHome.id,
          service_id: s.id,
          policy: 'block',
        }))
      );
      if (ruleError) throw new Error(ruleError.message);
    }
  }

  return { created: true, profiles };
}
