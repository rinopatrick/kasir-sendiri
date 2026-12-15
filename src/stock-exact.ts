import type { DatabaseSync } from 'node:sqlite';
import { isExactMoneyEm10RetirementComplete } from './db/exact-money-em10-retirement.ts';
import { prepareCachedStatement } from './lib/sqlite-statement-cache.ts';

export const EXACT_STOCK_AT_LOCATION_SQL = `
SELECT
  (SELECT COALESCE(SUM(qty_scaled), 0) FROM movements WHERE item_id = ? AND from_loc = ? AND qty_scaled < 0) +
  (SELECT COALESCE(SUM(qty_scaled), 0) FROM movements WHERE item_id = ? AND to_loc = ? AND qty_scaled > 0) AS qty_scaled
`;

const MISSING_EXACT_EVIDENCE_DUAL_WRITE_SQL = `
SELECT
  (SELECT COUNT(*) FROM movements WHERE item_id = ? AND from_loc = ? AND qty_scaled IS NULL AND qty < 0) +
  (SELECT COUNT(*) FROM movements WHERE item_id = ? AND to_loc = ? AND qty_scaled IS NULL AND qty > 0) AS count
`;

const MISSING_EXACT_EVIDENCE_RETIRED_SQL = `
SELECT COUNT(*) AS count FROM movements WHERE item_id = ? AND qty_scaled IS NULL
`;

function sqliteIntegerUnits(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`${label} sqlite integer units unavailable`);
}

export function exactStockUnitsAt(db: DatabaseSync, itemId: number, locationId: number): bigint {
  const retired = isExactMoneyEm10RetirementComplete(db);
  const missing = retired
    ? prepareCachedStatement(db, MISSING_EXACT_EVIDENCE_RETIRED_SQL).get(itemId) as { count: number }
    : prepareCachedStatement(db, MISSING_EXACT_EVIDENCE_DUAL_WRITE_SQL).get(itemId, locationId, itemId, locationId) as { count: number };
  if (missing.count > 0) throw new Error('exact inventory quantity evidence unavailable');
  const row = prepareCachedStatement(db, EXACT_STOCK_AT_LOCATION_SQL, { readBigInts: true })
    .get(itemId, locationId, itemId, locationId) as { qty_scaled: bigint | number | null } | undefined;
  if (row === undefined || row.qty_scaled === null) return 0n;
  return sqliteIntegerUnits(row.qty_scaled, 'exact movement stock');
}
