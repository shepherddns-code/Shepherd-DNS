import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getUserClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { auditLog } from '../lib/audit.js';
import { provisionTenantDefaults } from '../lib/provision.js';

const UpdateTenantSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  timezone: z.string().optional(),
  protection_style: z.enum(['light', 'balanced', 'strict', 'custom']).optional(),
  // Per-family AI settings (Settings page toggles, migration 006)
  ai_classification_enabled: z.boolean().optional(),
  ai_auto_label_enabled: z.boolean().optional(),
  ai_auto_block_high_risk: z.boolean().optional(),
  ai_suggestions_enabled: z.boolean().optional(),
  // Per-family log retention (columns from migration 004)
  dns_log_retention_days: z.number().int().min(1).max(365).optional(),
  summary_retention_days: z.number().int().min(1).max(365).optional(),
});

export async function tenantRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  // GET /api/tenant — get current family account
  app.get('/', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data, error } = await db
      .from('tenants')
      .select('*')
      .eq('id', req.auth.tenant_id)
      .single();

    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    // Setup is complete when the default profiles exist (they are created by the wizard).
    const { data: profiles } = await db
      .from('profiles')
      .select('id')
      .eq('tenant_id', req.auth.tenant_id)
      .limit(1);

    return { data: { ...data, setup_complete: (profiles?.length ?? 0) > 0 }, error: null };
  });

  // PATCH /api/tenant — update family settings
  app.patch('/', async (req, reply) => {
    const body = UpdateTenantSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });

    const db = getUserClient(req.accessToken);
    const { data, error } = await db
      .from('tenants')
      .update({ ...body.data, updated_at: new Date().toISOString() })
      .eq('id', req.auth.tenant_id)
      .select()
      .single();

    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'update_tenant', entity_type: 'tenant', entity_id: req.auth.tenant_id, details: body.data });
    return { data, error: null };
  });

  // GET /api/tenant/export — download all family data as JSON
  app.get('/export', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const tenantId = req.auth.tenant_id;

    const list = async (table: string, orderBy?: string, limit?: number) => {
      let q = db.from(table).select('*').eq('tenant_id', tenantId);
      if (orderBy) q = q.order(orderBy, { ascending: false });
      if (limit) q = q.limit(limit);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      return data ?? [];
    };

    try {
      const { data: tenant, error: tenantError } = await db
        .from('tenants').select('*').eq('id', tenantId).single();
      if (tenantError) throw new Error(tenantError.message);

      return {
        data: {
          exported_at: new Date().toISOString(),
          format_version: 1,
          tenant,
          people: await list('people'),
          rooms: await list('rooms'),
          profiles: await list('profiles'),
          devices: await list('devices'),
          schedules: await list('schedules'),
          modes: await list('modes'),
          profile_service_rules: await list('profile_service_rules'),
          device_service_rules: await list('device_service_rules'),
          room_service_rules: await list('room_service_rules'),
          // DNS metadata only (same data shown in Activity). Newest 5000 rows.
          dns_queries: await list('dns_queries', 'timestamp', 5000),
        },
        error: null,
      };
    } catch (err: any) {
      return reply.status(500).send({
        data: null,
        error: { code: 'EXPORT_ERROR', message: err?.message ?? 'Export failed' },
      });
    }
  });

  // POST /api/tenant/setup — initial family setup wizard
  app.post('/setup', async (req, reply) => {
    const SetupSchema = z.object({
      family_name: z.string().min(1).max(100),
      timezone: z.string(),
      protection_style: z.enum(['light', 'balanced', 'strict', 'custom']),
    });

    const body = SetupSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });

    const db = getUserClient(req.accessToken);

    // Update tenant
    const { error: updateError } = await db.from('tenants').update({
      name: body.data.family_name,
      timezone: body.data.timezone,
      protection_style: body.data.protection_style,
    }).eq('id', req.auth.tenant_id);
    if (updateError) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: updateError.message } });

    // Create default profiles, modes and base rules. This is safe to call more
    // than once: if the tenant already has profiles, nothing new is created.
    let result: { created: boolean; profiles: any[] };
    try {
      result = await provisionTenantDefaults(req.auth.tenant_id);
    } catch (err: any) {
      return reply.status(500).send({ data: null, error: { code: 'SETUP_ERROR', message: err?.message ?? 'Setup failed' } });
    }

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'family_setup', entity_type: 'tenant', details: { created: result.created } });
    return { data: { profiles: result.profiles, created: result.created }, error: null };
  });
}
