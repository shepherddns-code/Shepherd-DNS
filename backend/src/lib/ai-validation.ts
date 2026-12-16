import type { AiDeviceDetection, AiServiceClassification, Policy, RiskTag } from '../types/index.js';

// Shared AI validation and confidence helpers used by the classifier,
// the AI worker and the tests.

export const VALID_POLICIES: Policy[] = ['allow', 'block', 'schedule_only', 'ask_parent', 'log_only'];

export const VALID_DEVICE_TYPES = [
  'iphone', 'ipad', 'android_phone', 'android_tablet', 'windows_pc',
  'mac', 'chromebook', 'smart_tv', 'roku', 'xbox', 'playstation',
  'nintendo_switch', 'router', 'other',
];

export function validateClassification(raw: any): AiServiceClassification {
  return {
    service_name: String(raw.service_name ?? 'Unknown Service'),
    service_type: String(raw.service_type ?? 'other'),
    domain_patterns: Array.isArray(raw.domain_patterns) ? raw.domain_patterns.map(String) : [],
    maturity_level: Math.min(5, Math.max(0, Number(raw.maturity_level ?? 3))),
    content_categories: Array.isArray(raw.content_categories) ? raw.content_categories.map(String) : [],
    risks: Array.isArray(raw.risks) ? raw.risks.map(String) as RiskTag[] : ['unknown'],
    confidence: Math.min(1, Math.max(0, Number(raw.confidence ?? 0.5))),
    review_required: Boolean(raw.review_required ?? true),
    recommended_policy_by_profile: Array.isArray(raw.recommended_policy_by_profile)
      ? raw.recommended_policy_by_profile.map((r: any) => ({
          profile_name: String(r.profile_name ?? ''),
          suggested_policy: VALID_POLICIES.includes(r.suggested_policy) ? r.suggested_policy : 'ask_parent',
          reason: String(r.reason ?? ''),
        }))
      : [],
    reasoning_summary: String(raw.reasoning_summary ?? ''),
  };
}

export function validateDeviceDetection(raw: any): AiDeviceDetection {
  return {
    device_type_guess: VALID_DEVICE_TYPES.includes(raw.device_type_guess) ? raw.device_type_guess : 'other',
    confidence: Math.min(1, Math.max(0, Number(raw.confidence ?? 0.5))),
    evidence: Array.isArray(raw.evidence) ? raw.evidence.map(String).slice(0, 5) : [],
    suggested_assignment: String(raw.suggested_assignment ?? 'Unknown'),
    review_required: true, // Always true — parent must confirm
  };
}

export interface ConfidenceThresholds {
  autoLabel: number;
  reviewLabel: number;
  reviewQueue: number;
}

export const DEFAULT_CONFIDENCE_THRESHOLDS: ConfidenceThresholds = {
  autoLabel: 0.95,
  reviewLabel: 0.75,
  reviewQueue: 0.50,
};

export type ConfidenceLevel = 'auto_label' | 'auto_label_review' | 'review_queue' | 'unknown';

export function classifyConfidence(
  confidence: number,
  thresholds: ConfidenceThresholds = DEFAULT_CONFIDENCE_THRESHOLDS
): ConfidenceLevel {
  if (confidence >= thresholds.autoLabel) return 'auto_label';
  if (confidence >= thresholds.reviewLabel) return 'auto_label_review';
  if (confidence >= thresholds.reviewQueue) return 'review_queue';
  return 'unknown';
}
