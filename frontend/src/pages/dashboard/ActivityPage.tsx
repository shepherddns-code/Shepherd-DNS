import { useState } from 'react';
import { Download } from 'lucide-react';
import { useActivity, useDevices, useServices, useDeleteAllLogs, useTenant } from '../../hooks/useApi';
import { PageHeader, Card, StatusPill, ConfirmDialog, FullPageSpinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useToastStore } from '../../stores/toast';
import { DnsQuery, Service } from '../../types';
import { format } from 'date-fns';

type Filters = {
  action: string;
  device_id: string;
  service_id: string;
  q: string;
  range: 'today' | '24h' | '7d' | '30d' | 'all';
  limit: number;
};

function rangeFrom(range: Filters['range']): string | undefined {
  if (range === 'all') return undefined;
  const date = new Date();
  if (range === 'today') {
    date.setHours(0, 0, 0, 0);
  } else if (range === '24h') {
    date.setDate(date.getDate() - 1);
  } else if (range === '7d') {
    date.setDate(date.getDate() - 7);
  } else {
    date.setDate(date.getDate() - 30);
  }
  return date.toISOString();
}

function buildParams(filters: Filters) {
  return {
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.device_id ? { device_id: filters.device_id } : {}),
    ...(filters.service_id ? { service_id: filters.service_id } : {}),
    ...(filters.q.trim() ? { q: filters.q.trim() } : {}),
    ...(rangeFrom(filters.range) ? { from: rangeFrom(filters.range) } : {}),
    limit: filters.limit,
  };
}

export function ActivityPage() {
  const [filters, setFilters] = useState<Filters>({
    action: '',
    device_id: '',
    service_id: '',
    q: '',
    range: '24h',
    limit: 200,
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { data: activity, isLoading } = useActivity(buildParams(filters));
  const { data: devices } = useDevices();
  const { data: services } = useServices();
  const deleteAll = useDeleteAllLogs();
  const { data: tenant } = useTenant();
  const toast = useToastStore.getState();
  const retentionDays = tenant?.dns_log_retention_days ?? 7;

  function setFilter<K extends keyof Filters>(key: K, val: Filters[K]) {
    setFilters(f => ({ ...f, [key]: val }));
  }

  async function handleExport() {
    setExporting(true);
    try {
      const response = await api.activity.exportCsv(buildParams({ ...filters, limit: 5000 }));
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `shepherddns-activity-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Activity exported as CSV');
    } catch {
      toast.error('Could not export activity');
    } finally {
      setExporting(false);
    }
  }

  const actionPill = (action: string) => {
    if (action === 'blocked') return <StatusPill variant="blocked">✗ Blocked</StatusPill>;
    if (action === 'filtered') return <StatusPill variant="scheduled">⚡ Filtered</StatusPill>;
    return <StatusPill variant="allowed">✓ Allowed</StatusPill>;
  };

  const rows = (activity ?? []) as DnsQuery[];
  const timeFormat = filters.range === 'today' || filters.range === '24h' ? 'h:mm:ss a' : 'MMM d, h:mm a';

  return (
    <div className="p-6">
      <PageHeader
        title="Activity Log"
        subtitle="DNS requests from all devices on your network"
        action={
          <div className="flex items-center gap-2">
            <button
              className="btn-secondary flex items-center gap-2"
              onClick={handleExport}
              disabled={exporting || rows.length === 0}
            >
              <Download size={15} /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button className="btn-danger flex items-center gap-2" onClick={() => setShowDeleteConfirm(true)}>
              🗑 Delete All Logs
            </button>
          </div>
        }
      />

      {/* Filters */}
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <input
          className="input max-w-56"
          value={filters.q}
          onChange={e => setFilter('q', e.target.value)}
          placeholder="Search domain…"
          aria-label="Search domain"
        />
        <select className="input max-w-36" value={filters.range} onChange={e => setFilter('range', e.target.value as Filters['range'])}>
          <option value="today">Today</option>
          <option value="24h">Last 24 hours</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="all">All time</option>
        </select>
        <select className="input max-w-32" value={filters.action} onChange={e => setFilter('action', e.target.value)}>
          <option value="">All actions</option>
          <option value="allowed">Allowed</option>
          <option value="blocked">Blocked</option>
          <option value="filtered">Filtered</option>
        </select>
        <select className="input max-w-44" value={filters.device_id} onChange={e => setFilter('device_id', e.target.value)}>
          <option value="">All devices</option>
          {(devices ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input max-w-44" value={filters.service_id} onChange={e => setFilter('service_id', e.target.value)}>
          <option value="">All services</option>
          {((services ?? []) as Service[]).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="input max-w-32" value={String(filters.limit)} onChange={e => setFilter('limit', Number(e.target.value))}>
          <option value="100">Last 100</option>
          <option value="200">Last 200</option>
          <option value="500">Last 500</option>
          <option value="1000">Last 1000</option>
        </select>
        <span className="text-xs text-content-muted ml-auto">Auto-refreshes every 30 seconds</span>
      </div>

      {/* Log table */}
      {isLoading ? <FullPageSpinner /> : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface-bg border-b border-surface-border text-xs text-content-muted font-bold uppercase tracking-wide">
                <th className="text-left px-4 py-2.5 w-28">Time</th>
                <th className="text-left px-4 py-2.5 w-36">Device</th>
                <th className="text-left px-4 py-2.5 w-32">Service</th>
                <th className="text-left px-4 py-2.5">Domain</th>
                <th className="text-left px-4 py-2.5 w-28">Action</th>
                <th className="text-left px-4 py-2.5">Reason</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q: DnsQuery) => (
                <tr key={q.id} className="border-b border-surface-border last:border-0 hover:bg-surface-bg/40 transition-colors">
                  <td className="px-4 py-2 text-xs text-content-muted whitespace-nowrap">
                    {format(new Date(q.timestamp), timeFormat)}
                  </td>
                  <td className="px-4 py-2 font-medium text-xs">{q.devices?.name ?? q.client_id ?? '—'}</td>
                  <td className="px-4 py-2 text-xs">{q.services?.name ?? <span className="text-content-muted italic">Unknown</span>}</td>
                  <td className="px-4 py-2 font-mono text-xs text-content-secondary max-w-64 truncate">{q.domain}</td>
                  <td className="px-4 py-2">{actionPill(q.action)}</td>
                  <td className="px-4 py-2 text-xs text-content-muted truncate max-w-48">{q.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {rows.length === 0 && (
            <div className="text-center py-12 text-content-muted text-sm">
              No activity matches these filters. Clear a filter or try a wider date range.
            </div>
          )}
        </Card>
      )}

      {/* Privacy note */}
      <div className="mt-4 text-xs text-content-muted flex items-center gap-2">
        🔒 DNS logs are kept for {retentionDays} day{retentionDays === 1 ? '' : 's'}. Change retention in Settings.
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={() => deleteAll.mutate()}
        title="Delete all DNS logs"
        message="This will permanently delete all DNS query history for your family. This cannot be undone."
        confirmLabel="Delete All Logs"
        danger
      />
    </div>
  );
}
