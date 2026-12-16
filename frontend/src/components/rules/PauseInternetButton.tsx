import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { usePauses, useCreatePause, useDeletePause } from '../../hooks/useApi';
import { activePauseFor, formatPauseUntil } from '../../lib/pause';
import { PausePreset } from '../../types';

const PRESET_OPTIONS: { value: PausePreset; label: string }[] = [
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: 'until_morning', label: 'Until morning' },
];

export function PauseInternetButton({
  targetType,
  targetId,
  compact = false,
}: {
  targetType: 'device' | 'person';
  targetId: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { data: pauses } = usePauses();
  const createPause = useCreatePause();
  const deletePause = useDeletePause();
  const pause = activePauseFor(pauses, targetType, targetId);

  if (pause) {
    return (
      <span className="inline-flex items-center gap-1.5">
        {!compact && (
          <span className="text-xs font-semibold text-status-blocked whitespace-nowrap">
            Paused until {formatPauseUntil(pause.pause_until)}
          </span>
        )}
        <button
          type="button"
          className="btn-secondary text-xs py-1 px-2 inline-flex items-center gap-1"
          onClick={() => deletePause.mutate(pause.id)}
          disabled={deletePause.isPending}
        >
          <Play size={11} /> Resume
        </button>
      </span>
    );
  }

  return (
    <span className="relative inline-block">
      <button
        type="button"
        className="btn-secondary text-xs py-1 px-2 inline-flex items-center gap-1"
        onClick={() => setOpen(o => !o)}
        title={`Pause internet for this ${targetType === 'person' ? 'person' : 'device'}`}
      >
        <Pause size={11} /> Pause
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 z-20 w-44 bg-white border border-surface-border rounded-lg shadow-lg p-1">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-content-muted">
              Pause internet for
            </div>
            {PRESET_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                className="w-full text-left px-2 py-1.5 text-xs font-semibold rounded hover:bg-surface-bg"
                disabled={createPause.isPending}
                onClick={() => {
                  createPause.mutate(
                    { target_type: targetType, target_id: targetId, preset: opt.value },
                    { onSuccess: () => setOpen(false) }
                  );
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </>
      )}
    </span>
  );
}
