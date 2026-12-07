import type { DatabaseSync } from 'node:sqlite';
import { OpnameDomainError } from './primitives.ts';

export interface OpnameStockOverlap {
  itemId: number;
  locationId: number;
}

export function assertNoActiveOpnameOverlap(db: DatabaseSync, overlaps: readonly OpnameStockOverlap[]): void {
  const statement = db.prepare(`
    SELECT s.id
    FROM stock_opname_lines line
    JOIN stock_opname_sessions s ON s.id = line.session_id
    WHERE line.item_id = ?
      AND s.location_id = ?
      AND s.status IN ('draft','counting','in_review','approved')
    LIMIT 1
  `);
  for (const overlap of overlaps) {
    if (!Number.isSafeInteger(overlap.itemId) || overlap.itemId <= 0 || !Number.isSafeInteger(overlap.locationId) || overlap.locationId <= 0) {
      throw new OpnameDomainError('invalid_input', 'opname overlap item/location invalid');
    }
    if (statement.get(overlap.itemId, overlap.locationId) !== undefined) {
      throw new OpnameDomainError('opname_active_session_conflict', 'opname_active_session_conflict');
    }
  }
}
