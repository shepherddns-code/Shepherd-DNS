import { describe, it, expect, afterEach } from 'vitest';
import {
  dnsBaseDomain,
  familyDohUrl,
  familyDotHostname,
  deviceDohUrl,
  deviceDotHostname,
} from '../lib/dns-urls.js';

const originalBase = process.env.DNS_BASE_DOMAIN;

afterEach(() => {
  if (originalBase === undefined) delete process.env.DNS_BASE_DOMAIN;
  else process.env.DNS_BASE_DOMAIN = originalBase;
});

describe('DNS URL helpers — AdGuard Home format', () => {
  it('uses DNS_BASE_DOMAIN and falls back to dns.shepherddns.com', () => {
    process.env.DNS_BASE_DOMAIN = 'dns.example.test';
    expect(dnsBaseDomain()).toBe('dns.example.test');
    delete process.env.DNS_BASE_DOMAIN;
    expect(dnsBaseDomain()).toBe('dns.shepherddns.com');
  });

  it('builds the family-wide DoH URL and DoT hostname', () => {
    process.env.DNS_BASE_DOMAIN = 'dns.example.test';
    expect(familyDohUrl()).toBe('https://dns.example.test/dns-query');
    expect(familyDotHostname()).toBe('dns.example.test');
  });

  it('builds the device DoH URL with the ClientID in the path', () => {
    process.env.DNS_BASE_DOMAIN = 'dns.example.test';
    expect(deviceDohUrl('device_abc123')).toBe('https://dns.example.test/dns-query/device_abc123');
    expect(deviceDohUrl('device_abc123')).not.toContain('/f/');
    expect(deviceDohUrl('device_abc123')).not.toContain('/d/');
  });

  it('builds the device DoT hostname with the ClientID as server name', () => {
    process.env.DNS_BASE_DOMAIN = 'dns.example.test';
    expect(deviceDotHostname('device_abc123')).toBe('device_abc123.dns.example.test');
  });

  it('keeps the DoH port and hides DoT when DNS_BASE_DOMAIN has a port', () => {
    process.env.DNS_BASE_DOMAIN = 'tunnel.example.test:10000';
    expect(familyDohUrl()).toBe('https://tunnel.example.test:10000/dns-query');
    expect(deviceDohUrl('device_abc123')).toBe('https://tunnel.example.test:10000/dns-query/device_abc123');
    expect(familyDotHostname()).toBe('');
    expect(deviceDotHostname('device_abc123')).toBe('');
  });
});
