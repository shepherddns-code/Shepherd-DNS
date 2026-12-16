import { describe, it, expect, beforeEach, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    tables: {} as Record<string, any[]>,
    seq: 0,
    upserts: [] as { table: string; payload: any }[],
  },
}));

function rowsFor(table: string) {
  if (!state.tables[table]) state.tables[table] = [];
  return state.tables[table];
}

function makeQuery(table: string) {
  const filters: Array<[string, any]> = [];
  let mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  let payload: any = null;

  const matches = (row: any) => filters.every(([k, v]) => row[k] === v);

  function execute(): any[] {
    const rows = rowsFor(table);

    if (mode === 'insert') {
      const list = Array.isArray(payload) ? payload : [payload];
      return list.map((r: any) => {
        const row = { id: r.id ?? `${table}-${++state.seq}`, ...r };
        rows.push(row);
        return row;
      });
    }

    if (mode === 'upsert') {
      const list = Array.isArray(payload) ? payload : [payload];
      state.upserts.push({ table, payload });
      const keyFields = ['tenant_id', 'device_id', 'service_id'];
      return list.map((r: any) => {
        const existing = rows.find(row => keyFields.every(k => row[k] === r[k]));
        if (existing) {
          Object.assign(existing, r);
          return existing;
        }
        const row = { id: r.id ?? `${table}-${++state.seq}`, ...r };
        rows.push(row);
        return row;
      });
    }

    if (mode === 'update') {
      const matched = rows.filter(matches);
      for (const row of matched) Object.assign(row, payload);
      return matched;
    }

    if (mode === 'delete') {
      const matched = rows.filter(matches);
      state.tables[table] = rows.filter(row => !matches(row));
      return matched;
    }

    return rows.filter(matches);
  }

  const chain: any = {
    select: () => chain,
    insert: (p: any) => { mode = 'insert'; payload = p; return chain; },
    upsert: (p: any) => { mode = 'upsert'; payload = p; return chain; },
    update: (p: any) => { mode = 'update'; payload = p; return chain; },
    delete: () => { mode = 'delete'; return chain; },
    eq: (k: string, v: any) => { filters.push([k, v]); return chain; },
    not: () => chain,
    neq: () => chain,
    gte: () => chain,
    lte: () => chain,
    in: () => chain,
    is: () => chain,
    or: () => chain,
    ilike: () => chain,
    order: () => chain,
    limit: () => chain,
    single: () => Promise.resolve({ data: execute()[0] ?? null, error: null }),
    then: (resolve: any) => resolve({ data: execute(), error: null }),
  };
  return chain;
}

vi.mock('../lib/supabase.js', () => ({
  getAdminClient: () => ({ from: (table: string) => makeQuery(table) }),
  getUserClient: () => ({ from: (table: string) => makeQuery(table) }),
}));

import { startRewardMode, endRewardMode, expireDueRewards } from '../services/reward/index.js';

const TENANT = 'tenant-a';

describe('Reward Mode server expiry', () => {
  beforeEach(() => {
    state.tables = {};
    state.seq = 0;
    state.upserts = [];
    state.tables.services = [
      { id: 'svc-1', tenant_id: null, maturity_level: 3 },
      { id: 'svc-adult', tenant_id: null, maturity_level: 5 },
    ];
    state.tables.devices = [
      { id: 'dev-1', tenant_id: TENANT },
      { id: 'dev-2', tenant_id: TENANT },
      { id: 'dev-other', tenant_id: 'tenant-b' },
    ];
    state.tables.modes = [
      { id: 'mode-r', tenant_id: TENANT, name: 'Reward Mode', mode_type: 'reward', priority: 4, enabled: false },
    ];
    state.tables.device_service_rules = [
      { tenant_id: TENANT, device_id: 'dev-1', service_id: 'svc-1', policy: 'block', schedule_id: null },
    ];
  });

  it('starts a reward, sets allow rules, and stores the previous rules', async () => {
    const before = Date.now();
    const result = await startRewardMode(TENANT, { serviceId: 'svc-1', minutes: 30 });

    expect(result.device_ids.sort()).toEqual(['dev-1', 'dev-2']);
    const expires = new Date(result.expires_at).getTime();
    expect(expires).toBeGreaterThanOrEqual(before + 30 * 60 * 1000 - 1000);
    expect(expires).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000 + 1000);

    const rules = state.tables.device_service_rules.filter((r: any) => r.service_id === 'svc-1');
    expect(rules).toHaveLength(2);
    expect(rules.every((r: any) => r.policy === 'allow')).toBe(true);

    const mode = state.tables.modes[0];
    expect(mode.enabled).toBe(true);
    expect(mode.expires_at).toBe(result.expires_at);
    expect(mode.reward_config.service_id).toBe('svc-1');
    expect(mode.reward_config.device_ids.sort()).toEqual(['dev-1', 'dev-2']);
    const prevDev1 = mode.reward_config.previous_rules.find((p: any) => p.device_id === 'dev-1');
    const prevDev2 = mode.reward_config.previous_rules.find((p: any) => p.device_id === 'dev-2');
    expect(prevDev1.rule).toEqual({ policy: 'block', schedule_id: null });
    expect(prevDev2.rule).toBeNull();
  });

  it('rejects high-maturity services and devices from another family', async () => {
    await expect(startRewardMode(TENANT, { serviceId: 'svc-adult', minutes: 30 }))
      .rejects.toThrow(/cannot be unlocked/i);
    await expect(startRewardMode(TENANT, { serviceId: 'svc-1', deviceIds: ['dev-other'], minutes: 30 }))
      .rejects.toThrow(/Device not found/i);
  });

  it('restores the previous rules when a reward ends', async () => {
    await startRewardMode(TENANT, { serviceId: 'svc-1', minutes: 30 });
    const mode = state.tables.modes[0];

    await endRewardMode(TENANT, mode);

    const rules = state.tables.device_service_rules.filter((r: any) => r.service_id === 'svc-1');
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ device_id: 'dev-1', policy: 'block', schedule_id: null });
    expect(state.tables.modes[0]).toMatchObject({ enabled: false, expires_at: null, reward_config: null });
  });

  it('expires only reward modes whose time has passed', async () => {
    state.tables.modes = [
      {
        id: 'mode-due', tenant_id: TENANT, mode_type: 'reward', enabled: true,
        expires_at: '2024-01-01T00:05:00.000Z',
        reward_config: {
          service_id: 'svc-1',
          device_ids: ['dev-1'],
          previous_rules: [{ device_id: 'dev-1', rule: { policy: 'block', schedule_id: null } }],
        },
      },
      {
        id: 'mode-later', tenant_id: TENANT, mode_type: 'reward', enabled: true,
        expires_at: '2024-01-01T02:00:00.000Z',
        reward_config: { service_id: 'svc-1', device_ids: ['dev-2'], previous_rules: [] },
      },
    ];
    state.tables.device_service_rules = [
      { tenant_id: TENANT, device_id: 'dev-1', service_id: 'svc-1', policy: 'allow', schedule_id: null },
    ];

    const result = await expireDueRewards(new Date('2024-01-01T00:06:00.000Z'));

    expect(result.expired).toBe(1);
    expect(result.tenants).toEqual([TENANT]);
    expect(state.tables.modes[0]).toMatchObject({ enabled: false, expires_at: null, reward_config: null });
    expect(state.tables.modes[1].enabled).toBe(true);
    expect(state.tables.device_service_rules.find((r: any) => r.device_id === 'dev-1').policy).toBe('block');
  });

  it('is safe to end the same reward twice', async () => {
    await startRewardMode(TENANT, { serviceId: 'svc-1', minutes: 30 });
    const mode = state.tables.modes[0];
    await endRewardMode(TENANT, mode);
    const again = await endRewardMode(TENANT, state.tables.modes[0]);
    expect(again.restored).toBe(0);
    expect(state.tables.device_service_rules.filter((r: any) => r.service_id === 'svc-1')).toHaveLength(1);
  });
});
