import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { api } from '../../lib/api';
import { Spinner } from '../../components/ui';

const STEPS = ['Family Setup', 'Add People', 'Add Rooms', 'Choose Protection', 'Done'];

const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'America/Phoenix', 'Pacific/Honolulu',
  'America/Anchorage', 'Europe/London', 'Europe/Paris', 'Australia/Sydney',
];

export function SetupWizard() {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  // Step 0 — family info
  const [familyName, setFamilyName] = useState('');
  const [timezone, setTimezone] = useState('America/New_York');
  const [style, setStyle] = useState<'light' | 'balanced' | 'strict'>('balanced');

  // Step 1 — people
  const [people, setPeople] = useState<{ name: string; role: string; age_range: string }[]>([]);
  const [newPerson, setNewPerson] = useState({ name: '', role: 'child', age_range: 'younger_child' });

  // Step 2 — rooms
  const [rooms, setRooms] = useState<string[]>([]);
  const SUGGESTED_ROOMS = ['Family Room', 'Kids Room', 'Bedroom', 'Office', 'Guest Room'];

  function addPerson() {
    if (!newPerson.name.trim()) return;
    setPeople(p => [...p, { ...newPerson }]);
    setNewPerson({ name: '', role: 'child', age_range: 'younger_child' });
  }

  function toggleRoom(r: string) {
    setRooms(rs => rs.includes(r) ? rs.filter(x => x !== r) : [...rs, r]);
  }

  // Show the wizard only once: if setup is already done, go to the dashboard.
  useEffect(() => {
    let cancelled = false;
    api.tenant.get()
      .then(res => {
        if (cancelled) return;
        const tenant = res.data?.data;
        if (tenant?.setup_complete) {
          navigate('/', { replace: true });
          return;
        }
        if (tenant?.name) setFamilyName(prev => prev || tenant.name);
        setChecking(false);
      })
      .catch(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [navigate]);

  async function finish() {
    setLoading(true);
    setError('');
    try {
      // Setup tenant — creates default profiles and modes (only once)
      await api.tenant.setup({ family_name: familyName, timezone, protection_style: style });

      // Create people
      for (const p of people) {
        await api.people.create(p).catch(() => {});
      }

      // Create rooms
      for (const r of rooms) {
        await api.rooms.create({ name: r }).catch(() => {});
      }

      setStep(4);
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Setup failed. Please try again.');
    } finally { setLoading(false); }
  }

  if (checking) {
    return (
      <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
        <Spinner size={24} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <div className="w-10 h-10 bg-brand-blue rounded-xl flex items-center justify-center">
            <Shield size={20} className="text-brand-gold" />
          </div>
          <span className="text-xl font-bold text-brand-blue">ShepherdDNS</span>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-1 mb-6 justify-center">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-1">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                i < step ? 'bg-brand-blue text-white' :
                i === step ? 'bg-brand-gold text-white' :
                'bg-surface-border text-content-muted'
              }`}>
                {i < step ? <Check size={12} /> : i + 1}
              </div>
              {i < STEPS.length - 1 && (
                <div className={`w-6 h-0.5 ${i < step ? 'bg-brand-blue' : 'bg-surface-border'}`} />
              )}
            </div>
          ))}
        </div>

        <div className="card shadow-sm">
          {/* Step 0: Family Setup */}
          {step === 0 && (
            <div>
              <h2 className="text-base font-bold mb-1">Set up your family</h2>
              <p className="text-sm text-content-muted mb-5">Tell us about your family so we can set the right defaults.</p>
              <div className="space-y-4">
                <div>
                  <label className="label">Family name</label>
                  <input className="input" value={familyName} onChange={e => setFamilyName(e.target.value)} placeholder="The Anderson Family" />
                </div>
                <div>
                  <label className="label">Timezone</label>
                  <select className="input" value={timezone} onChange={e => setTimezone(e.target.value)}>
                    {TIMEZONES.map(tz => <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Protection style</label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {(['light', 'balanced', 'strict'] as const).map(s => (
                      <button key={s} onClick={() => setStyle(s)} className={`p-3 rounded-lg border-2 text-sm font-semibold transition-all capitalize ${style === s ? 'border-brand-blue bg-brand-blue-pale text-brand-blue' : 'border-surface-border text-content-muted hover:border-brand-blue/40'}`}>
                        {s === 'light' && '🌿 '}
                        {s === 'balanced' && '⚖️ '}
                        {s === 'strict' && '🛡 '}
                        {s.charAt(0).toUpperCase() + s.slice(1)}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-content-muted mt-2">
                    {style === 'light' && 'Block adult content and malware only. Minimal restrictions.'}
                    {style === 'balanced' && 'Block adult content, gambling, malware, and age-inappropriate services.'}
                    {style === 'strict' && 'Strict filtering for all child profiles. Allow-list approach.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Step 1: Add people */}
          {step === 1 && (
            <div>
              <h2 className="text-base font-bold mb-1">Who needs protection?</h2>
              <p className="text-sm text-content-muted mb-4">Add family members you want to manage. You can add more later.</p>
              <div className="space-y-2 mb-4">
                {people.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 bg-surface-bg rounded-lg px-3 py-2">
                    <span className="text-base">{p.role === 'parent' ? '👑' : p.role === 'guest' ? '🧳' : '👶'}</span>
                    <div className="flex-1">
                      <div className="text-sm font-semibold">{p.name}</div>
                      <div className="text-xs text-content-muted capitalize">{p.role}{p.age_range ? ` · ${p.age_range.replace('_', ' ')}` : ''}</div>
                    </div>
                    <button onClick={() => setPeople(ps => ps.filter((_, j) => j !== i))} className="text-content-muted hover:text-status-blocked text-sm">✕</button>
                  </div>
                ))}
              </div>
              <div className="border border-surface-border rounded-lg p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Name</label>
                    <input className="input" value={newPerson.name} onChange={e => setNewPerson(n => ({ ...n, name: e.target.value }))} placeholder="Noa" onKeyDown={e => e.key === 'Enter' && addPerson()} />
                  </div>
                  <div>
                    <label className="label">Role</label>
                    <select className="input" value={newPerson.role} onChange={e => setNewPerson(n => ({ ...n, role: e.target.value }))}>
                      <option value="child">Child</option>
                      <option value="parent">Parent</option>
                      <option value="guest">Guest</option>
                    </select>
                  </div>
                </div>
                {newPerson.role === 'child' && (
                  <div>
                    <label className="label">Age range</label>
                    <select className="input" value={newPerson.age_range} onChange={e => setNewPerson(n => ({ ...n, age_range: e.target.value }))}>
                      <option value="little_kid">Little Kid (5–7)</option>
                      <option value="younger_child">Younger Child (8–10)</option>
                      <option value="preteen">Preteen (11–12)</option>
                      <option value="teen">Teen (13–17)</option>
                    </select>
                  </div>
                )}
                <button onClick={addPerson} className="btn-secondary w-full">+ Add person</button>
              </div>
            </div>
          )}

          {/* Step 2: Rooms */}
          {step === 2 && (
            <div>
              <h2 className="text-base font-bold mb-1">Any shared devices in rooms?</h2>
              <p className="text-sm text-content-muted mb-4">Rooms help you manage shared TVs and game consoles separately from personal devices.</p>
              <div className="grid grid-cols-2 gap-2">
                {SUGGESTED_ROOMS.map(r => (
                  <button key={r} onClick={() => toggleRoom(r)} className={`p-3 rounded-lg border-2 text-sm font-semibold text-left transition-all ${rooms.includes(r) ? 'border-brand-blue bg-brand-blue-pale text-brand-blue' : 'border-surface-border text-content-muted hover:border-brand-blue/40'}`}>
                    {r === 'Family Room' && '🛋 '}
                    {r === 'Kids Room' && '🛏 '}
                    {r === 'Bedroom' && '🛌 '}
                    {r === 'Office' && '💼 '}
                    {r === 'Guest Room' && '🧳 '}
                    {r}
                  </button>
                ))}
              </div>
              <p className="text-xs text-content-muted mt-3">You can skip this and add rooms later from Settings.</p>
            </div>
          )}

          {/* Step 3: Protection summary */}
          {step === 3 && (
            <div>
              <h2 className="text-base font-bold mb-1">Your family is almost protected</h2>
              <p className="text-sm text-content-muted mb-4">Here's what ShepherdDNS will set up for you.</p>
              <div className="space-y-2">
                {[
                  '✅ Block adult content on all devices',
                  '✅ Block malware and phishing on all devices',
                  '✅ Block gambling on all devices',
                  '✅ Block VPN/proxy bypass on child profiles',
                  '✅ Flag unknown services for your review',
                  '✅ AI-powered service identification',
                  '✅ Default profiles for each family member type',
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-content-secondary bg-surface-bg rounded-lg px-3 py-2">
                    {item}
                  </div>
                ))}
              </div>
              <div className="mt-4 p-3 bg-brand-gold-light border border-brand-gold rounded-lg text-xs text-amber-800">
                <strong>Next step:</strong> After setup, go to Settings → DNS Setup to get your family's DNS addresses and configure your router or individual devices.
              </div>
            </div>
          )}

          {/* Step 4: Done */}
          {step === 4 && (
            <div className="text-center py-4">
              <div className="text-5xl mb-3">🎉</div>
              <h2 className="text-base font-bold mb-2">ShepherdDNS is ready!</h2>
              <p className="text-sm text-content-muted">Your family account is set up. Head to your dashboard to add devices and start protecting your home network.</p>
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-xs text-status-blocked bg-red-50 p-3 rounded-lg mt-4">{error}</p>
          )}

          {/* Navigation */}
          <div className="flex justify-between mt-6 pt-4 border-t border-surface-border">
            <button onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0} className="btn-secondary flex items-center gap-1.5 disabled:opacity-30">
              <ChevronLeft size={14} /> Back
            </button>
            {step < 4 ? (
              <button onClick={() => step === 3 ? finish() : setStep(s => s + 1)} disabled={loading || (step === 0 && !familyName.trim())} className="btn-primary flex items-center gap-1.5 disabled:opacity-30">
                {loading ? <Spinner size={14} /> : null}
                {step === 3 ? 'Finish Setup' : 'Continue'}
                {!loading && <ChevronRight size={14} />}
              </button>
            ) : (
              <button onClick={() => navigate('/')} className="btn-primary flex items-center gap-1.5">
                Go to Dashboard <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
