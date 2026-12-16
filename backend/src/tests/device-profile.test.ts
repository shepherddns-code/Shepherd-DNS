import { describe, it, expect } from 'vitest';
import { effectiveProfileId, resolveEffectiveProfile } from '../lib/device-profile.js';

describe('effective device profile', () => {
  it('uses the device override first, then the person profile, then the room profile', () => {
    expect(effectiveProfileId({
      profile_id: 'own', people: { profile_id: 'person' }, rooms: { profile_id: 'room' },
    })).toBe('own');
    expect(effectiveProfileId({
      profile_id: null, people: { profile_id: 'person' }, rooms: { profile_id: 'room' },
    })).toBe('person');
    expect(effectiveProfileId({
      profile_id: null, people: null, rooms: { profile_id: 'room' },
    })).toBe('room');
    expect(effectiveProfileId({ profile_id: null })).toBeNull();
  });

  it('accepts nested people/rooms rows as arrays from PostgREST', () => {
    expect(effectiveProfileId({
      profile_id: null, people: [{ profile_id: 'person' }], rooms: [],
    })).toBe('person');
  });

  it('resolves the effective profile object from the family profiles', () => {
    const profiles = [
      { id: 'own', profile_type: 'teen', max_maturity_level: 3 },
      { id: 'person', profile_type: 'younger_child', max_maturity_level: 2 },
    ];
    const device = { profile_id: null, people: { profile_id: 'person' } };

    expect(resolveEffectiveProfile(device, profiles)).toMatchObject({
      id: 'person', profile_type: 'younger_child',
    });
    expect(resolveEffectiveProfile({ profile_id: null }, profiles)).toBeNull();
  });
});
