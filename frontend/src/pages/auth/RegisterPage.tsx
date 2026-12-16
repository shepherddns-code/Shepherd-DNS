import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { api } from '../../lib/api';
import { Spinner } from '../../components/ui';

export function RegisterPage() {
  const [form, setForm] = useState({ email: '', password: '', name: '', family_name: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await api.auth.register(form);
      setSuccess(true);
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Registration failed. Please try again.');
    } finally { setLoading(false); }
  }

  if (success) {
    return (
      <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
        <div className="w-full max-w-sm card text-center shadow-sm">
          <div className="text-4xl mb-3">✅</div>
          <h2 className="text-base font-bold mb-2">Account created!</h2>
          <p className="text-sm text-content-muted mb-5">Your account is ready. Sign in to set up your family.</p>
          <button className="btn-primary w-full" onClick={() => navigate('/login')}>Go to Sign In</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 bg-brand-blue rounded-2xl flex items-center justify-center mb-3 shadow-lg">
            <Shield size={28} className="text-brand-gold" />
          </div>
          <h1 className="text-2xl font-bold text-brand-blue">ShepherdDNS</h1>
          <p className="text-sm text-content-muted mt-1">Create your family account</p>
        </div>

        <div className="card shadow-sm">
          <h2 className="text-base font-bold mb-5">Get started for free</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Your Name</label>
              <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Sarah Anderson" />
            </div>
            <div>
              <label className="label">Family Name</label>
              <input className="input" value={form.family_name} onChange={e => setForm(f => ({ ...f, family_name: e.target.value }))} required placeholder="The Anderson Family" />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required placeholder="parent@family.com" />
            </div>
            <div>
              <label className="label">Password</label>
              <input className="input" type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} required placeholder="At least 8 characters" minLength={8} />
            </div>
            {error && <p className="text-xs text-status-blocked bg-red-50 p-3 rounded-lg">{error}</p>}
            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 py-2.5">
              {loading ? <Spinner size={16} /> : null} Create Account
            </button>
          </form>
          <p className="text-xs text-content-muted text-center mt-4">
            Already have an account? <Link to="/login" className="text-brand-blue font-semibold hover:underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
