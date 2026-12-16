import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getUserClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { auditLog } from '../lib/audit.js';
import { logger } from '../lib/logger.js';
import { localDateString } from '../lib/usage.js';

const TargetType = z.enum(['device', 'profile', 'person', 'whole_home']);

const TARGET_TABLES: Record<string, string> = {
  device: 'devices',
  profile: 'profiles',
  person: 'people',
};

const LimitSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  target_type: TargetType,
  target_id: z.string().uuid().nullable().optional(),
  service_id: z.string().uuid().nullable().optional(),
  daily_minutes: z.number().int().min(1).max(1440),
  days_of_week: z.array(z.number().int().min(0).max(6)).min(1).optional(),
  enabled: z.boolean().optional(),
});

async function syncTenantRules(tenantId: string) {
  try {
    const { getRuleSyncService } = await import('../services/adguard/sync.js');
    await getRuleSyncService().syncForTenant(tenantId);
  } catch (err) {
    logger.warn({ err, tenantId }, 'Time limit saved but rule sync failed');
  }
}

export async function timeLimitRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db
      .from('time_limits')
      .select('*')
      .eq('tenant_id', req.auth.tenant_id)
      .order('created_at', { ascending: false });
    return { data, error: null };
  });

  // Today's active-minute counters for the family's local day.
  app.get('/usage', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data: tenant } = await db
      .from('tenants')
      .select('timezone')
      .eq('id', req.auth.tenant_id)
      .single();
    const day = localDateString(new Date(), (tenant as any)?.timezone || 'UTC');
    const { data } = await db
      .from('device_usage_daily')
      .select('device_id, service_id, day, minutes, updated_at')
      .eq('tenant_id', req.auth.tenant_id)
      .eq('day', day);
    return { data: data ?? [], error: null };
  });

  app.post('/', async (req, reply) => {
    const body = LimitSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    }
    const input = body.data;
    const db = getUserClient(req.accessToken);

    if (input.target_type === 'whole_home') {
      if (input.target_id) {
        return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: 'Whole-home limits must not have a target_id' } });
      }
    } else {
      if (!input.target_id) {
        return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: 'target_id is required' } });
      }
      const table = TARGET_TABLES[input.target_type];
      const { data: target } = await db
        .from(table)
        .select('id')
        .eq('id', input.target_id)
        .eq('tenant_id', req.auth.tenant_id)
        .single();
      if (!target) {
        return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: `${input.target_type} not found` } });
      }
    }

    if (input.service_id) {
      const { data: service } = await db
        .from('services')
        .select('id')
        .eq('id', input.service_id)
        .or(`tenant_id.eq.${req.auth.tenant_id},tenant_id.is.null`)
        .single();
      if (!service) {
        return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Service not found' } });
      }
    }

    const { data, error } = await db
      .from('time_limits')
      .insert({
        tenant_id: req.auth.tenant_id,
        name: input.name || (input.service_id ? 'Daily service limit' : 'Daily entertainment limit'),
        target_type: input.target_type,
        target_id: input.target_type === 'whole_home' ? null : input.target_id,
        service_id: input.service_id ?? null,
        daily_minutes: input.daily_minutes,
        days_of_week: input.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
        enabled: input.enabled ?? true,
      })
      .select()
      .single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    await syncTenantRules(req.auth.tenant_id);
    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id,
      action: 'create_time_limit', entity_type: 'time_limit', entity_id: data.id,
    });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const body = LimitSchema.partial().safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    }
    const db = getUserClient(req.accessToken);
    const id = (req.params as any).id;

    const { data: existing } = await db
      .from('time_limits')
      .select('*')
      .eq('id', id)
      .eq('tenant_id', req.auth.tenant_id)
      .single();
    if (!existing) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Time limit not found' } });

    const input = body.data;
    const update: Record<string, any> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.target_type !== undefined) update.target_type = input.target_type;
    if (input.target_id !== undefined) update.target_id = input.target_id;
    if (input.service_id !== undefined) update.service_id = input.service_id;
    if (input.daily_minutes !== undefined) update.daily_minutes = input.daily_minutes;
    if (input.days_of_week !== undefined) update.days_of_week = input.days_of_week;
    if (input.enabled !== undefined) update.enabled = input.enabled;

    const nextTargetType = update.target_type ?? existing.target_type;
    const nextTargetId = update.target_id !== undefined ? update.target_id : existing.target_id;

    if (nextTargetType === 'whole_home') {
      update.target_id = null;
    } else {
      if (!nextTargetId) {
        return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: 'target_id is required' } });
      }
      if (update.target_type !== undefined || update.target_id !== undefined) {
        const table = TARGET_TABLES[nextTargetType];
        const { data: target } = await db
          .from(table)
          .select('id')
          .eq('id', nextTargetId)
          .eq('tenant_id', req.auth.tenant_id)
          .single();
        if (!target) {
          return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: `${nextTargetType} not found` } });
        }
      }
    }

    if (input.service_id) {
      const { data: service } = await db
        .from('services')
        .select('id')
        .eq('id', input.service_id)
        .or(`tenant_id.eq.${req.auth.tenant_id},tenant_id.is.null`)
        .single();
      if (!service) {
        return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Service not found' } });
      }
    }

    const { data, error } = await db
      .from('time_limits')
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('tenant_id', req.auth.tenant_id)
      .select()
      .single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    await syncTenantRules(req.auth.tenant_id);
    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id,
      action: 'update_time_limit', entity_type: 'time_limit', entity_id: id, details: update,
    });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    const id = (req.params as any).id;
    await db.from('time_limits').delete().eq('id', id).eq('tenant_id', req.auth.tenant_id);
    await syncTenantRules(req.auth.tenant_id);
    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id,
      action: 'delete_time_limit', entity_type: 'time_limit', entity_id: id,
    });
    return { data: { deleted: true }, error: null };
  });
}
