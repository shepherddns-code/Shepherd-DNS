import type { Policy } from '../types/index.js';

// Rule priority engine.
// Priority order (highest first):
//   1. Security blocks (maturity >= 5)
//   2. Active mode rules
//   3. Device-specific rules
//   4. Person/profile rules
//   5. Room rules
//   6. Family defaults
//   7. Global default

export interface RuleInput {
  security_block?: Policy;
  active_mode?: Policy;
  device_rule?: Policy;
  profile_rule?: Policy;
  room_rule?: Policy;
  family_default?: Policy;
}

export interface RuleResult {
  policy: Policy;
  source: string;
  reason: string;
}

export function resolveRule(rules: RuleInput): RuleResult {
  if (rules.security_block) {
    return { policy: rules.security_block, source: 'security', reason: 'Blocked by security policy (adult/malware/gambling)' };
  }
  if (rules.active_mode) {
    return { policy: rules.active_mode, source: 'active_mode', reason: 'Blocked because an active mode is on' };
  }
  if (rules.device_rule) {
    return { policy: rules.device_rule, source: 'device', reason: 'Device-specific rule' };
  }
  if (rules.profile_rule) {
    return { policy: rules.profile_rule, source: 'profile', reason: 'Profile rule' };
  }
  if (rules.room_rule) {
    return { policy: rules.room_rule, source: 'room', reason: 'Room rule' };
  }
  if (rules.family_default) {
    return { policy: rules.family_default, source: 'family', reason: 'Family default' };
  }
  return { policy: 'allow', source: 'global_default', reason: 'No rule matched — allowed by default' };
}
