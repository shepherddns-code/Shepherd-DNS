import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getUserClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { auditLog } from '../lib/audit.js';
import { deviceDohUrl, deviceDotHostname } from '../lib/dns-urls.js';
import { logger } from '../lib/logger.js';

// Re-export tenantRoutes from its own file
export { tenantRoutes } from './tenant.js';
import { randomBytes } from 'crypto';

function generateDnsIdentity(): string {
  // AdGuard Home checks the ClientID as a hostname label, so use a hyphen (not '_').
  return 'device-' + randomBytes(5).toString('hex');
}

// ── PEOPLE ────────────────────────────────────────────────────

export async function peopleRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  const PersonSchema = z.object({
    name: z.string().min(1).max(100),
    role: z.enum(['parent', 'child', 'guest']),
    age_range: z.enum(['little_kid', 'younger_child', 'preteen', 'teen']).nullable().optional(),
    profile_id: z.string().uuid().nullable().optional(),
  });

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('people').select('*, profiles(name, profile_type)').eq('tenant_id', req.auth.tenant_id).order('created_at');
    return { data, error: null };
  });

  app.post('/', async (req, reply) => {
    const body = PersonSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('people').insert({ ...body.data, tenant_id: req.auth.tenant_id }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'create_person', entity_type: 'person', entity_id: data.id });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const body = PersonSchema.partial().safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('people').update({ ...body.data, updated_at: new Date().toISOString() }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'update_person', entity_type: 'person', entity_id: (req.params as any).id });
    return { data, error: null };
  });

  app.delete('/:id', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const personId = (req.params as any).id;
    const { error } = await db.from('people').delete().eq('id', personId).eq('tenant_id', req.auth.tenant_id);
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    // Drop an active pause for this person and push the new rules.
    const { data: removedPauses } = await db
      .from('internet_pauses')
      .delete()
      .eq('tenant_id', req.auth.tenant_id)
      .eq('target_type', 'person')
      .eq('target_id', personId)
      .select('id');
    if (removedPauses?.length) {
      try {
        const { getRuleSyncService } = await import('../services/adguard/sync.js');
        await getRuleSyncService().syncForTenant(req.auth.tenant_id);
      } catch (err) {
        logger.warn({ err }, 'Person deleted but rule sync failed');
      }
    }

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'delete_person', entity_type: 'person', entity_id: personId });
    return { data: { deleted: true }, error: null };
  });
}

// ── ROOMS ─────────────────────────────────────────────────────

export async function roomRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  const RoomSchema = z.object({
    name: z.string().min(1).max(100),
    profile_id: z.string().uuid().nullable().optional(),
  });

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('rooms').select('*, profiles(name, profile_type), devices(id, name, device_type)').eq('tenant_id', req.auth.tenant_id).order('created_at');
    return { data, error: null };
  });

  app.post('/', async (req, reply) => {
    const body = RoomSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('rooms').insert({ ...body.data, tenant_id: req.auth.tenant_id }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const body = RoomSchema.partial().safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('rooms').update(body.data).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    await db.from('rooms').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id);
    return { data: { deleted: true }, error: null };
  });
}

// ── PROFILES ──────────────────────────────────────────────────

export async function profileRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('profiles').select('*').eq('tenant_id', req.auth.tenant_id).order('created_at');
    return { data, error: null };
  });

  app.post('/', async (req, reply) => {
    const ProfileSchema = z.object({
      name: z.string().min(1).max(100),
      profile_type: z.enum(['parent', 'teen', 'younger_child', 'family_room_tv', 'guest', 'whole_home', 'custom']),
      max_maturity_level: z.number().min(0).max(5),
      default_policy: z.enum(['allow', 'block', 'schedule_only', 'ask_parent', 'log_only']),
    });
    const body = ProfileSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('profiles').insert({ ...body.data, tenant_id: req.auth.tenant_id }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('profiles').update({ ...(req.body as object), updated_at: new Date().toISOString() }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    await db.from('profiles').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id);
    return { data: { deleted: true }, error: null };
  });
}

// ── DEVICES ───────────────────────────────────────────────────

export async function deviceRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  const DeviceSchema = z.object({
    name: z.string().min(1).max(100),
    device_type: z.enum(['iphone', 'ipad', 'android_phone', 'android_tablet', 'windows_pc', 'mac', 'chromebook', 'smart_tv', 'roku', 'xbox', 'playstation', 'nintendo_switch', 'router', 'other']),
    person_id: z.string().uuid().nullable().optional(),
    room_id: z.string().uuid().nullable().optional(),
    profile_id: z.string().uuid().nullable().optional(),
    client_id: z.string().nullable().optional(),
  });

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('devices').select('*, people(name, role, profile_id), rooms(name, profile_id), profiles(name, profile_type)').eq('tenant_id', req.auth.tenant_id).order('created_at');
    return { data, error: null };
  });

  app.post('/', async (req, reply) => {
    const body = DeviceSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const dns_identity = generateDnsIdentity();
    // Every device gets a client_id right away (defaults to its unique dns_identity).
    const client_id = body.data.client_id || dns_identity;
    const { data, error } = await db.from('devices').insert({ ...body.data, client_id, tenant_id: req.auth.tenant_id, dns_identity, status: 'needs_setup' }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    // Register the device as a client in AdGuard so per-device and mode rules can match it
    const { registerDeviceInAdGuard } = await import('../services/adguard/devices.js');
    await registerDeviceInAdGuard(data);

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'create_device', entity_type: 'device', entity_id: data.id });
    return { data, error: null };
  });

  app.get('/:id', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('devices').select('*, people(name, role, profile_id), rooms(name, profile_id), profiles(name, profile_type)').eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).single();
    if (error) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Device not found' } });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const body = DeviceSchema.partial().safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data: existing, error: findError } = await db.from('devices').select('*').eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).single();
    if (findError || !existing) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Device not found' } });

    // Keep client_id set if it was missing; use the new value when the parent changed it.
    const client_id = body.data.client_id ?? existing.client_id ?? existing.dns_identity;
    const { data, error } = await db.from('devices').update({ ...body.data, client_id, updated_at: new Date().toISOString() }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    const { registerDeviceInAdGuard } = await import('../services/adguard/devices.js');
    await registerDeviceInAdGuard(data);

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'update_device', entity_type: 'device', entity_id: (req.params as any).id, details: body.data });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    const deviceId = (req.params as any).id;
    const { data: device } = await db.from('devices').select('*').eq('id', deviceId).eq('tenant_id', req.auth.tenant_id).single();
    await db.from('devices').delete().eq('id', deviceId).eq('tenant_id', req.auth.tenant_id);
    await db
      .from('internet_pauses')
      .delete()
      .eq('tenant_id', req.auth.tenant_id)
      .eq('target_type', 'device')
      .eq('target_id', deviceId);

    if (device) {
      const { removeDeviceFromAdGuard } = await import('../services/adguard/devices.js');
      await removeDeviceFromAdGuard(device);
    }

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'delete_device', entity_type: 'device', entity_id: deviceId });
    return { data: { deleted: true }, error: null };
  });

  // POST /api/devices/:id/assign — assign device to person/room
  app.post('/:id/assign', async (req, reply) => {
    const body = z.object({
      person_id: z.string().uuid().nullable().optional(),
      room_id: z.string().uuid().nullable().optional(),
      profile_id: z.string().uuid().nullable().optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data: existing, error: findError } = await db.from('devices').select('*').eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).single();
    if (findError || !existing) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Device not found' } });

    // Make sure the assigned device has a client_id and is registered in AdGuard
    const client_id = existing.client_id || existing.dns_identity;
    const { data, error } = await db.from('devices').update({ ...body.data, client_id, updated_at: new Date().toISOString() }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    const { registerDeviceInAdGuard } = await import('../services/adguard/devices.js');
    await registerDeviceInAdGuard(data);

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'assign_device', entity_type: 'device', entity_id: (req.params as any).id, details: body.data });
    return { data, error: null };
  });

  // GET /api/devices/:id/dns-setup — get DNS setup instructions for this device
  app.get('/:id/dns-setup', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data: device, error } = await db.from('devices').select('*').eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).single();
    if (error) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Device not found' } });

    // The device's dns_identity is its AdGuard ClientID (unless the parent set a custom client_id, in which case the device is matched by that IP/MAC instead).
    const deviceToken = device.dns_identity;

    return {
      data: {
        device_name: device.name,
        dns_identity: device.dns_identity,
        doh_url: deviceDohUrl(deviceToken),
        dot_hostname: deviceDotHostname(deviceToken),
        primary_dns: process.env.PRIMARY_DNS ?? '1.2.3.4',
        secondary_dns: process.env.SECONDARY_DNS ?? '1.2.3.5',
        instructions: getDeviceSetupInstructions(device.device_type),
      },
      error: null,
    };
  });
}

// ── SERVICES ──────────────────────────────────────────────────

export async function serviceRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    // Return both global services and tenant-specific ones
    const { data } = await db
      .from('services')
      .select('*, service_domains(domain_pattern, match_type), service_risk_tags(risk_tag)')
      .or(`tenant_id.eq.${req.auth.tenant_id},tenant_id.is.null`)
      .order('name');
    return { data, error: null };
  });

  app.get('/:id', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('services').select('*, service_domains(*), service_risk_tags(*)').eq('id', (req.params as any).id).single();
    if (error) return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Service not found' } });
    return { data, error: null };
  });
}

// ── RULES ─────────────────────────────────────────────────────

export async function ruleRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  const PolicyEnum = z.enum(['allow', 'block', 'schedule_only', 'ask_parent', 'log_only']);

  // GET /api/rules — get all rules for this tenant
  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const [profiles, devices, rooms] = await Promise.all([
      db.from('profile_service_rules').select('*, profiles(name), services(name, category, maturity_level)').eq('tenant_id', req.auth.tenant_id),
      db.from('device_service_rules').select('*, devices(name, device_type), services(name, category)').eq('tenant_id', req.auth.tenant_id),
      db.from('room_service_rules').select('*, rooms(name), services(name, category)').eq('tenant_id', req.auth.tenant_id),
    ]);
    return { data: { profile_rules: profiles.data, device_rules: devices.data, room_rules: rooms.data }, error: null };
  });

  // POST /api/rules/profile
  app.post('/profile', async (req, reply) => {
    const body = z.object({ profile_id: z.string().uuid(), service_id: z.string().uuid(), policy: PolicyEnum, schedule_id: z.string().uuid().nullable().optional() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('profile_service_rules').upsert({ ...body.data, tenant_id: req.auth.tenant_id }, { onConflict: 'tenant_id,profile_id,service_id' }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'set_profile_rule', entity_type: 'profile_service_rule', details: body.data });
    return { data, error: null };
  });

  // POST /api/rules/device
  app.post('/device', async (req, reply) => {
    const body = z.object({ device_id: z.string().uuid(), service_id: z.string().uuid(), policy: PolicyEnum, schedule_id: z.string().uuid().nullable().optional() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('device_service_rules').upsert({ ...body.data, tenant_id: req.auth.tenant_id }, { onConflict: 'tenant_id,device_id,service_id' }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'set_device_rule', entity_type: 'device_service_rule', details: body.data });
    return { data, error: null };
  });

  // POST /api/rules/room
  app.post('/room', async (req, reply) => {
    const body = z.object({ room_id: z.string().uuid(), service_id: z.string().uuid(), policy: PolicyEnum, schedule_id: z.string().uuid().nullable().optional() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('room_service_rules').upsert({ ...body.data, tenant_id: req.auth.tenant_id }, { onConflict: 'tenant_id,room_id,service_id' }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    // Try each table — the rule may be in any of them
    await Promise.all([
      db.from('profile_service_rules').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id),
      db.from('device_service_rules').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id),
      db.from('room_service_rules').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id),
    ]);
    return { data: { deleted: true }, error: null };
  });

  // POST /api/rules/sync — trigger immediate rule sync to AdGuard
  app.post('/sync', async (req) => {
    const { getRuleSyncService } = await import('../services/adguard/sync.js');
    const result = await getRuleSyncService().syncForTenant(req.auth.tenant_id);
    return { data: result, error: null };
  });
}

// ── SCHEDULES ─────────────────────────────────────────────────

export async function scheduleRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  const ScheduleSchema = z.object({
    name: z.string().min(1).max(100),
    days_of_week: z.array(z.number().min(0).max(6)),
    start_time: z.string().regex(/^\d{2}:\d{2}$/),
    end_time: z.string().regex(/^\d{2}:\d{2}$/),
    timezone: z.string(),
    enabled: z.boolean().optional().default(true),
  });

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('schedules').select('*').eq('tenant_id', req.auth.tenant_id).order('name');
    return { data, error: null };
  });

  app.post('/', async (req, reply) => {
    const body = ScheduleSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('schedules').insert({ ...body.data, tenant_id: req.auth.tenant_id }).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    const body = ScheduleSchema.partial().safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('schedules').update(body.data).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  app.delete('/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    await db.from('schedules').delete().eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id);
    return { data: { deleted: true }, error: null };
  });
}

// ── MODES ─────────────────────────────────────────────────────

export async function modeRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('modes').select('*, schedules(*)').eq('tenant_id', req.auth.tenant_id).order('priority');
    return { data, error: null };
  });

  app.patch('/:id', async (req, reply) => {
    // Only safe fields. Reward expiry data (expires_at, reward_config) is owned by the server.
    const body = z.object({
      name: z.string().min(1).max(100).optional(),
      enabled: z.boolean().optional(),
      priority: z.number().int().min(0).max(100).optional(),
      mode_type: z.enum(['bedtime', 'school', 'family_time', 'reward', 'custom']).optional(),
      schedule_id: z.string().uuid().nullable().optional(),
    }).strict().safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    const db = getUserClient(req.accessToken);
    const { data, error } = await db.from('modes').update({ ...body.data, updated_at: new Date().toISOString() }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });
    return { data, error: null };
  });

  // POST /api/modes/reward — start Reward Mode with a server-side expiry
  app.post('/reward', async (req, reply) => {
    const body = z.object({
      service_id: z.string().uuid(),
      device_ids: z.array(z.string().uuid()).optional(),
      minutes: z.number().int().min(1).max(1440),
    }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });

    const { startRewardMode } = await import('../services/reward/index.js');
    let result;
    try {
      result = await startRewardMode(req.auth.tenant_id, {
        serviceId: body.data.service_id,
        deviceIds: body.data.device_ids,
        minutes: body.data.minutes,
      });
    } catch (err: any) {
      return reply.status(400).send({ data: null, error: { code: 'REWARD_ERROR', message: err?.message ?? 'Could not start Reward Mode' } });
    }

    let synced = false;
    try {
      const { getRuleSyncService } = await import('../services/adguard/sync.js');
      await getRuleSyncService().syncForTenant(req.auth.tenant_id);
      synced = true;
    } catch (err) {
      logger.warn({ err }, 'Reward Mode started but rule sync failed');
    }

    await auditLog({
      tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'start_reward_mode',
      entity_type: 'mode', entity_id: result.mode.id,
      details: { service_id: body.data.service_id, device_ids: result.device_ids, expires_at: result.expires_at },
    });
    return { data: { ...result, synced }, error: null };
  });

  // POST /api/modes/:id/activate
  app.post('/:id/activate', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('modes').update({ enabled: true }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'activate_mode', entity_type: 'mode', entity_id: (req.params as any).id });
    // Trigger immediate rule sync
    const { getRuleSyncService } = await import('../services/adguard/sync.js');
    await getRuleSyncService().syncForTenant(req.auth.tenant_id);
    return { data, error: null };
  });

  // POST /api/modes/:id/deactivate — for Reward Mode this also restores the previous rules
  app.post('/:id/deactivate', async (req) => {
    const db = getUserClient(req.accessToken);
    const modeId = (req.params as any).id;
    const { data: existing } = await db.from('modes').select('*').eq('id', modeId).eq('tenant_id', req.auth.tenant_id).single();

    let data;
    if (existing?.mode_type === 'reward' && existing.reward_config) {
      const { endRewardMode } = await import('../services/reward/index.js');
      await endRewardMode(req.auth.tenant_id, existing);
      data = { ...existing, enabled: false, expires_at: null, reward_config: null };
    } else {
      const result = await db.from('modes').update({ enabled: false }).eq('id', modeId).eq('tenant_id', req.auth.tenant_id).select().single();
      data = result.data;
    }

    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'deactivate_mode', entity_type: 'mode', entity_id: modeId });
    try {
      const { getRuleSyncService } = await import('../services/adguard/sync.js');
      await getRuleSyncService().syncForTenant(req.auth.tenant_id);
    } catch (err) {
      logger.warn({ err, modeId }, 'Mode deactivated but rule sync failed');
    }
    return { data, error: null };
  });
}

// ── ACTIVITY ──────────────────────────────────────────────────

export async function activityRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const q = req.query as any;
    const db = getUserClient(req.accessToken);
    const limit = Math.min(Math.max(parseInt(q.limit ?? '100') || 100, 1), 1000);
    const offset = Math.max(parseInt(q.offset ?? '0') || 0, 0);
    let query = db
      .from('dns_queries')
      .select('*, devices(name, device_type), services(name, category)')
      .eq('tenant_id', req.auth.tenant_id)
      .order('timestamp', { ascending: false });
    query = applyActivityFilters(query, q);
    if (offset > 0) query = query.range(offset, offset + limit - 1);
    else query = query.limit(limit);

    const { data } = await query;
    return { data, error: null };
  });

  // GET /api/activity/export — CSV download with the same filters as the log view
  app.get('/export', async (req, reply) => {
    const q = req.query as any;
    const db = getUserClient(req.accessToken);
    let query = db
      .from('dns_queries')
      .select('timestamp, domain, root_domain, client_id, action, reason, devices(name), services(name, category)')
      .eq('tenant_id', req.auth.tenant_id)
      .order('timestamp', { ascending: false });
    query = applyActivityFilters(query, q);
    const limit = Math.min(Math.max(parseInt(q.limit ?? '5000') || 5000, 1), 20000);
    const { data } = await query.limit(limit);

    const escape = (value: any) => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = ['timestamp', 'device', 'client_id', 'domain', 'root_domain', 'service', 'action', 'reason'];
    const lines = [header.join(',')];
    for (const row of (data ?? []) as any[]) {
      lines.push([
        row.timestamp,
        row.devices?.name ?? '',
        row.client_id ?? '',
        row.domain,
        row.root_domain ?? '',
        row.services?.name ?? '',
        row.action,
        row.reason ?? '',
      ].map(escape).join(','));
    }

    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="shepherddns-activity-${new Date().toISOString().slice(0, 10)}.csv"`);
    return reply.send('\uFEFF' + lines.join('\n'));
  });

  app.get('/device/:id', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('dns_queries').select('*, services(name, category)').eq('tenant_id', req.auth.tenant_id).eq('device_id', (req.params as any).id).order('timestamp', { ascending: false }).limit(200);
    return { data, error: null };
  });

  app.get('/summary', async (req) => {
    const db = getUserClient(req.accessToken);
    const since = new Date();
    since.setHours(0, 0, 0, 0);

    const { data } = await db.from('dns_queries').select('action, matched_service_id').eq('tenant_id', req.auth.tenant_id).gte('timestamp', since.toISOString());

    const total = data?.length ?? 0;
    const blocked = data?.filter(d => d.action === 'blocked').length ?? 0;
    const allowed = total - blocked;

    return { data: { total, blocked, allowed, block_rate: total > 0 ? blocked / total : 0 }, error: null };
  });

  // DELETE /api/activity — delete all logs for this tenant
  app.delete('/', async (req) => {
    const { getAdminClient } = await import('../lib/supabase.js');
    const db = getAdminClient();
    await db.from('dns_queries').delete().eq('tenant_id', req.auth.tenant_id);
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'delete_all_logs', entity_type: 'dns_queries' });
    return { data: { deleted: true }, error: null };
  });
}

// ── AI / REVIEW ───────────────────────────────────────────────

export async function reviewRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('parent_review_queue').select('*').eq('tenant_id', req.auth.tenant_id).eq('status', 'pending').order('created_at', { ascending: false });
    return { data, error: null };
  });

  app.post('/:id/approve', async (req, reply) => {
    const db = getUserClient(req.accessToken);
    const { data: item, error: findError } = await db.from('parent_review_queue').select('*')
      .eq('id', (req.params as any).id)
      .eq('tenant_id', req.auth.tenant_id)
      .single();
    if (findError || !item) {
      return reply.status(404).send({ data: null, error: { code: 'NOT_FOUND', message: 'Review item not found' } });
    }

    // Apply the suggested rule or service classification before marking it approved
    let applied: { applied: boolean; action: string; service_id?: string; rules_created?: number };
    try {
      const { applyReviewItem } = await import('../services/review/apply.js');
      applied = await applyReviewItem(req.auth.tenant_id, item);
    } catch (err: any) {
      logger.error({ err, item_id: item.id }, 'Failed to apply review item');
      return reply.status(500).send({ data: null, error: { code: 'APPLY_ERROR', message: err?.message ?? 'Could not apply the suggestion' } });
    }

    const { data, error } = await db.from('parent_review_queue')
      .update({ status: 'approved', updated_at: new Date().toISOString() })
      .eq('id', (req.params as any).id)
      .eq('tenant_id', req.auth.tenant_id)
      .select()
      .single();
    if (error) return reply.status(500).send({ data: null, error: { code: 'DB_ERROR', message: error.message } });

    // Push the new rules to AdGuard now. A sync failure does not undo the approval.
    let synced = false;
    if (applied.applied) {
      try {
        const { getRuleSyncService } = await import('../services/adguard/sync.js');
        await getRuleSyncService().syncForTenant(req.auth.tenant_id);
        synced = true;
      } catch (err) {
        logger.warn({ err, item_id: item.id }, 'Review item applied but rule sync failed');
      }
    }

    await auditLog({
      tenant_id: req.auth.tenant_id,
      user_id: req.auth.user_id,
      action: 'approve_review',
      entity_type: 'parent_review_queue',
      entity_id: (req.params as any).id,
      details: { applied, synced },
    });
    return { data: { ...data, applied, synced }, error: null };
  });

  app.post('/:id/reject', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db.from('parent_review_queue').update({ status: 'rejected' }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id).select().single();
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'reject_review', entity_type: 'parent_review_queue', entity_id: (req.params as any).id });
    return { data, error: null };
  });

  app.post('/:id/ignore', async (req) => {
    const db = getUserClient(req.accessToken);
    await db.from('parent_review_queue').update({ status: 'ignored' }).eq('id', (req.params as any).id).eq('tenant_id', req.auth.tenant_id);
    return { data: { ignored: true }, error: null };
  });
}

// ── AdGuard Status ────────────────────────────────────────────

export async function adguardRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/status', async (req, reply) => {
    try {
      const { getAdGuardClient } = await import('../services/adguard/client.js');
      const status = await getAdGuardClient().getStatus();
      return { data: status, error: null };
    } catch (err: any) {
      return reply.status(503).send({ data: null, error: { code: 'ADGUARD_UNAVAILABLE', message: 'AdGuard Home is not reachable' } });
    }
  });

  // GET /api/adguard/sync-log — last 10 sync results
  app.get('/sync-log', async (req) => {
    const db = getUserClient(req.accessToken);
    const { data } = await db
      .from('rule_sync_log')
      .select('id, sync_type, status, details, created_at')
      .eq('tenant_id', req.auth.tenant_id)
      .order('created_at', { ascending: false })
      .limit(10);
    return { data, error: null };
  });

  app.post('/sync', async (req) => {
    const { getRuleSyncService } = await import('../services/adguard/sync.js');
    const result = await getRuleSyncService().syncForTenant(req.auth.tenant_id);
    await auditLog({ tenant_id: req.auth.tenant_id, user_id: req.auth.user_id, action: 'manual_rule_sync', entity_type: 'adguard' });
    return { data: result, error: null };
  });

  // POST /api/adguard/test-connection — verifies DNS is working end-to-end
  app.post('/test-connection', async (req, reply) => {
    const db = getUserClient(req.accessToken);

    try {
      // 1. Check AdGuard is reachable
      const { getAdGuardClient } = await import('../services/adguard/client.js');
      const adguard = getAdGuardClient();
      const connected = await adguard.testConnection();

      if (!connected) {
        return reply.status(503).send({
          data: { connected: false, has_activity: false, message: 'AdGuard Home is not reachable. Check your DNS_URL setting.' },
          error: null,
        });
      }

      // 2. Check for recent DNS activity from this tenant (last 10 minutes)
      const since = new Date();
      since.setMinutes(since.getMinutes() - 10);

      const { count } = await db
        .from('dns_queries')
        .select('id', { count: 'exact' })
        .eq('tenant_id', req.auth.tenant_id)
        .gte('timestamp', since.toISOString());

      const hasActivity = (count ?? 0) > 0;

      return {
        data: {
          connected: true,
          has_activity: hasActivity,
          message: hasActivity
            ? 'DNS is working. ShepherdDNS is actively filtering your network.'
            : 'AdGuard is running, but no DNS queries have arrived yet. Make sure your router or devices are pointing to ShepherdDNS DNS addresses.',
        },
        error: null,
      };
    } catch (err: any) {
      return reply.status(503).send({
        data: { connected: false, has_activity: false, message: `Connection test failed: ${err.message}` },
        error: null,
      });
    }
  });

  app.post('/fetch-logs', async (req) => {
    const { getLogIngestionService } = await import('../services/adguard/ingestion.js');
    const result = await getLogIngestionService().run(req.auth.tenant_id);
    return { data: result, error: null };
  });
}

// ── Helpers ────────────────────────────────────────────────────

function applyActivityFilters(query: any, q: any) {
  if (q.device_id) query = query.eq('device_id', q.device_id);
  if (q.service_id) query = query.eq('matched_service_id', q.service_id);
  if (q.action) query = query.eq('action', q.action);
  if (q.from) query = query.gte('timestamp', q.from);
  if (q.to) query = query.lte('timestamp', q.to);
  if (q.q) {
    const term = String(q.q).replace(/[%_,()]/g, ' ').trim().slice(0, 100);
    if (term) query = query.ilike('domain', `%${term}%`);
  }
  return query;
}

function getDeviceSetupInstructions(deviceType: string): string {
  const instructions: Record<string, string> = {
    iphone: 'On your iPhone/iPad: Go to Settings → Wi-Fi → tap your network → Configure DNS → Manual → add the DNS addresses above.',
    ipad: 'On your iPhone/iPad: Go to Settings → Wi-Fi → tap your network → Configure DNS → Manual → add the DNS addresses above.',
    android_phone: 'On Android: Go to Settings → Network → Advanced → Private DNS → enter the DNS-over-TLS hostname above.',
    chromebook: 'On Chromebook: Go to Settings → Network → Wi-Fi → your network → Name Servers → Custom → enter the DNS addresses above.',
    windows_pc: 'On Windows: Go to Settings → Network & Internet → Wi-Fi/Ethernet → DNS server assignment → Edit → Manual → enter the DNS addresses above.',
    mac: 'On Mac: Go to System Settings → Network → your connection → DNS → + → add the DNS addresses above.',
    xbox: 'On Xbox: Go to Settings → General → Network settings → Advanced settings → DNS settings → Manual → enter the DNS addresses above.',
    playstation: 'On PlayStation: Go to Settings → Network → Set Up Internet Connection → Custom → DNS → Manual → enter the DNS addresses above.',
    nintendo_switch: 'On Nintendo Switch: Go to System Settings → Internet → Internet Settings → your network → Change Settings → DNS → Manual → enter the DNS addresses above.',
    other: 'Enter the DNS addresses shown above in your device\'s DNS settings. Contact support if you need help.',
  };
  return instructions[deviceType] ?? instructions.other;
}
