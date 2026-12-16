/**
 * Effective profile for a device.
 *
 * Precedence:
 * 1. The device's own profile override (devices.profile_id)
 * 2. The profile of the family member the device is assigned to (people.profile_id)
 * 3. The profile of the room the device is in (rooms.profile_id)
 *
 * Rule sync, AI recommendations and the dashboard use this so a device assigned
 * to a family member follows that member's profile everywhere.
 */
type ProfileRef = { profile_id?: string | null } | Array<{ profile_id?: string | null }> | null | undefined;

export interface DeviceProfileSource {
  profile_id?: string | null;
  people?: ProfileRef;
  rooms?: ProfileRef;
}

function profileIdFromRelation(ref: ProfileRef): string | null {
  if (!ref) return null;
  const row = Array.isArray(ref) ? ref[0] : ref;
  return row?.profile_id || null;
}

export function effectiveProfileId(device: DeviceProfileSource | null | undefined): string | null {
  if (!device) return null;
  return device.profile_id || profileIdFromRelation(device.people) || profileIdFromRelation(device.rooms) || null;
}

/** Resolve the effective profile row from a list or map of the family's profiles. */
export function resolveEffectiveProfile<T extends { id: string }>(
  device: DeviceProfileSource | null | undefined,
  profiles: T[] | Map<string, T>
): T | null {
  const profileId = effectiveProfileId(device);
  if (!profileId) return null;
  if (profiles instanceof Map) return profiles.get(profileId) ?? null;
  return profiles.find(profile => profile.id === profileId) ?? null;
}
