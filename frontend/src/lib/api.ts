/// <reference types="vite/client" />
import axios, { AxiosInstance } from 'axios';
import { useAuthStore } from '../stores/auth';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

let _api: AxiosInstance | null = null;

export function getApi(): AxiosInstance {
  if (!_api) {
    _api = axios.create({ baseURL: BASE_URL });

    // Attach auth token to every request
    _api.interceptors.request.use(config => {
      const token = useAuthStore.getState().accessToken;
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });

    // Handle 401 — clear auth and redirect to login
    _api.interceptors.response.use(
      res => res,
      async err => {
        if (err.response?.status === 401) {
          useAuthStore.getState().logout();
          window.location.href = '/login';
        }
        return Promise.reject(err);
      }
    );
  }
  return _api;
}

// ── Typed API helpers ─────────────────────────────────────────

export const api = {
  // Auth
  auth: {
    register: (d: { email: string; password: string; name: string; family_name: string }) =>
      getApi().post('/api/auth/register', d),
    login: (d: { email: string; password: string }) =>
      getApi().post('/api/auth/login', d),
    logout: () => getApi().post('/api/auth/logout'),
    refresh: (refresh_token: string) => getApi().post('/api/auth/refresh', { refresh_token }),
    deleteAccount: () => getApi().delete('/api/auth/account'),
  },

  // Tenant
  tenant: {
    get: () => getApi().get('/api/tenant'),
    update: (d: object) => getApi().patch('/api/tenant', d),
    setup: (d: object) => getApi().post('/api/tenant/setup', d),
    export: () => getApi().get('/api/tenant/export'),
  },

  // People
  people: {
    list: () => getApi().get('/api/people'),
    create: (d: object) => getApi().post('/api/people', d),
    update: (id: string, d: object) => getApi().patch(`/api/people/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/people/${id}`),
  },

  // Rooms
  rooms: {
    list: () => getApi().get('/api/rooms'),
    create: (d: object) => getApi().post('/api/rooms', d),
    update: (id: string, d: object) => getApi().patch(`/api/rooms/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/rooms/${id}`),
  },

  // Profiles
  profiles: {
    list: () => getApi().get('/api/profiles'),
    create: (d: object) => getApi().post('/api/profiles', d),
    update: (id: string, d: object) => getApi().patch(`/api/profiles/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/profiles/${id}`),
  },

  // Devices
  devices: {
    list: () => getApi().get('/api/devices'),
    get: (id: string) => getApi().get(`/api/devices/${id}`),
    create: (d: object) => getApi().post('/api/devices', d),
    update: (id: string, d: object) => getApi().patch(`/api/devices/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/devices/${id}`),
    assign: (id: string, d: object) => getApi().post(`/api/devices/${id}/assign`, d),
    getDnsSetup: (id: string) => getApi().get(`/api/devices/${id}/dns-setup`),
  },

  // Services
  services: {
    list: () => getApi().get('/api/services'),
    get: (id: string) => getApi().get(`/api/services/${id}`),
  },

  // Rules
  rules: {
    list: () => getApi().get('/api/rules'),
    setProfile: (d: object) => getApi().post('/api/rules/profile', d),
    setDevice: (d: object) => getApi().post('/api/rules/device', d),
    setRoom: (d: object) => getApi().post('/api/rules/room', d),
    delete: (id: string) => getApi().delete(`/api/rules/${id}`),
    sync: () => getApi().post('/api/rules/sync'),
  },

  // Schedules
  schedules: {
    list: () => getApi().get('/api/schedules'),
    create: (d: object) => getApi().post('/api/schedules', d),
    update: (id: string, d: object) => getApi().patch(`/api/schedules/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/schedules/${id}`),
  },

  // Modes
  modes: {
    list: () => getApi().get('/api/modes'),
    update: (id: string, d: object) => getApi().patch(`/api/modes/${id}`, d),
    activate: (id: string) => getApi().post(`/api/modes/${id}/activate`),
    deactivate: (id: string) => getApi().post(`/api/modes/${id}/deactivate`),
    startReward: (d: { service_id: string; device_ids?: string[]; minutes: number }) =>
      getApi().post('/api/modes/reward', d),
  },

  // Activity
  activity: {
    list: (params?: object) => getApi().get('/api/activity', { params }),
    byDevice: (id: string) => getApi().get(`/api/activity/device/${id}`),
    summary: () => getApi().get('/api/activity/summary'),
    exportCsv: (params?: object) => getApi().get('/api/activity/export', { params, responseType: 'blob' }),
    deleteAll: () => getApi().delete('/api/activity'),
  },

  // Daily time limits
  timeLimits: {
    list: () => getApi().get('/api/time-limits'),
    usage: () => getApi().get('/api/time-limits/usage'),
    create: (d: object) => getApi().post('/api/time-limits', d),
    update: (id: string, d: object) => getApi().patch(`/api/time-limits/${id}`, d),
    delete: (id: string) => getApi().delete(`/api/time-limits/${id}`),
  },

  // Temporary internet pauses
  pauses: {
    list: () => getApi().get('/api/pauses'),
    create: (d: object) => getApi().post('/api/pauses', d),
    remove: (id: string) => getApi().delete(`/api/pauses/${id}`),
  },

  // Reports
  reports: {
    weekly: () => getApi().get('/api/reports/weekly'),
    audit: () => getApi().get('/api/reports/audit'),
  },

  // Review queue
  review: {
    list: () => getApi().get('/api/review'),
    approve: (id: string) => getApi().post(`/api/review/${id}/approve`),
    reject: (id: string) => getApi().post(`/api/review/${id}/reject`),
    ignore: (id: string) => getApi().post(`/api/review/${id}/ignore`),
  },

  // DNS Config
  dnsConfig: {
    get: () => getApi().get('/api/dns-config'),
  },

  // AdGuard
  adguard: {
    status:   () => getApi().get('/api/adguard/status'),
    sync:     () => getApi().post('/api/adguard/sync'),
    fetchLogs: () => getApi().post('/api/adguard/fetch-logs'),
    syncLog:  () => getApi().get('/api/adguard/sync-log'),
    testConnection: () => getApi().post('/api/adguard/test-connection'),
  },
};
