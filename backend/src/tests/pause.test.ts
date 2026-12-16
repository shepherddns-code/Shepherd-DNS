import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { setFilteringRulesMock, tables } = vi.hoisted(() => ({
  setFilteringRulesMock: vi.fn().mockResolvedValue(undefined),
  tables: {} as Record<string, any[]>,
}));

// Query chain with the filters used by the rule sync and pause expiry.
function makeQuery(table: string) {
  const filters: Array<(row: any) => boolean> = [];
  let deleting = false;
  const rows = () => (tables[table] ?? []).filter(r => filters.every(fn => fn(r)));
  const chain: any = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    delete: () => { deleting = true; return chain; },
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
    gt: (k: string, v: any) => { filters.push(r => r[k] > v); return chain; },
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
    then: (resolve: any) => {
      if (deleting) {
        const matched = rows();
        tables[table] = (tables[table] ?? []).filter(r => !matched.includes(r));
        return resolve({ data: matched, error: null });
      }
      return resolve({ data: rows(), error: null });
    },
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

import { pauseUntil, expireDuePauses } from '../lib/pause.js';
import { RuleSyncService } from '../services/adguard/sync.js';

describe('pauseUntil', () => {
  it('adds 30 minutes and 1 hour from now', () => {
    const now = new Date('2024-01-01T12:00:00Z');
    expect(pauseUntil('30m', now).toISOString()).toBe('2024-01-01T12:30:00.000Z');
    expect(pauseUntil('1h', now).toISOString()).toBe('2024-01-01T13:00:00.000Z');
  });

  it('ends until_morning at 07:00 the next morning in UTC', () => {
    expect(pauseUntil('until_morning', new Date('2024-01-01T21:00:00Z'), 'UTC').toISOString())
      .toBe('2024-01-02T07:00:00.000Z');
    // Before 07:00, morning is still today.
    expect(pauseUntil('until_morning', new Date('2024-01-01T05:00:00Z'), 'UTC').toISOString())
      .toBe('2024-01-01T07:00:00.000Z');
  });

  it('uses the family timezone for until_morning', () => {
    // 21:00 in New York on Jan 1 = 02:00Z on Jan 2. Morning is 07:00 EST = 12:00Z.
    expect(pauseUntil('until_morning', new Date('2024-01-02T02:00:00Z'), 'America/New_York').toISOString())
      .toBe('2024-01-02T12:00:00.000Z');
  });

  it('falls back to UTC for an unknown timezone', () => {
    expect(pauseUntil('until_morning', new Date('2024-01-01T21:00:00Z'), 'Not/AZone').toISOString())
      .toBe('2024-01-02T07:00:00.000Z');
  });
});

describe('RuleSyncService — internet pauses', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T12:00:00Z'));
    setFilteringRulesMock.mockClear();
    for (const key of Object.keys(tables)) delete tables[key];

    tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
    tables.devices = [
      { id: 'dev1', tenant_id: 'tenant-a', client_id: 'client-child', person_id: 'person-1' },
      { id: 'dev2', tenant_id: 'tenant-a', client_id: 'client-tablet', person_id: 'person-1' },
      { id: 'dev3', tenant_id: 'tenant-a', client_id: 'client-parent', person_id: 'person-2' },
    ];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('blocks all DNS for a paused device only', async () => {
    tables.internet_pauses = [{
      tenant_id: 'tenant-a', target_type: 'device', target_id: 'dev1',
      pause_until: '2024-01-01T12:30:00.000Z',
    }];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||*^$client=client-child');
    expect(pushed).not.toContain('||*^$client=client-tablet');
    expect(pushed).not.toContain('||*^$client=client-parent');
  });

  it('blocks all devices of a paused family member', async () => {
    tables.internet_pauses = [{
      tenant_id: 'tenant-a', target_type: 'person', target_id: 'person-1',
      pause_until: '2024-01-01T13:00:00.000Z',
    }];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||*^$client=client-child');
    expect(pushed).toContain('||*^$client=client-tablet');
    expect(pushed).not.toContain('||*^$client=client-parent');
  });

  it('adds no block rule when a paused person has no devices', async () => {
    tables.internet_pauses = [{
      tenant_id: 'tenant-a', target_type: 'person', target_id: 'person-none',
      pause_until: '2024-01-01T13:00:00.000Z',
    }];
    tables.device_service_rules = [
      {
        tenant_id: 'tenant-a', policy: 'allow',
        devices: { client_id: 'client-child' },
        service_domains: { domain_pattern: '*.roblox.com' },
      },
    ];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed.some(r => r.startsWith('||*^'))).toBe(false);
    expect(pushed).toContain('@@||roblox.com^$client=client-child');
  });

  it('ignores a pause that has already ended', async () => {
    tables.internet_pauses = [{
      tenant_id: 'tenant-a', target_type: 'device', target_id: 'dev1',
      pause_until: '2024-01-01T11:59:59.000Z',
    }];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).not.toContain('||*^$client=client-child');
  });

  it('removes allow rules for a paused device so the pause cannot be bypassed', async () => {
    tables.internet_pauses = [{
      tenant_id: 'tenant-a', target_type: 'device', target_id: 'dev1',
      pause_until: '2024-01-01T12:30:00.000Z',
    }];
    tables.device_service_rules = [
      {
        tenant_id: 'tenant-a', policy: 'allow',
        devices: { client_id: 'client-child' },
        service_domains: { domain_pattern: '*.roblox.com' },
      },
      {
        tenant_id: 'tenant-a', policy: 'allow',
        devices: { client_id: 'client-parent' },
        service_domains: { domain_pattern: '*.roblox.com' },
      },
    ];
    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||*^$client=client-child');
    expect(pushed).not.toContain('@@||roblox.com^$client=client-child');
    expect(pushed).toContain('@@||roblox.com^$client=client-parent');
  });
});

describe('expireDuePauses', () => {
  beforeEach(() => {
    for (const key of Object.keys(tables)) delete tables[key];
  });

  it('deletes only pauses whose end time has passed', async () => {
    tables.internet_pauses = [
      { id: 'p-old', tenant_id: 'tenant-a', pause_until: '2024-01-01T11:00:00.000Z' },
      { id: 'p-now', tenant_id: 'tenant-b', pause_until: '2024-01-01T12:00:00.000Z' },
      { id: 'p-future', tenant_id: 'tenant-a', pause_until: '2024-01-01T13:00:00.000Z' },
    ];

    const result = await expireDuePauses(new Date('2024-01-01T12:00:00Z'));

    expect(result.expired).toBe(2);
    expect(result.tenants.sort()).toEqual(['tenant-a', 'tenant-b']);
    expect(tables.internet_pauses.map((p: any) => p.id)).toEqual(['p-future']);
  });
});
