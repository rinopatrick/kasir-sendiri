import type { LocationRow, MovementRow } from '../types';
import { movementLocationLabel } from '../format.ts';

export function locationColumns(locations: LocationRow[], accessibleLocationIds: readonly number[]): LocationRow[] {
  const accessible = new Set(accessibleLocationIds);
  return locations.filter((location) => location.id !== 0 && accessible.has(location.id)).sort((a, b) => a.id - b.id);
}
export function stockDrillUsable(canReadMovements: boolean, locationId: number, accessibleLocationIds: readonly number[]): boolean {
  return canReadMovements && accessibleLocationIds.includes(locationId);
}
export function movementTypeLabel(type: string): string {
  const labels: Record<string, string> = { sale: 'penjualan', purchase: 'pembelian', transfer: 'transfer', adjust: 'penyesuaian', reversal: 'reversal', bundle_out: 'bundle keluar' };
  return labels[type] ?? type;
}
export function movementDescription(row: MovementRow): string {
  return movementLocationLabel(row.fromLocationName, row.toLocationName);
}
