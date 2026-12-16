import { useState } from 'react';
import { Plus, Trash2, Edit2 } from 'lucide-react';
import { useRooms, useProfiles, useCreateRoom, useUpdateRoom } from '../../hooks/useApi';
import { PageHeader, Card, Modal, EmptyState, FullPageSpinner, StatusPill } from '../../components/ui';
import { Room } from '../../types';

const ROOM_ICONS: Record<string, string> = { 'Family Room': '🛋', 'Kids Room': '🛏', 'Bedroom': '🛌', 'Office': '💼', 'Guest Room': '🧳' };

export function RoomsPage() {
  const { data: rooms, isLoading } = useRooms();
  const { data: profiles } = useProfiles();
  const createRoom = useCreateRoom();
  const updateRoom = useUpdateRoom();

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Room | null>(null);
  const [form, setForm] = useState({ name: '', profile_id: '' });

  function openEdit(r: Room) { setEditing(r); setForm({ name: r.name, profile_id: r.profile_id ?? '' }); }

  async function handleSave() {
    const payload = { name: form.name, profile_id: form.profile_id || null };
    if (editing) { await updateRoom.mutateAsync({ id: editing.id, ...payload }); setEditing(null); }
    else { await createRoom.mutateAsync(payload); setShowAdd(false); }
  }

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader
        title="Rooms"
        subtitle="Manage shared spaces and their device profiles"
        action={<button className="btn-primary flex items-center gap-2" onClick={() => { setForm({ name: '', profile_id: '' }); setShowAdd(true); }}><Plus size={15} /> Add Room</button>}
      />

      {(rooms ?? []).length === 0 ? (
        <EmptyState icon="🏠" title="No rooms yet" description="Add rooms to manage shared devices like family TVs and game consoles." action={<button className="btn-primary" onClick={() => setShowAdd(true)}>Add first room</button>} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(rooms ?? []).map((room: Room) => {
            const profile = (profiles ?? []).find((p: any) => p.id === room.profile_id);
            const icon = ROOM_ICONS[room.name] ?? '🏠';
            return (
              <Card key={room.id}>
                <div className="flex items-start justify-between mb-3">
                  <div className="text-3xl">{icon}</div>
                  <div className="flex gap-1">
                    <button onClick={() => openEdit(room)} className="text-content-muted hover:text-brand-blue transition-colors p-1"><Edit2 size={14} /></button>
                  </div>
                </div>
                <div className="font-bold text-sm mb-1">{room.name}</div>
                {profile ? (
                  <StatusPill variant="scheduled">{profile.name}</StatusPill>
                ) : (
                  <StatusPill variant="unknown">No profile</StatusPill>
                )}
                {(room.devices ?? []).length > 0 && (
                  <div className="mt-3 pt-3 border-t border-surface-border">
                    <div className="text-xs text-content-muted mb-1.5">Devices in this room</div>
                    {(room.devices ?? []).map((d: any) => (
                      <div key={d.id} className="text-xs text-content-secondary flex items-center gap-1.5 mb-1">
                        <span>📱</span> {d.name}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={showAdd || !!editing} onClose={() => { setShowAdd(false); setEditing(null); }} title={editing ? 'Edit Room' : 'Add Room'}>
        <div className="space-y-4">
          <div>
            <label className="label">Room Name</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Family Room" />
          </div>
          <div>
            <label className="label">Default Profile</label>
            <select className="input" value={form.profile_id} onChange={e => setForm(f => ({ ...f, profile_id: e.target.value }))}>
              <option value="">No profile</option>
              {(profiles ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button className="btn-secondary" onClick={() => { setShowAdd(false); setEditing(null); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave} disabled={!form.name.trim()}>{editing ? 'Save' : 'Add Room'}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
