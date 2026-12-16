// ServicesPage.tsx
import { useState } from 'react';
import { useServices } from '../../hooks/useApi';
import { PageHeader, Card, FullPageSpinner, EmptyState, MaturityBadge } from '../../components/ui';
import { Service } from '../../types';

export function ServicesPage() {
  const { data: services, isLoading } = useServices();
  const [search, setSearch] = useState('');
  const [maturityFilter, setMaturityFilter] = useState('');

  const filtered = (services ?? []).filter((s: Service) => {
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (maturityFilter && String(s.maturity_level) !== maturityFilter) return false;
    return true;
  });

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader title="Service Library" subtitle={`${(services ?? []).length} services identified`} />

      <div className="flex items-center gap-3 mb-5">
        <input className="input max-w-56" placeholder="Search services…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-44" value={maturityFilter} onChange={e => setMaturityFilter(e.target.value)}>
          <option value="">All maturity levels</option>
          <option value="0">Level 0 — Essential</option>
          <option value="1">Level 1 — Everyone</option>
          <option value="2">Level 2 — Kids</option>
          <option value="3">Level 3 — Teen</option>
          <option value="4">Level 4 — Mature</option>
          <option value="5">Level 5 — Adult</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon="🌐" title="No services found" />
      ) : (
        <Card className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface-bg border-b border-surface-border text-xs text-content-muted font-bold uppercase tracking-wide">
                <th className="text-left px-4 py-2.5">Service</th>
                <th className="text-left px-4 py-2.5">Category</th>
                <th className="text-left px-4 py-2.5">Maturity</th>
                <th className="text-left px-4 py-2.5">Risk Tags</th>
                <th className="text-left px-4 py-2.5">Source</th>
                <th className="text-right px-4 py-2.5">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s: Service) => (
                <tr key={s.id} className="border-b border-surface-border last:border-0 hover:bg-surface-bg/40">
                  <td className="px-4 py-2.5 font-semibold">{s.name}</td>
                  <td className="px-4 py-2.5 text-content-secondary capitalize text-xs">{s.category.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5"><MaturityBadge level={s.maturity_level} /></td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {s.service_risk_tags?.slice(0, 3).map((t: any) => (
                        <span key={t.risk_tag} className="text-[10px] bg-amber-50 text-amber-700 font-bold px-1.5 py-0.5 rounded">{t.risk_tag}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-content-muted capitalize">{s.source}</td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono text-content-secondary">{Math.round(s.confidence * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
