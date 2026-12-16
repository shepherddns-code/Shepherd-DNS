import { useState } from 'react';
import { Plus, Trash2, Edit2 } from 'lucide-react';
import { usePeople, useProfiles, useCreatePerson, useUpdatePerson, useDeletePerson } from '../../hooks/useApi';
import { PageHeader, Card, EmptyState, Modal, ConfirmDialog, FullPageSpinner, StatusPill } from '../../components/ui';
import { PauseInternetButton } from '../../components/rules/PauseInternetButton';
import { Person, AGE_LABELS } from '../../types';

const ROLE_ICONS: Record<string, string> = { parent: '👑', child: '👶', guest: '🧳' };

export function FamilyPage() {
  const { data: people, isLoading } = usePeople();
  const { data: profiles } = useProfiles();
  const createPerson = useCreatePerson();
  const updatePerson = useUpdatePerson();
  const deletePerson = useDeletePerson();

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);

  const [form, setForm] = useState({ name: '', role: 'child', age_range: 'younger_child', profile_id: '' });

  function openAdd() { setForm({ name: '', role: 'child', age_range: 'younger_child', profile_id: '' }); setShowAdd(true); }
  function openEdit(p: Person) { setEditing(p); setForm({ name: p.name, role: p.role, age_range: p.age_range ?? 'younger_child', profile_id: p.profile_id ?? '' }); }

  async function handleSave() {
    const payload = { ...form, age_range: form.role === 'child' ? form.age_range : null, profile_id: form.profile_id || null };
    if (editing) { await updatePerson.mutateAsync({ id: editing.id, ...payload }); setEditing(null); }
    else { await createPerson.mutateAsync(payload); setShowAdd(false); }
  }

  if (isLoading) return <FullPageSpinner />;

  const parents = (people ?? []).filter((p: Person) => p.role === 'parent');
  const children = (people ?? []).filter((p: Person) => p.role === 'child');
  const guests = (people ?? []).filter((p: Person) => p.role === 'guest');

  return (
    <div className="p-6">
      <PageHeader
        title="Family Members"
        subtitle="Manage people, their age ranges, and assigned profiles"
        action={<button className="btn-primary flex items-center gap-2" onClick={openAdd}><Plus size={15} /> Add Person</button>}
      />

      {(people ?? []).length === 0 && (
        <EmptyState icon="👨‍👩‍👧‍👦" title="No family members yet" description="Add parents, children, and guests to start managing their internet access." action={<button className="btn-primary" onClick={openAdd}>Add first person</button>} />
      )}

      {/* Parents */}
      {parents.length > 0 && (
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Parents</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {parents.map((p: Person) => <PersonCard key={p.id} person={p} profiles={profiles ?? []} onEdit={openEdit} onDelete={setDeleteTarget} />)}
          </div>
        </div>
      )}

      {/* Children */}
      {children.length > 0 && (
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Children</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {children.map((p: Person) => <PersonCard key={p.id} person={p} profiles={profiles ?? []} onEdit={openEdit} onDelete={setDeleteTarget} />)}
          </div>
        </div>
      )}

      {/* Guests */}
      {guests.length > 0 && (
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase tracking-widest text-content-muted mb-3">Guests</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {guests.map((p: Person) => <PersonCard key={p.id} person={p} profiles={profiles ?? []} onEdit={openEdit} onDelete={setDeleteTarget} />)}
          </div>
        </div>
      )}

      {/* Add / Edit modal */}
      <Modal open={showAdd || !!editing} onClose={() => { setShowAdd(false); setEditing(null); }} title={editing ? 'Edit Person' : 'Add Person'}>
        <div className="space-y-4">
          <div>
            <label className="label">Name</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Noa" />
          </div>
          <div>
            <label className="label">Role</label>
            <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
              <option value="parent">Parent</option>
              <option value="child">Child</option>
              <option value="guest">Guest</option>
            </select>
          </div>
          {form.role === 'child' && (
            <div>
              <label className="label">Age Range</label>
              <select className="input" value={form.age_range} onChange={e => setForm(f => ({ ...f, age_range: e.target.value }))}>
                <option value="little_kid">Little Kid (5–7)</option>
                <option value="younger_child">Younger Child (8–10)</option>
                <option value="preteen">Preteen (11–12)</option>
                <option value="teen">Teen (13–17)</option>
              </select>
              <p className="text-xs text-content-muted mt-1">Age range helps suggest appropriate profiles. We don't store exact birthdates.</p>
            </div>
          )}
          <div>
            <label className="label">Assigned Profile</label>
            <select className="input" value={form.profile_id} onChange={e => setForm(f => ({ ...f, profile_id: e.target.value }))}>
              <option value="">No profile assigned</option>
              {(profiles ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => { setShowAdd(false); setEditing(null); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave} disabled={!form.name.trim()}>
              {editing ? 'Save Changes' : 'Add Person'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deletePerson.mutate(deleteTarget.id)}
        title="Remove person"
        message={`Remove ${deleteTarget?.name} from your family? Their devices will become unassigned.`}
        confirmLabel="Remove"
        danger
      />
    </div>
  );
}

function PersonCard({ person, profiles, onEdit, onDelete }: { person: Person; profiles: any[]; onEdit: (p: Person) => void; onDelete: (p: Person) => void }) {
  const profile = profiles.find((p: any) => p.id === person.profile_id);
  const initials = person.name.slice(0, 2).toUpperCase();
  const bgColors: Record<string, string> = { parent: 'bg-brand-blue-pale text-brand-blue', child: 'bg-amber-50 text-amber-700', guest: 'bg-gray-100 text-content-muted' };

  return (
    <Card className="flex flex-col items-center text-center gap-3">
      <div className={`w-12 h-12 rounded-full flex items-center justify-center text-base font-bold ${bgColors[person.role] ?? bgColors.guest}`}>
        {initials}
      </div>
      <div>
        <div className="font-bold text-sm">{person.name}</div>
        <div className="text-xs text-content-muted mt-0.5">
          {ROLE_ICONS[person.role]} {person.role.charAt(0).toUpperCase() + person.role.slice(1)}
          {person.age_range && ` · ${AGE_LABELS[person.age_range] ?? person.age_range}`}
        </div>
      </div>
      {profile ? (
        <StatusPill variant={person.role === 'parent' ? 'allowed' : person.role === 'child' ? 'scheduled' : 'unknown'}>
          {profile.name}
        </StatusPill>
      ) : (
        <StatusPill variant="unknown">No profile</StatusPill>
      )}
      <PauseInternetButton targetType="person" targetId={person.id} />
      <div className="flex gap-2 mt-1">
        <button onClick={() => onEdit(person)} className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1"><Edit2 size={11} /> Edit</button>
        <button onClick={() => onDelete(person)} className="btn-secondary text-xs py-1 px-2.5 text-status-blocked hover:border-status-blocked flex items-center gap-1"><Trash2 size={11} /></button>
      </div>
    </Card>
  );
}
