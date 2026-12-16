import { getAdminClient } from '../../lib/supabase.js';
import { getAiClassificationService, type AiClassificationService } from './classifier.js';
import type { AiServiceClassification } from '../../types/index.js';
import { logger } from '../../lib/logger.js';
import { classifyConfidence } from '../../lib/ai-validation.js';
import { enqueuePendingReviewItem } from '../../lib/review-queue.js';

const AUTO_LABEL_THRESHOLD = parseFloat(process.env.AI_AUTO_LABEL_CONFIDENCE ?? '0.95');
const REVIEW_LABEL_THRESHOLD = parseFloat(process.env.AI_LABEL_WITH_REVIEW_CONFIDENCE ?? '0.75');
const REVIEW_QUEUE_THRESHOLD = parseFloat(process.env.AI_REVIEW_QUEUE_CONFIDENCE ?? '0.50');
const AUTO_BLOCK_HIGH_RISK = process.env.AI_AUTO_BLOCK_HIGH_RISK === 'true';

const HIGH_RISK_CATEGORIES = ['adult', 'malware', 'phishing', 'gambling', 'vpn', 'proxy', 'anonymizer'];

// 429 handling: wait for Retry-After and retry, up to a limit.
const RATE_LIMIT_MAX_RETRIES = parseInt(process.env.AI_RATE_LIMIT_MAX_RETRIES ?? '2');
const RATE_LIMIT_MAX_WAIT_MS = parseInt(process.env.AI_RATE_LIMIT_MAX_WAIT_MS ?? '60000');
const RATE_LIMIT_DEFAULT_WAIT_MS = parseInt(process.env.AI_RATE_LIMIT_DEFAULT_WAIT_MS ?? '10000');

/**
 * AiWorker
 *
 * Processes domain clusters that haven't been matched to a known service.
 * Runs on a schedule (every 5 minutes), never during DNS resolution.
 *
 * Confidence flow:
 *   >= 0.95 → auto-label service, optionally auto-block if high-risk
 *   >= 0.75 → auto-label but send to review queue
 *   >= 0.50 → send to review queue without labeling
 *   < 0.50  → leave unknown
 */
export class AiWorker {
  async run(tenantId: string): Promise<{ processed: number; auto_labeled: number; queued: number }> {
    const db = getAdminClient();
    const ai = getAiClassificationService();

    // Per-family AI settings from the Settings page (migration 006)
    const { data: settings } = await db
      .from('tenants')
      .select('ai_classification_enabled, ai_auto_label_enabled, ai_auto_block_high_risk')
      .eq('id', tenantId)
      .single();

    if (settings?.ai_classification_enabled === false) {
      return { processed: 0, auto_labeled: 0, queued: 0 };
    }
    const autoLabelEnabled = settings ? settings.ai_auto_label_enabled !== false : true;
    const autoBlockEnabled = settings ? settings.ai_auto_block_high_risk !== false : AUTO_BLOCK_HIGH_RISK;

    // Get pending clusters that haven't been AI-reviewed yet
    const { data: clusters } = await db
      .from('domain_clusters')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('status', 'pending')
      .limit(20); // Process in small batches to control AI costs

    if (!clusters?.length) return { processed: 0, auto_labeled: 0, queued: 0 };

    let autoLabeled = 0;
    let queued = 0;

    for (const cluster of clusters) {
      logger.debug({ cluster_id: cluster.id, root: cluster.root_domain }, 'AI classifying cluster');

      let classification: AiServiceClassification;
      try {
        classification = await classifyWithRateLimitRetry(
          ai,
          { domains: cluster.domains, root_domain: cluster.root_domain },
          cluster.id
        );
      } catch (err) {
        if (isRateLimitError(err)) {
          // Still rate limited, or the wait is too long (e.g. daily limit).
          // Leave this and the remaining clusters pending for the next run.
          logger.warn({ cluster_id: cluster.id }, 'AI rate limit still active; leaving remaining clusters pending');
          break;
        }
        logger.error({ err, cluster_id: cluster.id }, 'AI classification failed for cluster');
        // Mark as ignored so we don't retry endlessly
        await db.from('domain_clusters').update({ status: 'ignored' }).eq('id', cluster.id);
        continue;
      }

      try {
        // Save the AI suggestion
        const { data: suggestion } = await db
          .from('ai_domain_suggestions')
          .insert({
            tenant_id: tenantId,
            domain_cluster_id: cluster.id,
            suggested_service_name: classification.service_name,
            suggested_category: classification.service_type,
            suggested_maturity_level: classification.maturity_level,
            suggested_risks: classification.risks,
            confidence: classification.confidence,
            review_required: classification.review_required,
            reasoning_summary: classification.reasoning_summary,
            status: 'pending',
          })
          .select()
          .single();

        if (!suggestion) continue;

        // Update cluster with suggestion reference
        await db
          .from('domain_clusters')
          .update({ ai_suggestion_id: suggestion.id, status: 'ai_reviewed' })
          .eq('id', cluster.id);

        const isHighRisk = classification.risks.some(r => HIGH_RISK_CATEGORIES.includes(r))
          || classification.maturity_level >= 5;

        // ── Apply confidence rules ─────────────────────────────

        const level = classifyConfidence(classification.confidence, {
          autoLabel: AUTO_LABEL_THRESHOLD,
          reviewLabel: REVIEW_LABEL_THRESHOLD,
          reviewQueue: REVIEW_QUEUE_THRESHOLD,
        });

        if (level === 'auto_label') {
          if (!autoLabelEnabled) {
            // Family turned off auto-labelling: send the suggestion to review instead
            await enqueueReview(tenantId, cluster, classification, suggestion.id);
            queued++;
          } else {
            // High confidence — auto-label the service
            await autoLabelService(tenantId, cluster, classification);
            autoLabeled++;

            // Auto-block high-risk services if enabled for this family
            if (isHighRisk && autoBlockEnabled) {
              await autoBlockHighRisk(tenantId, classification);
              logger.info({ service: classification.service_name }, 'Auto-blocked high-risk service');
            }

            // Mark suggestion as auto-applied
            await db.from('ai_domain_suggestions').update({ status: 'auto_applied' }).eq('id', suggestion.id);
          }

        } else if (level === 'auto_label_review') {
          // Medium-high confidence — label (if allowed) but require review
          if (autoLabelEnabled) {
            await autoLabelService(tenantId, cluster, classification);
            autoLabeled++;
          }
          await enqueueReview(tenantId, cluster, classification, suggestion.id);
          queued++;

        } else if (level === 'review_queue') {
          // Medium confidence — review required before any action
          await enqueueReview(tenantId, cluster, classification, suggestion.id);
          queued++;

        } else {
          // Low confidence — leave unknown, no action
          logger.debug({ root: cluster.root_domain, confidence: classification.confidence }, 'Low confidence — skipping');
        }

      } catch (err) {
        logger.error({ err, cluster_id: cluster.id }, 'AI classification failed for cluster');
        // Mark as ignored so we don't retry endlessly
        await db.from('domain_clusters').update({ status: 'ignored' }).eq('id', cluster.id);
      }
    }

    return { processed: clusters.length, auto_labeled: autoLabeled, queued };
  }
}

// ── Rate limit helpers ─────────────────────────────────────────

function isRateLimitError(err: any): boolean {
  return err?.status === 429 || err?.response?.status === 429 || err?.code === 'rate_limit_exceeded';
}

function getHeader(headers: any, name: string): string | null {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  const key = Object.keys(headers).find(k => k.toLowerCase() === name);
  return key ? String(headers[key]) : null;
}

function parseRetryAfter(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds * 1000));

  const date = Date.parse(trimmed);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());

  // Groq can send durations like "2m59.5s"
  const match = trimmed.match(/^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?$/i);
  if (match && (match[1] || match[2] || match[3])) {
    const h = parseFloat(match[1] ?? '0');
    const m = parseFloat(match[2] ?? '0');
    const s = parseFloat(match[3] ?? '0');
    return Math.ceil(((h * 60 + m) * 60 + s) * 1000);
  }
  return null;
}

function getRetryWaitMs(err: any, attempt: number): number {
  const header = getHeader(err?.headers ?? err?.response?.headers, 'retry-after');
  if (header) {
    const parsed = parseRetryAfter(header);
    if (parsed !== null) return parsed;
  }
  return RATE_LIMIT_DEFAULT_WAIT_MS * Math.pow(2, attempt);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function classifyWithRateLimitRetry(
  ai: AiClassificationService,
  params: { domains: string[]; root_domain: string },
  clusterId: string
): Promise<AiServiceClassification> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await ai.classifyDomainCluster(params);
    } catch (err) {
      if (!isRateLimitError(err) || attempt >= RATE_LIMIT_MAX_RETRIES) throw err;

      const waitMs = getRetryWaitMs(err, attempt);
      if (waitMs > RATE_LIMIT_MAX_WAIT_MS) throw err;

      logger.warn(
        { cluster_id: clusterId, attempt: attempt + 1, wait_ms: waitMs },
        'AI rate limited (429); waiting before retry'
      );
      await sleep(waitMs);
    }
  }
}

// ── Helpers ────────────────────────────────────────────────────

async function autoLabelService(
  tenantId: string,
  cluster: any,
  classification: any
): Promise<void> {
  const db = getAdminClient();

  // Check if service already exists
  const { data: existing } = await db
    .from('services')
    .select('id')
    .or(`tenant_id.eq.${tenantId},tenant_id.is.null`)
    .ilike('name', classification.service_name)
    .single();

  let serviceId: string;

  if (existing) {
    serviceId = existing.id;
  } else {
    // Create new tenant-specific service
    const { data: newService } = await db
      .from('services')
      .insert({
        tenant_id: tenantId,
        name: classification.service_name,
        category: classification.service_type,
        maturity_level: classification.maturity_level,
        source: 'ai',
        confidence: classification.confidence,
      })
      .select()
      .single();

    if (!newService) return;
    serviceId = newService.id;

    // Add domain patterns
    if (classification.domain_patterns.length) {
      await db.from('service_domains').insert(
        classification.domain_patterns.map((pattern: string) => ({
          service_id: serviceId,
          domain_pattern: pattern,
          match_type: pattern.includes('*') ? 'wildcard' : 'exact',
          source: 'ai',
          confidence: classification.confidence,
        }))
      );
    }

    // Add risk tags
    if (classification.risks.length) {
      await db.from('service_risk_tags').insert(
        classification.risks.map((tag: string) => ({
          service_id: serviceId,
          risk_tag: tag,
        }))
      );
    }
  }

  // Link cluster to the matched service
  await db
    .from('domain_clusters')
    .update({ matched_service_id: serviceId, status: 'matched' })
    .eq('id', cluster.id);
}

async function autoBlockHighRisk(tenantId: string, classification: any): Promise<void> {
  const db = getAdminClient();

  // Get all child profiles for this tenant
  const { data: profiles } = await db
    .from('profiles')
    .select('id, profile_type')
    .eq('tenant_id', tenantId)
    .in('profile_type', ['younger_child', 'teen', 'family_room_tv', 'guest']);

  if (!profiles?.length) return;

  // Get the service we just created
  const { data: service } = await db
    .from('services')
    .select('id')
    .eq('tenant_id', tenantId)
    .ilike('name', classification.service_name)
    .single();

  if (!service) return;

  // Block on all child profiles
  for (const profile of profiles) {
    await db.from('profile_service_rules').upsert({
      tenant_id: tenantId,
      profile_id: profile.id,
      service_id: service.id,
      policy: 'block',
    }, { onConflict: 'tenant_id,profile_id,service_id' });
  }
}

async function enqueueReview(
  tenantId: string,
  cluster: any,
  classification: any,
  suggestionId: string
): Promise<void> {
  await enqueuePendingReviewItem(tenantId, {
    review_type: 'new_service',
    title: `New service detected: ${classification.service_name}`,
    description: `ShepherdDNS detected domains that may be ${classification.service_name} (${Math.round(classification.confidence * 100)}% confidence). ${classification.reasoning_summary}`,
    data: {
      cluster_id: cluster.id,
      suggestion_id: suggestionId,
      domains: cluster.domains,
      classification,
    },
  });
}

// Singleton
let _worker: AiWorker | null = null;
export function getAiWorker(): AiWorker {
  if (!_worker) _worker = new AiWorker();
  return _worker;
}
