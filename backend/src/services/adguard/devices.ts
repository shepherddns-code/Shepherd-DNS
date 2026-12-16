import { getAdGuardClient } from './client.js';
import { logger } from '../../lib/logger.js';

/**
 * AdGuard Home identifies a client by its `ids` (IP, MAC or custom client ID).
 * ShepherdDNS uses the device's `client_id` when set, otherwise its unique
 * `dns_identity`. Mode and per-device rules are matched against this value
 * ($client=<client_id>), and log ingestion maps it back to the device.
 */
export function deviceClientId(device: { dns_identity: string; client_id?: string | null }): string {
  return device.client_id || device.dns_identity;
}

/**
 * AdGuard client name for a device. AdGuard Home matches the `$client=` rule
 * modifier by client name (not ClientID), so the name is the device client ID.
 */
export function adguardClientName(device: { dns_identity: string; client_id?: string | null }): string {
  return deviceClientId(device);
}

/**
 * Register (or update) the device as a client in AdGuard Home.
 * Never throws: a device stays usable if AdGuard is down.
 */
export async function registerDeviceInAdGuard(device: {
  name: string;
  dns_identity: string;
  client_id?: string | null;
}): Promise<boolean> {
  try {
    const adguard = getAdGuardClient();
    await adguard.upsertClient({
      name: adguardClientName(device),
      ids: [deviceClientId(device)],
      tags: [],
      blocked_services: [],
      upstreams: [],
      use_global_settings: true,
      use_global_blocked_services: true,
      filtering_enabled: true,
      parental_enabled: false,
      safebrowsing_enabled: false,
      safesearch_enabled: false,
    });
    return true;
  } catch (err) {
    logger.warn({ err, device: device.dns_identity }, 'Could not register device client in AdGuard');
    return false;
  }
}

/**
 * Remove the device's client from AdGuard Home when the device is deleted.
 * Never throws.
 */
export async function removeDeviceFromAdGuard(device: {
  dns_identity?: string;
  client_id?: string | null;
}): Promise<void> {
  try {
    const id = device.client_id || device.dns_identity;
    if (!id) return;
    const adguard = getAdGuardClient();
    await adguard.deleteClientByClientId(id);
  } catch (err) {
    logger.warn({ err, clientId: device.client_id }, 'Could not remove device client from AdGuard');
  }
}
