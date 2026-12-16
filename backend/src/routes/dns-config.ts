import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.js';
import { getAdGuardClient } from '../services/adguard/client.js';
import { getUserClient } from '../lib/supabase.js';
import { familyDohUrl, familyDotHostname } from '../lib/dns-urls.js';

/**
 * /api/dns-config
 *
 * Returns the real DNS addresses for this tenant to display in
 * setup instructions across the dashboard.
 *
 * Keeps DNS addresses out of env vars on the frontend — they're
 * fetched fresh from AdGuard and stored per-tenant.
 */
export async function dnsConfigRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  // GET /api/dns-config — tenant's DNS addresses and DoH/DoT URLs
  app.get('/', async (req, reply) => {
    const db = getUserClient(req.accessToken);

    // Get tenant record (includes per-tenant DNS config if set)
    const { data: tenant } = await db
      .from('tenants')
      .select('id, primary_dns, secondary_dns, doh_url, dot_hostname')
      .eq('id', req.auth.tenant_id)
      .single();

    // URLs always come from the shared helper, so an old stored format is fixed.
    const dohUrl = familyDohUrl();
    const dotHostname = familyDotHostname();
    const familyToken = req.auth.tenant_id.replace(/-/g, '').slice(0, 8);

    // If tenant has explicit DNS config, return it
    if (tenant?.primary_dns) {
      if (tenant.doh_url !== dohUrl || tenant.dot_hostname !== dotHostname) {
        await db.from('tenants')
          .update({ doh_url: dohUrl, dot_hostname: dotHostname })
          .eq('id', req.auth.tenant_id);
      }
      return {
        data: {
          primary_dns:   tenant.primary_dns,
          secondary_dns: tenant.secondary_dns ?? tenant.primary_dns,
          doh_url:       dohUrl,
          dot_hostname:  dotHostname,
          family_token:  familyToken,
        },
        error: null,
      };
    }

    // Otherwise derive from AdGuard + env vars

    let adguardAddresses: string[] = [];
    try {
      const adguard = getAdGuardClient();
      const status = await adguard.getStatus();
      adguardAddresses = status.dns_addresses ?? [];
    } catch {
      // AdGuard unreachable — fall back to env vars
    }

    const primaryDns =
      process.env.PRIMARY_DNS ??
      adguardAddresses.find(a => !a.includes(':')) ?? // prefer IPv4
      adguardAddresses[0] ??
      'Not configured';

    const secondaryDns = process.env.SECONDARY_DNS ?? primaryDns;

    // Persist so future calls are consistent
    await db.from('tenants').update({
      primary_dns:  primaryDns,
      secondary_dns: secondaryDns,
      doh_url:      dohUrl,
      dot_hostname: dotHostname,
    }).eq('id', req.auth.tenant_id);

    return {
      data: {
        primary_dns:   primaryDns,
        secondary_dns: secondaryDns,
        doh_url:       dohUrl,
        dot_hostname:  dotHostname,
        family_token:  familyToken,
      },
      error: null,
    };
  });
}
