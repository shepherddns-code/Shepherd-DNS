import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, Check, Wifi, RefreshCw } from 'lucide-react';
import {
  useDevice, useDeviceDnsSetup, useActivity,
  useRules, useServices, useProfiles,
  useSetDeviceRule, useUpdateDevice, usePauses,
} from '../../hooks/useApi';
import { PauseInternetButton } from '../../components/rules/PauseInternetButton';
import { activePauseFor } from '../../lib/pause';
import {
  Card, CardHeader, StatusPill, PolicyBadge, MaturityBadge,
  FullPageSpinner, EmptyState, Toggle,
} from '../../components/ui';
import { Policy, Service, DEVICE_ICONS, DEVICE_LABELS } from '../../types';
import { format, formatDistanceToNow } from 'date-fns';
import { api } from '../../lib/api';
import { useToast } from '../../stores/toast';
import clsx from 'clsx';

export function DeviceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const { data: device, isLoading: deviceLoading } = useDevice(id!);
  const { data: dnsSetup } = useDeviceDnsSetup(id!);
  const { data: activity } = useActivity({ device_id: id, limit: 50 });
  const { data: rules } = useRules();
  const { data: services } = useServices();
  const { data: profiles } = useProfiles();
  const setDeviceRule = useSetDeviceRule();
  const updateDevice = useUpdateDevice();
  const { data: pauses } = usePauses();

  const [copied, setCopied] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<'activity' | 'rules' | 'setup'>('activity');

  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  }

  async function handleSync() {
    setSyncing(true);
    try {
      await api.adguard.sync();
      toast.success('Rules synced to DNS');
    } catch {
      toast.error('Sync failed — check AdGuard connection');
    } finally { setSyncing(false); }
  }

  if (deviceLoading) return <FullPageSpinner />;
  if (!device) return (
    <div className="p-6">
      <EmptyState icon="📱" title="Device not found" action={
        <button className="btn-primary" onClick={() => navigate('/devices')}>Back to devices</button>
      } />
    </div>
  );

  // Build this device's rules map
  const deviceRulesMap: Record<string, Policy> = {};
  for (const r of rules?.device_rules ?? []) {
    if (r.device_id === id) deviceRulesMap[r.service_id] = r.policy;
  }

  const statusConfig = {
    active:       { label: 'Protected', pill: 'allowed' as const, icon: '✓' },
    inactive:     { label: 'Inactive',  pill: 'unknown' as const,  icon: '○' },
    needs_setup:  { label: 'Needs DNS setup', pill: 'review' as const, icon: '!' },
    bypass_risk:  { label: 'Bypass risk detected', pill: 'blocked' as const, icon: '⚠' },
  };
  const sc = statusConfig[device.status as keyof typeof statusConfig] ?? statusConfig.inactive;

  const devicePause = activePauseFor(pauses, 'device', device.id);
  const personPause = device.person_id ? activePauseFor(pauses, 'person', device.person_id) : undefined;
  const effectivePause = devicePause ?? personPause;
  const pauseOnPerson = !devicePause && !!personPause;

  const effectiveProfileId = device.profile_id || device.people?.profile_id || device.rooms?.profile_id || null;
  const effectiveProfile = (profiles ?? []).find((p: any) => p.id === effectiveProfileId);
  const inheritedFrom = device.profile_id
    ? ''
    : device.people?.profile_id
      ? ' (from person)'
      : device.rooms?.profile_id
        ? ' (from room)'
        : '';
  const profileLabel = effectiveProfile?.name
    ? `${effectiveProfile.name}${inheritedFrom}`
    : effectiveProfileId
      ? `Profile${inheritedFrom}`
      : null;

  return (
    <div className="p-6">
      {/* Back button */}
      <button onClick={() => navigate('/devices')} className="flex items-center gap-1.5 text-sm text-content-muted hover:text-brand-blue transition-colors mb-5">
        <ArrowLeft size={14} /> Back to Devices
      </button>

      {/* Header */}
      <div className="flex items-start gap-4 mb-6">
        <div className="w-14 h-14 bg-brand-blue-pale rounded-xl flex items-center justify-center text-3xl flex-shrink-0">
          {DEVICE_ICONS[device.device_type] ?? '📡'}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-xl font-bold">{device.name}</h1>
            <StatusPill variant={sc.pill}>{sc.icon} {sc.label}</StatusPill>
            {effectivePause && (
              <StatusPill variant="blocked">
                ⏸ Paused{pauseOnPerson ? ` (${device.people?.name ?? 'family member'}'s pause)` : ''}
              </StatusPill>
            )}
          </div>
          <div className="text-sm text-content-muted flex items-center gap-3 flex-wrap">
            <span>{DEVICE_LABELS[device.device_type] ?? device.device_type}</span>
            {device.people && <span>· {device.people.name}</span>}
            {device.rooms && <span>· {device.rooms.name}</span>}
            {profileLabel && <span>· {profileLabel} profile</span>}
            {device.last_seen_at && (
              <span>· Last seen {formatDistanceToNow(new Date(device.last_seen_at), { addSuffix: true })}</span>
            )}
          </div>
        </div>
        <PauseInternetButton
          targetType={pauseOnPerson ? 'person' : 'device'}
          targetId={pauseOnPerson ? device.person_id! : device.id}
        />
        <button
          onClick={handleSync}
          disabled={syncing}
          className="btn-secondary flex items-center gap-1.5 text-sm"
        >
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
          Sync rules
        </button>
      </div>

      {/* Bypass risk warning */}
      {device.status === 'bypass_risk' && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-5 flex items-start gap-3">
          <span className="text-xl">⚠️</span>
          <div>
            <div className="font-bold text-sm text-status-blocked mb-1">Possible DNS bypass detected</div>
            <p className="text-sm text-content-secondary">
              DNS activity from this device suggests a VPN, iCloud Private Relay, or direct DNS-over-HTTPS connection
              may be bypassing ShepherdDNS. Check the Activity Log for bypass signals, and consider disabling
              Private Relay or VPN apps on this device.
            </p>
          </div>
        </div>
      )}

      {/* DNS Identity card */}
      <Card className="mb-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-content-muted uppercase tracking-wide mb-0.5">DNS Identity</div>
            <code className="text-sm font-mono text-brand-blue">{device.dns_identity}</code>
            <div className="text-xs text-content-muted mt-0.5">Unique identifier for this device's DNS profile</div>
          </div>
          <button onClick={() => copyText(device.dns_identity, 'identity')} className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1">
            {copied === 'identity' ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
          </button>
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex gap-1 mb-5 bg-surface-bg border border-surface-border rounded-lg p-1 w-fit">
        {([
          { key: 'activity', label: '📋 Activity' },
          { key: 'rules',    label: '⚙️ Rules' },
          { key: 'setup',    label: '🔧 DNS Setup' },
        ] as const).map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={clsx(
              'px-4 py-1.5 rounded text-sm font-semibold transition-all',
              activeTab === tab.key
                ? 'bg-white shadow-sm text-content-primary'
                : 'text-content-muted hover:text-content-primary'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Activity tab */}
      {activeTab === 'activity' && (
        <Card className="p-0">
          <div className="px-4 py-3 border-b border-surface-border">
            <div className="text-sm font-bold">Recent DNS Activity</div>
            <div className="text-xs text-content-muted">Last 50 requests from this device</div>
          </div>
          {!(activity ?? []).length ? (
            <EmptyState
              icon="📡"
              title="No activity yet"
              description="Configure this device to use ShepherdDNS DNS to see activity here."
            />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-bg text-xs text-content-muted font-bold uppercase tracking-wide border-b border-surface-border">
                  <th className="text-left px-4 py-2">Time</th>
                  <th className="text-left px-4 py-2">Service</th>
                  <th className="text-left px-4 py-2">Domain</th>
                  <th className="text-left px-4 py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {(activity ?? []).map((q: any) => (
                  <tr key={q.id} className="border-b border-surface-border last:border-0 hover:bg-surface-bg/40">
                    <td className="px-4 py-2 text-xs text-content-muted whitespace-nowrap">
                      {format(new Date(q.timestamp), 'h:mm:ss a')}
                    </td>
                    <td className="px-4 py-2 text-xs font-medium">
                      {q.services?.name ?? <span className="text-content-muted italic">Unknown</span>}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-content-secondary max-w-xs truncate">{q.domain}</td>
                    <td className="px-4 py-2">
                      {q.action === 'blocked'
                        ? <StatusPill variant="blocked">✗ Blocked</StatusPill>
                        : q.action === 'filtered'
                        ? <StatusPill variant="scheduled">⚡ Filtered</StatusPill>
                        : <StatusPill variant="allowed">✓ Allowed</StatusPill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {/* Rules tab */}
      {activeTab === 'rules' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm text-content-secondary">
              Device-specific rules override profile rules. Leave blank to use the assigned profile's rules.
            </p>
          </div>
          {(services ?? [])
            .filter((s: Service) => s.maturity_level >= 2)
            .slice(0, 20)
            .map((service: Service) => {
              const currentPolicy = deviceRulesMap[service.id] ?? null;
              return (
                <div key={service.id} className="flex items-center gap-3 bg-white border border-surface-border rounded-lg px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold">{service.name}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-content-muted capitalize">{service.category.replace('_', ' ')}</span>
                      <MaturityBadge level={service.maturity_level} />
                    </div>
                  </div>
                  <select
                    className="text-sm border border-surface-border rounded-lg px-3 py-1.5 bg-white cursor-pointer focus:outline-none focus:border-brand-blue"
                    value={currentPolicy ?? ''}
                    onChange={e => {
                      if (e.target.value) {
                        setDeviceRule.mutate({ device_id: id!, service_id: service.id, policy: e.target.value as Policy });
                      }
                    }}
                  >
                    <option value="">Use profile default</option>
                    <option value="allow">✓ Allow</option>
                    <option value="block">✗ Block</option>
                    <option value="schedule_only">⏰ Schedule only</option>
                    <option value="ask_parent">? Ask parent</option>
                    <option value="log_only">👁 Log only</option>
                  </select>
                  {currentPolicy && <PolicyBadge policy={currentPolicy} />}
                </div>
              );
            })}
          <p className="text-xs text-content-muted mt-2">
            Use the <a href="/rules" className="text-brand-blue hover:underline">Rules Matrix</a> to manage all rules across all profiles at once.
          </p>
        </div>
      )}

      {/* DNS Setup tab */}
      {activeTab === 'setup' && dnsSetup && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="Setup instructions" subtitle={`For: ${DEVICE_LABELS[device.device_type] ?? device.device_type}`} />
            <div className="bg-brand-blue-pale border border-brand-blue/20 rounded-lg p-3 text-sm text-brand-blue mb-4">
              {dnsSetup.instructions}
            </div>

            <div className="space-y-3">
              {[
                { label: 'DNS-over-HTTPS (recommended)', value: dnsSetup.doh_url, key: 'doh' },
                ...(dnsSetup.dot_hostname ? [{ label: 'DNS-over-TLS hostname', value: dnsSetup.dot_hostname, key: 'dot' }] : []),
                { label: 'Primary DNS', value: dnsSetup.primary_dns, key: 'primary' },
                { label: 'Secondary DNS', value: dnsSetup.secondary_dns, key: 'secondary' },
              ].map(({ label, value, key }) => (
                <div key={key}>
                  <div className="text-xs font-bold text-content-muted uppercase tracking-wide mb-1">{label}</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-surface-bg border border-surface-border rounded-lg px-3 py-2 text-xs font-mono truncate">
                      {value ?? 'Not configured'}
                    </code>
                    {value && (
                      <button onClick={() => copyText(value, key)} className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1 flex-shrink-0">
                        {copied === key ? <><Check size={11} className="text-status-allowed" /> Copied</> : <><Copy size={11} /> Copy</>}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Protection health" />
            {[
              {
                ok: device.status === 'active',
                label: 'Device using ShepherdDNS',
                detail: device.last_seen_at
                  ? `Last seen ${formatDistanceToNow(new Date(device.last_seen_at), { addSuffix: true })}`
                  : 'Never seen — check DNS settings',
              },
              {
                ok: device.status !== 'bypass_risk',
                label: 'No bypass detected',
                detail: device.status === 'bypass_risk' ? 'VPN or Private Relay activity detected' : 'No bypass signals in recent traffic',
              },
              {
                ok: !!device.profile_id || !!device.person_id || !!device.room_id,
                label: 'Assigned to a person or room',
                detail: device.people?.name ?? device.rooms?.name ?? 'Not assigned — using family defaults',
              },
              {
                ok: !!effectiveProfileId,
                label: 'Profile configured',
                detail: profileLabel ?? 'No profile — rules may not apply correctly',
              },
            ].map(({ ok, label, detail }) => (
              <div key={label} className="flex items-start gap-3 py-2.5 border-b border-surface-border last:border-0">
                <span className={`text-sm font-bold flex-shrink-0 mt-0.5 ${ok ? 'text-status-allowed' : 'text-status-blocked'}`}>
                  {ok ? '✓' : '✗'}
                </span>
                <div>
                  <div className={`text-sm font-semibold ${ok ? 'text-content-primary' : 'text-status-blocked'}`}>{label}</div>
                  <div className="text-xs text-content-muted">{detail}</div>
                </div>
              </div>
            ))}
          </Card>

          <div className="bg-amber-50 border border-brand-gold rounded-lg p-4 text-xs text-amber-800">
            <strong>DNS limitations on this device type:</strong> Some devices (school-managed Chromebooks, iOS with iCloud Private Relay, Android with Private DNS) may partially bypass DNS filtering. For the strongest protection, use DNS-over-HTTPS or DNS-over-TLS where available.
          </div>
        </div>
      )}
    </div>
  );
}
