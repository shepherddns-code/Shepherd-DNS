import { format, isToday, isTomorrow } from 'date-fns';
import { InternetPause } from '../types';

export function formatPauseUntil(iso: string): string {
  const date = new Date(iso);
  if (isToday(date)) return `today at ${format(date, 'h:mm a')}`;
  if (isTomorrow(date)) return `tomorrow at ${format(date, 'h:mm a')}`;
  return format(date, 'MMM d, h:mm a');
}

export function activePauseFor(
  pauses: InternetPause[] | undefined,
  targetType: 'device' | 'person',
  targetId: string
): InternetPause | undefined {
  return (pauses ?? []).find(
    p => p.target_type === targetType &&
      p.target_id === targetId &&
      new Date(p.pause_until).getTime() > Date.now()
  );
}
