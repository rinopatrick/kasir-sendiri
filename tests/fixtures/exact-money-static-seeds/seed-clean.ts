// Negative control fixture for the exact-money static guard. Never executed.
// This file uses the approved exact-money patterns and must produce zero violations.
import { canonicalPayloadHash } from '../../../src/lib/canonical-json.ts';
import { parseMoneyMinorString, parseQuantityString, serializeExactValue } from '../../../src/lib/exact-values.ts';
import { assertSqliteInt64Range, exactSqliteBigInt } from '../../../src/lib/sqlite-bigint.ts';

export const cleanMigrationSql = `
  CREATE TABLE seeded_clean_prices(
    id TEXT PRIMARY KEY,
    unit_price_minor INTEGER NOT NULL,
    qty_scaled INTEGER
  );
`;

export const cleanDualWriteSql = `
  INSERT INTO movements(type,item_id,qty,to_loc,unit_cost,qty_scaled,unit_cost_minor)
  VALUES ('adjust',?,?,?,?,?,?,?)
`;

export function sealExactPayload(qtyWire: string, priceWire: string): string {
  const qty = parseQuantityString(qtyWire);
  const price = parseMoneyMinorString(priceWire);
  assertSqliteInt64Range(price.units, 'price');
  return canonicalPayloadHash({
    qtyExact: serializeExactValue(qty),
    priceMinor: serializeExactValue(price),
  });
}

export function readStoredMinor(row: { amount_minor: unknown }): bigint {
  return exactSqliteBigInt(row.amount_minor, 'amount_minor');
}
