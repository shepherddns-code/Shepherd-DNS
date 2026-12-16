import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { setFilteringRulesMock, tables, insertedLogs } = vi.hoisted(() => ({
  setFilteringRulesMock: vi.fn().mockResolvedValue(undefined),
  tables: {} as Record<string, any[]>,
  insertedLogs: [] as { table: string; payload: any }[],
}));

// Minimal query chain: filters rows by eq() values, records inserts.
function makeQuery(table: string) {
  const filters: Array<[string, any]> = [];
  const rows = () =>
    (tables[table] ?? []).filter(r => filters.every(([k, v]) => r[k] === v));
  const chain: any = {
    select: () => chain,
    insert: (payload: any) => {
      insertedLogs.push({ table, payload });
      return chain;
    },
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq: (k: string, v: any) => { filters.push([k, v]); return chain; },
    neq: () => chain,
    not: () => chain,
    or: () => chain,
    gte: () => chain,
    lte: () => chain,
    in: () => chain,
    is: () => chain,
    limit: () => chain,
    order: () => chain,
    single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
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

import { RuleSyncService } from '../services/adguard/sync.js';

describe('RuleSyncService — all families in one push', () => {
  beforeEach(() => {
    setFilteringRulesMock.mockClear();
    insertedLogs.length = 0;
    for (const key of Object.keys(tables)) delete tables[key];

    tables.tenants = [{ id: 'tenant-a' }, { id: 'tenant-b' }];
    tables.device_service_rules = [
      {
        tenant_id: 'tenant-a', policy: 'block',
        devices: { client_id: 'client-a' },
        service_domains: { domain_pattern: '*.roblox.com' },
      },
      {
        tenant_id: 'tenant-b', policy: 'block',
        devices: { client_id: 'client-b' },
        service_domains: { domain_pattern: '*.roblox.com' },
      },
    ];
  });

  it('syncAllTenants pushes both families in one AdGuard call', async () => {
    const result = await new RuleSyncService().syncAllTenants();

    expect(setFilteringRulesMock).toHaveBeenCalledTimes(1);
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];
    expect(pushed).toContain('||roblox.com^$client=client-a');
    expect(pushed).toContain('||roblox.com^$client=client-b');
    expect(result.tenants).toBe(2);
    expect(result.rules_count).toBe(2);
    expect(result.failed).toBe(0);

    const logs = insertedLogs.filter(l => l.table === 'rule_sync_log');
    expect(logs.map(l => l.payload.tenant_id).sort()).toEqual(['tenant-a', 'tenant-b']);
  });

  it('syncForTenant also keeps the other family rules', async () => {
    const result = await new RuleSyncService().syncForTenant('tenant-a');

    expect(setFilteringRulesMock).toHaveBeenCalledTimes(1);
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];
    expect(pushed).toContain('||roblox.com^$client=client-a');
    expect(pushed).toContain('||roblox.com^$client=client-b');
    expect(result.rules_count).toBe(1);
  });

  it('scopes Whole Home family rules to the family devices that have a client_id', async () => {
    tables.profiles = [
      { id: 'prof-a', tenant_id: 'tenant-a', profile_type: 'whole_home' },
      { id: 'prof-b', tenant_id: 'tenant-b', profile_type: 'whole_home' },
    ];
    tables.profile_service_rules = [
      { tenant_id: 'tenant-a', profile_id: 'prof-a', service_id: 'svc-1', policy: 'block' },
      { tenant_id: 'tenant-b', profile_id: 'prof-b', service_id: 'svc-1', policy: 'block' },
    ];
    tables.service_domains = [{ service_id: 'svc-1', domain_pattern: '*.twitch.tv' }];
    tables.devices = [
      { tenant_id: 'tenant-a', client_id: 'client-a1', profile_id: null },
      { tenant_id: 'tenant-a', client_id: 'client-a2', profile_id: null },
      { tenant_id: 'tenant-b', client_id: 'client-b1', profile_id: null },
    ];

    await new RuleSyncService().syncAllTenants();

    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];
    expect(pushed).toContain('||twitch.tv^$client=client-a1');
    expect(pushed).toContain('||twitch.tv^$client=client-a2');
    expect(pushed).toContain('||twitch.tv^$client=client-b1');
    // No unscoped copy: it would apply to every family
    expect(pushed).not.toContain('||twitch.tv^');
  });

  it('leaves Whole Home family rules unscoped when no device has a client_id yet', async () => {
    tables.tenants = [{ id: 'tenant-a' }];
    tables.device_service_rules = [];
    tables.profiles = [
      { id: 'prof-a', tenant_id: 'tenant-a', profile_type: 'whole_home' },
    ];
    tables.profile_service_rules = [
      { tenant_id: 'tenant-a', profile_id: 'prof-a', service_id: 'svc-1', policy: 'block' },
    ];
    tables.service_domains = [{ service_id: 'svc-1', domain_pattern: '*.twitch.tv' }];
    tables.devices = [{ tenant_id: 'tenant-a', client_id: null, profile_id: null }];

    await new RuleSyncService().syncAllTenants();

    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];
    expect(pushed).toContain('||twitch.tv^');
  });
});

describe('RuleSyncService — schedule_only policy', () => {
  const allDay = { enabled: true, days_of_week: [0, 1, 2, 3, 4, 5, 6], start_time: '00:00', end_time: '24:00' };
  const inactive = { enabled: true, days_of_week: [], start_time: '00:00', end_time: '24:00' };

  function setup(schedule: any) {
    tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
    tables.device_service_rules = [{
      tenant_id: 'tenant-a',
      policy: 'schedule_only',
      devices: { client_id: 'client-a' },
      service_domains: { domain_pattern: '*.roblox.com' },
      schedules: schedule,
    }];
  }

  beforeEach(() => {
    setFilteringRulesMock.mockClear();
    insertedLogs.length = 0;
    for (const key of Object.keys(tables)) delete tables[key];
  });

  it('blocks while the attached schedule is active', async () => {
    setup(allDay);
    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).toContain('||roblox.com^$client=client-a');
  });

  it('does not block when the attached schedule is not active', async () => {
    setup(inactive);
    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).not.toContain('||roblox.com^$client=client-a');
  });

  describe('timezone', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('uses the family timezone for the schedule', async () => {
      // Mon 2024-01-01 14:00 UTC = 09:00 in New York
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T14:00:00Z'));
      const schoolWindow = {
        enabled: true,
        days_of_week: [1],
        start_time: '08:00',
        end_time: '10:00',
      };

      // New York: 09:00 is inside the window → block
      setup(schoolWindow);
      tables.tenants = [{ id: 'tenant-a', timezone: 'America/New_York' }];
      await new RuleSyncService().syncAllTenants();
      expect(setFilteringRulesMock.mock.calls[0][0]).toContain('||roblox.com^$client=client-a');

      // UTC: 14:00 is outside the window → no block
      setFilteringRulesMock.mockClear();
      tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
      await new RuleSyncService().syncAllTenants();
      expect(setFilteringRulesMock.mock.calls[0][0]).not.toContain('||roblox.com^$client=client-a');
    });

    it('falls back to the schedule timezone when the family has none', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T14:00:00Z')); // 09:00 New York
      setup({
        enabled: true,
        days_of_week: [1],
        start_time: '08:00',
        end_time: '10:00',
        timezone: 'America/New_York',
      });
      tables.tenants = [{ id: 'tenant-a' }];
      await new RuleSyncService().syncAllTenants();
      expect(setFilteringRulesMock.mock.calls[0][0]).toContain('||roblox.com^$client=client-a');
    });
  });

  it('applies schedule_only on Whole Home rules with family scoping', async () => {
    tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
    tables.device_service_rules = [];
    tables.profiles = [{ id: 'prof-a', tenant_id: 'tenant-a', profile_type: 'whole_home' }];
    tables.profile_service_rules = [{
      tenant_id: 'tenant-a', profile_id: 'prof-a', service_id: 'svc-1',
      policy: 'schedule_only', schedules: allDay,
    }];
    tables.service_domains = [{ service_id: 'svc-1', domain_pattern: '*.twitch.tv' }];
    tables.devices = [{ tenant_id: 'tenant-a', client_id: 'client-a1', profile_id: null }];

    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).toContain('||twitch.tv^$client=client-a1');

    setFilteringRulesMock.mockClear();
    tables.profile_service_rules[0].schedules = inactive;
    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).not.toContain('||twitch.tv^$client=client-a1');
  });

  it('does not block when the schedule is disabled or missing', async () => {
    setup({ ...allDay, enabled: false });
    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).not.toContain('||roblox.com^$client=client-a');

    setFilteringRulesMock.mockClear();
    setup(null);
    await new RuleSyncService().syncAllTenants();
    expect(setFilteringRulesMock.mock.calls[0][0]).not.toContain('||roblox.com^$client=client-a');
  });
});

describe('RuleSyncService — profile inherited from a family member', () => {
  beforeEach(() => {
    setFilteringRulesMock.mockClear();
    insertedLogs.length = 0;
    for (const key of Object.keys(tables)) delete tables[key];
    tables.tenants = [{ id: 'tenant-a', timezone: 'UTC' }];
    tables.device_service_rules = [];
  });

  it('applies profile rules to a device that uses its person\'s profile', async () => {
    tables.profile_service_rules = [{
      tenant_id: 'tenant-a', profile_id: 'prof-child', service_id: 'svc-1', policy: 'block',
    }];
    tables.service_domains = [{ service_id: 'svc-1', domain_pattern: '*.roblox.com' }];
    tables.devices = [
      {
        tenant_id: 'tenant-a', client_id: 'client-inherit', profile_id: null,
        person_id: 'person-1', people: { profile_id: 'prof-child' },
      },
      {
        tenant_id: 'tenant-a', client_id: 'client-override', profile_id: 'prof-teen',
        person_id: 'person-1', people: { profile_id: 'prof-child' },
      },
      {
        tenant_id: 'tenant-a', client_id: 'client-parent', profile_id: null,
        person_id: 'person-2', people: { profile_id: 'prof-parent' },
      },
    ];

    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||roblox.com^$client=client-inherit');
    // The device's own profile override wins over the person's profile.
    expect(pushed).not.toContain('||roblox.com^$client=client-override');
    expect(pushed).not.toContain('||roblox.com^$client=client-parent');
  });

  it('applies mode blocks to a child device that inherits the profile from its person', async () => {
    tables.modes = [{ tenant_id: 'tenant-a', enabled: true, mode_type: 'bedtime', schedules: null }];
    tables.profiles = [
      { id: 'prof-child', tenant_id: 'tenant-a', profile_type: 'younger_child' },
      { id: 'prof-parent', tenant_id: 'tenant-a', profile_type: 'parent' },
    ];
    tables.services = [{ id: 'svc-game', tenant_id: null, category: 'gaming', maturity_level: 3 }];
    tables.service_domains = [{ service_id: 'svc-game', domain_pattern: '*.roblox.com' }];
    tables.devices = [
      {
        tenant_id: 'tenant-a', client_id: 'client-inherit', profile_id: null,
        person_id: 'person-1', people: { profile_id: 'prof-child' },
      },
      {
        tenant_id: 'tenant-a', client_id: 'client-parent', profile_id: null,
        person_id: 'person-2', people: { profile_id: 'prof-parent' },
      },
    ];

    await new RuleSyncService().syncAllTenants();
    const pushed: string[] = setFilteringRulesMock.mock.calls[0][0];

    expect(pushed).toContain('||roblox.com^$client=client-inherit');
    expect(pushed).not.toContain('||roblox.com^$client=client-parent');
  });
});
