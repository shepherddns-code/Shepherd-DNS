import { describe, it, expect, beforeEach, vi } from 'vitest';

// In-memory Supabase mock with the query methods used by apply.ts.
const { state } = vi.hoisted(() => ({
  state: {
    tables: {} as Record<string, any[]>,
    seq: 0,
    upserts: [] as { table: string; payload: any }[],
    updates: [] as { table: string; payload: any }[],
  },
}));

function rowsFor(table: string) {
  if (!state.tables[table]) state.tables[table] = [];
  return state.tables[table];
}

function makeQuery(table: string) {
  const filters: Array<[string, any]> = [];
  let mode: 'select' | 'insert' | 'update' | 'upsert' = 'select';
  let payload: any = null;
  let includeNullTenant = false;

  const matches = (row: any) => {
    for (const [k, v] of filters) {
      if (row[k] !== v) return false;
    }
    return true;
  };

  function execute(): any[] {
    const rows = rowsFor(table);
    if (mode === 'insert') {
      const list = Array.isArray(payload) ? payload : [payload];
      const inserted = list.map((r: any) => {
        const row = { id: r.id ?? `${table}-${++state.seq}`, ...r };
        rows.push(row);
        return row;
      });
      return inserted;
    }
    if (mode === 'upsert') {
      const list = Array.isArray(payload) ? payload : [payload];
      state.upserts.push({ table, payload });
      return list.map((r: any) => {
        const keyFields = ['tenant_id', 'profile_id', 'device_id', 'room_id', 'service_id', 'review_type', 'title'];
        const existing = rows.find(row =>
          keyFields.filter(k => k in r).every(k => row[k] === r[k])
        );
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
      state.updates.push({ table, payload });
      const matched = rows.filter(matches);
      for (const row of matched) Object.assign(row, payload);
      return matched;
    }
    return rows.filter(row => matches(row) && (!includeNullTenant || row.tenant_id === null || row.tenant_id !== undefined));
  }

  const chain: any = {
    select: () => chain,
    insert: (p: any) => { mode = 'insert'; payload = p; return chain; },
    upsert: (p: any) => { mode = 'upsert'; payload = p; return chain; },
    update: (p: any) => { mode = 'update'; payload = p; return chain; },
    delete: () => chain,
    eq: (k: string, v: any) => { filters.push([k, v]); return chain; },
    or: () => { includeNullTenant = true; return chain; },
    not: () => chain,
    neq: () => chain,
    gte: () => chain,
    lte: () => chain,
    in: () => chain,
    is: () => chain,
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

import { applyReviewItem } from '../services/review/apply.js';

const TENANT = 'tenant-a';

describe('applyReviewItem — new_service', () => {
  beforeEach(() => {
    state.tables = {};
    state.seq = 0;
    state.upserts = [];
    state.updates = [];
    state.tables.profiles = [
      { id: 'prof-teen', tenant_id: TENANT, name: 'Teen' },
      { id: 'prof-parent', tenant_id: TENANT, name: 'Parent' },
    ];
    state.tables.services = [];
    state.tables.ai_domain_suggestions = [{ id: 'sugg-1', tenant_id: TENANT, status: 'pending' }];
    state.tables.domain_clusters = [{ id: 'cluster-1', tenant_id: TENANT, status: 'ai_reviewed' }];
    state.tables.modes = [{ id: 'mode-1', tenant_id: TENANT, mode_type: 'bedtime', schedule_id: 'sched-bedtime' }];
    state.tables.schedules = [{ id: 'sched-bedtime', tenant_id: TENANT, enabled: true }];
  });

  it('creates the service with domains, tags, profile rules and marks the suggestion/cluster', async () => {
    const result = await applyReviewItem(TENANT, {
      review_type: 'new_service',
      data: {
        cluster_id: 'cluster-1',
        suggestion_id: 'sugg-1',
        domains: ['cdn.example.com', '*.example.com'],
        classification: {
          service_name: 'Example App',
          service_type: 'gaming',
          domain_patterns: ['*.example.com'],
          maturity_level: 3,
          risks: ['gaming', 'addictive_design'],
          confidence: 0.82,
          recommended_policy_by_profile: [
            { profile_name: 'Teen', suggested_policy: 'block', reason: 'Not for teens' },
            { profile_name: 'Parent', suggested_policy: 'allow', reason: 'Fine for parents' },
          ],
        },
      },
    });

    expect(result.applied).toBe(true);
    expect(result.action).toBe('created_service');
    expect(result.rules_created).toBe(2);

    const service = state.tables.services[0];
    expect(service.name).toBe('Example App');
    expect(service.tenant_id).toBe(TENANT);
    expect(service.category).toBe('gaming');
    expect(service.maturity_level).toBe(3);
    expect(service.source).toBe('ai');

    const domains = state.tables.service_domains.map((d: any) => d.domain_pattern).sort();
    expect(domains).toEqual(['*.example.com', 'cdn.example.com']);

    const tags = state.tables.service_risk_tags.map((t: any) => t.risk_tag).sort();
    expect(tags).toEqual(['addictive_design', 'gaming']);

    const rules = state.tables.profile_service_rules;
    expect(rules).toHaveLength(2);
    expect(rules.find((r: any) => r.profile_id === 'prof-teen')).toMatchObject({ policy: 'block', tenant_id: TENANT });
    expect(rules.find((r: any) => r.profile_id === 'prof-parent')).toMatchObject({ policy: 'allow', tenant_id: TENANT });

    expect(state.tables.ai_domain_suggestions[0]).toMatchObject({ id: 'sugg-1', status: 'approved' });
    expect(state.tables.domain_clusters[0]).toMatchObject({
      id: 'cluster-1',
      status: 'matched',
      matched_service_id: service.id,
    });
  });

  it('reuses an existing service with the same name', async () => {
    state.tables.services = [{ id: 'svc-existing', tenant_id: TENANT, name: 'Example App' }];

    const result = await applyReviewItem(TENANT, {
      review_type: 'new_service',
      data: {
        classification: {
          service_name: 'example app',
          service_type: 'gaming',
          maturity_level: 3,
          confidence: 0.9,
        },
      },
    });

    expect(result.applied).toBe(true);
    expect(result.service_id).toBe('svc-existing');
    expect(state.tables.services).toHaveLength(1);
  });

  it('uses the bedtime schedule for a schedule_only recommendation', async () => {
    await applyReviewItem(TENANT, {
      review_type: 'new_service',
      data: {
        classification: {
          service_name: 'Scheduled App',
          recommended_policy_by_profile: [
            { profile_name: 'Teen', suggested_policy: 'schedule_only' },
          ],
        },
      },
    });

    const rule = state.tables.profile_service_rules[0];
    expect(rule).toMatchObject({ policy: 'schedule_only', schedule_id: 'sched-bedtime' });
  });
});

describe('applyReviewItem — policy_suggestion', () => {
  beforeEach(() => {
    state.tables = {};
    state.seq = 0;
    state.upserts = [];
    state.updates = [];
    state.tables.devices = [{ id: 'dev-1', tenant_id: TENANT, name: 'Noa iPad' }];
    state.tables.modes = [{ id: 'mode-1', tenant_id: TENANT, mode_type: 'bedtime', schedule_id: 'sched-bedtime' }];
    state.tables.schedules = [{ id: 'sched-bedtime', tenant_id: TENANT, enabled: true }];
  });

  it('creates a device rule for a suggested block policy', async () => {
    const result = await applyReviewItem(TENANT, {
      review_type: 'policy_suggestion',
      data: { device_id: 'dev-1', service_id: 'svc-1', suggested_policy: 'block' },
    });

    expect(result.applied).toBe(true);
    expect(result.action).toBe('set_device_rule');
    expect(result.rules_created).toBe(1);
    expect(state.tables.device_service_rules[0]).toMatchObject({
      tenant_id: TENANT,
      device_id: 'dev-1',
      service_id: 'svc-1',
      policy: 'block',
      schedule_id: null,
    });
  });

  it('attaches the bedtime schedule for an add_to_bedtime_mode suggestion', async () => {
    const result = await applyReviewItem(TENANT, {
      review_type: 'policy_suggestion',
      data: { device_id: 'dev-1', service_id: 'svc-1', suggested_action: 'add_to_bedtime_mode' },
    });

    expect(result.applied).toBe(true);
    expect(state.tables.device_service_rules[0]).toMatchObject({
      policy: 'schedule_only',
      schedule_id: 'sched-bedtime',
    });
  });

  it('falls back to block when no schedule exists', async () => {
    state.tables.modes = [];
    state.tables.schedules = [];

    const result = await applyReviewItem(TENANT, {
      review_type: 'policy_suggestion',
      data: { device_id: 'dev-1', service_id: 'svc-1', suggested_policy: 'schedule_only' },
    });

    expect(result.applied).toBe(true);
    expect(state.tables.device_service_rules[0]).toMatchObject({ policy: 'block', schedule_id: null });
  });

  it('does not apply a rule for another family device', async () => {
    const result = await applyReviewItem(TENANT, {
      review_type: 'policy_suggestion',
      data: { device_id: 'dev-other', service_id: 'svc-1', suggested_policy: 'block' },
    });

    expect(result.applied).toBe(false);
    expect(state.tables.device_service_rules ?? []).toHaveLength(0);
  });

  it('does nothing for review types without a rule', async () => {
    const result = await applyReviewItem(TENANT, {
      review_type: 'new_device',
      data: { device_id: 'dev-1', suggested_action: 'assign_device' },
    });

    expect(result.applied).toBe(false);
    expect(result.action).toBe('none');
  });
});
