import { useState } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useToast } from '../../stores/toast';
import { formatDistanceToNow } from 'date-fns';

interface SyncLog {
  id: string;
  sync_type: string;
  status: string;
  details: { rules_count?: number } | null;
  created_at: string;
}

export function RuleSyncStatus({ compact = false }: { compact?: boolean }) {
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);

  // Poll the sync log every 60 seconds
  const { data: syncLogs, refetch } = useQuery<SyncLog[]>({
    queryKey: ['rule-sync-log'],
    queryFn: () => api.adguard.syncLog().then(r => r.data.data),
    refetchInterval: 60_000,
    retry: false,
  });

  const latest = (syncLogs ?? [])[0];
  const isHealthy = !latest || latest.status === 'success';
  const rulesCount = latest?.details?.rules_count ?? 0;
  const lastSyncTime = latest?.created_at
    ? formatDistanceToNow(new Date(latest.created_at), { addSuffix: true })
    : 'Never';

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await api.adguard.sync();
      await refetch();
      const count = res.data?.data?.rules_count ?? rulesCount;
      toast.success(`Rules synced — ${count} rules active`);
    } catch {
      toast.error('Sync failed. Check AdGuard connection in Settings.');
    } finally {
      setSyncing(false);
    }
  }

  if (compact) {
    return (
      <div className="flex items-center gap-2 text-xs">
        {isHealthy
          ? <CheckCircle2 size={13} className="text-status-allowed" />
          : <AlertCircle size={13} className="text-status-blocked" />}
        <span className={isHealthy ? 'text-content-muted' : 'text-status-blocked font-semibold'}>
          {isHealthy ? `Synced ${lastSyncTime}` : 'Sync failed'}
        </span>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="text-brand-blue hover:underline font-semibold"
        >
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border ${
      isHealthy
        ? 'bg-surface-bg border-surface-border'
        : 'bg-red-50 border-red-200'
    }`}>
      <div className="flex-shrink-0">
        {isHealthy
          ? <CheckCircle2 size={16} className="text-status-allowed" />
          : <AlertCircle size={16} className="text-status-blocked" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className={`text-sm font-semibold ${isHealthy ? 'text-content-primary' : 'text-status-blocked'}`}>
          {isHealthy ? 'DNS rules synced' : 'Last sync failed'}
        </div>
        <div className="text-xs text-content-muted">
          {latest
            ? `${rulesCount} rules active · Last synced ${lastSyncTime}`
            : 'No sync history yet'}
        </div>
      </div>
      <button
        onClick={handleSync}
        disabled={syncing}
        className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1.5 flex-shrink-0"
      >
        <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  );
}
