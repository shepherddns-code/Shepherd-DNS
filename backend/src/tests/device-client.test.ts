import { describe, it, expect, beforeEach, vi } from 'vitest';

const { upsertClientMock, deleteClientByClientIdMock } = vi.hoisted(() => ({
  upsertClientMock: vi.fn().mockResolvedValue(undefined),
  deleteClientByClientIdMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/adguard/client.js', () => ({
  getAdGuardClient: () => ({
    upsertClient: upsertClientMock,
    deleteClientByClientId: deleteClientByClientIdMock,
  }),
}));

import {
  deviceClientId,
  adguardClientName,
  registerDeviceInAdGuard,
  removeDeviceFromAdGuard,
} from '../services/adguard/devices.js';

describe('device → AdGuard client', () => {
  beforeEach(() => {
    upsertClientMock.mockClear();
    deleteClientByClientIdMock.mockClear();
  });

  it('uses dns_identity as client_id when none is set', () => {
    expect(deviceClientId({ dns_identity: 'device_abc123', client_id: null })).toBe('device_abc123');
    expect(deviceClientId({ dns_identity: 'device_abc123' })).toBe('device_abc123');
  });

  it('keeps an explicit client_id when set', () => {
    expect(deviceClientId({ dns_identity: 'device_abc123', client_id: '192.168.1.50' })).toBe('192.168.1.50');
  });

  it('registers the device as an AdGuard client with the client_id', async () => {
    const ok = await registerDeviceInAdGuard({ name: 'Noa iPad', dns_identity: 'device_abc123', client_id: null });

    expect(ok).toBe(true);
    expect(upsertClientMock).toHaveBeenCalledTimes(1);
    const record = upsertClientMock.mock.calls[0][0];
    expect(record.ids).toEqual(['device_abc123']);
    // The client name is the client ID so AdGuard `$client=` rules match it.
    expect(record.name).toBe(adguardClientName({ dns_identity: 'device_abc123' }));
    expect(record.name).toBe('device_abc123');
    expect(record.filtering_enabled).toBe(true);
  });

  it('registers with an explicit client_id (e.g. an IP)', async () => {
    await registerDeviceInAdGuard({ name: 'TV', dns_identity: 'device_tv1', client_id: '192.168.1.20' });
    expect(upsertClientMock.mock.calls[0][0].ids).toEqual(['192.168.1.20']);
  });

  it('does not throw when AdGuard is down', async () => {
    upsertClientMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const ok = await registerDeviceInAdGuard({ name: 'iPad', dns_identity: 'device_x', client_id: null });
    expect(ok).toBe(false);
  });

  it('removes the AdGuard client by its client_id when the device is deleted', async () => {
    await removeDeviceFromAdGuard({ dns_identity: 'device_abc123', client_id: 'device_abc123' });
    expect(deleteClientByClientIdMock).toHaveBeenCalledWith('device_abc123');
  });
});
