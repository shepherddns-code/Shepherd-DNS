import { FastifyRequest, FastifyReply } from 'fastify';
import { getUserClient } from '../lib/supabase.js';
import { AuthContext } from '../types/index.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext;
    accessToken: string;
  }
}

export async function authMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return reply.status(401).send({ data: null, error: { code: 'UNAUTHORIZED', message: 'Missing or invalid authorization header' } });
  }

  const token = authHeader.slice(7);
  const client = getUserClient(token);

  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) {
    return reply.status(401).send({ data: null, error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } });
  }

  // Look up the user_profile to get tenant_id and role
  const { data: profile, error: profileError } = await client
    .from('user_profiles')
    .select('tenant_id, role')
    .eq('auth_user_id', user.id)
    .single();

  if (profileError || !profile) {
    return reply.status(403).send({ data: null, error: { code: 'NO_PROFILE', message: 'User profile not found. Complete family setup first.' } });
  }

  request.auth = {
    user_id: user.id,
    tenant_id: profile.tenant_id,
    role: profile.role,
  };
  request.accessToken = token;
}

// Require admin or owner role
export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  if (!['owner', 'admin'].includes(request.auth.role)) {
    return reply.status(403).send({ data: null, error: { code: 'FORBIDDEN', message: 'Admin role required' } });
  }
}
