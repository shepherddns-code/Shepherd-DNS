import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useModes, useSchedules, useActivateMode, useDeactivateMode, useCreateSchedule, useUpdateSchedule } from '../../hooks/useApi';
import { PageHeader, Card, Toggle, Modal, FullPageSpinner } from '../../components/ui';
import { Mode, Schedule, MODE_ICONS, DAYS } from '../../types';
import { RewardModeModal } from '../../components/rules/RewardModeModal';
import { TimeLimitsSection } from '../../components/rules/TimeLimitsSection';

export function SchedulesPage() {
  const { data: modes, isLoading } = useModes();
  const { data: schedules } = useSchedules();
  const activateMode = useActivateMode();
  const deactivateMode = useDeactivateMode();
  const createSchedule = useCreateSchedule();
  const updateSchedule = useUpdateSchedule();

  const [showAddSchedule, setShowAddSchedule] = useState(false);
  const [showRewardModal, setShowRewardModal] = useState(false);
  const [form, setForm] = useState({ name: '', days_of_week: [1, 2, 3, 4, 5] as number[], start_time: '20:00', end_time: '06:00', timezone: 'America/New_York' });

  function toggleDay(d: number) {
    setForm(f => ({ ...f, days_of_week: f.days_of_week.includes(d) ? f.days_of_week.filter(x => x !== d) : [...f.days_of_week, d] }));
  }

  async function handleSaveSchedule() {
    await createSchedule.mutateAsync(form);
    setShowAddSchedule(false);
    setForm({ name: '', days_of_week: [1, 2, 3, 4, 5], start_time: '20:00', end_time: '06:00', timezone: 'America/New_York' });
  }

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader title="Schedules" subtitle="Modes, daily time limits and time-based controls for your family" />

      {/* Modes */}
      <div className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Family Modes</h2>
        <div className="space-y-3">
          {(modes ?? []).map((mode: Mode) => (
            <ModeCard key={mode.id} mode={mode}
              onActivate={() => activateMode.mutate(mode.id)}
              onDeactivate={() => deactivateMode.mutate(mode.id)}
              onReward={mode.mode_type === 'reward' ? () => setShowRewardModal(true) : undefined}
            />
          ))}
        </div>
      </div>

      {/* Daily Time Limits */}
      <TimeLimitsSection />

      {/* Schedules */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted">Custom Schedules</h2>
          <button className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1" onClick={() => setShowAddSchedule(true)}>
            <Plus size={12} /> Add Schedule
          </button>
        </div>

        {(schedules ?? []).length === 0 ? (
          <Card>
            <div className="text-sm text-content-muted text-center py-6">No custom schedules yet. Create one to apply time-based rules to specific services.</div>
          </Card>
        ) : (
          <div className="space-y-3">
            {(schedules ?? []).map((schedule: Schedule) => (
              <Card key={schedule.id} className="flex items-center gap-4">
                <div className="flex-1">
                  <div className="font-semibold text-sm">{schedule.name}</div>
                  <div className="text-xs text-content-muted mt-0.5">
                    {schedule.days_of_week.map(d => DAYS[d]).join(', ')} · {schedule.start_time} – {schedule.end_time}
                  </div>
                </div>
                <Toggle checked={schedule.enabled} onChange={(v) => updateSchedule.mutate({ id: schedule.id, enabled: v } as any)} />
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Bedtime Mode info banner */}
      <div className="mt-6 bg-brand-blue-pale border border-brand-blue/20 rounded-lg p-4 text-sm text-brand-blue">
        <strong>Tip:</strong> Link a schedule to a Mode (e.g. Bedtime Mode) to automatically activate restrictions on a recurring schedule. Go to each mode's settings to assign a schedule.
      </div>

      <RewardModeModal open={showRewardModal} onClose={() => setShowRewardModal(false)} />

      {/* Add Schedule Modal */}
      <Modal open={showAddSchedule} onClose={() => setShowAddSchedule(false)} title="Add Schedule">
        <div className="space-y-4">
          <div>
            <label className="label">Schedule Name</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Bedtime — Weeknights" />
          </div>
          <div>
            <label className="label">Days</label>
            <div className="flex gap-1.5 mt-1">
              {DAYS.map((day, i) => (
                <button key={i} onClick={() => toggleDay(i)} className={`w-9 h-9 rounded-lg text-xs font-bold transition-all ${form.days_of_week.includes(i) ? 'bg-brand-blue text-white' : 'bg-surface-bg text-content-muted border border-surface-border'}`}>
                  {day.slice(0, 1)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Start Time</label>
              <input className="input" type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} />
            </div>
            <div>
              <label className="label">End Time</label>
              <input className="input" type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">Timezone</label>
            <input className="input" value={form.timezone} onChange={e => setForm(f => ({ ...f, timezone: e.target.value }))} placeholder="America/New_York" />
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => setShowAddSchedule(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveSchedule} disabled={!form.name.trim()}>Add Schedule</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ModeCard({ mode, onActivate, onDeactivate, onReward }: {
  mode: Mode;
  onActivate: () => void;
  onDeactivate: () => void;
  onReward?: () => void;
}) {
  const descriptions: Record<string, string> = {
    bedtime: 'Blocks games, streaming, and social media. Allows essential services.',
    school: 'Blocks entertainment on child devices. Allows school apps and learning tools.',
    family_time: 'Pauses individual entertainment on child devices during family time.',
    reward: 'Temporarily allows selected services. Expires automatically.',
    custom: 'Custom mode with your own rules.',
  };

  return (
    <Card className={`flex items-center gap-4 ${mode.enabled ? 'border-brand-blue bg-brand-blue-pale/40' : ''}`}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${mode.enabled ? 'bg-brand-blue-pale' : 'bg-surface-bg'}`}>
        {MODE_ICONS[mode.mode_type] ?? '⚙️'}
      </div>
      <div className="flex-1">
        <div className="font-bold text-sm flex items-center gap-2">
          {mode.name}
          {mode.enabled && <span className="text-xs bg-brand-blue text-white px-2 py-0.5 rounded-full">Active</span>}
        </div>
        <div className="text-xs text-content-muted mt-0.5">{descriptions[mode.mode_type] ?? ''}</div>
        {mode.schedules && (
          <div className="text-xs text-brand-blue mt-1">
            📅 Scheduled: {(mode.schedules as Schedule).days_of_week?.map((d: number) => DAYS[d]).join(', ')} · {(mode.schedules as Schedule).start_time} – {(mode.schedules as Schedule).end_time}
          </div>
        )}
        {mode.mode_type === 'reward' && mode.enabled && mode.expires_at && (
          <div className="text-xs text-amber-700 mt-1">
            ⭐ Ends at {new Date(mode.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        {mode.mode_type === 'reward' ? (
          <button onClick={() => onReward?.()} className="btn-primary text-xs py-1 px-3">
            {mode.enabled ? 'Reward Active ⭐' : 'Give Reward ⭐'}
          </button>
        ) : (
          <Toggle checked={mode.enabled} onChange={(v) => v ? onActivate() : onDeactivate()} />
        )}
      </div>
    </Card>
  );
}
