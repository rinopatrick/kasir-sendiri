import { useEffect, useState } from 'react';
import { listAdminDevices, listAdminUsers } from '../../admin-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import type { AdminDevice, AdminUser, AuthMe, ItemRow, LocationRow } from '../../types.ts';

export interface IdentityCatalogs {
  users: AdminUser[];
  devices: AdminDevice[];
  loading: boolean;
  error: string | null;
  canReadUsers: boolean;
  canReadDevices: boolean;
  unavailableExplanation: string | null;
}

/**
 * Loads optional human-readable identity reference catalogs only when the
 * actor's exact read permissions allow them. Missing permission never causes
 * a speculative forbidden request; callers render exact identifiers instead.
 */
export function useIdentityCatalogs(me: AuthMe): IdentityCatalogs {
  const canReadUsers = hasPermission(me, 'auth.user.read');
  const canReadDevices = hasPermission(me, 'auth.device.read');
  const scopeKey = actorScopeKey(me);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canReadUsers && !canReadDevices) {
      setUsers([]);
      setDevices([]);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      const errors: string[] = [];
      if (canReadUsers) {
        try {
          const rows = await listAdminUsers();
          if (!cancelled) setUsers(rows);
        } catch (err) {
          errors.push(humanizeApiError(err, 'Katalog pengguna tidak dapat dimuat.'));
        }
      } else if (!cancelled) setUsers([]);
      if (canReadDevices) {
        try {
          const rows = await listAdminDevices();
          if (!cancelled) setDevices(rows);
        } catch (err) {
          errors.push(humanizeApiError(err, 'Katalog perangkat tidak dapat dimuat.'));
        }
      } else if (!cancelled) setDevices([]);
      if (!cancelled) setError(errors.length === 0 ? null : errors.join(' '));
      if (!cancelled) setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
    // scopeKey is the explicit invalidation boundary for actor/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canReadUsers, canReadDevices]);

  const missing: string[] = [];
  if (!canReadUsers) missing.push('nama pengguna memerlukan auth.user.read');
  if (!canReadDevices) missing.push('nama perangkat memerlukan auth.device.read');
  return {
    users,
    devices,
    loading,
    error,
    canReadUsers,
    canReadDevices,
    unavailableExplanation: missing.length === 0
      ? null
      : `Katalog ${missing.join(' dan ')}; ID exact ditampilkan apa adanya dan tidak ada request terlarang yang dibuat.`,
  };
}

export function userReferenceLabel(userId: string | null, users: readonly AdminUser[]): string {
  if (userId === null) return '—';
  const user = users.find((row) => row.id === userId);
  return user === undefined ? userId : `${user.displayName} (${user.id})`;
}

export function deviceReferenceLabel(deviceId: string | null, devices: readonly AdminDevice[]): string {
  if (deviceId === null) return '—';
  const device = devices.find((row) => row.id === deviceId);
  return device === undefined ? deviceId : `${device.name} (${device.id})`;
}

export function locationReferenceLabel(locationId: number | null, locations: readonly LocationRow[]): string {
  if (locationId === null) return 'tanpa lokasi';
  return locations.find((location) => location.id === locationId)?.name ?? `lokasi ID ${locationId}`;
}

export function itemReferenceLabel(itemId: number, items: readonly ItemRow[]): string {
  const item = items.find((row) => row.id === itemId);
  return item === undefined ? `item ID ${itemId}` : `${item.sku} — ${item.name}`;
}
