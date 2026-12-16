import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getAdminClient, getUserClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { logger } from '../lib/logger.js';
import { randomBytes } from 'crypto';

export async function authRoutes(app: FastifyInstance) {

  // POST /api/auth/register — create account + provision tenant
  app.post('/register', async (req, reply) => {
    const body = z.object({
      email: z.string().email(),
      password: z.string().min(8),
      name: z.string().min(1).max(100),
      family_name: z.string().min(1).max(100),
    }).safeParse(req.body);

    if (!body.success) {
      return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    }

    const admin = getAdminClient();

    // Create Supabase auth user
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: body.data.email,
      password: body.data.password,
      email_confirm: true,
    });

    if (authError || !authData.user) {
      return reply.status(400).send({ data: null, error: { code: 'AUTH_ERROR', message: authError?.message ?? 'Failed to create account' } });
    }

    // Create tenant (family account)
    const { data: tenant, error: tenantError } = await admin.from('tenants').insert({
      name: body.data.family_name,
      timezone: 'America/New_York',
      protection_style: 'balanced',
    }).select().single();

    if (tenantError || !tenant) {
      // Rollback auth user
      await admin.auth.admin.deleteUser(authData.user.id);
      return reply.status(500).send({ data: null, error: { code: 'TENANT_ERROR', message: 'Failed to create family account' } });
    }

    // Create user profile
    await admin.from('user_profiles').insert({
      tenant_id: tenant.id,
      auth_user_id: authData.user.id,
      name: body.data.name,
      role: 'owner',
    });

    // Default profiles and modes are created once by the setup wizard
    // (POST /api/tenant/setup), not here.

    return reply.status(201).send({ data: { message: 'Account created. You can sign in now.' }, error: null });
  });

  // POST /api/auth/login
  app.post('/login', async (req, reply) => {
    const body = z.object({
      email: z.string().email(),
      password: z.string(),
    }).safeParse(req.body);

    if (!body.success) {
      return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });
    }

    const { createClient } = await import('@supabase/supabase-js');
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);

    const { data, error } = await client.auth.signInWithPassword({
      email: body.data.email,
      password: body.data.password,
    });

    if (error || !data.session) {
      return reply.status(401).send({ data: null, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }

    // Check if setup is complete — the setup wizard creates the default profiles
    const admin = getAdminClient();
    const { data: profile } = await admin
      .from('user_profiles')
      .select('tenant_id, role')
      .eq('auth_user_id', data.user.id)
      .single();

    const { data: tenantProfiles } = profile
      ? await admin.from('profiles').select('id').eq('tenant_id', profile.tenant_id).limit(1)
      : { data: null };

    return {
      data: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
        user: {
          id: data.user.id,
          email: data.user.email,
          tenant_id: profile?.tenant_id,
          role: profile?.role,
        },
        setup_complete: !!profile && (tenantProfiles?.length ?? 0) > 0,
      },
      error: null,
    };
  });

  // POST /api/auth/refresh
  app.post('/refresh', async (req, reply) => {
    const body = z.object({ refresh_token: z.string() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ data: null, error: { code: 'VALIDATION', message: body.error.message } });

    const { createClient } = await import('@supabase/supabase-js');
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
    const { data, error } = await client.auth.refreshSession({ refresh_token: body.data.refresh_token });

    if (error || !data.session) {
      return reply.status(401).send({ data: null, error: { code: 'REFRESH_FAILED', message: 'Session refresh failed' } });
    }

    return {
      data: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
      },
      error: null,
    };
  });

  // POST /api/auth/logout
  app.post('/logout', async (req) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const client = getUserClient(token);
      await client.auth.signOut();
    }
    return { data: { logged_out: true }, error: null };
  });

  // DELETE /api/auth/account — permanently delete the whole family account (owner only)
  app.delete('/account', { preHandler: [authMiddleware] }, async (req, reply) => {
    if (req.auth.role !== 'owner') {
      return reply.status(403).send({
        data: null,
        error: { code: 'FORBIDDEN', message: 'Only the family owner can delete the account' },
      });
    }

    const admin = getAdminClient();
    const tenantId = req.auth.tenant_id;

    // Collect what we need for cleanup before the rows are gone
    const { data: devices } = await admin
      .from('devices').select('name, dns_identity, client_id').eq('tenant_id', tenantId);
    const { data: members } = await admin
      .from('user_profiles').select('auth_user_id').eq('tenant_id', tenantId);

    // Delete the family row. People, devices, rules, logs and profiles cascade with it.
    const { error: deleteError } = await admin.from('tenants').delete().eq('id', tenantId);
    if (deleteError) {
      return reply.status(500).send({
        data: null,
        error: { code: 'DELETE_FAILED', message: deleteError.message },
      });
    }

    // Delete the login accounts
    for (const member of members ?? []) {
      try {
        await admin.auth.admin.deleteUser(member.auth_user_id);
      } catch (err) {
        logger.error({ err, auth_user_id: member.auth_user_id }, 'Failed to delete login account after account delete');
      }
    }

    // Best-effort cleanup in AdGuard (device clients and rules)
    try {
      const { removeDeviceFromAdGuard } = await import('../services/adguard/devices.js');
      for (const device of devices ?? []) await removeDeviceFromAdGuard(device);
      const { getRuleSyncService } = await import('../services/adguard/sync.js');
      await getRuleSyncService().syncAllTenants();
    } catch (err) {
      logger.warn({ err, tenantId }, 'AdGuard cleanup after account delete failed');
    }

    return { data: { deleted: true }, error: null };
  });
}
