import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { Spinner } from '../../components/ui';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const supabase = createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY
      );
      const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (err) throw err;
      setSent(true);
    } catch (err: any) {
      setError(err.message ?? 'Failed to send reset email. Please try again.');
    } finally {
      setLoading(false);
    }
  }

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
          {sent ? (
            <div className="text-center py-2">
              <div className="text-4xl mb-3">📬</div>
              <h2 className="text-base font-bold mb-2">Check your email</h2>
              <p className="text-sm text-content-muted mb-5">
                We sent a password reset link to <strong>{email}</strong>.
                The link expires in 1 hour.
              </p>
              <Link to="/login" className="btn-primary block text-center py-2.5">
                Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <h2 className="text-base font-bold mb-1">Reset your password</h2>
              <p className="text-sm text-content-muted mb-5">
                Enter the email address for your ShepherdDNS account and we'll send a reset link.
              </p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="label">Email address</label>
                  <input
                    className="input"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    placeholder="parent@family.com"
                    autoFocus
                  />
                </div>
                {error && (
                  <p className="text-xs text-status-blocked bg-red-50 p-3 rounded-lg">{error}</p>
                )}
                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 disabled:opacity-50"
                >
                  {loading && <Spinner size={16} />}
                  Send Reset Link
                </button>
              </form>
              <p className="text-xs text-content-muted text-center mt-4">
                Remember it?{' '}
                <Link to="/login" className="text-brand-blue font-semibold hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
