import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  useTimeLimits, useTimeLimitUsage, useCreateTimeLimit, useUpdateTimeLimit, useDeleteTimeLimit,
  useDevices, useProfiles, usePeople, useServices,
} from '../../hooks/useApi';
import { Card, Modal, Toggle, ConfirmDialog } from '../ui';
import { DAYS, TimeLimit, Device, Profile, Person, Service, DailyUsage } from '../../types';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export function TimeLimitsSection() {
  const { data: limits } = useTimeLimits();
  const { data: usage } = useTimeLimitUsage();
  const { data: devices } = useDevices();
  const { data: profiles } = useProfiles();
  const { data: people } = usePeople();
  const { data: services } = useServices();
  const createLimit = useCreateTimeLimit();
  const updateLimit = useUpdateTimeLimit();
  const deleteLimit = useDeleteTimeLimit();

  const [showModal, setShowModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TimeLimit | null>(null);
  const [form, setForm] = useState({
    name: '',
    target: 'whole_home',
    service_id: '',
    daily_minutes: 60,
    days_of_week: ALL_DAYS as number[],
  });

  const usageByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of (usage ?? []) as DailyUsage[]) {
      map.set(`${row.device_id}|${row.service_id ?? 'all'}`, row.minutes);
    }
    return map;
  }, [usage]);

  function deviceProfileId(device: Device): string | null {
    return device.profile_id || device.people?.profile_id || device.rooms?.profile_id || null;
  }

  function targetDevices(limit: TimeLimit): string[] {
    const list = (devices ?? []) as Device[];
    if (limit.target_type === 'device') return list.filter(d => d.id === limit.target_id).map(d => d.id);
    if (limit.target_type === 'profile') return list.filter(d => deviceProfileId(d) === limit.target_id).map(d => d.id);
    if (limit.target_type === 'person') return list.filter(d => d.person_id === limit.target_id).map(d => d.id);
    return list.map(d => d.id);
  }

  function usedMinutes(limit: TimeLimit): number {
    const serviceKey = limit.service_id ?? 'all';
    return targetDevices(limit).reduce((sum, deviceId) => sum + (usageByKey.get(`${deviceId}|${serviceKey}`) ?? 0), 0);
  }

  function targetLabel(limit: TimeLimit): string {
    if (limit.target_type === 'whole_home') return 'Whole home';
    if (limit.target_type === 'profile') {
      const profile = ((profiles ?? []) as Profile[]).find(p => p.id === limit.target_id);
      return profile ? `${profile.name} (profile)` : 'Profile';
    }
    if (limit.target_type === 'person') {
      const person = ((people ?? []) as Person[]).find(p => p.id === limit.target_id);
      return person ? `${person.name} (shared across their devices)` : 'Family member';
    }
    const device = ((devices ?? []) as Device[]).find(d => d.id === limit.target_id);
    return device ? device.name : 'Device';
  }

  function serviceLabel(limit: TimeLimit): string {
    if (!limit.service_id) return 'All entertainment';
    const service = ((services ?? []) as Service[]).find(s => s.id === limit.service_id);
    return service?.name ?? 'Service';
  }

  function resetForm() {
    setForm({ name: '', target: 'whole_home', service_id: '', daily_minutes: 60, days_of_week: ALL_DAYS });
  }

  async function handleSave() {
    const [target_type, target_id] = form.target === 'whole_home'
      ? ['whole_home', null]
      : form.target.startsWith('profile:')
        ? ['profile', form.target.slice('profile:'.length)]
        : form.target.startsWith('person:')
          ? ['person', form.target.slice('person:'.length)]
          : ['device', form.target.slice('device:'.length)];

    await createLimit.mutateAsync({
      name: form.name.trim() || undefined,
      target_type,
      target_id,
      service_id: form.service_id || null,
      daily_minutes: Number(form.daily_minutes),
      days_of_week: form.days_of_week,
    });
    setShowModal(false);
    resetForm();
  }

  function toggleDay(day: number) {
    setForm(f => ({
      ...f,
      days_of_week: f.days_of_week.includes(day)
        ? f.days_of_week.filter(d => d !== day)
        : [...f.days_of_week, day].sort(),
    }));
  }

  const list = (limits ?? []) as TimeLimit[];
  const deviceList = (devices ?? []) as Device[];
  const profileList = (profiles ?? []) as Profile[];
  const peopleList = (people ?? []) as Person[];
  const serviceList = (services ?? []) as Service[];

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted">Daily Time Limits</h2>
        <button className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1" onClick={() => setShowModal(true)}>
          <Plus size={12} /> Add Limit
        </button>
      </div>

      {list.length === 0 ? (
        <Card>
          <div className="text-sm text-content-muted text-center py-6">
            No daily limits yet. Set a daily active-minute budget for entertainment, or for one service on one device.
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map(limit => {
            const used = usedMinutes(limit);
            const pct = Math.min(100, Math.round((used / limit.daily_minutes) * 100));
            const reached = used >= limit.daily_minutes && limit.enabled;
            return (
              <Card key={limit.id} className={reached ? 'border-status-blocked/40 bg-red-50/30' : ''}>
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{limit.name}</span>
                      {reached && <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-100 text-status-blocked">Limit reached</span>}
                      {!limit.enabled && <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-100 text-content-muted">Paused</span>}
                    </div>
                    <div className="text-xs text-content-muted mt-1">
                      {targetLabel(limit)} · {serviceLabel(limit)} · {limit.daily_minutes} min per day ·{' '}
                      {limit.days_of_week.length === 7 ? 'Every day' : limit.days_of_week.map(d => DAYS[d]).join(', ')}
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="flex-1 h-1.5 bg-surface-bg rounded-full overflow-hidden border border-surface-border">
                        <div
                          className={`h-full rounded-full ${reached ? 'bg-status-blocked' : 'bg-brand-blue'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-content-secondary whitespace-nowrap">
                        {used} / {limit.daily_minutes} min {limit.service_id ? 'today' : 'entertainment today'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <Toggle checked={limit.enabled} onChange={v => updateLimit.mutate({ id: limit.id, enabled: v })} />
                    <button
                      className="btn-secondary text-xs py-1 px-2 text-status-blocked hover:border-status-blocked"
                      onClick={() => setDeleteTarget(limit)}
                      aria-label={`Delete ${limit.name}`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="mt-2 text-xs text-content-muted">
        Active minutes come from DNS activity on protected devices. An "All entertainment" limit counts only minutes on entertainment services (games, video, streaming and social media). Other DNS activity does not count. A family-member limit is one shared budget across all of their devices. A device limit applies to that device alone. When a limit is reached, the service is blocked for the rest of the day. Checks run every 5 minutes.
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Add Daily Time Limit">
        <div className="space-y-4">
          <div>
            <label className="label">Name (optional)</label>
            <input
              className="input"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Roblox on weeknights"
            />
          </div>

          <div>
            <label className="label">Who or what</label>
            <select className="input" value={form.target} onChange={e => setForm(f => ({ ...f, target: e.target.value }))}>
              <option value="whole_home">Whole home (all devices, shared)</option>
              {peopleList.length > 0 && (
                <optgroup label="Family members (shared across their devices)">
                  {peopleList.map(p => <option key={p.id} value={`person:${p.id}`}>{p.name}</option>)}
                </optgroup>
              )}
              {profileList.length > 0 && (
                <optgroup label="Profiles">
                  {profileList.map(p => <option key={p.id} value={`profile:${p.id}`}>{p.name}</option>)}
                </optgroup>
              )}
              {deviceList.length > 0 && (
                <optgroup label="Devices">
                  {deviceList.map(d => <option key={d.id} value={`device:${d.id}`}>{d.name}</option>)}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="label">What to limit</label>
            <select className="input" value={form.service_id} onChange={e => setForm(f => ({ ...f, service_id: e.target.value }))}>
              <option value="">All entertainment (games, video, social media)</option>
              {serviceList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div>
            <label className="label">Daily limit</label>
            <div className="flex items-center gap-2 mt-1">
              <input
                className="input w-24"
                type="number"
                min={1}
                max={1440}
                value={form.daily_minutes}
                onChange={e => setForm(f => ({ ...f, daily_minutes: Number(e.target.value) || 0 }))}
              />
              <span className="text-xs text-content-muted">minutes per day</span>
              <div className="ml-auto flex gap-1">
                {[30, 60, 90, 120].map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, daily_minutes: m }))}
                    className={`px-2 py-1 rounded text-xs font-bold border ${form.daily_minutes === m ? 'bg-brand-blue text-white border-brand-blue' : 'bg-surface-bg text-content-secondary border-surface-border'}`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="label">Days</label>
            <div className="flex gap-1.5 mt-1">
              {DAYS.map((day, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggleDay(i)}
                  className={`w-9 h-9 rounded-lg text-xs font-bold transition-all ${form.days_of_week.includes(i) ? 'bg-brand-blue text-white' : 'bg-surface-bg text-content-muted border border-surface-border'}`}
                >
                  {day.slice(0, 1)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
            <button
              className="btn-primary"
              onClick={handleSave}
              disabled={form.days_of_week.length === 0 || form.daily_minutes < 1 || form.daily_minutes > 1440}
            >
              Add Limit
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteLimit.mutate(deleteTarget.id)}
        title="Remove time limit"
        message={`Remove "${deleteTarget?.name}"? Devices that are blocked by this limit will be unblocked at the next rule sync.`}
        confirmLabel="Remove Limit"
        danger
      />
    </div>
  );
}
