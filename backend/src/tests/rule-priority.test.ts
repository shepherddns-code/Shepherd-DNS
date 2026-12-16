import { describe, it, expect } from 'vitest';
import type { Policy } from '../types/index.js';
import { resolveRule } from '../lib/rule-priority.js';

describe('Rule priority engine', () => {
  it('security block wins over everything', () => {
    const result = resolveRule({
      security_block: 'block',
      active_mode: 'block',
      device_rule: 'allow',
      profile_rule: 'allow',
    });
    expect(result.policy).toBe('block');
    expect(result.source).toBe('security');
  });

  it('active mode wins over device rule', () => {
    const result = resolveRule({
      active_mode: 'block',
      device_rule: 'allow',
      profile_rule: 'allow',
    });
    expect(result.policy).toBe('block');
    expect(result.source).toBe('active_mode');
  });

  it('device rule wins over profile rule', () => {
    const result = resolveRule({
      device_rule: 'allow',
      profile_rule: 'block',
    });
    expect(result.policy).toBe('allow');
    expect(result.source).toBe('device');
  });

  it('profile rule wins over room rule', () => {
    const result = resolveRule({
      profile_rule: 'schedule_only',
      room_rule: 'block',
    });
    expect(result.policy).toBe('schedule_only');
    expect(result.source).toBe('profile');
  });

  it('room rule wins over family default', () => {
    const result = resolveRule({
      room_rule: 'block',
      family_default: 'allow',
    });
    expect(result.policy).toBe('block');
    expect(result.source).toBe('room');
  });

  it('family default applies when no other rule', () => {
    const result = resolveRule({ family_default: 'block' });
    expect(result.policy).toBe('block');
    expect(result.source).toBe('family');
  });

  it('defaults to allow when no rules at all', () => {
    const result = resolveRule({});
    expect(result.policy).toBe('allow');
    expect(result.source).toBe('global_default');
  });

  it('security block cannot be overridden by device allow', () => {
    // This is the critical safety test
    const result = resolveRule({
      security_block: 'block',
      device_rule: 'allow', // even a device allow should not override security
    });
    expect(result.policy).toBe('block');
    expect(result.source).toBe('security');
  });

  it('handles schedule_only at all priority levels', () => {
    expect(resolveRule({ device_rule: 'schedule_only' }).policy).toBe('schedule_only');
    expect(resolveRule({ profile_rule: 'schedule_only' }).policy).toBe('schedule_only');
    expect(resolveRule({ family_default: 'schedule_only' }).policy).toBe('schedule_only');
  });

  it('includes human-readable reason in result', () => {
    const result = resolveRule({ active_mode: 'block' });
    expect(result.reason).toBeTruthy();
    expect(typeof result.reason).toBe('string');
  });
});

// ── Policy display helpers ─────────────────────────────────────

describe('Policy labels', () => {
  const POLICY_LABELS: Record<Policy, string> = {
    allow: 'Allowed',
    block: 'Blocked',
    schedule_only: 'Schedule only',
    ask_parent: 'Ask parent',
    log_only: 'Log only',
  };

  it('has a label for every policy', () => {
    const policies: Policy[] = ['allow', 'block', 'schedule_only', 'ask_parent', 'log_only'];
    for (const p of policies) {
      expect(POLICY_LABELS[p]).toBeTruthy();
    }
  });

  it('block is not phrased as a violation', () => {
    // Brand voice: never say "violation", "caught", "forbidden"
    expect(POLICY_LABELS.block).not.toMatch(/violation/i);
    expect(POLICY_LABELS.block).not.toMatch(/caught/i);
    expect(POLICY_LABELS.block).not.toMatch(/forbidden/i);
  });
});
