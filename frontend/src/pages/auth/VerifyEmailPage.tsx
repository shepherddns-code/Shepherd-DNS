import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function verify() {
      const hash = window.location.hash;

      // Supabase appends token info to the URL hash for email confirmations
      if (!hash.includes('access_token')) {
        setStatus('error');
        setMessage('No verification token found. Please check your email for the confirmation link.');
        return;
      }

      try {
        const supabase = createClient(
          import.meta.env.VITE_SUPABASE_URL,
          import.meta.env.VITE_SUPABASE_ANON_KEY
        );

        // Parse the hash — Supabase format: #access_token=...&type=signup
        const params = new URLSearchParams(hash.slice(1));
        const type = params.get('type');

        if (type === 'signup' || type === 'email') {
          const { data, error } = await supabase.auth.getSession();
          if (error || !data.session) throw error ?? new Error('Session not found');

          setStatus('success');
          // Redirect to setup after short delay
          setTimeout(() => navigate('/setup'), 2500);
        } else if (type === 'recovery') {
          // This is a password reset — redirect to the reset page
          navigate(`/reset-password${hash}`);
        } else {
          setStatus('error');
          setMessage('Unexpected verification type. Please try again from your email link.');
        }
      } catch (err: any) {
        setStatus('error');
        setMessage(err.message ?? 'Email verification failed. The link may have expired.');
      }
    }

    verify();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-brand-blue-pale flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 bg-brand-blue rounded-2xl flex items-center justify-center mb-3 shadow-lg">
            <Shield size={28} className="text-brand-gold" />
          </div>
          <h1 className="text-2xl font-bold text-brand-blue">ShepherdDNS</h1>
        </div>

        <div className="card shadow-sm text-center py-6">
          {status === 'verifying' && (
            <>
              <div className="text-4xl mb-3 animate-pulse">📧</div>
              <h2 className="text-base font-bold mb-2">Verifying your email…</h2>
              <p className="text-sm text-content-muted">Just a moment.</p>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="text-4xl mb-3">✅</div>
              <h2 className="text-base font-bold mb-2">Email confirmed!</h2>
              <p className="text-sm text-content-muted">
                Welcome to ShepherdDNS. Setting up your family account…
              </p>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="text-4xl mb-3">⚠️</div>
              <h2 className="text-base font-bold mb-2 text-status-blocked">Verification failed</h2>
              <p className="text-sm text-content-muted mb-5">{message}</p>
              <div className="space-y-2">
                <button onClick={() => navigate('/login')} className="btn-primary w-full py-2.5">
                  Go to Sign In
                </button>
                <button onClick={() => navigate('/register')} className="btn-secondary w-full py-2.5">
                  Create new account
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
