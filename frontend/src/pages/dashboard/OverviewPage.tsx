import { useNavigate } from 'react-router-dom';
import { Shield, AlertCircle } from 'lucide-react';
import {
  useActivitySummary, useDevices, useModes, useReviewQueue,
  useAdGuardStatus, useActivateMode, useDeactivateMode, usePeople,
  usePauses, useDeletePause,
} from '../../hooks/useApi';
import { PauseInternetButton } from '../../components/rules/PauseInternetButton';
import { activePauseFor, formatPauseUntil } from '../../lib/pause';
import { StatusPill, Toggle, FullPageSpinner, Card, CardHeader, EmptyState } from '../../components/ui';
import { OnboardingChecklist } from '../../components/ui/OnboardingChecklist';
import { RuleSyncStatus } from '../../components/ui/RuleSyncStatus';
import { Mode, Device, Person, InternetPause } from '../../types';
import { formatDistanceToNow } from 'date-fns';
import clsx from 'clsx';

export function OverviewPage() {
  const navigate = useNavigate();
  const { data: summary, isLoading: summaryLoading } = useActivitySummary();
  const { data: devices } = useDevices();
  const { data: modes } = useModes();
  const { data: reviewItems } = useReviewQueue();
  const { data: adguardStatus } = useAdGuardStatus();
  const { data: people } = usePeople();
  const activateMode = useActivateMode();
  const deactivateMode = useDeactivateMode();
  const { data: pauses } = usePauses();
  const deletePause = useDeletePause();
  const activePauses = (pauses ?? []) as InternetPause[];

  const activeDevices = (devices ?? []).filter((d: Device) => d.status === 'active');
  const reviewCount = (reviewItems ?? []).length;
  const activeModes = (modes ?? []).filter((m: Mode) => m.enabled);
  const hasActivity = (summary?.total ?? 0) > 0;

  function pauseTargetName(p: InternetPause): string {
    if (p.target_type === 'person') {
      return ((people ?? []) as Person[]).find(x => x.id === p.target_id)?.name ?? 'Family member';
    }
    return ((devices ?? []) as Device[]).find(d => d.id === p.target_id)?.name ?? 'Device';
  }

  if (summaryLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-lg font-bold">Overview</h1>
          <p className="text-sm text-content-muted mt-0.5">
            {activeDevices.length} devices active · Last updated just now
          </p>
        </div>
        {adguardStatus
          ? <StatusPill variant="allowed">● Protected</StatusPill>
          : <StatusPill variant="blocked">⚠ DNS offline</StatusPill>}
      </div>

      {/* Onboarding checklist — auto-hides when all steps complete */}
      <OnboardingChecklist
        devices={devices ?? []}
        modes={modes ?? []}
        peopleCount={(people ?? []).length}
        adguardConnected={!!adguardStatus}
        hasActivity={hasActivity}
      />

      {/* Protection banner */}
      <div className="bg-gradient-to-r from-brand-blue to-brand-blue-light rounded-card p-5 mb-5 flex items-center justify-between text-white">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-white/15 rounded-full flex items-center justify-center">
            <Shield size={24} className="text-white" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wide opacity-60">Family Protection</div>
            <div className="text-xl font-bold mt-0.5">
              {adguardStatus ? 'Fully Active' : 'DNS Not Connected'}
            </div>
            <div className="text-sm opacity-70 mt-0.5">
              {adguardStatus
                ? `AdGuard Home connected · ${adguardStatus.version ?? ''}`
                : 'Configure DNS in Settings → Router Setup to start protecting your family'}
            </div>
          </div>
        </div>
        <div className="flex gap-6">
          {[
            { n: (devices ?? []).length, l: 'Devices' },
            { n: summary?.blocked ?? 0, l: 'Blocked today' },
            { n: reviewCount, l: 'Review queue' },
          ].map(({ n, l }) => (
            <div key={l} className="text-center">
              <div className="text-2xl font-bold">{n}</div>
              <div className="text-xs opacity-60 mt-0.5">{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Rule sync status */}
      <div className="mb-5">
        <RuleSyncStatus />
      </div>

      {/* Active internet pauses */}
      {activePauses.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-5">
          <div className="text-sm font-bold text-status-blocked mb-1">
            ⏸ Internet paused for {activePauses.length} {activePauses.length === 1 ? 'target' : 'targets'}
          </div>
          <div className="space-y-1.5">
            {activePauses.map((p: InternetPause) => (
              <div key={p.id} className="flex items-center gap-3 flex-wrap">
                <span className="text-sm text-content-secondary flex-1">
                  <strong className="text-content-primary">{pauseTargetName(p)}</strong> · until {formatPauseUntil(p.pause_until)}
                </span>
                <button className="btn-secondary text-xs py-1 px-2" onClick={() => deletePause.mutate(p.id)}>
                  Resume
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active modes banner */}
      {activeModes.length > 0 && (
        <div className="bg-amber-50 border border-brand-gold rounded-lg p-3 flex items-center gap-3 mb-5">
          <span className="text-xl">🌙</span>
          <div className="flex-1">
            <div className="text-sm font-bold text-amber-800">
              {activeModes.map((m: Mode) => m.name).join(', ')} active
            </div>
            <div className="text-xs text-amber-700">Entertainment and social media restricted on child devices</div>
          </div>
        </div>
      )}

      {/* Review queue alert */}
      {reviewCount > 0 && (
        <div
          className="bg-purple-50 border border-purple-200 rounded-lg p-3 flex items-center gap-3 mb-5 cursor-pointer hover:bg-purple-100 transition-colors"
          onClick={() => navigate('/review')}
        >
          <AlertCircle size={18} className="text-status-review flex-shrink-0" />
          <div className="flex-1">
            <div className="text-sm font-bold text-status-review">
              {reviewCount} item{reviewCount !== 1 ? 's' : ''} need your attention
            </div>
            <div className="text-xs text-purple-600">New services or devices detected — review and apply rules</div>
          </div>
          <div className="text-status-review text-sm font-bold">Review →</div>
        </div>
      )}

      {/* Stats grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
        {[
          { label: 'Requests today', value: summary?.total?.toLocaleString() ?? '—', color: '' },
          { label: 'Blocked today', value: summary?.blocked?.toLocaleString() ?? '—', color: 'text-status-blocked' },
          { label: 'Block rate', value: summary?.block_rate ? `${(summary.block_rate * 100).toFixed(1)}%` : '—', color: '' },
          { label: 'Devices active', value: activeDevices.length, color: '' },
        ].map(({ label, value, color }) => (
          <Card key={label} className="card-sm">
            <div className="text-xs text-content-muted font-bold uppercase tracking-wide mb-2">{label}</div>
            <div className={clsx('text-2xl font-bold', color || 'text-content-primary')}>{value}</div>
          </Card>
        ))}
      </div>

      {/* Modes + Devices + Family members */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-5">
        <Card>
          <CardHeader title="Modes" subtitle="Time-based controls" action={
            <button className="btn-secondary text-xs py-1 px-2" onClick={() => navigate('/schedules')}>Manage</button>
          } />
          {(modes ?? []).map((mode: Mode) => (
            <div key={mode.id} className="flex items-center gap-3 py-2.5 border-b border-surface-border last:border-0">
              <span className="text-lg">
                {mode.mode_type === 'bedtime' ? '🌙' : mode.mode_type === 'school' ? '📚' : mode.mode_type === 'family_time' ? '👨‍👩‍👧' : '⭐'}
              </span>
              <div className="flex-1">
                <div className="text-sm font-semibold">{mode.name}</div>
                <div className="text-xs text-content-muted">{mode.enabled ? 'Active now' : 'Not active'}</div>
              </div>
              <Toggle
                checked={mode.enabled}
                onChange={(v) => v ? activateMode.mutate(mode.id) : deactivateMode.mutate(mode.id)}
              />
            </div>
          ))}
          {!(modes ?? []).length && (
            <EmptyState title="No modes configured" description="Set up Bedtime Mode in Schedules." />
          )}
        </Card>

        <Card>
          <CardHeader title="Devices" subtitle={`${(devices ?? []).length} total`} action={
            <button className="btn-secondary text-xs py-1 px-2" onClick={() => navigate('/devices')}>View all</button>
          } />
          {(devices ?? []).slice(0, 5).map((device: Device) => {
            const devicePause = activePauseFor(activePauses, 'device', device.id);
            const personPause = device.person_id ? activePauseFor(activePauses, 'person', device.person_id) : undefined;
            const paused = devicePause ?? personPause;
            const pauseOnPerson = !devicePause && !!personPause;
            return (
              <div key={device.id} className="flex items-center gap-3 py-2.5 border-b border-surface-border last:border-0">
                <span className="text-lg">
                  {['iphone','ipad'].includes(device.device_type) ? '📱'
                    : ['smart_tv','roku'].includes(device.device_type) ? '📺'
                    : ['xbox','playstation','nintendo_switch'].includes(device.device_type) ? '🎮'
                    : '💻'}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{device.name}</div>
                  {paused ? (
                    <div className="text-xs text-status-blocked font-semibold">
                      Paused until {formatPauseUntil(paused.pause_until)}
                      {pauseOnPerson && ` · ${device.people?.name ?? 'family member'}'s pause`}
                    </div>
                  ) : (
                    <div className="text-xs text-content-muted">
                      {device.people?.name ?? device.rooms?.name ?? 'Unassigned'} ·{' '}
                      {device.last_seen_at
                        ? formatDistanceToNow(new Date(device.last_seen_at), { addSuffix: true })
                        : 'never seen'}
                    </div>
                  )}
                </div>
                <PauseInternetButton
                  targetType={pauseOnPerson ? 'person' : 'device'}
                  targetId={pauseOnPerson ? device.person_id! : device.id}
                  compact
                />
                <StatusPill variant={
                  paused ? 'blocked'
                  : device.status === 'active' ? 'allowed'
                  : device.status === 'bypass_risk' ? 'blocked'
                  : 'unknown'
                }>
                  {paused ? '⏸' : device.status === 'active' ? '●' : device.status === 'bypass_risk' ? '⚠' : '○'}
                </StatusPill>
              </div>
            );
          })}
          {!(devices ?? []).length && (
            <EmptyState icon="📱" title="No devices yet" description="Add your first device to start filtering." action={
              <button className="btn-primary text-xs py-1.5 px-3" onClick={() => navigate('/devices')}>
                Add device
              </button>
            } />
          )}
        </Card>

        <Card>
          <CardHeader title="Family members" subtitle="Pause all their devices" />
          {((people ?? []) as Person[]).map(person => {
            const personDeviceCount = (devices ?? []).filter((d: Device) => d.person_id === person.id).length;
            return (
            <div key={person.id} className="flex items-center gap-3 py-2.5 border-b border-surface-border last:border-0">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold truncate">{person.name}</div>
                <div className="text-xs text-content-muted">
                  <span className="capitalize">{person.role}</span>
                  {personDeviceCount === 0 && ' · no devices'}
                </div>
              </div>
              <PauseInternetButton targetType="person" targetId={person.id} compact />
            </div>
            );
          })}
          {!(people ?? []).length && (
            <EmptyState title="No family members yet" description="Add people to pause their devices." />
          )}
        </Card>
      </div>

      {/* DNS limitation notice */}
      <div className="bg-surface-bg border border-surface-border rounded-lg p-4 text-xs text-content-secondary">
        <strong className="text-content-primary">What ShepherdDNS can and cannot do:</strong>{' '}
        ShepherdDNS blocks or allows services by DNS — YouTube, Roblox, TikTok, Netflix, Discord, adult sites, malware, and more.
        DNS <em>cannot</em> filter specific videos inside YouTube, specific titles inside Netflix, or private in-app messages.
        For title-level controls, use each app's built-in parental controls as an extra layer.
      </div>
    </div>
  );
}
