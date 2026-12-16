import cron from 'node-cron';
import { getAdminClient } from '../../lib/supabase.js';
import { getLogIngestionService } from '../adguard/ingestion.js';
import { getAiWorker } from '../ai/worker.js';
import { getRuleSyncService } from '../adguard/sync.js';
import { getHealthChecker } from '../adguard/health.js';
import { getRecommendationEngine } from '../rules/recommendations.js';
import { recalculateAllUsage } from '../limits/usage.js';
import { logger } from '../../lib/logger.js';

/**
 * BackgroundScheduler
 *
 * All async background jobs. Nothing here is in the request path.
 *
 * Schedule:
 *   Every 30s  → Pull DNS logs from AdGuard
 *   Every 5min → Run AI classification on pending clusters
 *   Every 5min → Recalculate active usage, then sync rules to AdGuard
 *                (handles schedule changes and daily time limits)
 *   Every 1min → Expire Reward Modes and sync rules if any ended
 *   Every hour → Log retention cleanup
 */
export class BackgroundScheduler {
  private tasks: cron.ScheduledTask[] = [];

  start(): void {
    logger.info('Starting background scheduler');

    // ── DNS log ingestion (every 30 seconds) ─────────────────
    const pollInterval = parseInt(process.env.ADGUARD_POLL_INTERVAL_SECONDS ?? '30');
    const cronInterval = pollInterval <= 30 ? '*/30 * * * * *' : `*/${Math.floor(pollInterval / 60)} * * * *`;

    this.tasks.push(
      cron.schedule(cronInterval, async () => {
        await this.runForAllTenants('log_ingestion', async (tenantId) => {
          const svc = getLogIngestionService();
          await svc.run(tenantId);
        });
      })
    );

    // ── AI classification (every 5 minutes) ──────────────────
    this.tasks.push(
      cron.schedule('*/5 * * * *', async () => {
        await this.runForAllTenants('ai_classification', async (tenantId) => {
          const worker = getAiWorker();
          const result = await worker.run(tenantId);
          if (result.processed > 0) {
            logger.info({ tenantId, ...result }, 'AI worker completed');
          }
        });
      })
    );

    // ── Rule sync (every 5 minutes) ──────────────────────────
    // This handles schedule changes (e.g. Bedtime Mode kicks in).
    // One combined push for all tenants so families never overwrite each other.
    this.tasks.push(
      cron.schedule('*/5 * * * *', async () => {
        try {
          // Refresh today's active-minute counters before rules use them.
          const usage = await recalculateAllUsage();
          if (usage.failed > 0) {
            logger.warn(usage, 'Usage recalculation finished with failed tenants');
          }
          const svc = getRuleSyncService();
          const result = await svc.syncAllTenants();
          if (result.failed > 0) {
            logger.warn(result, 'Rule sync finished with failed tenants');
          }
        } catch (err) {
          logger.error({ err, job: 'rule_sync' }, 'Background job failed');
        }
      })
    );

    // ── Device health check (every 5 minutes) ────────────────
    this.tasks.push(
      cron.schedule('*/5 * * * *', async () => {
        await this.runForAllTenants('health_check', async (tenantId) => {
          const checker = getHealthChecker();
          await checker.runForTenant(tenantId);
        });
      })
    );

    // ── Recommendation engine (every 15 minutes) ─────────────
    this.tasks.push(
      cron.schedule('*/15 * * * *', async () => {
        await this.runForAllTenants('recommendations', async (tenantId) => {
          const engine = getRecommendationEngine();
          const count = await engine.run(tenantId);
          if (count > 0) logger.info({ tenantId, count }, 'Recommendations generated');
        });
      })
    );

    // ── Reward Mode expiry (every minute) ────────────────────
    // Reward Mode must end on the server, even if the parent closed the page.
    this.tasks.push(
      cron.schedule('* * * * *', async () => {
        try {
          const { expireDueRewards } = await import('../reward/index.js');
          const result = await expireDueRewards();
          if (result.expired > 0) {
            const svc = getRuleSyncService();
            await svc.syncAllTenants();
            logger.info(result, 'Expired Reward Modes and synced rules');
          }
        } catch (err) {
          logger.error({ err, job: 'reward_expiry' }, 'Background job failed');
        }
      })
    );

    // ── Internet pause expiry (every minute) ─────────────────
    // A pause must end on the server, even if the parent closed the page.
    this.tasks.push(
      cron.schedule('* * * * *', async () => {
        try {
          const { expireDuePauses } = await import('../../lib/pause.js');
          const result = await expireDuePauses();
          if (result.expired > 0) {
            const svc = getRuleSyncService();
            await svc.syncAllTenants();
            logger.info(result, 'Expired internet pauses and synced rules');
          }
        } catch (err) {
          logger.error({ err, job: 'pause_expiry' }, 'Background job failed');
        }
      })
    );

    // ── Log retention cleanup (every hour) ───────────────────
    this.tasks.push(
      cron.schedule('0 * * * *', async () => {
        await this.runLogRetentionCleanup();
      })
    );

    logger.info('Background scheduler started');
  }

  stop(): void {
    for (const task of this.tasks) task.stop();
    logger.info('Background scheduler stopped');
  }

  // ── Helpers ──────────────────────────────────────────────────

  private async runForAllTenants(
    jobName: string,
    fn: (tenantId: string) => Promise<void>
  ): Promise<void> {
    const db = getAdminClient();
    const { data: tenants } = await db.from('tenants').select('id');
    if (!tenants?.length) return;

    for (const tenant of tenants) {
      try {
        await fn(tenant.id);
      } catch (err) {
        logger.error({ err, tenantId: tenant.id, job: jobName }, 'Background job failed');
      }
    }
  }

  private async runLogRetentionCleanup(): Promise<void> {
    const db = getAdminClient();
    logger.debug('Running log retention cleanup');

    // Fetch all tenants with their retention settings
    const { data: tenants } = await db
      .from('tenants')
      .select('id, dns_log_retention_days');

    const globalDefault = parseInt(process.env.DEFAULT_DNS_LOG_RETENTION_DAYS ?? '7');

    for (const tenant of tenants ?? []) {
      const retentionDays: number = (tenant as any).dns_log_retention_days ?? globalDefault;
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - retentionDays);

      const { error } = await db
        .from('dns_queries')
        .delete()
        .eq('tenant_id', tenant.id)
        .lt('timestamp', cutoff.toISOString());

      if (error) {
        logger.error({ error, tenant_id: tenant.id }, 'Log retention cleanup failed for tenant');
      }
    }

    // Clean up old audit logs (global setting — admin data, not family DNS data)
    const auditCutoff = new Date();
    auditCutoff.setDate(
      auditCutoff.getDate() - parseInt(process.env.DEFAULT_AUDIT_LOG_RETENTION_DAYS ?? '180')
    );
    await db.from('audit_log').delete().lt('created_at', auditCutoff.toISOString());

    logger.info({ tenants: (tenants ?? []).length }, 'Log retention cleanup complete');
  }
}

let _scheduler: BackgroundScheduler | null = null;
export function getScheduler(): BackgroundScheduler {
  if (!_scheduler) _scheduler = new BackgroundScheduler();
  return _scheduler;
}
