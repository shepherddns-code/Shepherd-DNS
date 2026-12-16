import { useState } from 'react';
import { useProfiles, useRules, useSetProfileRule, useServices } from '../../hooks/useApi';
import { PageHeader, Card, Modal, FullPageSpinner, MaturityBadge, PolicyBadge, EmptyState } from '../../components/ui';
import { Profile, Service, Policy } from '../../types';
import { api } from '../../lib/api';
import { useQueryClient } from '@tanstack/react-query';

const PROFILE_ICONS: Record<string, string> = {
  parent: '👑', teen: '🧒', younger_child: '👶',
  family_room_tv: '📺', guest: '🧳', whole_home: '🏠', custom: '⚙️',
};

const MATURITY_DESCRIPTIONS: Record<number, string> = {
  0: 'Essential/Safe — device updates, school apps only',
  1: 'Everyone — weather, maps, basic info',
  2: 'Kids — Disney+, educational apps, kids games',
  3: 'Teen / PG-13 — Roblox, general gaming, most streaming',
  4: 'Mature / R-rated — TikTok, Discord, unrestricted YouTube',
  5: 'Adult / Explicit — all content allowed',
};

export function ProfilesPage() {
  const { data: profiles, isLoading } = useProfiles();
  const { data: services } = useServices();
  const { data: rules } = useRules();
  const setProfileRule = useSetProfileRule();
  const qc = useQueryClient();

  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [editForm, setEditForm] = useState({ name: '', max_maturity_level: 3, default_policy: 'block' as Policy });
  const [savingProfile, setSavingProfile] = useState(false);

  function openEdit(p: Profile) {
    setEditingProfile(p);
    setEditForm({ name: p.name, max_maturity_level: p.max_maturity_level, default_policy: p.default_policy });
  }

  async function handleSaveProfile() {
    if (!editingProfile) return;
    setSavingProfile(true);
    try {
      await api.profiles.update(editingProfile.id, editForm);
      qc.invalidateQueries({ queryKey: ['profiles'] });
      setEditingProfile(null);
    } finally {
      setSavingProfile(false);
    }
  }

  // Build rules map: profile_id → service_id → policy
  const rulesMap: Record<string, Record<string, Policy>> = {};
  for (const r of rules?.profile_rules ?? []) {
    if (!rulesMap[r.profile_id]) rulesMap[r.profile_id] = {};
    rulesMap[r.profile_id][r.service_id] = r.policy;
  }

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader
        title="Profiles"
        subtitle="Each profile defines a default rule set. Assign profiles to people, rooms, or individual devices."
      />

      <div className="space-y-4">
        {(profiles ?? []).map((profile: Profile) => {
          const profileRules = rulesMap[profile.id] ?? {};
          const blockedCount = Object.values(profileRules).filter(p => p === 'block').length;
          const allowedCount = Object.values(profileRules).filter(p => p === 'allow').length;
          const scheduledCount = Object.values(profileRules).filter(p => p === 'schedule_only').length;

          return (
            <Card key={profile.id}>
              <div className="flex items-start gap-4">
                {/* Icon + name */}
                <div className="text-3xl flex-shrink-0 mt-0.5">
                  {PROFILE_ICONS[profile.profile_type] ?? '⚙️'}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-sm">{profile.name}</h3>
                    <span className="text-[10px] bg-surface-bg border border-surface-border text-content-muted px-2 py-0.5 rounded-full capitalize">
                      {profile.profile_type.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-xs text-content-muted">Max maturity:</span>
                    <MaturityBadge level={profile.max_maturity_level} />
                    <span className="text-xs text-content-muted">Default:</span>
                    <PolicyBadge policy={profile.default_policy} />
                  </div>

                  {/* Rule summary */}
                  <div className="flex items-center gap-4 text-xs text-content-muted">
                    {blockedCount > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-status-blocked inline-block" />
                        {blockedCount} blocked
                      </span>
                    )}
                    {allowedCount > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-status-allowed inline-block" />
                        {allowedCount} allowed
                      </span>
                    )}
                    {scheduledCount > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-status-scheduled inline-block" />
                        {scheduledCount} scheduled
                      </span>
                    )}
                    {blockedCount + allowedCount + scheduledCount === 0 && (
                      <span className="italic">No rules set — uses default policy</span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => openEdit(profile)}
                  className="btn-secondary text-xs py-1.5 px-3 flex-shrink-0"
                >
                  Edit profile
                </button>
              </div>

              {/* Quick-set rules for this profile */}
              <QuickRuleGrid
                profileId={profile.id}
                services={services ?? []}
                rulesMap={profileRules}
                onSetRule={(serviceId, policy) =>
                  setProfileRule.mutate({ profile_id: profile.id, service_id: serviceId, policy })
                }
              />
            </Card>
          );
        })}

        {!(profiles ?? []).length && (
          <EmptyState
            icon="⚙️"
            title="No profiles yet"
            description="Profiles are created automatically during family setup. Complete the setup wizard to get started."
          />
        )}
      </div>

      {/* Edit profile modal */}
      <Modal open={!!editingProfile} onClose={() => setEditingProfile(null)} title={`Edit: ${editingProfile?.name}`}>
        <div className="space-y-4">
          <div>
            <label className="label">Profile Name</label>
            <input
              className="input"
              value={editForm.name}
              onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
            />
          </div>

          <div>
            <label className="label">Maximum Maturity Level</label>
            <div className="space-y-2 mt-1">
              {[0, 1, 2, 3, 4, 5].map(level => (
                <button
                  key={level}
                  onClick={() => setEditForm(f => ({ ...f, max_maturity_level: level }))}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border-2 text-sm transition-all ${
                    editForm.max_maturity_level === level
                      ? 'border-brand-blue bg-brand-blue-pale'
                      : 'border-surface-border hover:border-brand-blue/40'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <MaturityBadge level={level} />
                    <span className="text-xs text-content-secondary">{MATURITY_DESCRIPTIONS[level]}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Default Policy (when no specific rule exists)</label>
            <select
              className="input"
              value={editForm.default_policy}
              onChange={e => setEditForm(f => ({ ...f, default_policy: e.target.value as Policy }))}
            >
              <option value="allow">Allow — permit by default</option>
              <option value="block">Block — deny by default</option>
              <option value="ask_parent">Ask Parent — require approval</option>
              <option value="log_only">Log Only — allow but record</option>
            </select>
          </div>

          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => setEditingProfile(null)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveProfile} disabled={savingProfile || !editForm.name.trim()}>
              {savingProfile ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Quick Rule Grid ────────────────────────────────────────────

const COMMON_SERVICES = [
  'YouTube', 'Roblox', 'TikTok', 'Discord', 'Netflix',
  'Disney Plus', 'Reddit', 'Snapchat', 'Twitch', 'Steam',
];

function QuickRuleGrid({
  profileId,
  services,
  rulesMap,
  onSetRule,
}: {
  profileId: string;
  services: Service[];
  rulesMap: Record<string, Policy>;
  onSetRule: (serviceId: string, policy: Policy) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const commonServices = services.filter(s => COMMON_SERVICES.includes(s.name));
  if (!commonServices.length) return null;

  return (
    <div className="mt-4 pt-4 border-t border-surface-border">
      <button
        onClick={() => setExpanded(e => !e)}
        className="text-xs text-brand-blue font-semibold hover:underline mb-3 flex items-center gap-1"
      >
        {expanded ? '▾' : '▸'} Quick rules for common services
      </button>

      {expanded && (
        <div className="grid grid-cols-2 gap-2">
          {commonServices.map(service => {
            const currentPolicy = rulesMap[service.id] ?? null;
            return (
              <div key={service.id} className="flex items-center justify-between bg-surface-bg rounded-lg px-3 py-2 gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold truncate">{service.name}</div>
                  <MaturityBadge level={service.maturity_level} />
                </div>
                <select
                  className="text-xs border border-surface-border rounded px-1.5 py-1 bg-white cursor-pointer"
                  value={currentPolicy ?? ''}
                  onChange={e => {
                    if (e.target.value) onSetRule(service.id, e.target.value as Policy);
                  }}
                >
                  <option value="">Default</option>
                  <option value="allow">Allow</option>
                  <option value="block">Block</option>
                  <option value="schedule_only">Schedule</option>
                  <option value="ask_parent">Ask Parent</option>
                </select>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
