import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
  user: {
    id: string;
    email: string;
    tenant_id: string;
    role: string;
  } | null;
  isAuthenticated: boolean;

  login: (data: {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    user: AuthState['user'];
  }) => void;
  logout: () => void;
  setTokens: (access_token: string, refresh_token: string, expires_at: number) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      user: null,
      isAuthenticated: false,

      login: (data) => set({
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: data.expires_at,
        user: data.user,
        isAuthenticated: true,
      }),

      logout: () => set({
        accessToken: null,
        refreshToken: null,
        expiresAt: null,
        user: null,
        isAuthenticated: false,
      }),

      setTokens: (access_token, refresh_token, expires_at) => set({
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt: expires_at,
      }),
    }),
    {
      name: 'shepherd-auth',
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        expiresAt: state.expiresAt,
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
