import { getAdminClient } from '../lib/supabase.js';
import { logger } from '../lib/logger.js';

export async function auditLog(params: {
  tenant_id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await getAdminClient().from('audit_log').insert({
      tenant_id: params.tenant_id,
      user_id: params.user_id,
      action: params.action,
      entity_type: params.entity_type,
      entity_id: params.entity_id ?? null,
      details: params.details ?? null,
    });
  } catch (err) {
    // Audit log failures must not break the primary operation
    logger.error({ err, params }, 'Failed to write audit log');
  }
}
