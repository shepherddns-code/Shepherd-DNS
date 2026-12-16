import { describe, it, expect } from 'vitest';
import { isScheduleActive } from '../lib/schedule.js';

// Helper: create a UTC Date with a specific day+time.
// 2024-01-01 is a Monday.
function makeUTCDate(dayOfWeek: number, hours: number, minutes: number): Date {
  const baseDay = new Date(Date.UTC(2024, 0, 1)).getUTCDay(); // 1 = Monday
  const dayOffset = (dayOfWeek - baseDay + 7) % 7;
  return new Date(Date.UTC(2024, 0, 1 + dayOffset, hours, minutes, 0, 0));
}

describe('isScheduleActive', () => {
  // Standard schedule: Mon–Fri 08:00–15:00 (school hours)
  const schoolMode = {
    days_of_week: [1, 2, 3, 4, 5], // Mon–Fri
    start_time: '08:00',
    end_time: '15:00',
  };

  it('is active on a weekday during school hours', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 9, 30), 'UTC')).toBe(true);  // Mon 9:30
    expect(isScheduleActive(schoolMode, makeUTCDate(5, 12, 0), 'UTC')).toBe(true);  // Fri 12:00
  });

  it('is not active on weekend', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(0, 10, 0), 'UTC')).toBe(false); // Sun
    expect(isScheduleActive(schoolMode, makeUTCDate(6, 10, 0), 'UTC')).toBe(false); // Sat
  });

  it('is not active before school start', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 7, 59), 'UTC')).toBe(false); // 7:59
  });

  it('is not active at or after school end', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 15, 0), 'UTC')).toBe(false); // exactly 15:00 = not active
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 16, 0), 'UTC')).toBe(false);
  });

  it('is active at exactly start time', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 8, 0), 'UTC')).toBe(true);
  });

  // Overnight schedule: Mon–Fri 20:30–06:30 (bedtime)
  const bedtimeMode = {
    days_of_week: [1, 2, 3, 4, 5],
    start_time: '20:30',
    end_time: '06:30',
  };

  it('overnight schedule: active after 20:30', () => {
    expect(isScheduleActive(bedtimeMode, makeUTCDate(1, 21, 0), 'UTC')).toBe(true);  // 9 PM
    expect(isScheduleActive(bedtimeMode, makeUTCDate(1, 23, 59), 'UTC')).toBe(true); // 11:59 PM
  });

  it('overnight schedule: active before 06:30 next day', () => {
    expect(isScheduleActive(bedtimeMode, makeUTCDate(2, 1, 0), 'UTC')).toBe(true);   // 1 AM Tue
    expect(isScheduleActive(bedtimeMode, makeUTCDate(2, 6, 29), 'UTC')).toBe(true);  // 6:29 AM
  });

  it('overnight schedule: not active during day', () => {
    expect(isScheduleActive(bedtimeMode, makeUTCDate(1, 8, 0), 'UTC')).toBe(false);  // 8 AM
    expect(isScheduleActive(bedtimeMode, makeUTCDate(1, 20, 29), 'UTC')).toBe(false);// 8:29 PM
  });

  // Edge cases
  it('handles empty days_of_week', () => {
    const s = { days_of_week: [], start_time: '08:00', end_time: '15:00' };
    expect(isScheduleActive(s, makeUTCDate(1, 10, 0), 'UTC')).toBe(false);
  });

  it('handles malformed time string gracefully', () => {
    const s = { days_of_week: [1], start_time: 'bad', end_time: 'data' };
    expect(isScheduleActive(s, makeUTCDate(1, 10, 0), 'UTC')).toBe(false);
  });
});

describe('isScheduleActive — time zones', () => {
  const schoolMode = {
    days_of_week: [1, 2, 3, 4, 5],
    start_time: '08:00',
    end_time: '15:00',
  };

  it('uses the family timezone, not the server timezone', () => {
    // Mon Jan 1 2024 14:00 UTC = 09:00 New York (EST, UTC-5) → active
    expect(isScheduleActive(schoolMode, new Date('2024-01-01T14:00:00Z'), 'America/New_York')).toBe(true);
    // 12:00 UTC = 07:00 New York → before school (a UTC server would wrongly say active)
    expect(isScheduleActive(schoolMode, new Date('2024-01-01T12:00:00Z'), 'America/New_York')).toBe(false);
    // 07:30 UTC = 02:30 New York → not active
    expect(isScheduleActive(schoolMode, new Date('2024-01-01T07:30:00Z'), 'America/New_York')).toBe(false);
    // 20:00 UTC = 15:00 New York → at end time, not active
    expect(isScheduleActive(schoolMode, new Date('2024-01-01T20:00:00Z'), 'America/New_York')).toBe(false);
    // 2024-01-01T23:30Z = Tue 08:30 in Tokyo → active
    expect(isScheduleActive(schoolMode, new Date('2024-01-01T23:30:00Z'), 'Asia/Tokyo')).toBe(true);
  });

  it('overnight schedule uses the previous day after midnight', () => {
    const mondayNight = { days_of_week: [1], start_time: '22:00', end_time: '06:00' };
    // Tue 03:00 UTC is still Monday night's window
    expect(isScheduleActive(mondayNight, makeUTCDate(2, 3, 0), 'UTC')).toBe(true);
    // Mon 03:00 UTC belongs to Sunday night — not scheduled
    expect(isScheduleActive(mondayNight, makeUTCDate(1, 3, 0), 'UTC')).toBe(false);
    // Tue 06:00 UTC — window has ended
    expect(isScheduleActive(mondayNight, makeUTCDate(2, 6, 0), 'UTC')).toBe(false);
  });

  it('falls back to UTC for an unknown timezone name', () => {
    expect(isScheduleActive(schoolMode, makeUTCDate(1, 9, 30), 'Not/AZone')).toBe(true);
  });

  it('follows the clock across a DST spring-forward change', () => {
    // New York, Sunday 2024-03-10: clocks jump 02:00 EST -> 03:00 EDT
    const s = { days_of_week: [0], start_time: '01:00', end_time: '04:00' };
    expect(isScheduleActive(s, new Date('2024-03-10T06:30:00Z'), 'America/New_York')).toBe(true);  // 01:30 EST
    expect(isScheduleActive(s, new Date('2024-03-10T07:30:00Z'), 'America/New_York')).toBe(true);  // 03:30 EDT
    expect(isScheduleActive(s, new Date('2024-03-10T08:00:00Z'), 'America/New_York')).toBe(false); // 04:00 EDT
  });

  it('handles the repeated hour on a DST fall-back change', () => {
    // New York, Sunday 2024-11-03: 01:00–02:00 happens twice (EDT then EST)
    const s = { days_of_week: [0], start_time: '01:00', end_time: '02:00' };
    expect(isScheduleActive(s, new Date('2024-11-03T05:30:00Z'), 'America/New_York')).toBe(true); // 01:30 EDT
    expect(isScheduleActive(s, new Date('2024-11-03T06:30:00Z'), 'America/New_York')).toBe(true); // 01:30 EST
    expect(isScheduleActive(s, new Date('2024-11-03T07:30:00Z'), 'America/New_York')).toBe(false); // 02:30 EST
  });
});

describe('isScheduleActive — boundary edge cases', () => {
  it('treats 22:00–24:00 as ending at midnight', () => {
    const s = { days_of_week: [1], start_time: '22:00', end_time: '24:00' };
    expect(isScheduleActive(s, makeUTCDate(1, 23, 59), 'UTC')).toBe(true);
    expect(isScheduleActive(s, makeUTCDate(1, 22, 0), 'UTC')).toBe(true);
    expect(isScheduleActive(s, makeUTCDate(2, 0, 0), 'UTC')).toBe(false); // Tuesday 00:00 = ended
  });

  it('treats 22:00–00:00 the same way', () => {
    const s = { days_of_week: [1], start_time: '22:00', end_time: '00:00' };
    expect(isScheduleActive(s, makeUTCDate(1, 23, 30), 'UTC')).toBe(true);
    expect(isScheduleActive(s, makeUTCDate(2, 0, 0), 'UTC')).toBe(false);
  });

  it('treats equal start and end as all day on the listed days', () => {
    const allDay = { days_of_week: [1], start_time: '00:00', end_time: '00:00' };
    expect(isScheduleActive(allDay, makeUTCDate(1, 12, 0), 'UTC')).toBe(true);
    expect(isScheduleActive(allDay, makeUTCDate(2, 12, 0), 'UTC')).toBe(false);
  });

  it('returns false for out-of-range times', () => {
    expect(isScheduleActive({ days_of_week: [1], start_time: '25:00', end_time: '06:00' }, makeUTCDate(1, 12, 0), 'UTC')).toBe(false);
    expect(isScheduleActive({ days_of_week: [1], start_time: '08:00', end_time: '15:60' }, makeUTCDate(1, 12, 0), 'UTC')).toBe(false);
    expect(isScheduleActive({ days_of_week: [1], start_time: '24:00', end_time: '06:00' }, makeUTCDate(1, 3, 0), 'UTC')).toBe(false);
  });
});
