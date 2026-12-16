import { describe, it, expect } from 'vitest';
import { extractRootDomain, domainMatchesPattern, mapAdGuardReason } from '../lib/domains.js';

// ── Root domain extraction ──────────────────────────────────────

describe('extractRootDomain', () => {
  it('returns 2-part domain as-is', () => {
    expect(extractRootDomain('roblox.com')).toBe('roblox.com');
  });

  it('extracts root from subdomain', () => {
    expect(extractRootDomain('apis.roblox.com')).toBe('roblox.com');
    expect(extractRootDomain('assetgame.roblox.com')).toBe('roblox.com');
    expect(extractRootDomain('cdn.tiktok.com')).toBe('tiktok.com');
  });

  it('handles deeply nested subdomains', () => {
    expect(extractRootDomain('a.b.c.youtube.com')).toBe('youtube.com');
  });

  it('handles single-part domain', () => {
    expect(extractRootDomain('localhost')).toBe('localhost');
  });
});

// ── Domain pattern matching ────────────────────────────────────

describe('domainMatchesPattern', () => {
  it('matches exact domain', () => {
    expect(domainMatchesPattern('roblox.com', 'roblox.com')).toBe(true);
  });

  it('does not match different domain', () => {
    expect(domainMatchesPattern('youtube.com', 'roblox.com')).toBe(false);
  });

  it('matches wildcard subdomain', () => {
    expect(domainMatchesPattern('apis.roblox.com', '*.roblox.com')).toBe(true);
    expect(domainMatchesPattern('cdn.roblox.com', '*.roblox.com')).toBe(true);
  });

  it('matches apex with wildcard pattern', () => {
    expect(domainMatchesPattern('roblox.com', '*.roblox.com')).toBe(true);
  });

  it('does not match unrelated domain with wildcard', () => {
    expect(domainMatchesPattern('notroblox.com', '*.roblox.com')).toBe(false);
    expect(domainMatchesPattern('evil-roblox.com', '*.roblox.com')).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(domainMatchesPattern('ROBLOX.COM', '*.roblox.com')).toBe(true);
    expect(domainMatchesPattern('APIs.Roblox.COM', '*.roblox.com')).toBe(true);
  });

  it('handles deeply nested subdomain with wildcard', () => {
    expect(domainMatchesPattern('a.b.roblox.com', '*.roblox.com')).toBe(true);
  });
});

// ── AdGuard reason mapping ─────────────────────────────────────

describe('mapAdGuardReason', () => {
  it('maps blocked reasons correctly', () => {
    expect(mapAdGuardReason('FilteredBlockList')).toBe('blocked');
    expect(mapAdGuardReason('Blocked')).toBe('blocked');
    expect(mapAdGuardReason('BlockedService')).toBe('blocked');
  });

  it('maps safe/rewrite reasons to filtered', () => {
    expect(mapAdGuardReason('SafeBrowsing')).toBe('filtered');
    expect(mapAdGuardReason('Rewrite')).toBe('filtered');
  });

  it('defaults to allowed', () => {
    expect(mapAdGuardReason('NotFiltered')).toBe('allowed');
    expect(mapAdGuardReason(undefined)).toBe('allowed');
    expect(mapAdGuardReason('')).toBe('allowed');
  });
});
