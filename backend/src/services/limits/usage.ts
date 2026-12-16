import { getAdminClient } from '../../lib/supabase.js';
import { logger } from '../../lib/logger.js';
import { computeDailyUsage, localDateString, ENTERTAINMENT_CATEGORIES } from '../../lib/usage.js';

/**
 * Recalculate today's active minutes for one family from its DNS queries.
 * The table is replaced for the current day, so the numbers do not drift.
 */
export async function recalculateUsageForTenant(
  tenantId: string,
  now: Date = new Date()
): Promise<{ rows: number; day: string }> {
  const db = getAdminClient();

  const { data: tenant } = await db
    .from('tenants')
    .select('timezone')
    .eq('id', tenantId)
    .single();
  const tz = (tenant as any)?.timezone || 'UTC';
  const day = localDateString(now, tz);

  // Fetch the last 36 hours and keep only the family's current local day.
  const since = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();
  const { data: entries, error } = await db
    .from('dns_queries')
    .select('timestamp, device_id, matched_service_id, action')
    .eq('tenant_id', tenantId)
    .gte('timestamp', since)
    .limit(50_000);

  if (error) throw new Error(error.message);

  // The service_id = null row counts entertainment minutes only.
  const { data: services } = await db
    .from('services')
    .select('id, category')
    .or(`tenant_id.eq.${tenantId},tenant_id.is.null`);
  const categories = new Set<string>(ENTERTAINMENT_CATEGORIES);
  const entertainmentServiceIds = new Set(
    (services ?? [])
      .filter((s: any) => categories.has(s.category))
      .map((s: any) => s.id as string)
  );

  const rows = computeDailyUsage(entries ?? [], now, tz, entertainmentServiceIds);

  const { error: deleteError } = await db
    .from('device_usage_daily')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('day', day);
  if (deleteError) throw new Error(deleteError.message);

  if (rows.length > 0) {
    const { error: insertError } = await db.from('device_usage_daily').insert(
      rows.map(row => ({
        tenant_id: tenantId,
        device_id: row.device_id,
        service_id: row.service_id,
        day: row.day,
        minutes: row.minutes,
        updated_at: now.toISOString(),
      }))
    );
    if (insertError) throw new Error(insertError.message);
  }

  return { rows: rows.length, day };
}

/** Recalculate usage for every family. Errors for one family do not stop the rest. */
export async function recalculateAllUsage(
  now: Date = new Date()
): Promise<{ tenants: number; rows: number; failed: number }> {
  const db = getAdminClient();
  const { data: tenants } = await db.from('tenants').select('id');

  let rows = 0;
  let failed = 0;
  for (const tenant of tenants ?? []) {
    try {
      const result = await recalculateUsageForTenant(tenant.id, now);
      rows += result.rows;
    } catch (err) {
      failed++;
      logger.error({ err, tenantId: tenant.id, job: 'usage_recalculation' }, 'Usage recalculation failed');
    }
  }

  return { tenants: (tenants ?? []).length, rows, failed };
}
