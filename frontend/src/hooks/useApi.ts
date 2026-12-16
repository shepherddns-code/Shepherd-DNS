import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useToastStore } from '../stores/toast';

// Helper — get toast store outside React (works in non-hook callbacks too)
const toast = () => useToastStore.getState();

// ── Tenant ─────────────────────────────────────────────────────
export const useTenant = () =>
  useQuery({ queryKey: ['tenant'], queryFn: () => api.tenant.get().then(r => r.data.data) });

export const useUpdateTenant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.tenant.update(d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tenant'] }),
  });
};

// ── People ─────────────────────────────────────────────────────
export const usePeople = () =>
  useQuery({ queryKey: ['people'], queryFn: () => api.people.list().then(r => r.data.data) });

export const useCreatePerson = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.people.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['people'] }); toast().success('Person added'); },
    onError: () => toast().error('Failed to add person'),
  });
};

export const useUpdatePerson = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string } & object) => api.people.update(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['people'] }); toast().success('Saved'); },
    onError: () => toast().error('Failed to save changes'),
  });
};

export const useDeletePerson = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.people.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['people'] }); toast().success('Person removed'); },
    onError: () => toast().error('Failed to remove person'),
  });
};

// ── Rooms ──────────────────────────────────────────────────────
export const useRooms = () =>
  useQuery({ queryKey: ['rooms'], queryFn: () => api.rooms.list().then(r => r.data.data) });

export const useCreateRoom = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.rooms.create(d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rooms'] }),
  });
};

export const useUpdateRoom = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string } & object) => api.rooms.update(id, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rooms'] }),
  });
};

// ── Profiles ───────────────────────────────────────────────────
export const useProfiles = () =>
  useQuery({ queryKey: ['profiles'], queryFn: () => api.profiles.list().then(r => r.data.data) });

// ── Devices ────────────────────────────────────────────────────
export const useDevices = () =>
  useQuery({ queryKey: ['devices'], queryFn: () => api.devices.list().then(r => r.data.data) });

export const useDevice = (id: string) =>
  useQuery({ queryKey: ['devices', id], queryFn: () => api.devices.get(id).then(r => r.data.data), enabled: !!id });

export const useCreateDevice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.devices.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['devices'] }); toast().success('Device added — configure DNS to activate protection'); },
    onError: () => toast().error('Failed to add device'),
  });
};

export const useUpdateDevice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string } & object) => api.devices.update(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['devices'] }); toast().success('Device updated'); },
    onError: () => toast().error('Failed to update device'),
  });
};

export const useDeleteDevice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.devices.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['devices'] }); toast().success('Device removed'); },
    onError: () => toast().error('Failed to remove device'),
  });
};

export const useAssignDevice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string } & object) => api.devices.assign(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['devices'] }); toast().success('Device assigned'); },
    onError: () => toast().error('Failed to assign device'),
  });
};

export const useDeviceDnsSetup = (id: string) =>
  useQuery({ queryKey: ['devices', id, 'dns-setup'], queryFn: () => api.devices.getDnsSetup(id).then(r => r.data.data), enabled: !!id });

// ── Services ───────────────────────────────────────────────────
export const useServices = () =>
  useQuery({ queryKey: ['services'], queryFn: () => api.services.list().then(r => r.data.data) });

// ── Rules ──────────────────────────────────────────────────────
export const useRules = () =>
  useQuery({ queryKey: ['rules'], queryFn: () => api.rules.list().then(r => r.data.data) });

export const useSetProfileRule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.rules.setProfile(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rules'] }); api.rules.sync(); toast().success('Rule saved and synced to DNS'); },
    onError: () => toast().error('Failed to save rule'),
  });
};

export const useSetDeviceRule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.rules.setDevice(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rules'] }); api.rules.sync(); toast().success('Rule saved and synced to DNS'); },
    onError: () => toast().error('Failed to save rule'),
  });
};

export const useDeleteRule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.rules.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rules'] }); toast().success('Rule removed'); },
    onError: () => toast().error('Failed to remove rule'),
  });
};

// ── Schedules ──────────────────────────────────────────────────
export const useSchedules = () =>
  useQuery({ queryKey: ['schedules'], queryFn: () => api.schedules.list().then(r => r.data.data) });

export const useCreateSchedule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.schedules.create(d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules'] }),
  });
};

export const useUpdateSchedule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string } & object) => api.schedules.update(id, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules'] }),
  });
};

// ── Daily Time Limits ──────────────────────────────────────────
export const useTimeLimits = () =>
  useQuery({ queryKey: ['time-limits'], queryFn: () => api.timeLimits.list().then(r => r.data.data) });

export const useTimeLimitUsage = () =>
  useQuery({ queryKey: ['time-limits', 'usage'], queryFn: () => api.timeLimits.usage().then(r => r.data.data), refetchInterval: 60_000 });

export const useCreateTimeLimit = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.timeLimits.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['time-limits'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
      toast().success('Time limit saved and synced');
    },
    onError: () => toast().error('Failed to save time limit'),
  });
};

export const useUpdateTimeLimit = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: string; [key: string]: any }) => api.timeLimits.update(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['time-limits'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
      toast().success('Time limit updated');
    },
    onError: () => toast().error('Failed to update time limit'),
  });
};

export const useDeleteTimeLimit = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.timeLimits.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['time-limits'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
      toast().success('Time limit removed');
    },
    onError: () => toast().error('Failed to remove time limit'),
  });
};

// ── Temporary Internet Pauses ──────────────────────────────────
export const usePauses = () =>
  useQuery({ queryKey: ['pauses'], queryFn: () => api.pauses.list().then(r => r.data.data), refetchInterval: 30_000 });

export const useCreatePause = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: object) => api.pauses.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pauses'] }); toast().success('Internet paused'); },
    onError: () => toast().error('Failed to pause internet'),
  });
};

export const useDeletePause = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.pauses.remove(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pauses'] }); toast().success('Internet resumed'); },
    onError: () => toast().error('Failed to resume internet'),
  });
};

// ── Modes ──────────────────────────────────────────────────────
export const useModes = () =>
  useQuery({ queryKey: ['modes'], queryFn: () => api.modes.list().then(r => r.data.data) });

export const useActivateMode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.modes.activate(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['modes'] }); toast().success('Mode activated'); },
    onError: () => toast().error('Failed to activate mode'),
  });
};

export const useDeactivateMode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.modes.deactivate(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['modes'] }); toast().success('Mode deactivated'); },
    onError: () => toast().error('Failed to deactivate mode'),
  });
};

// ── Weekly Reports ─────────────────────────────────────────────
export const useWeeklyReport = () =>
  useQuery({ queryKey: ['reports', 'weekly'], queryFn: () => api.reports.weekly().then(r => r.data.data), refetchInterval: 60_000 });

// ── Activity ───────────────────────────────────────────────────
export const useActivity = (params?: object) =>
  useQuery({ queryKey: ['activity', params], queryFn: () => api.activity.list(params).then(r => r.data.data), refetchInterval: 30_000 });

export const useActivitySummary = () =>
  useQuery({ queryKey: ['activity', 'summary'], queryFn: () => api.activity.summary().then(r => r.data.data), refetchInterval: 30_000 });

export const useDeleteAllLogs = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.activity.deleteAll(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity'] }),
  });
};

// ── Review Queue ───────────────────────────────────────────────
export const useReviewQueue = () =>
  useQuery({ queryKey: ['review'], queryFn: () => api.review.list().then(r => r.data.data), refetchInterval: 60_000 });

export const useApproveReview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.review.approve(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['review'] }); qc.invalidateQueries({ queryKey: ['rules'] }); toast().success('Suggestion approved and applied'); },
    onError: () => toast().error('Failed to approve'),
  });
};

export const useRejectReview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.review.reject(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['review'] }); toast().success('Suggestion rejected'); },
    onError: () => toast().error('Failed to reject'),
  });
};

export const useIgnoreReview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.review.ignore(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['review'] }); toast().info('Dismissed'); },
  });
};

export const useDnsConfig = () =>
  useQuery({ queryKey: ['dns-config'], queryFn: () => api.dnsConfig.get().then(r => r.data.data), staleTime: 5 * 60_000 });

// ── AdGuard ────────────────────────────────────────────────────
export const useAdGuardStatus = () =>
  useQuery({ queryKey: ['adguard', 'status'], queryFn: () => api.adguard.status().then(r => r.data.data), refetchInterval: 60_000, retry: false });
