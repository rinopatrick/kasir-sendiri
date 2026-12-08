import { formatQuantityString, parseQuantityString, quantityFromUnits } from '../../lib/exact-values.ts';
import type { LocationRow, MovementRow, StockCardRow } from '../types';
import { legacyQuantityProjectionText, movementLocationLabel } from '../format.ts';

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

export function movementInOutQtyText(row: Pick<StockCardRow, 'qtyExact' | 'exactStatus' | 'masuk' | 'keluar'>): { masukText: string; keluarText: string; exact: boolean } {
  if (row.qtyExact !== undefined && row.exactStatus?.qtyExact === 'exact') {
    const qty = parseQuantityString(row.qtyExact);
    if (qty.units > 0n) return { masukText: formatQuantityString(qty), keluarText: '', exact: true };
    if (qty.units < 0n) return { masukText: '', keluarText: formatQuantityString(quantityFromUnits(-qty.units)), exact: true };
    return { masukText: '', keluarText: '', exact: true };
  }
  return {
    masukText: row.masuk === 0 ? '' : legacyQuantityProjectionText(row.masuk),
    keluarText: row.keluar === 0 ? '' : legacyQuantityProjectionText(row.keluar),
    exact: false,
  };
}
