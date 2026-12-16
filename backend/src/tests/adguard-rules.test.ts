import { describe, it, expect, beforeEach } from 'vitest';
import { AdGuardClient } from '../services/adguard/client.js';

describe('AdGuardClient.buildRule', () => {
  let client: AdGuardClient;

  beforeEach(() => {
    // Set required env vars before instantiation
    process.env.ADGUARD_URL = 'http://localhost:3001';
    process.env.ADGUARD_USERNAME = 'admin';
    process.env.ADGUARD_PASSWORD = 'test';
    client = new AdGuardClient();
  });

  it('blocks a wildcard domain globally (no client)', () => {
    const rule = client.buildRule({ domain_pattern: '*.roblox.com', action: 'block' });
    expect(rule).toBe('||roblox.com^');
  });

  it('allows a wildcard domain globally', () => {
    const rule = client.buildRule({ domain_pattern: '*.youtube.com', action: 'allow' });
    expect(rule).toBe('@@||youtube.com^');
  });

  it('blocks a wildcard domain for a specific client', () => {
    const rule = client.buildRule({ domain_pattern: '*.tiktok.com', action: 'block', client_id: 'device_abc123' });
    expect(rule).toBe('||tiktok.com^$client=device_abc123');
  });

  it('allows a domain for a specific client', () => {
    const rule = client.buildRule({ domain_pattern: '*.netflix.com', action: 'allow', client_id: 'device_xyz' });
    expect(rule).toBe('@@||netflix.com^$client=device_xyz');
  });

  it('handles exact domain patterns (no wildcard)', () => {
    const rule = client.buildRule({ domain_pattern: 'discord.com', action: 'block' });
    expect(rule).toBe('||discord.com^');
  });

  it('strips trailing dot from domain', () => {
    const rule = client.buildRule({ domain_pattern: '*.google.com.', action: 'block' });
    expect(rule).toBe('||google.com^');
  });

  it('produces distinct rules for block vs allow', () => {
    const block = client.buildRule({ domain_pattern: '*.reddit.com', action: 'block' });
    const allow = client.buildRule({ domain_pattern: '*.reddit.com', action: 'allow' });
    expect(block).not.toBe(allow);
    expect(block.startsWith('||')).toBe(true);
    expect(allow.startsWith('@@')).toBe(true);
  });
});

describe('AdGuardClient.buildRuleSet', () => {
  let client: AdGuardClient;

  beforeEach(() => {
    process.env.ADGUARD_URL = 'http://localhost:3001';
    process.env.ADGUARD_USERNAME = 'admin';
    process.env.ADGUARD_PASSWORD = 'test';
    client = new AdGuardClient();
  });

  it('builds multiple rules from entries', () => {
    const rules = client.buildRuleSet([
      { domain_pattern: '*.roblox.com', policy: 'block', client_id: 'device_abc' },
      { domain_pattern: '*.rbxcdn.com', policy: 'block', client_id: 'device_abc' },
      { domain_pattern: '*.youtube.com', policy: 'allow' },
    ]);
    expect(rules).toHaveLength(3);
    expect(rules[0]).toBe('||roblox.com^$client=device_abc');
    expect(rules[1]).toBe('||rbxcdn.com^$client=device_abc');
    expect(rules[2]).toBe('@@||youtube.com^');
  });

  it('returns empty array for empty input', () => {
    expect(client.buildRuleSet([])).toEqual([]);
  });
});
