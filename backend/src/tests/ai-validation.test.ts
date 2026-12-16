import { describe, it, expect } from 'vitest';
import {
  VALID_POLICIES,
  VALID_DEVICE_TYPES,
  validateClassification,
  validateDeviceDetection,
  classifyConfidence,
} from '../lib/ai-validation.js';

// ── Classification validation ──────────────────────────────────

describe('validateClassification', () => {
  it('validates a well-formed Roblox classification', () => {
    const raw = {
      service_name: 'Roblox',
      service_type: 'gaming',
      domain_patterns: ['*.roblox.com', '*.rbxcdn.com'],
      maturity_level: 3,
      content_categories: ['gaming', 'social'],
      risks: ['chat', 'user_generated_content', 'addictive_design'],
      confidence: 0.98,
      review_required: false,
      recommended_policy_by_profile: [
        { profile_name: 'Younger Child', suggested_policy: 'schedule_only', reason: 'Social features.' },
        { profile_name: 'Teen', suggested_policy: 'allow', reason: 'Appropriate with limits.' },
      ],
      reasoning_summary: 'Strong match for Roblox infrastructure.',
    };

    const result = validateClassification(raw);
    expect(result.service_name).toBe('Roblox');
    expect(result.maturity_level).toBe(3);
    expect(result.confidence).toBe(0.98);
    expect(result.domain_patterns).toHaveLength(2);
    expect(result.recommended_policy_by_profile[0].suggested_policy).toBe('schedule_only');
  });

  it('clamps maturity_level to 0-5 range', () => {
    expect(validateClassification({ maturity_level: 10 }).maturity_level).toBe(5);
    expect(validateClassification({ maturity_level: -3 }).maturity_level).toBe(0);
  });

  it('clamps confidence to 0-1 range', () => {
    expect(validateClassification({ confidence: 1.5 }).confidence).toBe(1);
    expect(validateClassification({ confidence: -0.2 }).confidence).toBe(0);
  });

  it('uses default values for missing fields', () => {
    const result = validateClassification({});
    expect(result.service_name).toBe('Unknown Service');
    expect(result.service_type).toBe('other');
    expect(result.maturity_level).toBe(3);
    expect(result.confidence).toBe(0.5);
    expect(result.review_required).toBe(true);
    expect(result.risks).toEqual(['unknown']);
  });

  it('replaces invalid policy with ask_parent', () => {
    const raw = {
      recommended_policy_by_profile: [
        { profile_name: 'Teen', suggested_policy: 'invalid_policy', reason: 'test' },
      ],
    };
    const result = validateClassification(raw);
    expect(result.recommended_policy_by_profile[0].suggested_policy).toBe('ask_parent');
  });

  it('handles all valid policies', () => {
    for (const policy of VALID_POLICIES) {
      const raw = {
        recommended_policy_by_profile: [{ profile_name: 'Test', suggested_policy: policy, reason: 'r' }],
      };
      expect(validateClassification(raw).recommended_policy_by_profile[0].suggested_policy).toBe(policy);
    }
  });

  it('handles non-array domain_patterns gracefully', () => {
    const result = validateClassification({ domain_patterns: null });
    expect(result.domain_patterns).toEqual([]);
  });

  it('handles adult content correctly', () => {
    const raw = {
      service_name: 'Adult Site',
      maturity_level: 5,
      confidence: 0.99,
      risks: ['adult'],
      review_required: false,
    };
    const result = validateClassification(raw);
    expect(result.maturity_level).toBe(5);
    expect(result.risks).toContain('adult');
  });
});

// ── Device detection validation ────────────────────────────────

describe('validateDeviceDetection', () => {
  it('validates a well-formed iPad detection', () => {
    const raw = {
      device_type_guess: 'ipad',
      confidence: 0.87,
      evidence: ['Apple/iCloud domains', 'App Store traffic', 'Mobile patterns'],
      suggested_assignment: 'Child',
      review_required: false, // validator always overrides to true
    };

    const result = validateDeviceDetection(raw);
    expect(result.device_type_guess).toBe('ipad');
    expect(result.confidence).toBe(0.87);
    expect(result.evidence).toHaveLength(3);
    expect(result.review_required).toBe(true); // always forced true
  });

  it('falls back to other for unknown device type', () => {
    const result = validateDeviceDetection({ device_type_guess: 'toaster' });
    expect(result.device_type_guess).toBe('other');
  });

  it('always sets review_required to true', () => {
    const result = validateDeviceDetection({ device_type_guess: 'xbox', review_required: false });
    expect(result.review_required).toBe(true);
  });

  it('caps evidence at 5 items', () => {
    const result = validateDeviceDetection({
      device_type_guess: 'iphone',
      evidence: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    });
    expect(result.evidence).toHaveLength(5);
  });

  it('handles all valid device types', () => {
    for (const dt of VALID_DEVICE_TYPES) {
      expect(validateDeviceDetection({ device_type_guess: dt }).device_type_guess).toBe(dt);
    }
  });
});

// ── Confidence threshold logic ─────────────────────────────────

describe('AI confidence thresholds', () => {
  it('auto-labels at 0.95+', () => {
    expect(classifyConfidence(0.95)).toBe('auto_label');
    expect(classifyConfidence(0.99)).toBe('auto_label');
    expect(classifyConfidence(1.0)).toBe('auto_label');
  });

  it('auto-labels with review at 0.75-0.94', () => {
    expect(classifyConfidence(0.75)).toBe('auto_label_review');
    expect(classifyConfidence(0.85)).toBe('auto_label_review');
    expect(classifyConfidence(0.94)).toBe('auto_label_review');
  });

  it('queues for review at 0.50-0.74', () => {
    expect(classifyConfidence(0.50)).toBe('review_queue');
    expect(classifyConfidence(0.60)).toBe('review_queue');
    expect(classifyConfidence(0.74)).toBe('review_queue');
  });

  it('marks unknown below 0.50', () => {
    expect(classifyConfidence(0.49)).toBe('unknown');
    expect(classifyConfidence(0.0)).toBe('unknown');
  });
});
