import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { Spinner } from '../../components/ui';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuthStore();
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await api.auth.login({ email, password });
      login(res.data.data);
      navigate(res.data.data.setup_complete ? '/' : '/setup');
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Login failed. Check your email and password.');
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 bg-brand-blue rounded-2xl flex items-center justify-center mb-3 shadow-lg">
            <Shield size={28} className="text-brand-gold" />
          </div>
          <h1 className="text-2xl font-bold text-brand-blue">ShepherdDNS</h1>
          <p className="text-sm text-content-muted mt-1">Wise internet boundaries for your family</p>
        </div>

        <div className="card shadow-sm">
          <h2 className="text-base font-bold mb-5">Sign in to your account</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="parent@family.com" />
            </div>
            <div className="flex items-center justify-between">
              <label className="label mb-0">Password</label>
              <Link to="/forgot-password" className="text-xs text-brand-blue hover:underline font-semibold">
                Forgot password?
              </Link>
            </div>
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} required placeholder="••••••••" />
            {error && <p className="text-xs text-status-blocked bg-red-50 p-3 rounded-lg">{error}</p>}
            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 py-2.5">
              {loading ? <Spinner size={16} /> : null} Sign In
            </button>
          </form>
          <p className="text-xs text-content-muted text-center mt-4">
            No account? <Link to="/register" className="text-brand-blue font-semibold hover:underline">Create family account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
