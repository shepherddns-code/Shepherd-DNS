import { describe, it, expect, beforeEach, vi } from 'vitest';

const { tables, inserted } = vi.hoisted(() => ({
  tables: {} as Record<string, any[]>,
  inserted: [] as { table: string; payload: any }[],
}));

function makeQuery(table: string) {
  const filters: Array<(row: any) => boolean> = [];
  const rows = () => (tables[table] ?? []).filter(r => filters.every(fn => fn(r)));
  const chain: any = {
    select: () => chain,
    insert: (payload: any) => {
      inserted.push({ table, payload });
      return chain;
    },
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq: (k: string, v: any) => { filters.push(r => r[k] === v); return chain; },
    neq: (k: string, v: any) => { filters.push(r => r[k] !== v); return chain; },
    not: (k: string, op: string, v: any) => {
      if (op === 'is' && v === null) filters.push(r => r[k] !== null && r[k] !== undefined);
      return chain;
    },
    or: () => chain,
    gte: (k: string, v: any) => { filters.push(r => r[k] >= v); return chain; },
    lte: (k: string, v: any) => { filters.push(r => r[k] <= v); return chain; },
    in: (k: string, values: any[]) => { filters.push(r => values.includes(r[k])); return chain; },
    ilike: () => chain,
    is: (k: string, v: any) => { filters.push(r => r[k] === v); return chain; },
    limit: () => chain,
    order: () => chain,
    range: () => chain,
    single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (resolve: any) => resolve({ data: rows(), error: null }),
  };
  return chain;
}

vi.mock('../lib/supabase.js', () => ({
  getAdminClient: () => ({ from: (table: string) => makeQuery(table) }),
  getUserClient: () => ({ from: (table: string) => makeQuery(table) }),
}));

vi.mock('../lib/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { RecommendationEngine } from '../services/rules/recommendations.js';

function heavyQueries(deviceId: string) {
  const now = new Date().toISOString();
  return Array.from({ length: 501 }, () => ({
    tenant_id: 'tenant-a',
    device_id: deviceId,
    matched_service_id: 'svc-roblox',
    action: 'allowed',
    timestamp: now,
  }));
}

function yesterdayAt(hour: number): string {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

describe('RecommendationEngine — inherited family-member profile', () => {
  beforeEach(() => {
    inserted.length = 0;
    for (const key of Object.keys(tables)) delete tables[key];

    tables.tenants = [{ id: 'tenant-a', ai_suggestions_enabled: true }];
    tables.profiles = [
      { id: 'prof-child', tenant_id: 'tenant-a', profile_type: 'younger_child', max_maturity_level: 2 },
      { id: 'prof-parent', tenant_id: 'tenant-a', profile_type: 'parent', max_maturity_level: 5 },
    ];
    tables.devices = [
      {
        id: 'dev-child', tenant_id: 'tenant-a', name: "Noa's iPad", profile_id: null,
        person_id: 'person-1', people: { profile_id: 'prof-child' },
      },
      {
        id: 'dev-parent', tenant_id: 'tenant-a', name: 'Parent Phone', profile_id: null,
        person_id: 'person-2', people: { profile_id: 'prof-parent' },
      },
    ];
    tables.services = [{ id: 'svc-roblox', name: 'Roblox', category: 'gaming', maturity_level: 3 }];
  });

  it('creates a heavy-usage suggestion for a child device that inherits the profile from its person', async () => {
    tables.dns_queries = heavyQueries('dev-child');

    const count = await new RecommendationEngine().run('tenant-a');

    expect(count).toBe(1);
    const reviews = inserted.filter(i => i.table === 'parent_review_queue');
    expect(reviews).toHaveLength(1);
    expect(reviews[0].payload.title).toBe("Roblox used heavily on Noa's iPad");
    expect(reviews[0].payload.data.device_id).toBe('dev-child');
  });

  it('does not suggest a limit for a device that inherits a parent profile', async () => {
    tables.dns_queries = heavyQueries('dev-parent');

    const count = await new RecommendationEngine().run('tenant-a');

    expect(count).toBe(0);
    expect(inserted.filter(i => i.table === 'parent_review_queue')).toHaveLength(0);
  });

  it('creates a new pending suggestion when the same title was already approved', async () => {
    tables.dns_queries = heavyQueries('dev-child');
    tables.parent_review_queue = [{
      id: 'old-approved', tenant_id: 'tenant-a', review_type: 'policy_suggestion',
      title: "Roblox used heavily on Noa's iPad", status: 'approved',
    }];

    const count = await new RecommendationEngine().run('tenant-a');

    const reviews = inserted.filter(i => i.table === 'parent_review_queue');
    expect(count).toBe(1);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].payload.status).toBe('pending');
    expect(reviews[0].payload.title).toBe("Roblox used heavily on Noa's iPad");
  });

  it('does not create a duplicate while the same title is still pending', async () => {
    tables.dns_queries = heavyQueries('dev-child');
    tables.parent_review_queue = [{
      id: 'still-pending', tenant_id: 'tenant-a', review_type: 'policy_suggestion',
      title: "Roblox used heavily on Noa's iPad", status: 'pending',
    }];

    const count = await new RecommendationEngine().run('tenant-a');

    expect(count).toBe(0);
    expect(inserted.filter(i => i.table === 'parent_review_queue')).toHaveLength(0);
  });

  it('suggests blocking after bedtime for a device that inherits the profile from its person', async () => {
    tables.modes = [{
      id: 'mode-bedtime', tenant_id: 'tenant-a', mode_type: 'bedtime',
      schedules: { start_time: '20:00', enabled: true },
    }];
    const timestamp = yesterdayAt(23);
    tables.dns_queries = Array.from({ length: 3 }, () => ({
      tenant_id: 'tenant-a',
      device_id: 'dev-child',
      matched_service_id: 'svc-roblox',
      action: 'allowed',
      timestamp,
      devices: {
        id: 'dev-child', name: "Noa's iPad", profile_id: null,
        people: { profile_id: 'prof-child' },
      },
    }));

    const count = await new RecommendationEngine().run('tenant-a');

    const reviews = inserted.filter(i => i.table === 'parent_review_queue');
    expect(count).toBe(1);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].payload.title).toBe("Roblox used after bedtime on Noa's iPad");
    expect(reviews[0].payload.data).toMatchObject({
      device_id: 'dev-child',
      service_id: 'svc-roblox',
      after_hours_count: 3,
      suggested_action: 'add_to_bedtime_mode',
    });
  });

  it('suggests a block for mature content on a device that inherits the profile from its person', async () => {
    tables.services = [
      { id: 'svc-roblox', name: 'Roblox', category: 'gaming', maturity_level: 3 },
      { id: 'svc-tiktok', name: 'TikTok', category: 'social_media', maturity_level: 4 },
    ];
    tables.dns_queries = [{
      tenant_id: 'tenant-a',
      device_id: 'dev-child',
      matched_service_id: 'svc-tiktok',
      action: 'allowed',
      timestamp: new Date().toISOString(),
      devices: {
        id: 'dev-child', name: "Noa's iPad", profile_id: null,
        people: { profile_id: 'prof-child' },
      },
      services: { name: 'TikTok', maturity_level: 4 },
    }];

    const count = await new RecommendationEngine().run('tenant-a');

    const reviews = inserted.filter(i => i.table === 'parent_review_queue');
    expect(count).toBe(1);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].payload.title).toBe('TikTok detected on a younger child profile');
    expect(reviews[0].payload.data).toMatchObject({
      device_id: 'dev-child',
      service_id: 'svc-tiktok',
      service_maturity: 4,
      profile_max_maturity: 2,
      suggested_policy: 'block',
    });
  });
});
