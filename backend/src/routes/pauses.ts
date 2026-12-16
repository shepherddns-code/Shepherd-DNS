import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getUserClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { auditLog } from '../lib/audit.js';
import { logger } from '../lib/logger.js';
import { PAUSE_PRESETS, pauseUntil } from '../lib/pause.js';

const TARGET_TABLES: Record<string, string> = {
  device: 'devices',
  person: 'people',
};

const PauseSchema = z.object({
  target_type: z.enum(['device', 'person']),
  target_id: z.string().uuid(),
  preset: z.enum(PAUSE_PRESETS),
});

async function syncTenantRules(tenantId: string) {
  try {
    const { getRuleSyncService } = await import('../services/adguard/sync.js');
    await getRuleSyncService().syncForTenant(tenantId);
  } catch (err) {
    logger.warn({ err, tenantId }, 'Pause saved but rule sync failed');
  }
}

export async function pauseRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  // Active pauses only. Expired rows are removed by the scheduler.
  // A pause whose device or person was deleted is hidden and removed here.
  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db
      .from('internet_pauses')
      .select('*')
      .eq('tenant_id', req.auth.tenant_id)
      .gt('pause_until', new Date().toISOString())
      .order('pause_until');
    const rows: any[] = data ?? [];
    if (rows.length === 0) return { data: [], error: null };

    const [devices, people] = await Promise.all([
      db.from('devices').select('id').eq('tenant_id', req.auth.tenant_id),
      db.from('people').select('id').eq('tenant_id', req.auth.tenant_id),
    ]);
    const deviceIds = new Set((devices.data ?? []).map((d: any) => d.id));
    const peopleIds = new Set((people.data ?? []).map((p: any) => p.id));
    const exists = (p: any) =>
      p.target_type === 'device' ? deviceIds.has(p.target_id)
      : p.target_type === 'person' ? peopleIds.has(p.target_id)
      : false;

    const active = rows.filter(exists);
    const orphans = rows.filter(r => !exists(r)).map(r => r.id);
    if (orphans.length > 0) {
      await db.from('internet_pauses').delete().in('id', orphans).eq('tenant_id', req.auth.tenant_id);
    }
    return { data: active, error: null };
  });

  app.post('/', async (req, reply) => {
    const body = PauseSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    }
    const input = body.data;
    const db = getUserClient(req.accessToken);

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

    const { data: tenant } = await db
      .from('tenants')
      .select('timezone')
      .eq('id', req.auth.tenant_id)
      .single();
    const until = pauseUntil(input.preset, new Date(), (tenant as any)?.timezone || 'UTC');

    const { data, error } = await db
      .from('internet_pauses')
      .upsert({
        tenant_id: req.auth.tenant_id,
        target_type: input.target_type,
        target_id: input.target_id,
        pause_until: until.toISOString(),
        created_by: req.auth.user_id,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'tenant_id,target_type,target_id' })
      .select()
      .single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    await syncTenantRules(req.auth.tenant_id);
    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id,
      action: 'pause_internet', entity_type: 'internet_pause', entity_id: data.id,
      details: { target_type: input.target_type, target_id: input.target_id, preset: input.preset, pause_until: until.toISOString() },
    });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    const id = (req.params as any).id;
    await db.from('internet_pauses').delete().eq('id', id).eq('tenant_id', req.auth.tenant_id);
    await syncTenantRules(req.auth.tenant_id);
    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id,
      action: 'resume_internet', entity_type: 'internet_pause', entity_id: id,
    });
    return { data: { deleted: true }, error: null };
  });
}
