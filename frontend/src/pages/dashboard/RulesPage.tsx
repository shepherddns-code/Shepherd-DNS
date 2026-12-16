import { useState } from 'react';
import { useRules, useProfiles, useServices, useSetProfileRule, useSetDeviceRule, useDevices } from '../../hooks/useApi';
import { PageHeader, FullPageSpinner, PolicyBadge, Card, MaturityBadge } from '../../components/ui';
import { Policy, Service, Profile } from '../../types';
import clsx from 'clsx';

const POLICIES: Policy[] = ['allow', 'block', 'schedule_only', 'ask_parent', 'log_only'];

export function RulesPage() {
  const { data: rules, isLoading: rulesLoading } = useRules();
  const { data: profiles } = useProfiles();
  const { data: services } = useServices();
  const { data: devices } = useDevices();
  const setProfileRule = useSetProfileRule();
  const setDeviceRule = useSetDeviceRule();

  const [view, setView] = useState<'profiles' | 'devices'>('profiles');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [editingCell, setEditingCell] = useState<{ serviceId: string; targetId: string } | null>(null);

  const profileRules: Record<string, Record<string, Policy>> = {};
  const deviceRules: Record<string, Record<string, Policy>> = {};

  for (const r of rules?.profile_rules ?? []) {
    if (!profileRules[r.service_id]) profileRules[r.service_id] = {};
    profileRules[r.service_id][r.profile_id] = r.policy;
  }
  for (const r of rules?.device_rules ?? []) {
    if (!deviceRules[r.service_id]) deviceRules[r.service_id] = {};
    deviceRules[r.service_id][r.device_id] = r.policy;
  }

  const categories: string[] = ([...new Set((services ?? []).map((s: Service) => s.category))] as string[]).sort();

  const filteredServices = (services ?? []).filter((s: Service) => {
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (categoryFilter && s.category !== categoryFilter) return false;
    return true;
  });

  const columns = view === 'profiles'
    ? (profiles ?? []).filter((p: Profile) => p.profile_type !== 'whole_home')
    : (devices ?? []).slice(0, 6);

  function getPolicy(serviceId: string, targetId: string): Policy | null {
    return view === 'profiles'
      ? (profileRules[serviceId]?.[targetId] ?? null)
      : (deviceRules[serviceId]?.[targetId] ?? null);
  }

  async function setPolicy(serviceId: string, targetId: string, policy: Policy) {
    if (view === 'profiles') {
      await setProfileRule.mutateAsync({ profile_id: targetId, service_id: serviceId, policy });
    } else {
      await setDeviceRule.mutateAsync({ device_id: targetId, service_id: serviceId, policy });
    }
    setEditingCell(null);
  }

  if (rulesLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader
        title="Rules Matrix"
        subtitle="Set allow/block rules for each service by profile or device. Click any cell to change."
      />

      {/* Controls */}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex bg-surface-bg border border-surface-border rounded-lg overflow-hidden">
          <button onClick={() => setView('profiles')} className={clsx('px-3 py-1.5 text-sm font-semibold transition-colors', view === 'profiles' ? 'bg-brand-blue text-white' : 'text-content-muted hover:text-content-primary')}>By Profile</button>
          <button onClick={() => setView('devices')} className={clsx('px-3 py-1.5 text-sm font-semibold transition-colors', view === 'devices' ? 'bg-brand-blue text-white' : 'text-content-muted hover:text-content-primary')}>By Device</button>
        </div>
        <input className="input max-w-48" placeholder="Search services…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-40" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c: string) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
        </select>
      </div>

      {/* Matrix */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-surface-border bg-surface-bg">
              <th className="text-left px-4 py-3 font-bold text-xs uppercase tracking-wide text-content-muted w-52">Service</th>
              {columns.map((col: any) => (
                <th key={col.id} className="px-3 py-3 text-center font-semibold text-xs min-w-[120px]">
                  <div className="text-content-primary">{col.name}</div>
                  <div className="text-content-muted font-normal text-[10px] mt-0.5">
                    {view === 'profiles' ? col.profile_type?.replace('_', ' ') : col.device_type?.replace('_', ' ')}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredServices.map((service: Service) => (
              <tr key={service.id} className="border-b border-surface-border last:border-0 hover:bg-surface-bg/30 transition-colors">
                <td className="px-4 py-2.5">
                  <div className="font-semibold text-sm">{service.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[10px] text-content-muted capitalize">{service.category.replace('_', ' ')}</span>
                    <MaturityBadge level={service.maturity_level} />
                  </div>
                </td>
                {columns.map((col: any) => {
                  const policy = getPolicy(service.id, col.id);
                  const isEditing = editingCell?.serviceId === service.id && editingCell?.targetId === col.id;

                  return (
                    <td key={col.id} className="px-3 py-2.5 text-center">
                      {isEditing ? (
                        <div className="flex flex-col gap-1 items-center">
                          {POLICIES.map(p => (
                            <button key={p} onClick={() => setPolicy(service.id, col.id, p)} className={clsx('text-xs px-2.5 py-1 rounded-full font-bold transition-colors w-full', {
                              'bg-green-100 text-status-allowed hover:bg-green-200': p === 'allow',
                              'bg-red-100 text-status-blocked hover:bg-red-200': p === 'block',
                              'bg-amber-100 text-amber-700 hover:bg-amber-200': p === 'schedule_only',
                              'bg-purple-100 text-status-review hover:bg-purple-200': p === 'ask_parent',
                              'bg-gray-100 text-content-muted hover:bg-gray-200': p === 'log_only',
                            })}>
                              {p === 'allow' ? '✓ Allow' : p === 'block' ? '✗ Block' : p === 'schedule_only' ? '⏰ Schedule' : p === 'ask_parent' ? '? Ask' : '👁 Log'}
                            </button>
                          ))}
                          <button onClick={() => setEditingCell(null)} className="text-[10px] text-content-muted mt-1 hover:text-content-primary">cancel</button>
                        </div>
                      ) : (
                        <div onClick={() => setEditingCell({ serviceId: service.id, targetId: col.id })} className="cursor-pointer flex justify-center">
                          {policy ? (
                            <PolicyBadge policy={policy} />
                          ) : (
                            <span className="text-xs text-content-muted italic hover:text-brand-blue transition-colors">+ Set rule</span>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {filteredServices.length === 0 && (
          <div className="text-center py-12 text-content-muted text-sm">No services match your search.</div>
        )}
      </Card>

      {/* Legend */}
      <div className="mt-4 flex items-center gap-4 text-xs text-content-muted flex-wrap">
        <span className="font-bold text-content-secondary">Rules:</span>
        <PolicyBadge policy="allow" />
        <PolicyBadge policy="block" />
        <PolicyBadge policy="schedule_only" />
        <PolicyBadge policy="ask_parent" />
        <PolicyBadge policy="log_only" />
        <span className="ml-2">· Rules sync to AdGuard automatically when saved.</span>
      </div>
    </div>
  );
}
