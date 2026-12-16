import axios, { AxiosInstance } from 'axios';
import { logger } from '../../lib/logger.js';
import { AdGuardQueryLog, AdGuardQueryEntry } from '../../types/index.js';

/**
 * AdGuardClient
 *
 * All communication with AdGuard Home goes through this class.
 * The rest of the backend never calls AdGuard directly — this is the
 * adapter layer so we can swap DNS engines later without touching routes.
 */
export class AdGuardClient {
  private http: AxiosInstance;
  private baseUrl: string;

  constructor() {
    this.baseUrl = process.env.ADGUARD_URL ?? 'http://localhost:3001';
    const username = process.env.ADGUARD_USERNAME ?? 'admin';
    const password = process.env.ADGUARD_PASSWORD ?? 'changeme';

    this.http = axios.create({
      baseURL: this.baseUrl,
      auth: { username, password },
      timeout: 10_000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // ── Status ──────────────────────────────────────────────────

  async getStatus(): Promise<{ running: boolean; version: string; dns_addresses: string[] }> {
    const res = await this.http.get('/control/status');
    return {
      running: res.data.running ?? false,
      version: res.data.version ?? 'unknown',
      dns_addresses: res.data.dns_addresses ?? [],
    };
  }

  async testConnection(): Promise<boolean> {
    try {
      await this.getStatus();
      return true;
    } catch {
      return false;
    }
  }

  // ── Query Logs ──────────────────────────────────────────────

  /**
   * Pull recent DNS query logs from AdGuard Home.
   * AdGuard returns logs newest-first.
   */
  async getQueryLogs(params: {
    limit?: number;
    older_than?: string; // ISO timestamp — fetch logs older than this
    client_id?: string;
  } = {}): Promise<AdGuardQueryEntry[]> {
    const query: Record<string, string | number> = {
      limit: params.limit ?? parseInt(process.env.ADGUARD_LOG_LIMIT ?? '500'),
    };
    if (params.older_than) query.older_than = params.older_than;
    if (params.client_id) query.client_id = params.client_id;

    const res = await this.http.get<AdGuardQueryLog>('/control/querylog', { params: query });
    return res.data.data ?? [];
  }

  // ── Filtering Rules ─────────────────────────────────────────

  /**
   * Get current custom filtering rules from AdGuard.
   */
  async getFilteringRules(): Promise<string[]> {
    const res = await this.http.get('/control/filtering/status');
    return res.data.user_rules ?? [];
  }

  /**
   * Replace ALL custom filtering rules.
   * We manage the full rule set, not individual rules.
   * This keeps AdGuard and our DB in sync reliably.
   */
  async setFilteringRules(rules: string[]): Promise<void> {
    await this.http.post('/control/filtering/set_rules', { rules });
    logger.info({ count: rules.length }, 'AdGuard filtering rules updated');
  }

  /**
   * Append new rules to existing rules (for incremental updates).
   */
  async appendFilteringRules(newRules: string[]): Promise<void> {
    const existing = await this.getFilteringRules();
    const merged = Array.from(new Set([...existing, ...newRules]));
    await this.setFilteringRules(merged);
  }

  // ── Clients ─────────────────────────────────────────────────

  /**
   * Get all known clients registered in AdGuard.
   */
  async getClients(): Promise<AdGuardClientRecord[]> {
    const res = await this.http.get('/control/clients');
    return res.data.clients ?? [];
  }

  /**
   * Add or update a client in AdGuard Home.
   * We create one client per device so we can apply per-device rules.
   */
  async upsertClient(client: AdGuardClientRecord): Promise<void> {
    const existing = await this.getClients();
    const exists = existing.find(c => c.ids.some(id => client.ids.includes(id)));

    if (exists) {
      // Keep the existing name: AdGuard matches the client by `name`.
      await this.http.post('/control/clients/update', {
        name: exists.name,
        data: { ...client, name: exists.name },
      });
    } else {
      await this.http.post('/control/clients/add', client);
    }
  }

  /**
   * Delete a client from AdGuard.
   */
  async deleteClient(clientName: string): Promise<void> {
    await this.http.post('/control/clients/delete', { name: clientName });
  }

  /**
   * Delete the client that owns the given client ID (IP, MAC or custom id).
   */
  async deleteClientByClientId(clientId: string): Promise<void> {
    const existing = await this.getClients();
    const match = existing.find(c => c.ids?.includes(clientId));
    if (match) await this.deleteClient(match.name);
  }

  // ── Safe Browsing / Safe Search ─────────────────────────────

  async setSafeBrowsing(enabled: boolean): Promise<void> {
    await this.http.post('/control/safebrowsing/' + (enabled ? 'enable' : 'disable'));
  }

  async setSafeSearch(enabled: boolean): Promise<void> {
    await this.http.post('/control/safesearch/' + (enabled ? 'enable' : 'disable'));
  }

  // ── DNS Rule Translation ─────────────────────────────────────

  /**
   * Convert a parent-friendly rule into AdGuard filter syntax.
   *
   * Examples:
   *   block("*.roblox.com")         → "||roblox.com^"
   *   block("*.roblox.com", client) → "||roblox.com^$client=device_a92lm"
   *   allow("*.roblox.com", client) → "@@||roblox.com^$client=device_a92lm"
   */
  buildRule(params: {
    domain_pattern: string;
    action: 'block' | 'allow';
    client_id?: string;
  }): string {
    // Convert wildcard pattern to AdGuard domain
    const domain = params.domain_pattern
      .replace(/^\*\./, '') // strip leading *.
      .replace(/\.$/, '');  // strip trailing dot

    const prefix = params.action === 'allow' ? '@@||' : '||';
    const suffix = params.client_id
      ? `^$client=${params.client_id}`
      : '^';

    return `${prefix}${domain}${suffix}`;
  }

  /**
   * Build a complete rule set for a device from its service rules.
   * Returns AdGuard-formatted rule strings.
   */
  buildRuleSet(entries: RuleEntry[]): string[] {
    return entries.map(e =>
      this.buildRule({
        domain_pattern: e.domain_pattern,
        action: e.policy === 'allow' ? 'allow' : 'block',
        client_id: e.client_id,
      })
    );
  }
}

export interface AdGuardClientRecord {
  name: string;
  ids: string[]; // IP, MAC, or client ID
  tags: string[];
  blocked_services: string[];
  upstreams: string[];
  use_global_settings: boolean;
  use_global_blocked_services: boolean;
  filtering_enabled: boolean;
  parental_enabled: boolean;
  safebrowsing_enabled: boolean;
  safesearch_enabled: boolean;
}

export interface RuleEntry {
  domain_pattern: string;
  policy: 'allow' | 'block';
  client_id?: string;
}

// Singleton
let _client: AdGuardClient | null = null;
export function getAdGuardClient(): AdGuardClient {
  if (!_client) _client = new AdGuardClient();
  return _client;
}
