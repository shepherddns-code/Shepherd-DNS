import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { setFilteringRulesMock, tables, inserted, currentTime } = vi.hoisted(() => ({
  setFilteringRulesMock: vi.fn().mockResolvedValue(undefined),
  tables: {} as Record<string, any[]>,
  inserted: [] as { table: string; payload: any }[],
  currentTime: { now: new Date('2024-01-01T12:00:00Z') },
}));

// Query chain with the filters used by the rule sync service.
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
    or: (expr: string) => {
      const tenantIds = [...expr.matchAll(/tenant_id\.eq\.([^,]+)/g)].map(m => m[1]);
      const allowNull = expr.includes('tenant_id.is.null');
      if (tenantIds.length || allowNull) {
        filters.push(r => allowNull ? r.tenant_id == null || tenantIds.includes(r.tenant_id) : tenantIds.includes(r.tenant_id));
      }
      return chain;
    },
    gte: (k: string, v: any) => {
      if (typeof v === 'number') filters.push(r => typeof r[k] === 'number' && r[k] >= v);
      else filters.push(r => r[k] >= v);
      return chain;
    },
    lte: (k: string, v: any) => { filters.push(r => r[k] <= v); return chain; },
    in: (k: string, values: any[]) => { filters.push(r => values.includes(r[k])); return chain; },
    ilike: () => chain,
    is: () => chain,
    limit: () => chain,
    order: () => chain,
    range: () => chain,
    single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (resolve: any) => resolve({ data: rows(), error: null }),
  };
  return chain;
}

vi.mock('../lib/supabase.js', () => ({
  getAdminClient: () => ({ from: (table: string) => makeQuery(table) }),
  getUserClient: () => ({ from: (table: string) => makeQuery(table) }),
}));

vi.mock('../services/adguard/client.js', () => ({
  getAdGuardClient: () => ({
    setFilteringRules: setFilteringRulesMock,
    buildRule: ({ domain_pattern, action, client_id }: any) => {
      const domain = domain_pattern.replace(/^\*\./, '');
      const prefix = action === 'allow' ? '@@||' : '||';
      return `${prefix}${domain}^${client_id ? `$client=${client_id}` : ''}`;
    },
  }),
}));

vi.mock('../lib/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { computeDailyUsage, localDateString } from '../lib/usage.js';
import { RuleSyncService } from '../services/adguard/sync.js';

describe('daily usage calculation', () => {
  it('counts distinct active minutes per service, and only entertainment minutes in the null row', () => {
    const now = new Date('2024-01-02T02:00:00Z'); // 2024-01-01 21:00 in New York
    const entries = [
      { timestamp: '2024-01-02T01:00:05Z', device_id: 'd1', matched_service_id: 's1', action: 'allowed' },
      { timestamp: '2024-01-02T01:00:45Z', device_id: 'd1', matched_service_id: 's1', action: 'allowed' },
      { timestamp: '2024-01-02T01:00:50Z', device_id: 'd1', matched_service_id: 's2', action: 'allowed' },
      { timestamp: '2024-01-02T01:02:00Z', device_id: 'd1', matched_service_id: 's1', action: 'allowed' },
      { timestamp: '2024-01-02T01:04:00Z', device_id: 'd1', matched_service_id: 's2', action: 'blocked' },
      // Unmatched DNS query: not entertainment, not counted anywhere
      { timestamp: '2024-01-02T01:06:00Z', device_id: 'd1', matched_service_id: null, action: 'allowed' },
      // Non-entertainment service: counted for that service only, not in the null row
      { timestamp: '2024-01-02T01:03:00Z', device_id: 'd3', matched_service_id: 's3', action: 'allowed' },
      { timestamp: '2024-01-02T01:05:00Z', device_id: 'd2', matched_service_id: 's1', action: 'allowed' },
      // 00:00 on Jan 2 in New York, so outside the local day
      { timestamp: '2024-01-02T05:00:00Z', device_id: 'd1', matched_service_id: 's1', action: 'allowed' },
      { timestamp: '2024-01-02T01:07:00Z', device_id: null, matched_service_id: 's1', action: 'allowed' },
    ];

    const entertainment = new Set(['s1', 's2']);
    const rows = computeDailyUsage(entries, now, 'America/New_York', entertainment);
    const find = (device: string, service: string | null) =>
      rows.find(r => r.device_id === device && r.service_id === service)?.minutes ?? 0;

    expect(localDateString(now, 'America/New_York')).toBe('2024-01-01');
    // Shared minute with s1 and s2 counts once for entertainment.
    expect(find('d1', null)).toBe(2);
    expect(find('d1', 's1')).toBe(2);
    expect(find('d1', 's2')).toBe(1);
    expect(find('d2', null)).toBe(1);
    // Non-entertainment service is excluded from the entertainment total.
    expect(find('d3', null)).toBe(0);
    expect(find('d3', 's3')).toBe(1);
    expect(rows.some(r => r.device_id === 'd3' && r.service_id === null)).toBe(false);
    expect(rows.every(r => r.day === '2024-01-01')).toBe(true);
  });

  it('uses UTC when the timezone is missing or invalid', () => {
    const now = new Date('2024-01-02T02:00:00Z');
    expect(localDateString(now, 'Not/AZone')).toBe('2024-01-02');
    expect(localDateString(now)).toBe('2024-01-02');
  });
});

describe('RuleSyncService — daily time limits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(currentTime.now);
    setFilteringRulesMock.mockClear();
    inserted.length = 0;
    for (const key of Object.keys(tables)) delete tables[key];

    tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
    tables.devices = [
      { id: 'dev1', tenant_id: 'tenant-a', client_id: 'client-child', profile_id: 'prof-1', person_id: 'person-1' },
      { id: 'dev2', tenant_id: 'tenant-a', client_id: 'client-other', profile_id: 'prof-1', person_id: 'person-1' },
    ];
    tables.services = [
      { id: 'svc-roblox', tenant_id: null, name: 'Roblox', category: 'gaming', maturity_level: 3 },
      { id: 'svc-chat', tenant_id: null, name: 'Chat', category: 'social_media', maturity_level: 3 },
    ];
    tables.service_domains = [
      { service_id: 'svc-roblox', domain_pattern: '*.roblox.com' },
      { service_id: 'svc-chat', domain_pattern: '*.discord.com' },
    ];
    tables.device_usage_daily = [
      { tenant_id: 'tenant-a', device_id: 'dev1', service_id: 'svc-roblox', day: '2024-01-01', minutes: 30 },
      { tenant_id: 'tenant-a', device_id: 'dev2', service_id: 'svc-roblox', day: '2024-01-01', minutes: 15 },
      { tenant_id: 'tenant-a', device_id: 'dev1', service_id: null, day: '2024-01-01', minutes: 45 },
      { tenant_id: 'tenant-a', device_id: 'dev2', service_id: null, day: '2024-01-01', minutes: 10 },
    ];
    tables.time_limits = [
      {
        id: 'lim-service', tenant_id: 'tenant-a', name: 'Roblox limit',
        target_type: 'device', target_id: 'dev1', service_id: 'svc-roblox',
        daily_minutes: 30, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true,
      },
      {
        id: 'lim-profile', tenant_id: 'tenant-a', name: 'Evening entertainment',
        target_type: 'profile', target_id: 'prof-1', service_id: null,
        daily_minutes: 50, days_of_week: [1], enabled: true,
      },
      {
        id: 'lim-person', tenant_id: 'tenant-a', name: 'Roblox for Noa',
        target_type: 'person', target_id: 'person-1', service_id: 'svc-roblox',
        daily_minutes: 40, days_of_week: [1], enabled: true,
      },
    ];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('blocks the limited service on a device when that device reaches its own limit', async () => {
    tables.time_limits = [tables.time_limits[0]];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||roblox.com^$client=client-child');
    expect(pushed).not.toContain('||roblox.com^$client=client-other');
  });

  it('shares one budget across all devices of a profile', async () => {
    // dev1 used 45 min and dev2 used 10 min. Each is under 50, but the shared total is 55.
    tables.time_limits = [tables.time_limits[1]];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||discord.com^$client=client-child');
    expect(pushed).toContain('||discord.com^$client=client-other');
    expect(pushed).toContain('||roblox.com^$client=client-child');
    expect(pushed).toContain('||roblox.com^$client=client-other');
  });

  it('shares one service budget across all devices of a family member', async () => {
    // dev1 used 30 min and dev2 used 15 min of Roblox. Each is under 40, but the shared total is 45.
    tables.time_limits = [tables.time_limits[2]];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||roblox.com^$client=client-child');
    expect(pushed).toContain('||roblox.com^$client=client-other');
    expect(pushed).not.toContain('||discord.com^$client=client-child');
  });

  it('ignores disabled limits and days that are not included', async () => {
    // 2024-01-01 is Monday (1). Set one limit to Tuesday only and disable the others.
    tables.time_limits = [
      { ...tables.time_limits[0], days_of_week: [2] },
      { ...tables.time_limits[1], enabled: false },
      { ...tables.time_limits[2], enabled: false },
    ];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).not.toContain('||roblox.com^$client=client-child');
    expect(pushed).not.toContain('||discord.com^$client=client-child');
  });

  it('does not block when each budget is under its daily limit', async () => {
    tables.time_limits = [
      { ...tables.time_limits[0], daily_minutes: 31 },
      { ...tables.time_limits[1], daily_minutes: 56 },
      { ...tables.time_limits[2], daily_minutes: 46 },
    ];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).not.toContain('||roblox.com^$client=client-child');
    expect(pushed).not.toContain('||discord.com^$client=client-child');
    expect(pushed).not.toContain('||roblox.com^$client=client-other');
  });

  it('applies a profile limit to a device that inherits the profile from a family member', async () => {
    tables.devices = [
      {
        id: 'dev-inherit', tenant_id: 'tenant-a', client_id: 'client-inherit',
        profile_id: null, person_id: 'person-2', people: { profile_id: 'prof-2' },
      },
      {
        id: 'dev-override', tenant_id: 'tenant-a', client_id: 'client-override',
        profile_id: 'prof-other', person_id: 'person-2', people: { profile_id: 'prof-2' },
      },
    ];
    tables.device_usage_daily = [
      { tenant_id: 'tenant-a', device_id: 'dev-inherit', service_id: 'svc-roblox', day: '2024-01-01', minutes: 25 },
      { tenant_id: 'tenant-a', device_id: 'dev-override', service_id: 'svc-roblox', day: '2024-01-01', minutes: 25 },
    ];
    tables.time_limits = [{
      id: 'lim-inherit', tenant_id: 'tenant-a', name: 'Inherited profile limit',
      target_type: 'profile', target_id: 'prof-2', service_id: 'svc-roblox',
      daily_minutes: 20, days_of_week: [1], enabled: true,
    }];

    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||roblox.com^$client=client-inherit');
    expect(pushed).not.toContain('||roblox.com^$client=client-override');
  });
});
