import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenant, useUpdateTenant, useAdGuardStatus, useDeleteAllLogs } from '../../hooks/useApi';
import { useAuthStore } from '../../stores/auth';
import { api } from '../../lib/api';
import { PageHeader, Card, Toggle, ConfirmDialog, FullPageSpinner, StatusPill } from '../../components/ui';

export function SettingsPage() {
  const { data: tenant, isLoading } = useTenant();
  const { data: adguardStatus } = useAdGuardStatus();
  const updateTenant = useUpdateTenant();
  const deleteAllLogs = useDeleteAllLogs();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const [showDeleteLogsConfirm, setShowDeleteLogsConfirm] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // AI settings default to true when the column is missing
  const aiClassification = tenant?.ai_classification_enabled !== false;
  const aiAutoLabel = tenant?.ai_auto_label_enabled !== false;
  const aiAutoBlock = tenant?.ai_auto_block_high_risk !== false;
  const aiSuggestions = tenant?.ai_suggestions_enabled !== false;
  const retentionDays: number = tenant?.dns_log_retention_days ?? 7;
  const summaryDays: number = tenant?.summary_retention_days ?? 30;

  async function handleSync() {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await api.adguard.sync();
      setSyncMsg(`✓ Synced ${res.data.data.rules_count} rules to AdGuard`);
    } catch {
      setSyncMsg('✗ Sync failed. Check AdGuard connection.');
    } finally { setSyncing(false); }
  }

  async function handleLogout() {
    await api.auth.logout().catch(() => {});
    logout();
    navigate('/login');
  }

  async function handleExport() {
    setExporting(true);
    setExportMsg('');
    try {
      const res = await api.tenant.export();
      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shepherddns-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportMsg('✓ Export downloaded');
    } catch {
      setExportMsg('✗ Export failed. Please try again.');
    } finally { setExporting(false); }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.auth.deleteAccount();
      logout();
      navigate('/login');
    } catch (err: any) {
      setDeleting(false);
      setDeleteError(err.response?.data?.error?.message ?? 'Could not delete the account. Please try again.');
    }
  }

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6 max-w-3xl">
      <PageHeader title="Settings" subtitle="Account, DNS, privacy, and AI configuration" />

      {/* Family Account */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Family Account</h2>
        <Card>
          <SettingsRow label="Family name" value={tenant?.name ?? '—'} />
          <SettingsRow label="Timezone" value={tenant?.timezone ?? '—'} />
          <SettingsRow label="Protection style" value={tenant?.protection_style ?? '—'}>
            <select className="input max-w-36 text-xs py-1" value={tenant?.protection_style ?? 'balanced'}
              onChange={e => updateTenant.mutate({ protection_style: e.target.value })}>
              <option value="light">Light</option>
              <option value="balanced">Balanced</option>
              <option value="strict">Strict</option>
              <option value="custom">Custom</option>
            </select>
          </SettingsRow>
          <SettingsRow label="Account email" value={user?.email ?? '—'} />
          <SettingsRow label="Role" value={user?.role ?? '—'} />
        </Card>
      </section>

      {/* DNS Setup */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">DNS Engine</h2>
        <Card>
          <SettingsRow label="AdGuard Home" value="">
            {adguardStatus ? (
              <StatusPill variant="allowed">● Connected · v{adguardStatus.version}</StatusPill>
            ) : (
              <StatusPill variant="blocked">✗ Not reachable</StatusPill>
            )}
          </SettingsRow>
          {adguardStatus?.dns_addresses?.length > 0 && (
            <SettingsRow label="DNS addresses" value={adguardStatus.dns_addresses.join(', ')} />
          )}
          <SettingsRow label="Rule sync" value={syncMsg}>
            <button className="btn-secondary text-xs py-1 px-2.5" onClick={handleSync} disabled={syncing}>
              {syncing ? 'Syncing…' : '↻ Force sync now'}
            </button>
          </SettingsRow>
          <SettingsRow label="Router setup guide" value="Step-by-step for Google Nest, Eero, TP-Link, and more">
            <button className="btn-secondary text-xs py-1 px-2.5" onClick={() => navigate('/router-setup')}>
              Open guide →
            </button>
          </SettingsRow>
        </Card>
      </section>

      {/* Log Retention */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Privacy & Log Retention</h2>
        <Card>
          <SettingsRow label="DNS log retention" value="Older DNS logs are deleted automatically">
            <select className="input max-w-32 text-xs py-1" value={retentionDays}
              onChange={e => updateTenant.mutate({ dns_log_retention_days: Number(e.target.value) })}>
              {daysOptions(retentionDays).map(d => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}
            </select>
          </SettingsRow>
          <SettingsRow label="Summary reports" value="How long summary data is kept">
            <select className="input max-w-32 text-xs py-1" value={summaryDays}
              onChange={e => updateTenant.mutate({ summary_retention_days: Number(e.target.value) })}>
              {daysOptions(summaryDays).map(d => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}
            </select>
          </SettingsRow>
          <SettingsRow label="Audit logs" value="180 days (fixed)" />
          <div className="pt-3 mt-3 border-t border-surface-border flex gap-3">
            <button className="btn-danger text-xs" onClick={() => setShowDeleteLogsConfirm(true)}>🗑 Delete all DNS logs</button>
            <button className="btn-secondary text-xs" onClick={handleExport} disabled={exporting}>
              {exporting ? 'Exporting…' : '📤 Export data'}
            </button>
            {exportMsg && <span className="text-xs text-content-muted self-center">{exportMsg}</span>}
          </div>
        </Card>

        <div className="mt-3 bg-surface-bg border border-surface-border rounded-lg p-4 text-xs text-content-secondary leading-relaxed">
          <strong className="text-content-primary">Privacy commitment:</strong> ShepherdDNS stores only DNS metadata (domain names, timestamps, and device identifiers). We never store content, page text, or personal communications. We don't sell your data. You can delete all logs at any time.
        </div>
      </section>

      {/* AI Settings */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">AI Settings</h2>
        <Card>
          <SettingsRow label="AI service classification" value="Identify unknown domain clusters automatically">
            <Toggle checked={aiClassification} onChange={v => updateTenant.mutate({ ai_classification_enabled: v })} />
          </SettingsRow>
          <SettingsRow label="Auto-label high-confidence services" value="Auto-label when AI confidence ≥ 95%">
            <Toggle checked={aiAutoLabel} onChange={v => updateTenant.mutate({ ai_auto_label_enabled: v })} />
          </SettingsRow>
          <SettingsRow label="Auto-block high-risk services" value="Adult content, malware, phishing detected automatically">
            <Toggle checked={aiAutoBlock} onChange={v => updateTenant.mutate({ ai_auto_block_high_risk: v })} />
          </SettingsRow>
          <SettingsRow label="AI suggestions" value="Show policy recommendations for review">
            <Toggle checked={aiSuggestions} onChange={v => updateTenant.mutate({ ai_suggestions_enabled: v })} />
          </SettingsRow>
        </Card>
      </section>

      {/* DNS Limitations */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">What DNS Can and Cannot Do</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-green-50 border border-green-100 rounded-lg p-4 text-sm text-green-800">
            <div className="font-bold mb-2">✅ ShepherdDNS can block or allow</div>
            <ul className="space-y-1 text-xs">
              {['YouTube, TikTok, Netflix, Roblox', 'Discord, Reddit, Twitch, Steam', 'Adult content websites', 'Gambling sites', 'Malware and phishing domains', 'VPN and proxy bypass services', 'Any service by its DNS domains'].map(i => <li key={i}>• {i}</li>)}
            </ul>
          </div>
          <div className="bg-amber-50 border border-amber-100 rounded-lg p-4 text-sm text-amber-800">
            <div className="font-bold mb-2">⚠ DNS cannot control</div>
            <ul className="space-y-1 text-xs">
              {['Specific videos inside YouTube', 'Specific titles inside Netflix', 'Private messages or in-app chats', 'Encrypted page content', 'Content inside HTTPS connections', 'iCloud Private Relay bypass', 'VPN-routed traffic'].map(i => <li key={i}>• {i}</li>)}
            </ul>
            <p className="text-[10px] mt-2 opacity-70">For title-level controls, use each streaming app's built-in parental controls.</p>
          </div>
        </div>
      </section>

      {/* Account actions */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Account</h2>
        <Card>
          <div className="flex gap-3">
            <button className="btn-secondary text-sm" onClick={handleLogout}>Sign out</button>
            <button className="btn-danger text-sm" onClick={() => setShowDeleteAccountConfirm(true)} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete account'}
            </button>
          </div>
          {deleteError && <p className="text-xs text-status-blocked mt-3">{deleteError}</p>}
        </Card>
      </section>

      {/* Confirms */}
      <ConfirmDialog open={showDeleteLogsConfirm} onClose={() => setShowDeleteLogsConfirm(false)}
        onConfirm={() => deleteAllLogs.mutate()}
        title="Delete all DNS logs" message="This permanently deletes all DNS query history. This cannot be undone."
        confirmLabel="Delete All Logs" danger />

      <ConfirmDialog open={showDeleteAccountConfirm} onClose={() => setShowDeleteAccountConfirm(false)}
        onConfirm={handleDeleteAccount}
        title="Delete account" message="This permanently deletes your family account, all devices, rules, and logs. This cannot be undone."
        confirmLabel="Delete Account" danger />
    </div>
  );
}

function daysOptions(current: number): number[] {
  return Array.from(new Set([1, 3, 7, 14, 30, 90, 180, 365, current])).sort((a, b) => a - b);
}

function SettingsRow({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-surface-border last:border-0">
      <div>
        <div className="text-sm font-semibold text-content-primary">{label}</div>
        {value && <div className="text-xs text-content-muted mt-0.5">{value}</div>}
      </div>
      {children && <div className="ml-4 flex-shrink-0">{children}</div>}
    </div>
  );
}
