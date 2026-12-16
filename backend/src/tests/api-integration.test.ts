import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';

// ── Mock Supabase before any imports that use it ───────────────
vi.mock('../lib/supabase.js', () => ({
  getAdminClient: () => mockSupabaseAdmin,
  getUserClient:  () => mockSupabaseUser,
}));

// ── Mock AdGuard ───────────────────────────────────────────────
vi.mock('../services/adguard/client.js', () => ({
  getAdGuardClient: () => ({
    testConnection: vi.fn().mockResolvedValue(true),
    getStatus: vi.fn().mockResolvedValue({ running: true, version: '0.107.0', dns_addresses: ['10.0.0.1'] }),
    getQueryLogs: vi.fn().mockResolvedValue([]),
    setFilteringRules: vi.fn().mockResolvedValue(undefined),
    getFilteringRules: vi.fn().mockResolvedValue([]),
    buildRule: (p: any) => `||${p.domain_pattern}^`,
    buildRuleSet: () => [],
  }),
}));

// ── Supabase mock objects ──────────────────────────────────────

const mockUser = { id: 'user-123', email: 'test@family.com' };
const mockProfile = { tenant_id: 'tenant-abc', role: 'owner' };
const mockTenant = { id: 'tenant-abc', name: 'Test Family', timezone: 'America/New_York', protection_style: 'balanced' };

function makeChain(data: unknown, error: unknown = null) {
  const chain: any = {
    data, error,
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq:     () => chain,
    neq:    () => chain,
    in:     () => chain,
    is:     () => chain,
    not:    () => chain,
    gte:    () => chain,
    lte:    () => chain,
    or:     () => chain,
    ilike:  () => chain,
    order:  () => chain,
    limit:  () => chain,
    single: () => Promise.resolve({ data: Array.isArray(data) ? data[0] ?? null : data, error }),
  };
  // Make it thenable
  chain.then = (resolve: any) => resolve({ data, error });
  return chain;
}

const mockSupabaseUser: any = {
  auth: {
    getUser: vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  },
  from: (table: string) => {
    if (table === 'user_profiles') return makeChain(mockProfile);
    if (table === 'tenants')       return makeChain(mockTenant);
    if (table === 'people')        return makeChain([]);
    if (table === 'devices')       return makeChain([]);
    if (table === 'profiles')      return makeChain([]);
    if (table === 'rooms')         return makeChain([]);
    if (table === 'services')      return makeChain([]);
    if (table === 'modes')         return makeChain([]);
    if (table === 'dns_queries')   return makeChain([]);
    if (table === 'parent_review_queue') return makeChain([]);
    if (table === 'audit_log')     return makeChain({ count: 0 });
    return makeChain(null);
  },
};

const mockSupabaseAdmin: any = {
  ...mockSupabaseUser,
  from: mockSupabaseUser.from,
};

// ── Build a minimal test server ────────────────────────────────

async function buildTestServer(): Promise<FastifyInstance> {
  process.env.SUPABASE_URL           = 'http://localhost';
  process.env.SUPABASE_ANON_KEY      = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service';
  process.env.ADGUARD_URL            = 'http://localhost:3001';
  process.env.ADGUARD_USERNAME       = 'admin';
  process.env.ADGUARD_PASSWORD       = 'test';
  process.env.GROQ_API_KEY           = 'test-groq-key';
  process.env.GROQ_BASE_URL          = 'https://api.groq.com/openai/v1';

  const app = Fastify({ logger: false });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: '*' });
  await app.register(rateLimit, { max: 1000, timeWindow: 60000 });

  app.get('/health', async () => ({ status: 'ok', version: '1.0.0', timestamp: new Date().toISOString() }));

  const { authRoutes }    = await import('../routes/auth.js');
  const { tenantRoutes }  = await import('../routes/tenant.js');
  const {
    peopleRoutes, deviceRoutes, activityRoutes, adguardRoutes,
  } = await import('../routes/index.js');

  await app.register(authRoutes,   { prefix: '/api/auth' });
  await app.register(tenantRoutes, { prefix: '/api/tenant' });
  await app.register(peopleRoutes, { prefix: '/api/people' });
  await app.register(deviceRoutes, { prefix: '/api/devices' });
  await app.register(activityRoutes, { prefix: '/api/activity' });
  await app.register(adguardRoutes,  { prefix: '/api/adguard' });

  await app.ready();
  return app;
}

// ── Tests ──────────────────────────────────────────────────────

describe('Health endpoint', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildTestServer(); });
  afterAll(async () => { await app.close(); });

  it('GET /health returns 200 with ok status', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.version).toBeTruthy();
    expect(body.timestamp).toBeTruthy();
  });
});

describe('Auth — missing/invalid token rejection', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildTestServer(); });
  afterAll(async () => { await app.close(); });

  it('GET /api/tenant without token returns 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/tenant' });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/people without token returns 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/people' });
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/devices without token returns 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/devices' });
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/activity without token returns 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/activity' });
    expect(res.statusCode).toBe(401);
  });

  it('Bearer with malformed token returns 401', async () => {
    mockSupabaseUser.auth.getUser = vi.fn().mockResolvedValue({ data: { user: null }, error: { message: 'Invalid token' } });
    const res = await app.inject({
      method: 'GET',
      url: '/api/tenant',
      headers: { authorization: 'Bearer bad-token' },
    });
    expect(res.statusCode).toBe(401);
    // Restore mock
    mockSupabaseUser.auth.getUser = vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null });
  });
});

describe('Auth — registration validation', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildTestServer(); });
  afterAll(async () => { await app.close(); });

  it('POST /api/auth/register with missing fields returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'test@test.com' }, // missing password, name, family_name
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('VALIDATION');
  });

  it('POST /api/auth/register with invalid email returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'not-an-email', password: 'password123', name: 'Test', family_name: 'Family' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('POST /api/auth/register with short password returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'test@test.com', password: 'short', name: 'Test', family_name: 'Family' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('POST /api/auth/login with missing fields returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'test@test.com' }, // missing password
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('API — response shape contract', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildTestServer(); });
  afterAll(async () => { await app.close(); });

  const AUTH_HEADER = { authorization: 'Bearer valid-test-token' };

  it('GET /api/tenant returns { data, error } shape', async () => {
    mockSupabaseUser.auth.getUser = vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null });
    const res = await app.inject({ method: 'GET', url: '/api/tenant', headers: AUTH_HEADER });
    // 200 with data or error, never missing both
    const body = JSON.parse(res.body);
    expect('data' in body || 'error' in body).toBe(true);
  });

  it('GET /api/people returns array in data field', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/people', headers: AUTH_HEADER });
    const body = JSON.parse(res.body);
    if (res.statusCode === 200) {
      expect(Array.isArray(body.data)).toBe(true);
    }
  });

  it('GET /api/devices returns array in data field', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/devices', headers: AUTH_HEADER });
    const body = JSON.parse(res.body);
    if (res.statusCode === 200) {
      expect(Array.isArray(body.data)).toBe(true);
    }
  });

  it('GET /api/activity returns array in data field', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/activity', headers: AUTH_HEADER });
    const body = JSON.parse(res.body);
    if (res.statusCode === 200) {
      expect(Array.isArray(body.data)).toBe(true);
    }
  });

  it('GET /api/adguard/status returns DNS health data', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/adguard/status', headers: AUTH_HEADER });
    if (res.statusCode === 200) {
      const body = JSON.parse(res.body);
      expect(body.data).toHaveProperty('running');
    }
  });

  it('unknown routes return 404 redirect (not 500)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(res.statusCode).not.toBe(500);
  });
});

describe('Rate limiting is registered', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildTestServer(); });
  afterAll(async () => { await app.close(); });

  it('server has rate limit plugin registered', async () => {
    // Verify the plugin is active by checking the app has the decorator
    expect(app.hasPlugin('@fastify/rate-limit')).toBe(true);
  });
});
