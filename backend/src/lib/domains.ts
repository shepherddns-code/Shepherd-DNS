// Shared domain helpers used by log ingestion and by tests.

export function extractRootDomain(domain: string): string {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  return parts.slice(-2).join('.');
}

export function domainMatchesPattern(domain: string, pattern: string): boolean {
  const lowerDomain = domain.toLowerCase();
  const lower = pattern.toLowerCase();
  if (lower.startsWith('*.')) {
    const base = lower.slice(2);
    return lowerDomain === base || lowerDomain.endsWith('.' + base);
  }
  return lowerDomain === lower;
}

export function mapAdGuardReason(reason: string | undefined): 'allowed' | 'blocked' | 'filtered' {
  if (!reason) return 'allowed';
  const r = reason.toLowerCase();
  // Must be explicitly blocked — "notfiltered" should NOT match
  if ((r.includes('block') || r.startsWith('filter')) && !r.startsWith('not')) return 'blocked';
  if (r.includes('safe') || r.includes('rewrite')) return 'filtered';
  return 'allowed';
}
