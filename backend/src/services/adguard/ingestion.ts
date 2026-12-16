import { getAdGuardClient } from './client.js';
import { getAdminClient } from '../../lib/supabase.js';
import { extractRootDomain, domainMatchesPattern, mapAdGuardReason } from '../../lib/domains.js';
import { logger } from '../../lib/logger.js';
import { AdGuardQueryEntry } from '../../types/index.js';

/**
 * LogIngestionService
 *
 * Pulls DNS query logs from AdGuard Home, matches domains to known services,
 * stores raw queries in Supabase, and builds domain clusters for AI review.
 *
 * This runs on a cron schedule — it never blocks DNS decisions.
 */
export class LogIngestionService {
  private lastPollTimestamp: string | null = null;

  async run(tenantId: string): Promise<{ ingested: number; clustered: number }> {
    logger.debug({ tenantId }, 'Starting log ingestion');

    const adguard = getAdGuardClient();
    const db = getAdminClient();

    // Pull logs from AdGuard
    const entries = await adguard.getQueryLogs({
      limit: parseInt(process.env.ADGUARD_LOG_LIMIT ?? '500'),
      older_than: this.lastPollTimestamp ?? undefined,
    });

    if (!entries.length) {
      logger.debug({ tenantId }, 'No new DNS log entries');
      return { ingested: 0, clustered: 0 };
    }

    // Track newest timestamp for next poll
    this.lastPollTimestamp = entries[0]?.time ?? null;

    // Load all known devices for this tenant (for client_id → device_id mapping)
    const { data: devices } = await db
      .from('devices')
      .select('id, client_id, dns_identity')
      .eq('tenant_id', tenantId);

    const deviceMap = new Map<string, string>(); // client_id → device_id
    for (const d of devices ?? []) {
      if (d.client_id) deviceMap.set(d.client_id, d.id);
      if (d.dns_identity) deviceMap.set(d.dns_identity, d.id);
    }

    // Load all known service domains for fast matching
    const { data: serviceDomains } = await db
      .from('service_domains')
      .select('service_id, domain_pattern, match_type');

    // Process entries in batches of 200
    const batchSize = 200;
    let totalIngested = 0;

    for (let i = 0; i < entries.length; i += batchSize) {
      const batch = entries.slice(i, i + batchSize);
      const rows = batch.map(entry => processEntry(entry, tenantId, deviceMap, serviceDomains ?? []));
      const validRows = rows.filter(r => r !== null) as DnsQueryRow[];

      if (validRows.length) {
        // Skip rows AdGuard already gave us on an earlier poll (unique key from
        // migration 005). DO NOTHING also ignores duplicates inside the batch.
        const { data: inserted, error } = await db
          .from('dns_queries')
          .upsert(validRows, {
            onConflict: 'tenant_id,timestamp,domain,client_id,device_id,action',
            ignoreDuplicates: true,
          })
          .select('id');
        if (error) logger.error({ error }, 'Failed to insert DNS queries batch');
        else totalIngested += inserted?.length ?? 0;
      }
    }

    // Update last_seen_at on devices
    await updateDeviceLastSeen(tenantId, entries, deviceMap);

    // Build domain clusters for unknown domains
    const clustered = await buildDomainClusters(tenantId, entries, deviceMap, serviceDomains ?? []);

    logger.info({ tenantId, ingested: totalIngested, clustered }, 'Log ingestion complete');
    return { ingested: totalIngested, clustered };
  }
}

// ── Helpers ────────────────────────────────────────────────────

interface DnsQueryRow {
  tenant_id: string;
  device_id: string | null;
  client_id: string | null;
  domain: string;
  root_domain: string;
  matched_service_id: string | null;
  action: 'allowed' | 'blocked' | 'filtered';
  reason: string | null;
  timestamp: string;
  raw_data: Record<string, unknown>;
}

interface ServiceDomainRow {
  service_id: string;
  domain_pattern: string;
  match_type: string;
}

function processEntry(
  entry: AdGuardQueryEntry,
  tenantId: string,
  deviceMap: Map<string, string>,
  serviceDomains: ServiceDomainRow[]
): DnsQueryRow | null {
  const domain = entry.question?.name;
  if (!domain) return null;

  const clientId = entry.client ?? null;
  const deviceId = clientId ? (deviceMap.get(clientId) ?? null) : null;
  const rootDomain = extractRootDomain(domain);
  const matchedServiceId = matchDomainToService(domain, serviceDomains);

  const action = mapAdGuardReason(entry.reason);

  return {
    tenant_id: tenantId,
    device_id: deviceId,
    client_id: clientId,
    domain: domain.toLowerCase(),
    root_domain: rootDomain,
    matched_service_id: matchedServiceId,
    action,
    reason: entry.reason ?? null,
    timestamp: entry.time,
    raw_data: entry as unknown as Record<string, unknown>,
  };
}

function matchDomainToService(domain: string, serviceDomains: ServiceDomainRow[]): string | null {
  const lowerDomain = domain.toLowerCase();
  for (const sd of serviceDomains) {
    if (domainMatchesPattern(lowerDomain, sd.domain_pattern)) {
      return sd.service_id;
    }
  }
  return null;
}

async function updateDeviceLastSeen(
  tenantId: string,
  entries: AdGuardQueryEntry[],
  deviceMap: Map<string, string>
): Promise<void> {
  const db = getAdminClient();
  const seen = new Map<string, string>(); // device_id → latest timestamp

  for (const entry of entries) {
    const clientId = entry.client;
    if (!clientId) continue;
    const deviceId = deviceMap.get(clientId);
    if (!deviceId) continue;
    const existing = seen.get(deviceId);
    if (!existing || entry.time > existing) {
      seen.set(deviceId, entry.time);
    }
  }

  for (const [deviceId, timestamp] of seen) {
    await db
      .from('devices')
      .update({ last_seen_at: timestamp, status: 'active' })
      .eq('id', deviceId)
      .eq('tenant_id', tenantId);
  }
}

async function buildDomainClusters(
  tenantId: string,
  entries: AdGuardQueryEntry[],
  deviceMap: Map<string, string>,
  serviceDomains: ServiceDomainRow[]
): Promise<number> {
  const db = getAdminClient();

  // Group unknown domains by root_domain + device_id
  const clusterMap = new Map<string, { root: string; domains: Set<string>; deviceId: string | null; lastSeen: string }>();

  for (const entry of entries) {
    const domain = entry.question?.name?.toLowerCase();
    if (!domain) continue;

    // Skip if already matched to a known service
    const alreadyMatched = matchDomainToService(domain, serviceDomains);
    if (alreadyMatched) continue;

    const rootDomain = extractRootDomain(domain);
    const clientId = entry.client ?? null;
    const deviceId = clientId ? (deviceMap.get(clientId) ?? null) : null;
    const key = `${rootDomain}::${deviceId ?? 'unknown'}`;

    const existing = clusterMap.get(key);
    if (existing) {
      existing.domains.add(domain);
      if (entry.time > existing.lastSeen) existing.lastSeen = entry.time;
    } else {
      clusterMap.set(key, {
        root: rootDomain,
        domains: new Set([domain]),
        deviceId,
        lastSeen: entry.time,
      });
    }
  }

  // Skip tiny clusters (likely just one noisy domain, not a real service)
  const MIN_CLUSTER_SIZE = 2;
  let upserted = 0;

  for (const [, cluster] of clusterMap) {
    if (cluster.domains.size < MIN_CLUSTER_SIZE) continue;

    // Upsert cluster — update if exists, insert if new
    const { error } = await db.from('domain_clusters').upsert(
      {
        tenant_id: tenantId,
        device_id: cluster.deviceId,
        root_domain: cluster.root,
        domains: Array.from(cluster.domains),
        status: 'pending',
        last_seen_at: cluster.lastSeen,
        first_seen_at: cluster.lastSeen,
      },
      {
        onConflict: 'tenant_id,root_domain,device_id',
        ignoreDuplicates: false,
      }
    );

    if (!error) upserted++;
  }

  return upserted;
}

// Singleton
let _service: LogIngestionService | null = null;
export function getLogIngestionService(): LogIngestionService {
  if (!_service) _service = new LogIngestionService();
  return _service;
}
