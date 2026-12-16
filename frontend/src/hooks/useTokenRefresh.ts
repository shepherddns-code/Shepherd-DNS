import { useEffect, useRef } from 'react';
import { useAuthStore } from '../stores/auth';
import { api } from '../lib/api';

/**
 * useTokenRefresh
 *
 * Automatically refreshes the Supabase JWT before it expires.
 * Call this once at the top level of the authenticated app.
 *
 * Strategy:
 *   - Check expiry every minute
 *   - Refresh if within 5 minutes of expiry
 *   - On refresh failure, log the user out
 */
export function useTokenRefresh() {
  const { expiresAt, refreshToken, setTokens, logout } = useAuthStore();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!refreshToken) return;

    async function tryRefresh() {
      if (!expiresAt || !refreshToken) return;

      const nowSeconds = Math.floor(Date.now() / 1000);
      const fiveMinutes = 5 * 60;

      // Refresh if within 5 minutes of expiry
      if (expiresAt - nowSeconds > fiveMinutes) return;

      try {
        const res = await api.auth.refresh(refreshToken);
        const { access_token, refresh_token: new_refresh, expires_at } = res.data.data;
        setTokens(access_token, new_refresh, expires_at);
      } catch {
        // Refresh failed — session is truly expired, log out
        logout();
      }
    }

    // Check immediately on mount
    tryRefresh();

    // Then check every minute
    intervalRef.current = setInterval(tryRefresh, 60 * 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [expiresAt, refreshToken, setTokens, logout]);
}
