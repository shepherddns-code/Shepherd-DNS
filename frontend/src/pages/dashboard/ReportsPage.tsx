import { useWeeklyReport } from '../../hooks/useApi';
import { PageHeader, Card, FullPageSpinner, MaturityBadge } from '../../components/ui';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { WeeklyReport } from '../../types';

export function ReportsPage() {
  const { data: rawReport, isLoading } = useWeeklyReport();
  const report = rawReport as WeeklyReport | undefined;

  if (isLoading) return <FullPageSpinner />;

  const summary = report?.summary;
  const topServices = report?.top_services ?? [];
  const topBlocked = report?.top_blocked ?? [];
  const topDevices = report?.top_devices ?? [];
  const newServices = report?.new_services ?? [];
  const maxDeviceCount = Math.max(1, ...topDevices.map(d => d.count));

  return (
    <div className="p-6">
      <PageHeader title="Reports" subtitle="Last 7 days of DNS activity across your family" />

      {/* Summary banner */}
      <div className="bg-brand-blue-pale border border-brand-blue/20 rounded-card p-5 mb-6">
        <div className="text-sm font-bold text-brand-blue mb-2">Weekly Family Summary</div>
        <p className="text-sm text-brand-blue/80 leading-relaxed">
          Your family made <strong>{summary?.total_requests?.toLocaleString() ?? '—'}</strong> DNS requests in the last 7 days.{' '}
          <strong>{summary?.blocked?.toLocaleString() ?? '—'}</strong> were blocked ({summary?.block_rate ? `${(summary.block_rate * 100).toFixed(1)}%` : '—'} block rate).
          {report?.review_pending ? ` ${report.review_pending} suggestion${report.review_pending === 1 ? '' : 's'} wait for review.` : ' The review queue is clear.'}
          {newServices.length > 0 ? ` ${newServices.length} new service${newServices.length === 1 ? '' : 's'} were discovered.` : ''}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
        {[
          { label: 'Total requests', value: summary?.total_requests?.toLocaleString() ?? '0' },
          { label: 'Blocked', value: summary?.blocked?.toLocaleString() ?? '0', color: 'text-status-blocked' },
          { label: 'Allowed', value: summary?.allowed?.toLocaleString() ?? '0', color: 'text-status-allowed' },
          { label: 'Block rate', value: summary?.block_rate ? `${(summary.block_rate * 100).toFixed(1)}%` : '0%' },
        ].map(({ label, value, color }) => (
          <Card key={label} className="card-sm text-center">
            <div className="text-xs text-content-muted font-bold uppercase tracking-wide mb-2">{label}</div>
            <div className={`text-2xl font-bold ${color ?? 'text-content-primary'}`}>{value}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        {/* Top services */}
        <Card>
          <div className="text-sm font-bold mb-4">Most Used Services</div>
          {topServices.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={topServices} layout="vertical" margin={{ left: 20, right: 10 }}>
                <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                <Tooltip formatter={(v: any) => [v, 'requests']} />
                <Bar dataKey="count" fill="#3C9A5F" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="text-sm text-content-muted text-center py-10">No activity data yet</div>
          )}
        </Card>

        {/* Top blocked */}
        <Card>
          <div className="text-sm font-bold mb-4">Most Blocked Services</div>
          {topBlocked.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={topBlocked} layout="vertical" margin={{ left: 20, right: 10 }}>
                <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                <Tooltip formatter={(v: any) => [v, 'blocked']} />
                <Bar dataKey="count" fill="#D9534F" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="text-sm text-content-muted text-center py-10">No blocked requests yet</div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Most active devices */}
        <Card>
          <div className="text-sm font-bold mb-4">Most Active Devices</div>
          {topDevices.length > 0 ? (
            <div className="space-y-3">
              {topDevices.map(device => (
                <div key={device.id}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-content-primary">{device.name}</span>
                    <span className="text-content-muted">{device.count.toLocaleString()} requests</span>
                  </div>
                  <div className="h-2 bg-surface-bg rounded-full overflow-hidden border border-surface-border">
                    <div
                      className="h-full bg-brand-blue rounded-full"
                      style={{ width: `${Math.max(4, Math.round((device.count / maxDeviceCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-content-muted text-center py-10">No device activity yet</div>
          )}
        </Card>

        {/* New services discovered */}
        <Card>
          <div className="text-sm font-bold mb-4">New Services This Week</div>
          {newServices.length > 0 ? (
            <div className="space-y-2.5">
              {newServices.map(service => (
                <div key={service.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{service.name}</div>
                    <div className="text-[11px] text-content-muted capitalize">{service.category?.replace(/_/g, ' ')}</div>
                  </div>
                  <MaturityBadge level={service.maturity_level} />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-content-muted text-center py-10">No new services discovered this week</div>
          )}
        </Card>
      </div>

      <div className="mt-5 text-xs text-content-muted">
        Report covers the last 7 days. Open the Activity Log to search individual requests, filter by device or service, and export CSV.
      </div>
    </div>
  );
}
