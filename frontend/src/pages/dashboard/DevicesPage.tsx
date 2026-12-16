import { useState } from 'react';
import { Plus, Copy, Check, Wifi, AlertTriangle, Monitor } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDevices, usePeople, useRooms, useProfiles, useCreateDevice, useUpdateDevice, useDeleteDevice, useAssignDevice, useDeviceDnsSetup, usePauses } from '../../hooks/useApi';
import { PauseInternetButton } from '../../components/rules/PauseInternetButton';
import { activePauseFor, formatPauseUntil } from '../../lib/pause';
import { PageHeader, Card, Modal, ConfirmDialog, FullPageSpinner, EmptyState, StatusPill } from '../../components/ui';
import { Device, InternetPause, DEVICE_ICONS, DEVICE_LABELS } from '../../types';
import { formatDistanceToNow } from 'date-fns';

export function DevicesPage() {
  const { data: devices, isLoading } = useDevices();
  const { data: people } = usePeople();
  const { data: rooms } = useRooms();
  const { data: profiles } = useProfiles();
  const createDevice = useCreateDevice();
  const updateDevice = useUpdateDevice();
  const deleteDevice = useDeleteDevice();
  const assignDevice = useAssignDevice();
  const { data: pauses } = usePauses();
  const activePauses = (pauses ?? []) as InternetPause[];

  const [showAdd, setShowAdd] = useState(false);
  const [setupDevice, setSetupDevice] = useState<Device | null>(null);
  const [assignTarget, setAssignTarget] = useState<Device | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Device | null>(null);
  const [form, setForm] = useState({ name: '', device_type: 'iphone' as any });
  const [assignForm, setAssignForm] = useState({ person_id: '', room_id: '', profile_id: '' });
  const [copied, setCopied] = useState<string | null>(null);

  const { data: dnsSetup } = useDeviceDnsSetup(setupDevice?.id ?? '');

  async function handleAddDevice() {
    await createDevice.mutateAsync(form);
    setShowAdd(false);
    setForm({ name: '', device_type: 'iphone' });
  }

  async function handleAssign() {
    if (!assignTarget) return;
    // Empty selects mean "none"; send null so the API validation accepts it.
    const payload = {
      person_id: assignForm.person_id || null,
      room_id: assignForm.room_id || null,
      profile_id: assignForm.profile_id || null,
    };
    await assignDevice.mutateAsync({ id: assignTarget.id, ...payload });
    setAssignTarget(null);
  }

  function copyToClipboard(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  }

  if (isLoading) return <FullPageSpinner />;

  function profileNameFor(device: Device): string | null {
    if (device.profiles?.name) return device.profiles.name;
    if (device.person_id) {
      const person = (people ?? []).find((p: any) => p.id === device.person_id);
      if (person?.profiles?.name) return `${person.profiles.name} (from person)`;
    }
    if (device.room_id) {
      const room = (rooms ?? []).find((r: any) => r.id === device.room_id);
      if (room?.profiles?.name) return `${room.profiles.name} (from room)`;
    }
    return null;
  }

  const unassigned = (devices ?? []).filter((d: Device) => !d.person_id && !d.room_id);
  const assigned = (devices ?? []).filter((d: Device) => d.person_id || d.room_id);

  return (
    <div className="p-6">
      <PageHeader
        title="Devices"
        subtitle={`${(devices ?? []).length} total · ${(devices ?? []).filter((d: Device) => d.status === 'active').length} active`}
        action={<button className="btn-primary flex items-center gap-2" onClick={() => setShowAdd(true)}><Plus size={15} /> Add Device</button>}
      />

      {/* Unassigned banner */}
      {unassigned.length > 0 && (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-5">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={16} className="text-status-review" />
            <span className="text-sm font-bold text-status-review">{unassigned.length} device{unassigned.length !== 1 ? 's' : ''} not yet assigned</span>
          </div>
          <div className="space-y-2">
            {unassigned.map((d: Device) => (
              <div key={d.id} className="flex items-center gap-2 bg-white rounded p-2">
                <span>{DEVICE_ICONS[d.device_type] ?? '📡'}</span>
                <span className="text-sm font-medium flex-1">{d.name}</span>
                <button className="btn-primary text-xs py-1 px-2.5" onClick={() => { setAssignTarget(d); setAssignForm({ person_id: '', room_id: '', profile_id: '' }); }}>Assign</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Device list */}
      {(devices ?? []).length === 0 ? (
        <EmptyState icon="📱" title="No devices yet" description="Add devices to start applying DNS filtering per device." action={<button className="btn-primary" onClick={() => setShowAdd(true)}>Add first device</button>} />
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border text-xs text-content-muted font-bold uppercase tracking-wide">
                <th className="text-left py-2.5 pr-4">Device</th>
                <th className="text-left py-2.5 pr-4">Assigned to</th>
                <th className="text-left py-2.5 pr-4">Profile</th>
                <th className="text-left py-2.5 pr-4">Last seen</th>
                <th className="text-left py-2.5 pr-4">Status</th>
                <th className="text-right py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(devices ?? []).map((device: Device) => {
                const devicePause = activePauseFor(activePauses, 'device', device.id);
                const personPause = device.person_id ? activePauseFor(activePauses, 'person', device.person_id) : undefined;
                const paused = devicePause ?? personPause;
                const pauseOnPerson = !devicePause && !!personPause;
                return (
                <tr key={device.id} className="border-b border-surface-border last:border-0 hover:bg-surface-bg/50 transition-colors">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg">{DEVICE_ICONS[device.device_type] ?? '📡'}</span>
                      <div>
                        <Link to={`/devices/${device.id}`} className="font-semibold hover:text-brand-blue hover:underline transition-colors">{device.name}</Link>
                        <div className="text-xs text-content-muted">{DEVICE_LABELS[device.device_type] ?? device.device_type}</div>
                        {paused && (
                          <div className="text-xs font-semibold text-status-blocked">
                            Paused until {formatPauseUntil(paused.pause_until)}
                            {pauseOnPerson && ` · ${device.people?.name ?? 'family member'}'s pause`}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-content-secondary">
                    {device.people?.name ?? device.rooms?.name ?? <span className="text-content-muted italic">Unassigned</span>}
                  </td>
                  <td className="py-3 pr-4 text-content-secondary">
                    {profileNameFor(device) ?? <span className="text-content-muted italic">None</span>}
                  </td>
                  <td className="py-3 pr-4 text-content-muted text-xs">
                    {device.last_seen_at ? formatDistanceToNow(new Date(device.last_seen_at), { addSuffix: true }) : 'Never'}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusPill variant={
                      device.status === 'active' ? 'allowed' :
                      device.status === 'bypass_risk' ? 'blocked' :
                      device.status === 'needs_setup' ? 'review' : 'unknown'
                    }>
                      {device.status === 'active' ? '● Protected' :
                       device.status === 'bypass_risk' ? '⚠ Bypass risk' :
                       device.status === 'needs_setup' ? '○ Setup needed' : '○ Inactive'}
                    </StatusPill>
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <PauseInternetButton
                        targetType={pauseOnPerson ? 'person' : 'device'}
                        targetId={pauseOnPerson ? device.person_id! : device.id}
                        compact
                      />
                      <button className="btn-secondary text-xs py-1 px-2" onClick={() => setSetupDevice(device)}>
                        <Wifi size={12} className="inline mr-1" />DNS Setup
                      </button>
                      <button className="btn-secondary text-xs py-1 px-2" onClick={() => { setAssignTarget(device); setAssignForm({ person_id: device.person_id ?? '', room_id: device.room_id ?? '', profile_id: device.profile_id ?? '' }); }}>
                        Assign
                      </button>
                      <button className="btn-secondary text-xs py-1 px-2 text-status-blocked hover:border-status-blocked" onClick={() => setDeleteTarget(device)}>✕</button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* Add Device Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Device">
        <div className="space-y-4">
          <div>
            <label className="label">Device Name</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Noa's iPad" />
          </div>
          <div>
            <label className="label">Device Type</label>
            <select className="input" value={form.device_type} onChange={e => setForm(f => ({ ...f, device_type: e.target.value }))}>
              {Object.entries(DEVICE_LABELS).map(([k, v]) => <option key={k} value={k}>{DEVICE_ICONS[k]} {v}</option>)}
            </select>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleAddDevice} disabled={!form.name.trim()}>Add Device</button>
          </div>
        </div>
      </Modal>

      {/* Assign Modal */}
      <Modal open={!!assignTarget} onClose={() => setAssignTarget(null)} title={`Assign ${assignTarget?.name}`}>
        <div className="space-y-4">
          <p className="text-sm text-content-secondary">Who or where does this device belong to? Rules will apply based on the assignment.</p>
          <div>
            <label className="label">Assign to Person</label>
            <select className="input" value={assignForm.person_id} onChange={e => setAssignForm(f => ({ ...f, person_id: e.target.value, room_id: '' }))}>
              <option value="">— No person —</option>
              {(people ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 text-xs text-content-muted"><div className="flex-1 border-t border-surface-border" />or<div className="flex-1 border-t border-surface-border" /></div>
          <div>
            <label className="label">Assign to Room (shared device)</label>
            <select className="input" value={assignForm.room_id} onChange={e => setAssignForm(f => ({ ...f, room_id: e.target.value, person_id: '' }))}>
              <option value="">— No room —</option>
              {(rooms ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Override Profile (optional)</label>
            <select className="input" value={assignForm.profile_id} onChange={e => setAssignForm(f => ({ ...f, profile_id: e.target.value }))}>
              <option value="">Use person/room profile</option>
              {(profiles ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => setAssignTarget(null)}>Cancel</button>
            <button className="btn-primary" onClick={handleAssign}>Save Assignment</button>
          </div>
        </div>
      </Modal>

      {/* DNS Setup Modal */}
      <Modal open={!!setupDevice} onClose={() => setSetupDevice(null)} title={`DNS Setup — ${setupDevice?.name}`}>
        {dnsSetup ? (
          <div className="space-y-4">
            <p className="text-sm text-content-secondary">{dnsSetup.instructions}</p>
            {[
              { label: 'DNS-over-HTTPS URL', value: dnsSetup.doh_url, key: 'doh' },
              ...(dnsSetup.dot_hostname ? [{ label: 'DNS-over-TLS Hostname', value: dnsSetup.dot_hostname, key: 'dot' }] : []),
              { label: 'Primary DNS', value: dnsSetup.primary_dns, key: 'primary' },
              { label: 'Secondary DNS', value: dnsSetup.secondary_dns, key: 'secondary' },
            ].map(({ label, value, key }) => (
              <div key={key}>
                <label className="label">{label}</label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-surface-bg border border-surface-border rounded px-3 py-2 text-xs font-mono text-content-primary truncate">{value}</code>
                  <button onClick={() => copyToClipboard(value, key)} className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1 flex-shrink-0">
                    {copied === key ? <><Check size={12} className="text-status-allowed" /> Copied</> : <><Copy size={12} /> Copy</>}
                  </button>
                </div>
              </div>
            ))}
            <div className="bg-amber-50 border border-brand-gold rounded p-3 text-xs text-amber-800">
              <strong>DNS Identity:</strong> <code>{dnsSetup.dns_identity}</code><br />
              This uniquely identifies this device. Keep it private.
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-8"><Monitor size={32} className="text-content-muted animate-pulse" /></div>
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteDevice.mutate(deleteTarget.id)}
        title="Remove device"
        message={`Remove "${deleteTarget?.name}"? This will delete all device-specific rules.`}
        confirmLabel="Remove Device"
        danger
      />
    </div>
  );
}
