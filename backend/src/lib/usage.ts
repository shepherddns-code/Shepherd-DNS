/**
 * Active usage helpers for daily time limits.
 *
 * A device is "active" in a minute when it made at least one allowed DNS query
 * in that minute. We count distinct active minutes per device and per service
 * for the family's local day. This is an approximation of screen time that
 * works from DNS data alone and needs no agent on the device.
 *
 * The service_id = null row is the device's ENTERTAINMENT total: distinct
 * minutes with at least one query to an entertainment service. Other DNS
 * activity (updates, websites with no service match, etc.) does not count.
 */

export const ENTERTAINMENT_CATEGORIES = [
  'gaming',
  'streaming',
  'social_media',
  'video',
  'entertainment',
] as const;

export interface UsageQueryEntry {
  timestamp: string;
  device_id?: string | null;
  matched_service_id?: string | null;
  action?: string | null;
}

export interface UsageRecord {
  device_id: string;
  service_id: string | null;
  day: string;
  minutes: number;
}

function makeDayFormatter(timeZone?: string): (date: Date) => string {
  let tz = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
  } catch {
    tz = 'UTC';
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (date: Date) => {
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  };
}

/** Local calendar day (YYYY-MM-DD) for a date in a timezone. */
export function localDateString(date: Date, timeZone?: string): string {
  return makeDayFormatter(timeZone)(date);
}

/**
 * Count distinct active minutes for the local day of `now`.
 * Returns:
 * - one row per device with service_id = null: entertainment minutes (distinct
 *   minutes with a query to any service in entertainmentServiceIds)
 * - one row per device + matched service
 * Blocked queries do not count as usage.
 */
export function computeDailyUsage(
  entries: UsageQueryEntry[],
  now: Date = new Date(),
  timeZone?: string,
  entertainmentServiceIds: ReadonlySet<string> = new Set()
): UsageRecord[] {
  const dayOf = makeDayFormatter(timeZone);
  const day = dayOf(now);

  const entertainmentMinutes = new Map<string, Set<number>>();
  const serviceMinutes = new Map<string, { deviceId: string; serviceId: string; minutes: Set<number> }>();

  for (const entry of entries) {
    if (!entry.device_id) continue;
    if (entry.action === 'blocked') continue;
    if (!entry.matched_service_id) continue;
    const ts = Date.parse(entry.timestamp);
    if (!Number.isFinite(ts)) continue;

    const date = new Date(ts);
    if (dayOf(date) !== day) continue;

    const minute = Math.floor(ts / 60_000);

    const key = `${entry.device_id}|${entry.matched_service_id}`;
    let serviceEntry = serviceMinutes.get(key);
    if (!serviceEntry) {
      serviceEntry = {
        deviceId: entry.device_id,
        serviceId: entry.matched_service_id,
        minutes: new Set(),
      };
      serviceMinutes.set(key, serviceEntry);
    }
    serviceEntry.minutes.add(minute);

    if (entertainmentServiceIds.has(entry.matched_service_id)) {
      let deviceSet = entertainmentMinutes.get(entry.device_id);
      if (!deviceSet) {
        deviceSet = new Set();
        entertainmentMinutes.set(entry.device_id, deviceSet);
      }
      deviceSet.add(minute);
    }
  }

  const rows: UsageRecord[] = [];
  for (const [device_id, minutes] of entertainmentMinutes) {
    rows.push({ device_id, service_id: null, day, minutes: minutes.size });
  }
  for (const { deviceId, serviceId, minutes } of serviceMinutes.values()) {
    rows.push({ device_id: deviceId, service_id: serviceId, day, minutes: minutes.size });
  }

  rows.sort((a, b) => {
    if (a.device_id !== b.device_id) return a.device_id < b.device_id ? -1 : 1;
    if (a.service_id === b.service_id) return 0;
    if (a.service_id === null) return -1;
    if (b.service_id === null) return 1;
    return a.service_id < b.service_id ? -1 : 1;
  });

  return rows;
}
