import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '../ui';
import { useServices, useDevices, useModes } from '../../hooks/useApi';
import { useToast } from '../../stores/toast';
import { Service, Device } from '../../types';
import { api } from '../../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
}

const DURATIONS = [
  { label: '30 minutes', minutes: 30 },
  { label: '45 minutes', minutes: 45 },
  { label: '1 hour',     minutes: 60 },
  { label: '2 hours',    minutes: 120 },
  { label: 'Until tonight', minutes: null }, // until 8 PM
];

export function RewardModeModal({ open, onClose }: Props) {
  const { data: services } = useServices();
  const { data: devices } = useDevices();
  const { data: modes } = useModes();
  const qc = useQueryClient();
  const toast = useToast();

  const [step, setStep] = useState<'config' | 'active'>('config');
  const [selectedService, setSelectedService] = useState('');
  const [selectedDevice, setSelectedDevice] = useState('all');
  const [selectedDuration, setSelectedDuration] = useState(60);
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [rewardModeId, setRewardModeId] = useState('');
  const [applying, setApplying] = useState(false);

  // Countdown timer. The server owns the expiry and restores the rules; the
  // browser timer only shows the time and asks the server to close early.
  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => {
      const left = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        setExpiresAt(null);
        finishReward('Reward Mode ended — rules restored');
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  function formatCountdown(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
  }

  async function finishReward(message: string) {
    const modeId = rewardModeId || (modes ?? []).find((m: any) => m.mode_type === 'reward')?.id;
    if (modeId) await api.modes.deactivate(modeId).catch(() => {});
    qc.invalidateQueries({ queryKey: ['modes'] });
    qc.invalidateQueries({ queryKey: ['rules'] });
    toast.info(message);
    setStep('config');
    setExpiresAt(null);
    onClose();
  }

  async function handleApply() {
    if (!selectedService) { toast.warning('Please select a service'); return; }
    setApplying(true);

    try {
      const deviceIds = selectedDevice === 'all' ? [] : [selectedDevice];
      const res = await api.modes.startReward({
        service_id: selectedService,
        device_ids: deviceIds,
        minutes: selectedDuration,
      });
      const result = res.data?.data;
      const expiry = new Date(result?.expires_at ?? Date.now() + selectedDuration * 60 * 1000);
      const left = Math.max(0, Math.floor((expiry.getTime() - Date.now()) / 1000));

      setRewardModeId(result?.mode?.id ?? '');
      setExpiresAt(expiry);
      setSecondsLeft(left);
      setTotalSeconds(left || selectedDuration * 60);
      setStep('active');

      qc.invalidateQueries({ queryKey: ['modes'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
      toast.success(`Reward Mode active for ${DURATIONS.find(d => d.minutes === selectedDuration)?.label ?? 'set time'}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error?.message ?? 'Failed to activate Reward Mode');
    } finally {
      setApplying(false);
    }
  }

  async function handleExpire() {
    await finishReward('Reward Mode ended — rules restored');
  }

  function handleClose() {
    if (step === 'active') {
      if (!confirm('Reward Mode is still active. End it early?')) return;
      handleExpire();
    } else {
      setStep('config');
      onClose();
    }
  }

  const serviceName = (services ?? []).find((s: Service) => s.id === selectedService)?.name ?? '';
  const deviceName = selectedDevice === 'all'
    ? 'all devices'
    : (devices ?? []).find((d: Device) => d.id === selectedDevice)?.name ?? 'selected device';

  const progressPct = expiresAt && totalSeconds > 0
    ? Math.max(0, (secondsLeft / totalSeconds) * 100)
    : 0;

  return (
    <Modal open={open} onClose={handleClose} title="⭐ Reward Mode">
      {step === 'config' ? (
        <div className="space-y-4">
          <p className="text-sm text-content-secondary">
            Temporarily allow access to a service as a reward. Access will automatically expire when the timer runs out.
          </p>

          <div>
            <label className="label">Service to allow</label>
            <select className="input" value={selectedService} onChange={e => setSelectedService(e.target.value)}>
              <option value="">Select a service…</option>
              {(services ?? [])
                .filter((s: Service) => s.maturity_level <= 4)
                .map((s: Service) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
          </div>

          <div>
            <label className="label">Allow on</label>
            <select className="input" value={selectedDevice} onChange={e => setSelectedDevice(e.target.value)}>
              <option value="all">All devices</option>
              {(devices ?? []).map((d: Device) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Duration</label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {DURATIONS.filter(d => d.minutes !== null).map(d => (
                <button
                  key={d.minutes}
                  onClick={() => setSelectedDuration(d.minutes!)}
                  className={`p-2.5 rounded-lg border-2 text-sm font-semibold transition-all text-center ${
                    selectedDuration === d.minutes
                      ? 'border-brand-gold bg-amber-50 text-amber-800'
                      : 'border-surface-border text-content-muted hover:border-brand-gold/40'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-amber-50 border border-brand-gold rounded-lg p-3 text-xs text-amber-800">
            <strong>What happens:</strong> {selectedService ? serviceName : 'The service'} will be temporarily allowed{' '}
            on {selectedDevice === 'all' ? 'all devices' : deviceName} for{' '}
            {DURATIONS.find(d => d.minutes === selectedDuration)?.label ?? '—'}.
            After that, the previous rule is automatically restored.
          </div>

          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={handleClose}>Cancel</button>
            <button
              className="btn-primary"
              onClick={handleApply}
              disabled={!selectedService || applying}
            >
              {applying ? 'Activating…' : '⭐ Activate Reward'}
            </button>
          </div>
        </div>
      ) : (
        <div className="text-center py-4">
          <div className="text-5xl mb-4">⭐</div>
          <div className="text-2xl font-bold text-content-primary mb-1">
            {formatCountdown(secondsLeft)}
          </div>
          <div className="text-sm text-content-muted mb-4">
            {serviceName} allowed on {deviceName}
          </div>

          {/* Progress bar */}
          <div className="w-full bg-surface-bg rounded-full h-2.5 mb-5 overflow-hidden">
            <div
              className="h-full bg-brand-gold rounded-full transition-all duration-1000"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="text-xs text-content-muted mb-5">
            Access will automatically end when the timer expires, even if you close this page.
          </p>

          <button
            className="btn-secondary text-status-blocked hover:border-status-blocked"
            onClick={handleExpire}
          >
            End Reward Early
          </button>
        </div>
      )}
    </Modal>
  );
}
