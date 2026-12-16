import { getAdminClient } from './supabase.js';

export const PAUSE_PRESETS = ['30m', '1h', 'until_morning'] as const;
export type PausePreset = (typeof PAUSE_PRESETS)[number];

/** Local hour (07:00) when an "until morning" pause ends. */
export const MORNING_HOUR = 7;

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function localParts(date: Date, timezone: string): LocalParts {
  const read = (tz: string) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => parseInt(parts.find(p => p.type === type)?.value ?? '0', 10);
    return {
      year: get('year'),
      month: get('month'),
      day: get('day'),
      hour: get('hour') % 24,
      minute: get('minute'),
      second: get('second'),
    };
  };
  try {
    return read(timezone);
  } catch {
    return read('UTC');
  }
}

/** Offset of the timezone from UTC, in minutes, at the given instant. */
function tzOffsetMinutes(date: Date, timezone: string): number {
  const p = localParts(date, timezone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/**
 * End time of a pause preset.
 *
 * - `30m`: now + 30 minutes.
 * - `1h`: now + 1 hour.
 * - `until_morning`: next 07:00 in the family timezone. If it is before 07:00
 *   now, it ends at 07:00 today. Otherwise it ends at 07:00 tomorrow.
 */
export function pauseUntil(preset: PausePreset, now: Date, timezone?: string): Date {
  if (preset === '30m') return new Date(now.getTime() + 30 * 60_000);
  if (preset === '1h') return new Date(now.getTime() + 60 * 60_000);

  const tz = timezone || 'UTC';
  const p = localParts(now, tz);
  let year = p.year;
  let month = p.month;
  let day = p.day;

  const minutesNow = p.hour * 60 + p.minute;
  if (minutesNow >= MORNING_HOUR * 60) {
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    year = next.getUTCFullYear();
    month = next.getUTCMonth() + 1;
    day = next.getUTCDate();
  }

  // Convert the local wall time (MORNING_HOUR:00) to UTC. Refine once so a
  // DST change between now and the target time uses the target offset.
  const wallUtc = Date.UTC(year, month - 1, day, MORNING_HOUR, 0, 0);
  let offset = tzOffsetMinutes(new Date(wallUtc), tz);
  let result = new Date(wallUtc - offset * 60_000);
  const refined = tzOffsetMinutes(result, tz);
  if (refined !== offset) {
    offset = refined;
    result = new Date(wallUtc - offset * 60_000);
  }
  return result;
}

export function isPauseActive(pause: { pause_until: string }, now: Date = new Date()): boolean {
  return new Date(pause.pause_until).getTime() > now.getTime();
}

/**
 * Delete every internet pause whose end time has passed. Called by the
 * scheduler every minute. Returns the number of removed rows and the families
 * that changed so the caller can sync rules.
 */
export async function expireDuePauses(now: Date = new Date()): Promise<{ expired: number; tenants: string[] }> {
  const db = getAdminClient();
  const { data } = await db
    .from('internet_pauses')
    .delete()
    .lte('pause_until', now.toISOString())
    .select('tenant_id');

  const rows: any[] = data ?? [];
  const tenants = Array.from(new Set(rows.map((r: any) => r.tenant_id).filter(Boolean)));
  return { expired: rows.length, tenants };
}
