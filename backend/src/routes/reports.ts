import { FastifyInstance } from 'fastify';
import { getUserClient, getAdminClient } from '../lib/supabase.js';
import { authMiddleware } from '../middleware/auth.js';

export async function reportsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  // GET /api/reports/weekly — structured weekly summary
  app.get('/weekly', async (req) => {
    const db = getUserClient(req.accessToken);
    const tenantId = req.auth.tenant_id;

    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - 7);
    weekStart.setHours(0, 0, 0, 0);

    // Total and blocked counts
    const { data: allQueries } = await db
      .from('dns_queries')
      .select('action, matched_service_id, device_id, timestamp')
      .eq('tenant_id', tenantId)
      .gte('timestamp', weekStart.toISOString());

    const queries = allQueries ?? [];
    const total = queries.length;
    const blocked = queries.filter((q: any) => q.action === 'blocked').length;
    const allowed = total - blocked;

    // Top services by request count
    const serviceCounts: Record<string, number> = {};
    for (const q of queries) {
      if (q.matched_service_id) {
        serviceCounts[q.matched_service_id] = (serviceCounts[q.matched_service_id] ?? 0) + 1;
      }
    }

    const topServiceIds = Object.entries(serviceCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id]) => id);

    const { data: topServices } = topServiceIds.length
      ? await db.from('services').select('id, name, category').in('id', topServiceIds)
      : { data: [] };

    const topServicesWithCounts = (topServices ?? []).map((s: any) => ({
      ...s,
      count: serviceCounts[s.id] ?? 0,
    })).sort((a: any, b: any) => b.count - a.count);

    // Top blocked services
    const blockedCounts: Record<string, number> = {};
    for (const q of queries.filter((q: any) => q.action === 'blocked')) {
      if (q.matched_service_id) {
        blockedCounts[q.matched_service_id] = (blockedCounts[q.matched_service_id] ?? 0) + 1;
      }
    }

    const topBlockedIds = Object.entries(blockedCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id);

    const { data: topBlocked } = topBlockedIds.length
      ? await db.from('services').select('id, name, category').in('id', topBlockedIds)
      : { data: [] };

    const topBlockedWithCounts = (topBlocked ?? []).map((s: any) => ({
      ...s,
      count: blockedCounts[s.id] ?? 0,
    })).sort((a: any, b: any) => b.count - a.count);

    // Most active devices
    const deviceCounts: Record<string, number> = {};
    for (const q of queries) {
      if (q.device_id) {
        deviceCounts[q.device_id] = (deviceCounts[q.device_id] ?? 0) + 1;
      }
    }

    const topDeviceIds = Object.entries(deviceCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id);

    const { data: topDevices } = topDeviceIds.length
      ? await db.from('devices').select('id, name, device_type').in('id', topDeviceIds)
      : { data: [] };

    const topDevicesWithCounts = (topDevices ?? []).map((d: any) => ({
      ...d,
      count: deviceCounts[d.id] ?? 0,
    })).sort((a: any, b: any) => b.count - a.count);

    // New services detected this week
    const { data: newServices } = await db
      .from('services')
      .select('id, name, category, maturity_level, source')
      .eq('tenant_id', tenantId)
      .gte('created_at', weekStart.toISOString());

    // Pending review count
    const { count: reviewCount } = await db
      .from('parent_review_queue')
      .select('id', { count: 'exact' })
      .eq('tenant_id', tenantId)
      .eq('status', 'pending');

    return {
      data: {
        period: {
          start: weekStart.toISOString(),
          end: now.toISOString(),
        },
        summary: {
          total_requests: total,
          blocked,
          allowed,
          block_rate: total > 0 ? blocked / total : 0,
        },
        top_services:   topServicesWithCounts,
        top_blocked:    topBlockedWithCounts,
        top_devices:    topDevicesWithCounts,
        new_services:   newServices ?? [],
        review_pending: reviewCount ?? 0,
      },
      error: null,
    };
  });

  // GET /api/reports/audit — recent admin actions (owner/admin only)
  app.get('/audit', async (req, reply) => {
    if (!['owner', 'admin'].includes(req.auth.role)) {
      return reply.status(403).send({ data: null, error: { code: 'FORBIDDEN', message: 'Admin required' } });
    }

    const db = getUserClient(req.accessToken);
    const { data } = await db
      .from('audit_log')
      .select('*')
      .eq('tenant_id', req.auth.tenant_id)
      .order('created_at', { ascending: false })
      .limit(100);

    return { data, error: null };
  });
}
