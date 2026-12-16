import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { Spinner } from '../../components/ui';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [tokenValid, setTokenValid] = useState<boolean | null>(null);

  // Supabase puts the access token in the URL hash on redirect
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('access_token') && hash.includes('type=recovery')) {
      setTokenValid(true);
    } else if (hash.includes('error')) {
      setTokenValid(false);
      setError('This reset link is invalid or has expired. Please request a new one.');
    } else {
      setTokenValid(false);
      setError('No reset token found. Please use the link from your email.');
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY
      );
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      setDone(true);
      setTimeout(() => navigate('/login'), 3000);
    } catch (err: any) {
      setError(err.message ?? 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const strength = (() => {
    if (!password) return null;
    if (password.length < 8) return { label: 'Too short', color: 'bg-status-blocked', width: '25%' };
    if (password.length < 10) return { label: 'Weak', color: 'bg-brand-gold', width: '50%' };
    if (!/[^a-zA-Z0-9]/.test(password)) return { label: 'Okay', color: 'bg-brand-gold', width: '65%' };
    return { label: 'Strong', color: 'bg-status-allowed', width: '100%' };
  })();

  return (
    <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 bg-brand-blue rounded-2xl flex items-center justify-center mb-3 shadow-lg">
            <Shield size={28} className="text-brand-gold" />
          </div>
          <h1 className="text-2xl font-bold text-brand-blue">ShepherdDNS</h1>
        </div>

        <div className="card shadow-sm">
          {done ? (
            <div className="text-center py-2">
              <div className="text-4xl mb-3">✅</div>
              <h2 className="text-base font-bold mb-2">Password updated!</h2>
              <p className="text-sm text-content-muted">
                Redirecting you to sign in…
              </p>
            </div>
          ) : (
            <>
              <h2 className="text-base font-bold mb-1">Set a new password</h2>
              <p className="text-sm text-content-muted mb-5">
                Choose a strong password for your ShepherdDNS account.
              </p>

              {tokenValid === false && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-status-blocked mb-4">
                  {error}
                  <div className="mt-2">
                    <a href="/forgot-password" className="font-semibold underline">Request a new link →</a>
                  </div>
                </div>
              )}

              {tokenValid === true && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="label">New Password</label>
                    <div className="relative">
                      <input
                        className="input pr-10"
                        type={showPass ? 'text' : 'password'}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                        minLength={8}
                        placeholder="At least 8 characters"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(s => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-content-muted hover:text-content-primary"
                      >
                        {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {strength && (
                      <div className="mt-1.5">
                        <div className="h-1.5 bg-surface-bg rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${strength.color}`} style={{ width: strength.width }} />
                        </div>
                        <div className="text-[10px] text-content-muted mt-0.5">{strength.label}</div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="label">Confirm Password</label>
                    <input
                      className="input"
                      type={showPass ? 'text' : 'password'}
                      value={confirm}
                      onChange={e => setConfirm(e.target.value)}
                      required
                      placeholder="Re-enter your password"
                    />
                    {confirm && password !== confirm && (
                      <p className="text-[11px] text-status-blocked mt-1">Passwords do not match</p>
                    )}
                  </div>

                  {error && !tokenValid === false && (
                    <p className="text-xs text-status-blocked bg-red-50 p-3 rounded-lg">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading || !password || !confirm || password !== confirm}
                    className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 disabled:opacity-50"
                  >
                    {loading && <Spinner size={16} />}
                    Update Password
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
