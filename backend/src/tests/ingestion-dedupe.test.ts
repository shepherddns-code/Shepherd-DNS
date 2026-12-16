import { describe, it, expect, beforeEach, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    upsertCalls: [] as { rows: any[]; opts: any }[],
    insertedIds: [{ id: 'q1' }] as any[],
    getQueryLogsCalls: 0,
  },
}));

function chainWith(data: any) {
  const chain: any = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq: () => chain,
    not: () => chain,
    in: () => chain,
    is: () => chain,
    limit: () => chain,
    order: () => chain,
    then: (resolve: any) => resolve({ data, error: null }),
  };
  return chain;
}

const entries = [
  { time: '2026-12-15T10:00:00.000Z', question: { name: 'example.com' }, client: 'device_a1', reason: 'Filtered' },
  { time: '2026-12-15T10:00:00.000Z', question: { name: 'example.com' }, client: 'device_a1', reason: 'Filtered' },
];

vi.mock('../lib/supabase.js', () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      if (table === 'dns_queries') {
        const chain: any = {
          upsert: (rows: any[], opts: any) => {
            state.upsertCalls.push({ rows, opts });
            return chain;
          },
          select: () => chain,
          then: (resolve: any) => resolve({ data: state.insertedIds, error: null }),
        };
        return chain;
      }
      if (table === 'devices' || table === 'service_domains') return chainWith([]);
      return chainWith(null);
    },
  }),
  getUserClient: () => ({ from: (table: string) => chainWith(null) }),
}));

vi.mock('../services/adguard/client.js', () => ({
  getAdGuardClient: () => ({
    getQueryLogs: async () => {
      state.getQueryLogsCalls++;
      return entries;
    },
  }),
}));

import { LogIngestionService } from '../services/adguard/ingestion.js';

describe('DNS log ingestion dedupe', () => {
  beforeEach(() => {
    state.upsertCalls.length = 0;
    state.insertedIds = [{ id: 'q1' }];
    state.getQueryLogsCalls = 0;
  });

  it('upserts log rows and ignores duplicates', async () => {
    const result = await new LogIngestionService().run('tenant-a');

    expect(state.upsertCalls).toHaveLength(1);
    const { rows, opts } = state.upsertCalls[0];
    expect(rows).toHaveLength(2);
    expect(opts).toEqual({
      onConflict: 'tenant_id,timestamp,domain,client_id,device_id,action',
      ignoreDuplicates: true,
    });
    // Only the rows AdGuard actually accepted are counted
    expect(result.ingested).toBe(1);
  });
});
