// DNS-over-HTTPS and DNS-over-TLS addresses served by AdGuard Home.
//
// AdGuard Home serves DoH at /dns-query. For per-device identification it
// accepts a persistent client's ClientID in the URL path:
//   https://<base>/dns-query/<ClientID>
// For DoT, AdGuard matches the ClientID in the TLS server name (SNI):
//   <ClientID>.<base>   (needs a wildcard certificate for *.<base>)
// There is no nested /f/<family>/d/<device> path in AdGuard Home.

export function dnsBaseDomain(): string {
  return process.env.DNS_BASE_DOMAIN ?? 'dns.shepherddns.com';
}

/** True when the base includes a port, such as a tunnel URL on :10000. */
function hasPort(base: string): boolean {
  return /:\d+$/.test(base);
}

/** Family-wide DoH URL: the plain AdGuard endpoint (clients matched by IP). */
export function familyDohUrl(base: string = dnsBaseDomain()): string {
  return `https://${base}/dns-query`;
}

/** Family-wide DoT hostname. Empty when only a port tunnel (DoH) is configured. */
export function familyDotHostname(base: string = dnsBaseDomain()): string {
  return hasPort(base) ? '' : base;
}

/** Device DoH URL with the device's AdGuard ClientID in the path. */
export function deviceDohUrl(clientId: string, base: string = dnsBaseDomain()): string {
  return `https://${base}/dns-query/${encodeURIComponent(clientId)}`;
}

/** Device DoT hostname with the device's AdGuard ClientID as server name. */
export function deviceDotHostname(clientId: string, base: string = dnsBaseDomain()): string {
  if (hasPort(base)) return '';
  return `${clientId}.${base}`;
}
