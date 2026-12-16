// Shared schedule evaluation used by the rule sync (and by tests).

export interface ScheduleWindow {
  days_of_week: number[];   // 0 = Sunday .. 6 = Saturday
  start_time: string;       // "HH:MM", 00:00–23:59
  end_time: string;         // "HH:MM", 00:00–24:00
  timezone?: string;        // IANA timezone name (fallback only)
}

const DAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

function formatParts(now: Date, timezone: string): Intl.DateTimeFormatPart[] {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
}

/**
 * Local day-of-week and minutes since midnight for an instant in a timezone.
 * Unknown timezone names fall back to UTC.
 */
function localTime(now: Date, timezone: string): { dayOfWeek: number | undefined; minutes: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatParts(now, timezone);
  } catch {
    parts = formatParts(now, 'UTC');
  }
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const dayOfWeek = DAY_INDEX[get('weekday')];
  const hours = parseInt(get('hour'), 10) % 24; // some engines report midnight as 24
  const minutes = parseInt(get('minute'), 10);
  return { dayOfWeek, minutes: hours * 60 + minutes };
}

/** Parse "HH:MM" to minutes since midnight. Returns null for invalid times. */
function parseTime(value: string, allow24 = false): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59) return null;
  if (h === 24 && min === 0 && allow24) return 24 * 60;
  if (h > 23) return null;
  return h * 60 + min;
}

/**
 * True if the schedule window is active at `now`.
 *
 * The window is checked in local wall-clock time of `timezone` (the family
 * timezone, IANA name). If it is missing, the schedule's own timezone is used,
 * then UTC. Wall-clock comparison keeps overnight windows and DST changes right.
 *
 * Rules:
 * - Start is inclusive, end is exclusive.
 * - Overnight (end < start, e.g. 22:00–06:00): the after-midnight part belongs
 *   to the previous day. 22:00–00:00 ends at midnight.
 * - Start == end (e.g. 00:00–00:00) means all day on the listed days.
 */
export function isScheduleActive(
  schedule: ScheduleWindow,
  now: Date,
  timezone?: string
): boolean {
  try {
    const days = schedule?.days_of_week;
    if (!Array.isArray(days) || days.length === 0) return false;

    const startMinutes = parseTime(schedule.start_time);
    const endMinutes = parseTime(schedule.end_time, true);
    if (startMinutes === null || endMinutes === null) return false;

    const tz = timezone || schedule.timezone || 'UTC';
    const { dayOfWeek, minutes: currentMinutes } = localTime(now, tz);
    const activeToday = dayOfWeek !== undefined && days.includes(dayOfWeek);

    if (startMinutes === endMinutes) return activeToday;

    if (endMinutes < startMinutes) {
      // Overnight window: it may have started today, or yesterday and still run.
      const startedToday = activeToday && currentMinutes >= startMinutes;
      const previousDay = dayOfWeek === undefined ? undefined : (dayOfWeek + 6) % 7;
      const startedYesterday =
        previousDay !== undefined && days.includes(previousDay) && currentMinutes < endMinutes;
      return startedToday || startedYesterday;
    }

    return activeToday && currentMinutes >= startMinutes && currentMinutes < endMinutes;
  } catch {
    return false;
  }
}
