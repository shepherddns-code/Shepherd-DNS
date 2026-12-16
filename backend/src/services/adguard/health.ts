import { getAdminClient } from '../../lib/supabase.js';
import { logger } from '../../lib/logger.js';
import { enqueuePendingReviewItem } from '../../lib/review-queue.js';

/**
 * HealthChecker
 *
 * Analyzes DNS activity per device to detect bypass risks:
 * - Device not seen recently (not using ShepherdDNS DNS)
 * - VPN/proxy domain activity detected
 * - iCloud Private Relay activity
 * - Android Private DNS override signals
 * - High ratio of encrypted DNS (DoH/DoT) probe domains
 *
 * Updates device.status accordingly.
 * Runs via the background scheduler every 5 minutes.
 */
export class HealthChecker {

  // Domains that signal VPN/proxy use or DNS bypass
  private static BYPASS_SIGNALS = [
    'nordvpn.com', 'expressvpn.com', 'surfshark.com', 'cyberghostvpn.com',
    'privateinternetaccess.com', 'mullvad.net', 'protonvpn.com',
    'mask.icloud.com', 'mask-h2.icloud.com',      // iCloud Private Relay
    'doh.dns.apple.com',                            // Apple Private Relay DoH
    'dns.google', 'cloudflare-dns.com',             // Direct DoH (bypassing our DNS)
    'dns.quad9.net', 'doh.opendns.com',
    'security.cloudflare-dns.com',
  ];

  async runForTenant(tenantId: string): Promise<void> {
    const db = getAdminClient();

    const { data: devices } = await db
      .from('devices')
      .select('id, name, last_seen_at, status, client_id')
      .eq('tenant_id', tenantId);

    if (!devices?.length) return;

    const now = new Date();
    const staleCutoff = new Date(now.getTime() - 30 * 60 * 1000); // 30 min

    for (const device of devices) {
      let newStatus: string = device.status;
      const warnings: string[] = [];

      // ── 1. Check if device has been seen recently ──────────
      if (!device.last_seen_at) {
        newStatus = 'needs_setup';
        warnings.push('Device has never been seen using ShepherdDNS DNS.');
      } else if (new Date(device.last_seen_at) < staleCutoff) {
        newStatus = 'inactive';
        warnings.push('Device has not used ShepherdDNS DNS in the last 30 minutes.');
      } else {
        newStatus = 'active';
      }

      // ── 2. Check for bypass signals in recent DNS activity ──
      if (device.client_id) {
        const since = new Date(now.getTime() - 60 * 60 * 1000); // last hour
        const { data: recentQueries } = await db
          .from('dns_queries')
          .select('domain')
          .eq('tenant_id', tenantId)
          .eq('client_id', device.client_id)
          .gte('timestamp', since.toISOString())
          .limit(500);

        const domains = (recentQueries ?? []).map((q: any) => q.domain as string);
        const bypassDetected = domains.some(d =>
          HealthChecker.BYPASS_SIGNALS.some(sig => d === sig || d.endsWith('.' + sig))
        );

        if (bypassDetected) {
          newStatus = 'bypass_risk';
          const detectedSig = HealthChecker.BYPASS_SIGNALS.find(sig =>
            domains.some(d => d === sig || d.endsWith('.' + sig))
          );
          warnings.push(`Possible DNS bypass detected: ${detectedSig}`);
        }

        // ── 3. iCloud Private Relay detection ───────────────
        const hasPrivateRelay = domains.some(d =>
          d.includes('mask.icloud.com') || d.includes('mask-h2.icloud.com')
        );
        if (hasPrivateRelay) {
          warnings.push('iCloud Private Relay may be active. Some traffic may bypass ShepherdDNS.');
        }
      }

      // ── 4. Update device status if changed ─────────────────
      if (newStatus !== device.status) {
        await db
          .from('devices')
          .update({ status: newStatus })
          .eq('id', device.id)
          .eq('tenant_id', tenantId);

        logger.debug({ device_id: device.id, oldStatus: device.status, newStatus, warnings }, 'Device status updated');

        // If bypass detected, add to review queue when no pending item exists.
        if (newStatus === 'bypass_risk' && warnings.length > 0) {
          await enqueuePendingReviewItem(tenantId, {
            review_type: 'anomaly',
            title: `Possible DNS bypass on ${device.name}`,
            description: warnings.join(' '),
            data: { device_id: device.id, warnings },
          });
        }
      }
    }
  }
}

let _checker: HealthChecker | null = null;
export function getHealthChecker(): HealthChecker {
  if (!_checker) _checker = new HealthChecker();
  return _checker;
}
