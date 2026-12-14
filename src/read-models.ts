import type { DatabaseSync } from 'node:sqlite';
import { exactSqliteBigInt } from './lib/sqlite-bigint.ts';
import { parseExactDecimal } from './lib/exact-number.ts';
import { formatMoneyMajorDecimalString, formatPercentString, formatQuantityString, moneyMinorFromUnits, percentFromUnits, quantityFromUnits } from './lib/exact-values.ts';
import { isExactMoneyAuthorityActive } from './db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from './db/exact-money-em10-retirement.ts';
import { prepareCachedStatement } from './lib/sqlite-statement-cache.ts';

export interface LocationRow { id: number; name: string }
export interface ItemRow { id: number; sku: string; name: string; price: number; unit: string }
export interface StockSummaryRow extends ItemRow { quantities: Record<string, number>; total: number }
export interface MovementRow {
  id: number; type: string; qty: number; fromLocationName: string | null; toLocationName: string | null;
  refId: string | null; createdAt: string; actorId: string; unitCost: number | null; unitPrice: number | null;
  discountPercent: number | null; reversalOf: number | null; note: string | null;
  qtyScaledUnits?: bigint | null;
  movementUnitCostMinorUnits?: bigint | null;
  evidenceQtyUnits?: bigint | null;
  evidenceUnitCostMinorUnits?: bigint | null;
  evidenceUnitPriceMinorUnits?: bigint | null;
  evidenceDiscountPercentUnits?: bigint | null;
}

export function getLocations(db: DatabaseSync): LocationRow[] {
  return prepareCachedStatement(db, 'SELECT id, name FROM locations ORDER BY CASE WHEN id = 0 THEN 1 ELSE 0 END, id').all() as unknown as LocationRow[];
}
function exactBoundaryNumber(text: string, label: string): number {
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`${label} cannot be represented exactly in the legacy numeric boundary`);
  const expected = parseExactDecimal(text);
  const actual = parseExactDecimal(value);
  if (expected.coefficient !== actual.coefficient || expected.scale !== actual.scale) throw new Error(`${label} cannot be represented exactly in the legacy numeric boundary`);
  return value;
}

function exactMoneyAsLegacyNumber(units: bigint, label: string): number {
  return exactBoundaryNumber(formatMoneyMajorDecimalString(moneyMinorFromUnits(units)), label);
}

function exactQuantityAsLegacyNumber(units: bigint, label: string): number {
  return exactBoundaryNumber(formatQuantityString(quantityFromUnits(units)), label);
}

function exactPercentAsLegacyNumber(units: bigint, label: string): number {
  return exactBoundaryNumber(formatPercentString(percentFromUnits(units)), label);
}

export function getItems(db: DatabaseSync): ItemRow[] {
  if (isExactMoneyEm10RetirementComplete(db) || isExactMoneyAuthorityActive(db)) {
    const statement = prepareCachedStatement(db, 'SELECT id, sku, name, price_minor AS priceMinor, unit FROM items ORDER BY name', { readBigInts: true });
    return (statement.all() as Array<Record<string, unknown>>).map((row) => {
      if (row.priceMinor === null || row.priceMinor === undefined) throw new Error('item exact price evidence unavailable');
      return {
        id: Number(row.id), sku: String(row.sku), name: String(row.name),
        price: exactMoneyAsLegacyNumber(exactSqliteBigInt(row.priceMinor, 'item price_minor'), 'item price'),
        unit: String(row.unit),
      };
    });
  }
  return prepareCachedStatement(db, 'SELECT id, sku, name, price, unit FROM items ORDER BY name').all() as unknown as ItemRow[];
}
export const STOCK_BALANCE_READ_SQL = 'SELECT item_id, location_id, qty FROM stock_balance_projection';

export function getStockSummary(db: DatabaseSync): StockSummaryRow[] {
  const quantities = prepareCachedStatement(db, STOCK_BALANCE_READ_SQL).all() as Array<{ item_id: number; location_id: number; qty: number }>;
  const byItem = new Map<number, Record<string, number>>();
  for (const row of quantities) {
    const entry = byItem.get(row.item_id) ?? {};
    entry[String(row.location_id)] = row.qty;
    byItem.set(row.item_id, entry);
  }
  return getItems(db).map((item) => {
    const itemQuantities = byItem.get(item.id) ?? {};
    return { ...item, quantities: itemQuantities, total: Object.values(itemQuantities).reduce((sum, qty) => sum + qty, 0) };
  });
}
export interface StockCardRow extends MovementRow { masuk: number; keluar: number; saldo: number }
export interface StockCard { saldoAwal: number; saldoAkhir: number; totalMasuk: number; totalKeluar: number; rows: StockCardRow[] }
export function getStockCard(db: DatabaseSync, itemId: number, locationId: number, from?: string, to?: string): StockCard {
  const rows = getItemMovements(db, itemId, locationId).reverse();
  let saldoAwal = 0; const result: StockCardRow[] = []; let totalMasuk = 0; let totalKeluar = 0;
  for (const row of rows) {
    const day = row.createdAt.slice(0, 10);
    const before = (from && day < from) || (to && day > to);
    if (before) { if (from && day < from) saldoAwal += row.qty; continue; }
    const masuk = row.qty > 0 ? row.qty : 0; const keluar = row.qty < 0 ? -row.qty : 0;
    totalMasuk += masuk; totalKeluar += keluar;
    const previous = result.length === 0 ? saldoAwal : result[result.length - 1].saldo;
    result.push({ ...row, masuk, keluar, saldo: previous + row.qty });
  }
  return { saldoAwal, totalMasuk, totalKeluar, saldoAkhir: saldoAwal + totalMasuk - totalKeluar, rows: result };
}

export function getItemMovements(db: DatabaseSync, itemId: number, locationId?: number): MovementRow[] {
  if (!Number.isSafeInteger(itemId) || itemId <= 0) throw new Error('itemId must be a positive integer');
  const params: number[] = [itemId];
  let locationFilter = '';
  if (locationId !== undefined) {
    if (!Number.isSafeInteger(locationId) || locationId < 0) throw new Error('locationId must be zero or positive integer');
    locationFilter = 'AND ((m.qty < 0 AND m.from_loc = ?) OR (m.qty > 0 AND m.to_loc = ?))';
    params.push(locationId, locationId);
  }
  const exactAuthority = isExactMoneyEm10RetirementComplete(db) || isExactMoneyAuthorityActive(db);
  if (exactAuthority) {
    if (locationId !== undefined) {
      locationFilter = 'AND ((m.qty_scaled < 0 AND m.from_loc = ?) OR (m.qty_scaled > 0 AND m.to_loc = ?))';
    }
    const exactStatement = prepareCachedStatement(db, `
      SELECT m.id, m.type, m.qty_scaled, lf.name AS from_location_name, lt.name AS to_location_name,
        m.ref_id, m.created_at, m.actor_id, m.unit_cost_minor, m.unit_price_minor, m.discount_percent_scaled, m.reversal_of, m.note,
        f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
        f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
      FROM movements m
      LEFT JOIN locations lf ON lf.id = m.from_loc
      LEFT JOIN locations lt ON lt.id = m.to_loc
      LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
      WHERE m.item_id = ? ${locationFilter}
      ORDER BY m.id DESC
    `, { readBigInts: true });
    const exactRows = exactStatement.all(...params) as Array<Record<string, unknown>>;
    const exactNullableBigint = (value: unknown, label: string): bigint | null => value === null || value === undefined ? null : exactSqliteBigInt(value, label);
    return exactRows.map((row) => {
      if (row.qty_scaled === null || row.qty_scaled === undefined) throw new Error('movement exact quantity evidence unavailable');
      const qtyScaledUnits = exactSqliteBigInt(row.qty_scaled, 'movement qty_scaled');
      const movementCost = exactNullableBigint(row.unit_cost_minor, 'movement unit_cost_minor');
      const movementPrice = exactNullableBigint(row.unit_price_minor, 'movement unit_price_minor');
      const movementDiscount = exactNullableBigint(row.discount_percent_scaled, 'movement discount_percent_scaled');
      return {
        id: Number(row.id), type: String(row.type), qty: exactQuantityAsLegacyNumber(qtyScaledUnits, 'movement quantity'),
        fromLocationName: row.from_location_name === null ? null : String(row.from_location_name),
        toLocationName: row.to_location_name === null ? null : String(row.to_location_name),
        refId: row.ref_id === null ? null : String(row.ref_id), createdAt: String(row.created_at), actorId: String(row.actor_id),
        unitCost: movementCost === null ? null : exactMoneyAsLegacyNumber(movementCost, 'movement unit cost'),
        unitPrice: movementPrice === null ? null : exactMoneyAsLegacyNumber(movementPrice, 'movement unit price'),
        discountPercent: movementDiscount === null ? null : exactPercentAsLegacyNumber(movementDiscount, 'movement discount percent'),
        reversalOf: row.reversal_of === null ? null : Number(row.reversal_of), note: row.note === null ? null : String(row.note),
        qtyScaledUnits,
        movementUnitCostMinorUnits: movementCost,
        evidenceQtyUnits: exactNullableBigint(row.evidence_qty_units, 'sale evidence qty_units'),
        evidenceUnitCostMinorUnits: exactNullableBigint(row.evidence_unit_cost_minor, 'sale evidence unit_cost_minor'),
        evidenceUnitPriceMinorUnits: exactNullableBigint(row.evidence_unit_price_minor, 'sale evidence unit_price_minor'),
        evidenceDiscountPercentUnits: exactNullableBigint(row.evidence_discount_percent_units, 'sale evidence discount_percent_units'),
      };
    });
  }
  const statement = prepareCachedStatement(db, `
    SELECT m.id, m.type, m.qty, lf.name AS from_location_name, lt.name AS to_location_name,
      m.ref_id, m.created_at, m.actor_id, m.unit_cost, m.unit_price, m.discount_percent, m.reversal_of, m.note,
      m.qty_scaled, m.unit_cost_minor AS movement_unit_cost_minor,
      f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
      f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
    FROM movements m
    LEFT JOIN locations lf ON lf.id = m.from_loc
    LEFT JOIN locations lt ON lt.id = m.to_loc
    LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
    WHERE m.item_id = ? ${locationFilter}
    ORDER BY m.id DESC
  `, { readBigInts: true });
  const rows = statement.all(...params) as Array<Record<string, unknown>>;
  const nullableBigint = (value: unknown, label: string): bigint | null => value === null || value === undefined ? null : exactSqliteBigInt(value, label);
  return rows.map((row) => ({
    id: Number(row.id), type: String(row.type), qty: Number(row.qty),
    fromLocationName: row.from_location_name === null ? null : String(row.from_location_name),
    toLocationName: row.to_location_name === null ? null : String(row.to_location_name),
    refId: row.ref_id === null ? null : String(row.ref_id), createdAt: String(row.created_at), actorId: String(row.actor_id),
    unitCost: row.unit_cost === null ? null : Number(row.unit_cost), unitPrice: row.unit_price === null ? null : Number(row.unit_price),
    discountPercent: row.discount_percent === null ? null : Number(row.discount_percent),
    reversalOf: row.reversal_of === null ? null : Number(row.reversal_of), note: row.note === null ? null : String(row.note),
    qtyScaledUnits: nullableBigint(row.qty_scaled, 'movement qty_scaled'),
    movementUnitCostMinorUnits: nullableBigint(row.movement_unit_cost_minor, 'movement unit_cost_minor'),
    evidenceQtyUnits: nullableBigint(row.evidence_qty_units, 'sale evidence qty_units'),
    evidenceUnitCostMinorUnits: nullableBigint(row.evidence_unit_cost_minor, 'sale evidence unit_cost_minor'),
    evidenceUnitPriceMinorUnits: nullableBigint(row.evidence_unit_price_minor, 'sale evidence unit_price_minor'),
    evidenceDiscountPercentUnits: nullableBigint(row.evidence_discount_percent_units, 'sale evidence discount_percent_units'),
  }));
}
