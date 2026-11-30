import type { LocationRow, MovementRow } from '../types';
import { movementLocationLabel } from '../format.ts';

export function locationColumns(locations: LocationRow[]): LocationRow[] {
  const physical = locations.filter((location) => location.id !== 0).sort((a, b) => a.id - b.id);
  const transit = locations.filter((location) => location.id === 0);
  return [...physical, ...transit];
}
export function movementTypeLabel(type: string): string {
  const labels: Record<string, string> = { sale: 'penjualan', purchase: 'pembelian', transfer: 'transfer', adjust: 'penyesuaian', reversal: 'reversal', bundle_out: 'bundle keluar' };
  return labels[type] ?? type;
}
export function movementDescription(row: MovementRow): string {
  return movementLocationLabel(row.fromLocationName, row.toLocationName);
}
