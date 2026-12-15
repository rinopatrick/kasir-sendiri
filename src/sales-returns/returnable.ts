import type { DatabaseSync } from 'node:sqlite';
import { exactDecimalToString, parseExactDecimal } from '../lib/exact-number.ts';
import { QUANTITY_SCALE } from '../lib/exact-values.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { fixedDecimalString, quantityText, scaledUnitsFromDecimalText } from './exact-math.ts';
import type { ReturnableSaleLine, ReturnableSaleReadModel } from './types.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

function minorTextFromLegacy(value: unknown, label: string): string {
  const decimal = parseExactDecimal(value as number);
  const units = scaledUnitsFromDecimalText(exactDecimalToString(decimal), 2, label);
  return fixedDecimalString(units, 2);
}
function minorUnitsFromLegacy(value: unknown, label: string): bigint {
  return scaledUnitsFromDecimalText(exactDecimalToString(parseExactDecimal(value as number)), 2, label);
}
function exactInteger(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error('exact integer evidence invalid');
}
function decimalText(value: unknown): string {
  return exactDecimalToString(parseExactDecimal(value as number));
}
function hasCapability(db: DatabaseSync, actor: ActorContext, key: string, locationId: number): boolean {
  return requireCapability(db, actor, key, { locationId }).allowed;
}

function getRetiredExactReturnableSale(db: DatabaseSync, input: { referenceSaleRef: string }, actor: ActorContext, sale: Record<string, unknown>, locationId: number): ReturnableSaleReadModel {
  const saleReasons: string[] = [];
  const movementRows = db.prepare("SELECT * FROM movements WHERE ref_id = ? AND type = 'sale' ORDER BY id").all(input.referenceSaleRef) as Array<Record<string, unknown>>;
  if (movementRows.length === 0) saleReasons.push('unsupported_legacy_evidence');
  const bundleRows = db.prepare("SELECT 1 FROM movements WHERE ref_id = ? AND type IN ('bundle_out','composite_out') LIMIT 1").get(input.referenceSaleRef);
  if (bundleRows) saleReasons.push('unsupported_composite_sale_shape');
  if (!db.prepare("SELECT 1 FROM accounting_journal_entries WHERE source_type='sale' AND source_id = ? AND reversal_of IS NULL").get(`sale:${input.referenceSaleRef}`)) saleReasons.push('missing_sale_journal');
  if (db.prepare(`SELECT 1 FROM accounting_journal_lines l JOIN accounting_journal_entries e ON e.id = l.journal_id WHERE e.source_type='sale' AND e.source_id = ? AND e.reversal_of IS NULL AND (l.account_code_snapshot = '2100' OR l.tax_rate_basis_points IS NOT NULL) LIMIT 1`).get(`sale:${input.referenceSaleRef}`)) saleReasons.push('unsupported_taxed_sale');
  if (db.prepare("SELECT 1 FROM receivable_documents WHERE sale_ref = ? LIMIT 1").get(input.referenceSaleRef)) saleReasons.push('unsupported_financed_sale');

  const paymentRows = db.prepare(`
    SELECT pa.id, pa.channel_code AS channelCode, pa.bank_id AS bankId, pa.amount_minor AS amountMinor, pc.creates_receivable AS createsReceivable
    FROM payment_allocations pa JOIN payment_channels pc ON pc.code = pa.channel_code
    WHERE pa.sale_ref = ? ORDER BY pa.id
  `).all(input.referenceSaleRef) as Array<Record<string, unknown>>;
  const payments = paymentRows.map((row) => ({
    allocationId: Number(row.id), channelCode: String(row.channelCode), bankId: row.bankId === null ? null : Number(row.bankId),
    amountMinor: exactInteger(row.amountMinor).toString(), createsReceivable: Number(row.createsReceivable) === 1,
  }));
  const totalMinor = exactInteger(sale.total_minor);
  const totalTenderedMinor = exactInteger(sale.total_tendered_minor);
  const totalFinancedMinor = exactInteger(sale.total_financed_minor);
  const changeMinor = exactInteger(sale.change_minor);
  if (payments.some((payment) => payment.createsReceivable) || totalFinancedMinor > 0n) saleReasons.push('unsupported_financed_sale');
  const paidSum = payments.reduce((sum, payment) => sum + BigInt(payment.amountMinor), 0n);
  if (paidSum + totalFinancedMinor !== totalTenderedMinor + totalFinancedMinor) saleReasons.push('payment_allocation_sum_mismatch');
  if (totalTenderedMinor + totalFinancedMinor - totalMinor !== changeMinor) saleReasons.push('change_invariant_mismatch');

  const ids = movementRows.map((row) => Number(row.id));
  const returned = new Map<number, bigint>();
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT l.original_movement_id AS movementId, SUM(l.qty_scaled) AS qty
      FROM sales_return_lines l
      JOIN sales_return_documents d ON d.id = l.return_id
      LEFT JOIN sales_return_reversals r ON r.return_id = d.id
      WHERE r.id IS NULL AND l.original_movement_id IN (${placeholders})
      GROUP BY l.original_movement_id
    `).all(...ids) as Array<Record<string, unknown>>;
    for (const row of rows) returned.set(Number(row.movementId), exactInteger(row.qty));
  }
  const reversedOriginal = new Set<number>();
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`SELECT reversal_of AS id FROM movements WHERE type='reversal' AND reversal_of IN (${placeholders})`).all(...ids) as Array<Record<string, unknown>>;
    for (const row of rows) reversedOriginal.add(Number(row.id));
  }

  const costAllowed = hasCapability(db, actor, 'inventory.cost.read', locationId);
  const lines: ReturnableSaleLine[] = movementRows.map((row) => {
    const id = Number(row.id);
    const reasons: string[] = [];
    const signedQty = exactInteger(row.qty_scaled);
    const originalQtyScaled = signedQty < 0n ? -signedQty : signedQty;
    const originalQtyText = quantityText(originalQtyScaled);
    if (row.unit_price_minor === null || row.unit_price_minor === undefined) reasons.push('unsupported_exact_evidence');
    const unitPriceText = row.unit_price_minor === null || row.unit_price_minor === undefined ? '0.00' : fixedDecimalString(exactInteger(row.unit_price_minor), 2);
    const discountPercentText = quantityText(row.discount_percent_scaled === null || row.discount_percent_scaled === undefined ? 0n : exactInteger(row.discount_percent_scaled));
    const unitCostText = row.unit_cost_minor === null || row.unit_cost_minor === undefined ? null : fixedDecimalString(exactInteger(row.unit_cost_minor), 2);
    if (unitCostText === null) reasons.push('missing_sellable_cost_evidence');
    if (reversedOriginal.has(id)) reasons.push('legacy_inventory_reversed_sale');
    const returnedQtyScaled = returned.get(id) ?? 0n;
    const remainingQtyScaled = originalQtyScaled - returnedQtyScaled;
    if (remainingQtyScaled <= 0n) reasons.push('return_qty_exhausted');
    return {
      originalMovementId: id, itemId: Number(row.item_id), originalQtyScaled, originalQtyText,
      unitPriceText, discountPercentText, unitCostText: costAllowed ? unitCostText : null,
      legacyRejectionReasons: reasons.filter((reason) => ['legacy_precision_unsupported','missing_sellable_cost_evidence','legacy_inventory_reversed_sale'].includes(reason)),
      returnedQtyScaled, returnedQty: quantityText(returnedQtyScaled), remainingQtyScaled, remainingQty: quantityText(remainingQtyScaled),
      eligibility: { status: reasons.length === 0 ? 'eligible' : 'ineligible', reasons },
    };
  });
  for (const line of lines) if (line.eligibility.status === 'ineligible') saleReasons.push(...line.eligibility.reasons.filter((reason) => reason !== 'return_qty_exhausted'));
  const uniqueSaleReasons = [...new Set(saleReasons)];
  return {
    sale: {
      refId: input.referenceSaleRef, locationId, createdAt: String(sale.created_at),
      totalMinor: totalMinor.toString(), totalPaidMinor: totalTenderedMinor.toString(), totalFinancedMinor: totalFinancedMinor.toString(), changeMinor: changeMinor.toString(),
      payments,
      eligibility: { status: uniqueSaleReasons.length === 0 ? 'eligible' : 'ineligible', reasons: uniqueSaleReasons },
    },
    lines,
  };
}

export function getReturnableSale(db: DatabaseSync, input: { referenceSaleRef: string }, actor: ActorContext): ReturnableSaleReadModel {
  if (typeof input.referenceSaleRef !== 'string' || input.referenceSaleRef.trim() === '') throw new TypeError('referenceSaleRef must be non-empty string');
  const sale = db.prepare('SELECT * FROM sale_documents WHERE ref_id = ?').get(input.referenceSaleRef) as Record<string, unknown> | undefined;
  if (!sale) throw new Error('sale not found');
  const locationId = Number(sale.location_id);
  if (!hasCapability(db, actor, 'sales_return.read', locationId)) throw new Error('sale not found');
  if (isExactMoneyEm10RetirementComplete(db)) return getRetiredExactReturnableSale(db, input, actor, sale, locationId);
  const saleReasons: string[] = [];
  const movementRows = db.prepare("SELECT * FROM movements WHERE ref_id = ? AND type = 'sale' ORDER BY id").all(input.referenceSaleRef) as Array<Record<string, unknown>>;
  if (movementRows.length === 0) saleReasons.push('unsupported_legacy_evidence');
  const bundleRows = db.prepare("SELECT 1 FROM movements WHERE ref_id = ? AND type IN ('bundle_out','composite_out') LIMIT 1").get(input.referenceSaleRef);
  if (bundleRows) saleReasons.push('unsupported_composite_sale_shape');
  if (!db.prepare("SELECT 1 FROM accounting_journal_entries WHERE source_type='sale' AND source_id = ? AND reversal_of IS NULL").get(`sale:${input.referenceSaleRef}`)) saleReasons.push('missing_sale_journal');
  if (db.prepare(`SELECT 1 FROM accounting_journal_lines l JOIN accounting_journal_entries e ON e.id = l.journal_id WHERE e.source_type='sale' AND e.source_id = ? AND e.reversal_of IS NULL AND (l.account_code_snapshot = '2100' OR l.tax_rate_basis_points IS NOT NULL) LIMIT 1`).get(`sale:${input.referenceSaleRef}`)) saleReasons.push('unsupported_taxed_sale');
  if (db.prepare("SELECT 1 FROM receivable_documents WHERE sale_ref = ? LIMIT 1").get(input.referenceSaleRef)) saleReasons.push('unsupported_financed_sale');

  const paymentRows = db.prepare(`
    SELECT pa.id, pa.channel_code AS channelCode, pa.bank_id AS bankId, pa.amount, pc.creates_receivable AS createsReceivable
    FROM payment_allocations pa JOIN payment_channels pc ON pc.code = pa.channel_code
    WHERE pa.sale_ref = ? ORDER BY pa.id
  `).all(input.referenceSaleRef) as Array<Record<string, unknown>>;
  const payments = paymentRows.map((row) => ({
    allocationId: Number(row.id), channelCode: String(row.channelCode), bankId: row.bankId === null ? null : Number(row.bankId),
    amountMinor: minorUnitsFromLegacy(row.amount, 'payment amount').toString(), createsReceivable: Number(row.createsReceivable) === 1,
  }));
  if (payments.some((payment) => payment.createsReceivable) || exactInteger(sale.total_financed_minor ?? 0) > 0n) saleReasons.push('unsupported_financed_sale');
  const paidSum = payments.reduce((sum, payment) => sum + BigInt(payment.amountMinor), 0n);
  const legacyPaidMinor = minorUnitsFromLegacy(sale.total_paid, 'total paid');
  const legacyTotalMinor = minorUnitsFromLegacy(sale.total, 'sale total');
  const legacyChangeMinor = minorUnitsFromLegacy(sale.change_amount, 'sale change');
  const totalTenderedMinor = sale.total_tendered_minor === null || sale.total_tendered_minor === undefined ? legacyPaidMinor : exactInteger(sale.total_tendered_minor);
  const totalFinancedMinor = sale.total_financed_minor === null || sale.total_financed_minor === undefined ? 0n : exactInteger(sale.total_financed_minor);
  const changeMinor = sale.change_minor === null || sale.change_minor === undefined ? legacyChangeMinor : exactInteger(sale.change_minor);
  if (totalTenderedMinor !== legacyPaidMinor || changeMinor !== legacyChangeMinor || legacyTotalMinor !== minorUnitsFromLegacy(sale.total, 'sale total')) saleReasons.push('unsupported_legacy_evidence');
  if (paidSum + totalFinancedMinor !== totalTenderedMinor + totalFinancedMinor) saleReasons.push('payment_allocation_sum_mismatch');
  if (totalTenderedMinor + totalFinancedMinor - legacyTotalMinor !== changeMinor) saleReasons.push('change_invariant_mismatch');

  const ids = movementRows.map((row) => Number(row.id));
  const returned = new Map<number, bigint>();
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT l.original_movement_id AS movementId, SUM(l.qty_scaled) AS qty
      FROM sales_return_lines l
      JOIN sales_return_documents d ON d.id = l.return_id
      LEFT JOIN sales_return_reversals r ON r.return_id = d.id
      WHERE r.id IS NULL AND l.original_movement_id IN (${placeholders})
      GROUP BY l.original_movement_id
    `).all(...ids) as Array<Record<string, unknown>>;
    for (const row of rows) returned.set(Number(row.movementId), exactInteger(row.qty));
  }
  const reversedOriginal = new Set<number>();
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`SELECT reversal_of AS id FROM movements WHERE type='reversal' AND reversal_of IN (${placeholders})`).all(...ids) as Array<Record<string, unknown>>;
    for (const row of rows) reversedOriginal.add(Number(row.id));
  }

  const costAllowed = hasCapability(db, actor, 'inventory.cost.read', locationId);
  const lines: ReturnableSaleLine[] = movementRows.map((row) => {
    const id = Number(row.id);
    const reasons: string[] = [];
    let originalQtyScaled = 0n;
    let originalQtyText = '0.000000';
    try {
      originalQtyScaled = scaledUnitsFromDecimalText(decimalText(Math.abs(Number(row.qty))), QUANTITY_SCALE, 'original qty');
      originalQtyText = quantityText(originalQtyScaled);
    } catch { reasons.push('legacy_precision_unsupported'); }
    let unitPriceText = '0.00';
    try { unitPriceText = fixedDecimalString(scaledUnitsFromDecimalText(decimalText(row.unit_price), 2, 'unit price'), 2); } catch { reasons.push('legacy_precision_unsupported'); }
    let discountPercentText = '0.000000';
    try { discountPercentText = quantityText(scaledUnitsFromDecimalText(decimalText(row.discount_percent ?? 0), QUANTITY_SCALE, 'discount percent')); } catch { reasons.push('legacy_precision_unsupported'); }
    const unitCostText = row.unit_cost === null || row.unit_cost === undefined ? null : decimalText(row.unit_cost);
    if (unitCostText === null) reasons.push('missing_sellable_cost_evidence');
    if (reversedOriginal.has(id)) reasons.push('legacy_inventory_reversed_sale');
    const returnedQtyScaled = returned.get(id) ?? 0n;
    const remainingQtyScaled = originalQtyScaled - returnedQtyScaled;
    if (remainingQtyScaled <= 0n) reasons.push('return_qty_exhausted');
    return {
      originalMovementId: id, itemId: Number(row.item_id), originalQtyScaled, originalQtyText,
      unitPriceText, discountPercentText, unitCostText: costAllowed ? unitCostText : null,
      legacyRejectionReasons: reasons.filter((reason) => ['legacy_precision_unsupported','missing_sellable_cost_evidence','legacy_inventory_reversed_sale'].includes(reason)),
      returnedQtyScaled, returnedQty: quantityText(returnedQtyScaled), remainingQtyScaled, remainingQty: quantityText(remainingQtyScaled),
      eligibility: { status: reasons.length === 0 ? 'eligible' : 'ineligible', reasons },
    };
  });
  for (const line of lines) if (line.eligibility.status === 'ineligible') saleReasons.push(...line.eligibility.reasons.filter((reason) => reason !== 'return_qty_exhausted'));
  const uniqueSaleReasons = [...new Set(saleReasons)];
  return {
    sale: {
      refId: input.referenceSaleRef, locationId, createdAt: String(sale.created_at),
      totalMinor: legacyTotalMinor.toString(), totalPaidMinor: totalTenderedMinor.toString(), totalFinancedMinor: totalFinancedMinor.toString(), changeMinor: changeMinor.toString(),
      payments,
      eligibility: { status: uniqueSaleReasons.length === 0 ? 'eligible' : 'ineligible', reasons: uniqueSaleReasons },
    },
    lines,
  };
}
