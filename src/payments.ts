import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { consumeApproval, validateApprovalForConsumption } from './identity/approvals.ts';
import { writeAuditEvent } from './identity/audit.ts';
import { evaluateActionPolicy } from './identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from './identity/types.ts';
import { CANONICAL_PAYLOAD_MAX_BREADTH, canonicalPayloadHash } from './lib/canonical-json.ts';
import { addExactDecimal, multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits, subtractExactDecimal } from './lib/exact-number.ts';
import { formatMoneyMajorDecimalString, formatMoneyMinorString, formatPercentString, formatQuantityString, moneyMinorFromExactDecimal, parseMoneyMinorString, parsePercentString, parseQuantityString, percentFromExactDecimal, quantityFromExactDecimal } from './lib/exact-values.ts';
import { canonicalActorPayloadInput, classifyPostingRequest, executePosting, nextDocumentRef, postSale, PostingPermissionError, transacted, type Actor, type PostingAuditContext, type PostingPolicy, type PostingResult } from './posting.ts';
import { assertFullActorContext } from './accounting/inventory-posting.ts';
import { exactSaleTotals, exactSaleTotalsInput, postSaleAccountingJournal } from './accounting/sale-posting.ts';
import { evaluateCustomerCreditForPosting, resolveCustomerCreditDueDateForPosting } from './customer-credit/service.ts';
import { ensureCustomerCounterparty, openReceivablesForPolicy } from './receivables/exposure.ts';
import type { ExactSaleDocumentLineInput, ExactSaleDocumentPaymentInput, SaleCreditContractInput } from './receivables/sale-credit.ts';
import { captureSaleLineEvidence, captureSalePaymentEvidence, writeDrawerCloseAudit, writeSaleDocumentPostedAudit } from './fraud/evidence-writer.ts';
import { isExactMoneyAuthorityActive } from './db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from './db/exact-money-em10-retirement.ts';

export interface Bank { id: number; name: string; kind: 'bank' | 'e_money'; active: boolean }
export interface PaymentChannel { code: string; name: string; requiresBank: boolean; affectsCashDrawer: boolean; active: boolean; sortOrder: number }
export interface PaymentInput { channelCode: string; amount: number; bankId?: number }
export interface SaleDocumentLine { itemId: number; qty: number; unitPrice: number; discountPercent?: number }
export interface SaleApprovalInput { approvalId: string; code: string }

/**
 * A price override was attempted that the acting user may only perform through
 * a consumed approval exception: either they lack the boolean capability
 * entirely, or an active approval policy requires the exception above a
 * threshold. Carries the sale.price_override permission key so the HTTP
 * boundary can answer with the structured APPROVAL_REQUIRED denial and the
 * approvable request draft instead of a plain forbidden.
 */
export class SaleApprovalRequiredError extends PostingPermissionError {
  constructor() {
    super('sale.price_override');
    this.name = 'SaleApprovalRequiredError';
  }
}

/**
 * A hard deny policy rule forbids this price override regardless of capability
 * or approvals. This is deliberately not a PostingPermissionError: an approval
 * cannot substitute for a deny rule, so the HTTP boundary must not offer the
 * approval-request draft for it.
 */
export class SalePolicyDeniedError extends Error {
  constructor() {
    super('sale price override denied by policy');
    this.name = 'SalePolicyDeniedError';
  }
}
export interface SaleDocumentInput {
  locationId: number; cashSessionId: number; actor: Actor; deviceId: string; idempotencyKey: string;
  lines: SaleDocumentLine[]; payments: PaymentInput[]; refId?: string; note?: string;
  /** Exact financing contract required whenever a creates_receivable payment channel is present. */
  credit?: SaleCreditContractInput;
  /** Exact authoritative input evidence supplied by the exact-money service seam. */
  exactInput?: { lines: ExactSaleDocumentLineInput[]; payments: ExactSaleDocumentPaymentInput[] };
  /**
   * Optional one-time approval reference authorizing the exact price-override
   * payload of this sale. The reference is client input, never authority by
   * itself: it is validated and consumed atomically with the posting.
   */
  approval?: SaleApprovalInput;
  /**
   * Cashier-supplied reason for the price override. It is part of the exact
   * canonical approval payload, so a sale consuming an approval must carry the
   * same reason the approver saw at request time.
   */
  overrideReason?: string;
  /**
   * Server-derived authenticated context of the acting user. Required whenever
   * approval is present because consume validation revalidates the live
   * session/device/user state through the authorization service. When present
   * it also enables the action-policy overlay; direct domain callers without
   * it keep the capability-only trust split.
   */
  actorContext: ActorContext;
}
export interface SaleDocumentResult extends PostingResult {
  refId: string; total: number; totalPaid: number; change: number; paymentAllocationIds: number[];
  totalMinor: string; totalTenderedMinor: string; totalFinancedMinor: string; changeMinor: string; journalId: string;
  receivableDocumentId?: string; policySnapshotHash?: string; policyDecision?: string;
}

export class SaleCreditPolicyBlockedError extends Error {
  readonly blockingReasonCodes: readonly string[];

  constructor(blockingReasonCodes: readonly string[]) {
    super('customer credit policy blocked');
    this.name = 'SaleCreditPolicyBlockedError';
    this.blockingReasonCodes = Object.freeze([...blockingReasonCodes]);
  }
}

export class SaleCreditApprovalRequiredError extends PostingPermissionError {
  readonly blockingReasonCodes: readonly string[];
  readonly approvalPayload: Record<string, unknown>;

  constructor(input: { blockingReasonCodes: readonly string[]; approvalPayload: Record<string, unknown> }) {
    super('sale.credit_create');
    this.name = 'SaleCreditApprovalRequiredError';
    this.blockingReasonCodes = Object.freeze([...input.blockingReasonCodes]);
    this.approvalPayload = input.approvalPayload;
  }
}
export interface DrawerSession {
  sessionId: number; locationId: number; cashierId: string; openingFloat: number; openedAt: string;
  closedAt: string | null; expectedCash: number | null; countedCash: number | null; difference: number | null; deviceId: string; closedBy: string | null;
}
export interface OpenDrawerInput { locationId: number; cashierId: string; openingFloat: number; openingFloatMinor?: string; deviceId: string; idempotencyKey: string }
export interface CloseDrawerInput { sessionId: number; countedCash: number; countedCashMinor?: string; actor: Actor; deviceId: string; idempotencyKey: string; note?: string }
export interface CloseDrawerResult extends DrawerSession { expectedCash: number; countedCash: number; difference: number; closedAt: string }

function assertText(value: string, name: string): void {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${name} must be non-empty`);
}
function assertId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertMoney(value: number, name: string, positive = false): void {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite`);
  if (positive ? value <= 0 : value < 0) throw new Error(`${name} must be ${positive ? 'positive' : 'zero or positive'}`);
}
function bankFrom(row: Record<string, unknown>): Bank {
  return { id: Number(row.id), name: String(row.name), kind: row.kind === 'e_money' ? 'e_money' : 'bank', active: Boolean(row.active) };
}
function channelFrom(row: Record<string, unknown>): PaymentChannel {
  return { code: String(row.code), name: String(row.name), requiresBank: Boolean(row.requires_bank), affectsCashDrawer: Boolean(row.affects_cash_drawer), active: Boolean(row.active), sortOrder: Number(row.sort_order) };
}
function sessionMoney(row: Record<string, unknown>, exactKey: string, legacyKey: string, label: string): number | null {
  const exact = row[exactKey];
  if (exact !== undefined && exact !== null) return exactMinorToLegacyNumber(sqliteMinor(exact as number | bigint, label), label);
  const legacy = row[legacyKey];
  if (legacy === undefined) {
    if (exact === null) return null;
    throw new Error(`${label} exact evidence unavailable`);
  }
  return legacy === null ? null : Number(legacy);
}

function sessionFrom(row: Record<string, unknown>): DrawerSession {
  return {
    sessionId: Number(row.id), locationId: Number(row.location_id), cashierId: String(row.cashier_id),
    openingFloat: sessionMoney(row, 'opening_float_minor', 'opening_float', 'opening drawer float') as number,
    openedAt: String(row.opened_at), closedAt: row.closed_at === null ? null : String(row.closed_at),
    expectedCash: sessionMoney(row, 'expected_cash_minor', 'expected_cash', 'expected drawer cash'),
    countedCash: sessionMoney(row, 'counted_cash_minor', 'counted_cash', 'counted drawer cash'),
    difference: sessionMoney(row, 'difference_minor', 'difference', 'drawer cash difference'),
    deviceId: String(row.device_id), closedBy: row.closed_by === null ? null : String(row.closed_by),
  };
}

export function createBank(
  db: DatabaseSync,
  input: { name: string; kind?: 'bank' | 'e_money'; actor: Actor },
  auditContext: PostingAuditContext = {},
): Bank {
  assertText(input.name, 'bank name');
  assertText(input.actor.id, 'actor.id');
  if (!Array.isArray(input.actor.permissions)) throw new Error('actor.permissions invalid');
  if (!input.actor.permissions.includes('payment.bank.manage')) throw new PostingPermissionError('payment.bank.manage');
  const kind = input.kind ?? 'bank';
  if (kind !== 'bank' && kind !== 'e_money') throw new Error('bank kind invalid');
  return transacted(db, () => {
    if (db.prepare('SELECT id FROM banks WHERE name = ? COLLATE NOCASE').get(input.name.trim())) throw new Error('bank name already exists');
    const result = db.prepare('INSERT INTO banks(name, kind) VALUES (?, ?)').run(input.name.trim(), kind);
    const bank = { id: Number(result.lastInsertRowid), name: input.name.trim(), kind, active: true };
    writeAuditEvent(db, {
      actor: {
        userId: input.actor.id,
        sessionId: input.actor.sessionId,
        deviceId: input.actor.deviceId,
        locationId: auditContext.locationId ?? null,
        isRemote: auditContext.isRemote ?? null,
      },
      action: 'payment.bank.create',
      objectType: 'payment_bank',
      objectId: String(bank.id),
      outcome: 'success',
      after: { name: bank.name, kind: bank.kind, active: bank.active },
      networkContext: auditContext.networkContext,
    });
    return bank;
  });
}
export function listBanks(db: DatabaseSync): Bank[] {
  return (db.prepare('SELECT * FROM banks ORDER BY name').all() as Array<Record<string, unknown>>).map(bankFrom);
}
export function listPaymentChannels(db: DatabaseSync): PaymentChannel[] {
  return (db.prepare('SELECT * FROM payment_channels WHERE active = 1 AND creates_receivable = 0 ORDER BY sort_order, code').all() as Array<Record<string, unknown>>).map(channelFrom);
}
function activeBank(db: DatabaseSync, bankId: number): void {
  const row = db.prepare('SELECT id FROM banks WHERE id = ? AND active = 1').get(bankId);
  if (!row) throw new Error('settlement bank not found or inactive');
}
function openSession(db: DatabaseSync, sessionId: number): DrawerSession {
  const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ? AND closed_at IS NULL').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('open drawer session required');
  return sessionFrom(row);
}

export function openDrawerSession(db: DatabaseSync, input: OpenDrawerInput): DrawerSession {
  assertId(input.locationId, 'locationId'); assertText(input.cashierId, 'cashierId'); assertMoney(input.openingFloat, 'openingFloat');
  assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  return executePosting(db, input.idempotencyKey, { op: 'open-drawer', input }, () => {
    const existing = db.prepare('SELECT id FROM cash_sessions WHERE location_id = ? AND device_id = ? AND closed_at IS NULL').get(input.locationId, input.deviceId);
    if (existing) throw new Error('open drawer session already exists');
    const legacyOpeningMinor = minorUnitsOfLegacyMoney(input.openingFloat);
    const openingFloatMinor = input.openingFloatMinor === undefined ? legacyOpeningMinor : parseMoneyMinorString(input.openingFloatMinor).units;
    if (openingFloatMinor !== legacyOpeningMinor) throw new Error('legacy and exact drawer inputs conflict');
    const openingFloat = exactMinorToLegacyNumber(openingFloatMinor, 'opening drawer float');
    const result = isExactMoneyEm10RetirementComplete(db)
      ? db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float_minor, device_id, open_idempotency_key) VALUES (?, ?, ?, ?, ?)')
        .run(input.locationId, input.cashierId, openingFloatMinor, input.deviceId, input.idempotencyKey)
      : isExactMoneyAuthorityActive(db)
        ? db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key, opening_float_minor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(input.locationId, input.cashierId, openingFloat, input.deviceId, input.idempotencyKey, openingFloatMinor)
        : db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (?, ?, ?, ?, ?)')
          .run(input.locationId, input.cashierId, openingFloat, input.deviceId, input.idempotencyKey);
    const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(result.lastInsertRowid) as Record<string, unknown>;
    return sessionFrom(row);
  });
}
export function listOpenDrawerSessions(db: DatabaseSync, deviceId: string, locationIds: readonly number[]): DrawerSession[] {
  if (locationIds.length === 0) return [];
  for (const locationId of locationIds) assertId(locationId, 'locationId');
  const placeholders = locationIds.map(() => '?').join(', ');
  return (db.prepare(`SELECT * FROM cash_sessions WHERE device_id = ? AND closed_at IS NULL AND location_id IN (${placeholders}) ORDER BY location_id, id`)
    .all(deviceId, ...locationIds) as Array<Record<string, unknown>>).map(sessionFrom);
}

function itemListPrice(db: DatabaseSync, itemId: number): number {
  if (isExactMoneyEm10RetirementComplete(db)) {
    const row = db.prepare('SELECT price_minor AS priceMinor FROM items WHERE id = ?').get(itemId) as { priceMinor: bigint | number | null } | undefined;
    if (!row || row.priceMinor === null) throw new Error('item not found');
    return exactMinorToLegacyNumber(sqliteMinor(row.priceMinor, 'item list price'), 'item list price');
  }
  if (isExactMoneyAuthorityActive(db)) {
    const row = db.prepare('SELECT price, price_minor AS priceMinor FROM items WHERE id = ?').get(itemId) as { price: number; priceMinor: bigint | number | null } | undefined;
    if (!row) throw new Error('item not found');
    if (row.priceMinor === null) throw new Error('item exact price evidence unavailable');
    return exactMinorToLegacyNumber(sqliteMinor(row.priceMinor, 'item list price'), 'item list price');
  }
  const row = db.prepare('SELECT price FROM items WHERE id = ?').get(itemId) as { price: number } | undefined;
  if (!row) throw new Error('item not found');
  return Number(row.price);
}

function decimalText(value: number): string {
  if (!Number.isFinite(value)) throw new Error('decimal value must be finite');
  return JSON.stringify(value) as string;
}

export interface SalePriceOverridePayloadFields {
  locationId: number;
  cashSessionId: number;
  lines: SaleDocumentLine[];
  payments: PaymentInput[];
  reason: string;
  exactLines?: readonly ExactSaleDocumentLineInput[];
  exactPayments?: readonly ExactSaleDocumentPaymentInput[];
}

/**
 * Exact canonical business payload for `sale.price_override` approvals. Money
 * and quantity are deterministic decimal text rather than raw floats, key sets
 * are fully normalized (discountPercent and bankId always present), and
 * listPrices is server-computed from current item master data at construction
 * time. The same construction runs at approval request time and at consume
 * time inside the sale posting path, so any drift in cart, payment split,
 * session, location, reason, or item list price changes the payload hash and
 * invalidates the approval exactly.
 */
export function salePriceOverridePayload(db: DatabaseSync, fields: SalePriceOverridePayloadFields): Record<string, unknown> {
  const itemIds: number[] = [];
  const lines = fields.lines.map((line, index) => {
    if (!itemIds.includes(line.itemId)) itemIds.push(line.itemId);
    const exact = fields.exactLines?.[index];
    return {
      itemId: line.itemId,
      qty: exact === undefined ? decimalText(line.qty) : formatQuantityString(parseQuantityString(exact.qty)),
      unitPrice: exact === undefined ? decimalText(line.unitPrice) : formatMoneyMajorDecimalString(parseMoneyMinorString(exact.unitPriceMinor)),
      discountPercent: exact === undefined ? decimalText(line.discountPercent ?? 0) : formatPercentString(parsePercentString(exact.discountPercent ?? '0')),
    };
  });
  const payments = fields.payments.map((payment, index) => {
    const exact = fields.exactPayments?.[index];
    return {
      channelCode: payment.channelCode,
      bankId: payment.bankId ?? null,
      amount: exact === undefined ? decimalText(payment.amount) : formatMoneyMajorDecimalString(parseMoneyMinorString(exact.amountMinor)),
    };
  });
  const listPrices = itemIds.map((itemId) => ({ itemId, unitPrice: decimalText(itemListPrice(db, itemId)) }));
  return {
    actionType: 'sale.price_override',
    locationId: fields.locationId,
    cashSessionId: fields.cashSessionId,
    lines,
    payments,
    listPrices,
    reason: fields.reason,
  };
}

function isOverrideLine(db: DatabaseSync, line: SaleDocumentLine): boolean {
  return line.unitPrice !== itemListPrice(db, line.itemId) || (line.discountPercent ?? 0) !== 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertNoUnknownKeys(value: Record<string, unknown>, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(`${label} contains unknown field ${key}`);
  }
}

const APPROVAL_PAYLOAD_KEYS = ['locationId', 'cashSessionId', 'lines', 'payments'] as const;
const APPROVAL_LINE_KEYS = ['itemId', 'qty', 'qtyExact', 'unitPrice', 'unitPriceMinor', 'discountPercent', 'discountPercentExact'] as const;
const APPROVAL_PAYMENT_KEYS = ['channelCode', 'amount', 'amountMinor', 'bankId'] as const;

export interface SalePriceOverrideApprovalInput {
  /** Canonical exact payload to store/bind through `requestApproval`. */
  payload: Record<string, unknown>;
  /** Server-derived human decision context; never requester-computed. */
  summary: Record<string, unknown>;
}

/**
 * Validates and canonicalizes the requester-supplied business payload of a
 * `sale.price_override` approval request. This is the per-action-type request
 * validator the approval endpoint registry uses instead of accepting arbitrary
 * JSON: unknown fields are rejected rather than silently dropped, numeric
 * shapes are the exact sale input contract, and at least one line must be a
 * genuine override against current list price — an approval that gates no
 * exception is meaningless. The canonical payload is constructed through the
 * same `salePriceOverridePayload` the consume path uses, so the hash binding
 * is byte-identical end to end, and the approver summary is computed here from
 * current item master data rather than trusted from the requester.
 */
function exactTextLegacyNumber(text: string, label: string): number {
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || !sameExactDecimalText(text, numeric)) throw new TypeError(`${label} cannot be represented exactly in the legacy numeric boundary`);
  return numeric;
}

function assertExactLegacyAgreement(exactText: string, legacy: unknown, label: string): void {
  if (legacy === undefined) return;
  if (typeof legacy !== 'number' || !Number.isFinite(legacy) || !sameExactDecimalText(exactText, legacy)) throw new Error('legacy and exact approval inputs conflict');
}

export function buildSalePriceOverrideApprovalInput(db: DatabaseSync, rawPayload: unknown, reason: string): SalePriceOverrideApprovalInput {
  if (!isPlainObject(rawPayload)) throw new TypeError('approval payload must be an object');
  assertNoUnknownKeys(rawPayload, APPROVAL_PAYLOAD_KEYS, 'approval payload');
  const locationId = rawPayload.locationId;
  const cashSessionId = rawPayload.cashSessionId;
  const rawLines = rawPayload.lines;
  const rawPayments = rawPayload.payments;
  assertId(locationId as number, 'payload locationId');
  assertId(cashSessionId as number, 'payload cashSessionId');
  if (!Array.isArray(rawLines) || rawLines.length === 0) throw new TypeError('approval payload lines must be a non-empty array');
  if (!Array.isArray(rawPayments) || rawPayments.length === 0) throw new TypeError('approval payload payments must be a non-empty array');
  if (rawLines.length > CANONICAL_PAYLOAD_MAX_BREADTH) throw new TypeError(`approval payload lines breadth exceeds maximum breadth ${CANONICAL_PAYLOAD_MAX_BREADTH}`);
  if (rawPayments.length > CANONICAL_PAYLOAD_MAX_BREADTH) throw new TypeError(`approval payload payments breadth exceeds maximum breadth ${CANONICAL_PAYLOAD_MAX_BREADTH}`);
  const usesExactInput = rawLines.some((line) => isPlainObject(line) && (line.qtyExact !== undefined || line.unitPriceMinor !== undefined || line.discountPercentExact !== undefined))
    || rawPayments.some((payment) => isPlainObject(payment) && payment.amountMinor !== undefined);
  const exactLines: ExactSaleDocumentLineInput[] = [];
  const lines = rawLines.map((line, index): SaleDocumentLine => {
    if (!isPlainObject(line)) throw new TypeError('approval payload line must be an object');
    assertNoUnknownKeys(line, APPROVAL_LINE_KEYS, 'approval payload line');
    const label = `approval payload lines[${index}]`;
    let qtyText: string | undefined;
    if (line.qtyExact !== undefined) qtyText = formatQuantityString(parseQuantityString(line.qtyExact));
    let unitPriceText: string | undefined;
    let unitPriceMinorText: string | undefined;
    if (line.unitPriceMinor !== undefined) {
      const unitPriceMinor = parseMoneyMinorString(line.unitPriceMinor);
      unitPriceMinorText = formatMoneyMinorString(unitPriceMinor);
      unitPriceText = formatMoneyMajorDecimalString(unitPriceMinor);
    }
    let discountText: string | undefined;
    if (line.discountPercentExact !== undefined) discountText = formatPercentString(parsePercentString(line.discountPercentExact));
    if (qtyText !== undefined) assertExactLegacyAgreement(qtyText, line.qty, `${label}.qtyExact`);
    if (unitPriceText !== undefined) assertExactLegacyAgreement(unitPriceText, line.unitPrice, `${label}.unitPriceMinor`);
    if (discountText !== undefined) assertExactLegacyAgreement(discountText, line.discountPercent, `${label}.discountPercentExact`);
    const normalized: SaleDocumentLine = {
      itemId: line.itemId as number,
      qty: qtyText === undefined ? line.qty as number : exactTextLegacyNumber(qtyText, `${label}.qtyExact`),
      unitPrice: unitPriceText === undefined ? line.unitPrice as number : exactTextLegacyNumber(unitPriceText, `${label}.unitPriceMinor`),
    };
    if (line.discountPercent !== undefined || discountText !== undefined) {
      normalized.discountPercent = discountText === undefined ? line.discountPercent as number : exactTextLegacyNumber(discountText, `${label}.discountPercentExact`);
    }
    if (usesExactInput) exactLines.push({
      itemId: normalized.itemId,
      qty: qtyText ?? formatQuantityString(quantityFromExactDecimal(parseExactDecimal(normalized.qty))),
      unitPriceMinor: unitPriceMinorText ?? formatMoneyMinorString(moneyMinorFromExactDecimal(parseExactDecimal(normalized.unitPrice))),
      ...(normalized.discountPercent === undefined ? {} : { discountPercent: discountText ?? formatPercentString(percentFromExactDecimal(parseExactDecimal(normalized.discountPercent))) }),
    });
    return normalized;
  });
  const exactPayments: ExactSaleDocumentPaymentInput[] = [];
  const payments = rawPayments.map((payment, index): PaymentInput => {
    if (!isPlainObject(payment)) throw new TypeError('approval payload payment must be an object');
    assertNoUnknownKeys(payment, APPROVAL_PAYMENT_KEYS, 'approval payload payment');
    const label = `approval payload payments[${index}]`;
    let amountText: string | undefined;
    let amountMinorText: string | undefined;
    if (payment.amountMinor !== undefined) {
      const amountMinor = parseMoneyMinorString(payment.amountMinor);
      amountMinorText = formatMoneyMinorString(amountMinor);
      amountText = formatMoneyMajorDecimalString(amountMinor);
    }
    if (amountText !== undefined) assertExactLegacyAgreement(amountText, payment.amount, `${label}.amountMinor`);
    const normalized: PaymentInput = {
      channelCode: payment.channelCode as string,
      amount: amountText === undefined ? payment.amount as number : exactTextLegacyNumber(amountText, `${label}.amountMinor`),
    };
    if (payment.bankId !== undefined) normalized.bankId = payment.bankId as number;
    if (usesExactInput) exactPayments.push({
      channelCode: normalized.channelCode,
      amountMinor: amountMinorText ?? formatMoneyMinorString(moneyMinorFromExactDecimal(parseExactDecimal(normalized.amount))),
      ...(normalized.bankId === undefined ? {} : { bankId: normalized.bankId }),
    });
    return normalized;
  });
  assertSaleLineShape(lines);
  assertSalePaymentShape(payments);
  if (!lines.some((line) => isOverrideLine(db, line))) throw new Error('approval requires a price override line');

  const payload = salePriceOverridePayload(db, { locationId: locationId as number, cashSessionId: cashSessionId as number, lines, payments, reason, ...(usesExactInput ? { exactLines, exactPayments } : {}) });
  const summaryLines = lines.map((line) => {
    const listUnitPrice = itemListPrice(db, line.itemId);
    const discountPercent = line.discountPercent ?? 0;
    return {
      itemId: line.itemId,
      qty: line.qty,
      requestedUnitPrice: line.unitPrice,
      listUnitPrice,
      discountPercent,
      discountMinor: exactLegacyScale0SummaryUnits(concededAmountExact(db, line)),
    };
  });
  const totalDiscountMinor = summaryLines.reduce((sum, line) => sum + line.discountMinor, 0);
  return {
    payload,
    summary: {
      lines: summaryLines,
      totalDiscountMinor,
      currency: 'IDR',
    },
  };
}

function assertSaleLineShape(lines: readonly SaleDocumentLine[]): void {
  for (const line of lines) {
    assertId(line.itemId, 'line itemId');
    assertMoney(line.qty, 'line qty', true);
    assertMoney(line.unitPrice, 'line unitPrice');
    assertMoney(line.discountPercent ?? 0, 'line discountPercent');
  }
}

function assertSalePaymentShape(payments: readonly PaymentInput[]): void {
  for (const payment of payments) {
    assertText(payment.channelCode, 'payment channelCode');
    assertMoney(payment.amount, 'payment amount', true);
    if (payment.bankId !== undefined) assertId(payment.bankId, 'payment bankId');
  }
}

// ---------------------------------------------------------------------------
// Exact decimal arithmetic for policy threshold evaluation
// ---------------------------------------------------------------------------

/**
 * Total discount conceded versus list price across the cart as an exact
 * integer rupiah minor-unit value for `amount_minor` policy evaluation.
 * Semantics are true per-line discount magnitude rather than a netted total:
 *
 * - each line contributes `max(0, listUnitPrice - effectiveUnitPrice) x qty`,
 *   so a price increase on one line is never a concession and can never mask
 *   (offset) a genuine discount on another line;
 * - `effectiveUnitPrice = unitPrice x (100 - discountPercent) / 100` is
 *   computed in exact decimal arithmetic over the shortest round-trip decimal
 *   representations — division by 100 is an exact decimal exponent shift, so
 *   no binary floating point noise can move a boundary value across the
 *   rounding point (e.g. an exact 4999.5 rounds half-up to 5000 even though
 *   doubles compute 4999.499999999998);
 * - per-line magnitudes are summed exactly and rounded half-up once to
 *   integer minor units, saturating at MAX_SAFE_INTEGER — any value that
 *   large exceeds every representable business threshold anyway.
 */
function effectiveUnitPriceExact(unitPrice: number, discountPercent: number): ReturnType<typeof parseExactDecimal> {
  const hundred = parseExactDecimal(100);
  const cent = parseExactDecimal('0.01');
  const effective = multiplyExactDecimal(parseExactDecimal(unitPrice), subtractExactDecimal(hundred, parseExactDecimal(discountPercent)));
  return multiplyExactDecimal(effective, cent);
}

function concededAmountExact(db: DatabaseSync, line: SaleDocumentLine): ReturnType<typeof parseExactDecimal> {
  const effectiveUnitPrice = effectiveUnitPriceExact(line.unitPrice, line.discountPercent ?? 0);
  const concededPerUnit = subtractExactDecimal(parseExactDecimal(itemListPrice(db, line.itemId)), effectiveUnitPrice);
  return multiplyExactDecimal(concededPerUnit, parseExactDecimal(line.qty));
}

function floorDivExact(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  return numerator % denominator !== 0n && numerator < 0n ? quotient - 1n : quotient;
}

/**
 * Approval summary concession remains a legacy scale-0 integer because the
 * artifact predates exact money. Percent division is an exact decimal exponent
 * shift through `0.01`; rounding deliberately matches the historical
 * Math.round contract (`floor(x + 0.5)`) without binary floating-point error.
 */
function exactLegacyScale0SummaryUnits(value: ReturnType<typeof parseExactDecimal>): number {
  const denominator = 10n ** BigInt(value.scale);
  const rounded = floorDivExact(value.coefficient * 2n + denominator, denominator * 2n);
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER) || rounded < BigInt(-Number.MAX_SAFE_INTEGER)) throw new Error('approval summary discount exceeds safe numeric boundary');
  return Number(rounded);
}

function exactPolicyThresholdStoragePresent(db: DatabaseSync): boolean {
  return db.prepare("SELECT 1 FROM pragma_table_info('auth_policy_rules') WHERE name='limit_value_minor'").get() !== undefined;
}

function overrideDiscountAmountMinor(db: DatabaseSync, lines: readonly SaleDocumentLine[]): bigint {
  let total = parseExactDecimal(0);
  for (const line of lines) {
    const effectiveUnitPrice = effectiveUnitPriceExact(line.unitPrice, line.discountPercent ?? 0);
    const listPrice = parseExactDecimal(itemListPrice(db, line.itemId));
    const concededPerUnit = subtractExactDecimal(listPrice, effectiveUnitPrice);
    // Per-line clamp: negative concession (a price increase) never offsets
    // discounts on other lines.
    if (concededPerUnit.coefficient <= 0n) continue;
    total = addExactDecimal(total, multiplyExactDecimal(concededPerUnit, parseExactDecimal(line.qty)));
  }
  return roundHalfUpToMinorUnits(total, exactPolicyThresholdStoragePresent(db) ? 2 : 0);
}

const CONSUME_KEY_MAX_LENGTH = 128;

function consumeIdempotencyKey(saleIdempotencyKey: string, approvalKind = 'approval'): string {
  // The consume key must stay within the approval identifier cap while binding
  // exactly one sale posting operation. Long sale keys fall back to a keyed
  // digest form rather than truncation, which could collide distinct sales.
  const scopedKey = approvalKind === 'approval' ? saleIdempotencyKey : `${saleIdempotencyKey}:${approvalKind}`;
  const direct = `${scopedKey}:approval-consume`;
  if (direct.length <= CONSUME_KEY_MAX_LENGTH) return direct;
  return `approval-consume:${createHash('sha256').update(saleIdempotencyKey, 'utf8').digest('hex')}`;
}

function canonicalSaleIdempotencyInput(input: SaleDocumentInput): Record<string, unknown> {
  const canonical = canonicalActorPayloadInput(input) as unknown as Record<string, unknown>;
  // Server-derived actor context is re-evaluated on every invocation and never
  // belongs to the idempotency business payload, exactly like the actor
  // session/capability snapshots canonicalActorPayloadInput already strips.
  delete canonical.actorContext;
  // The one-time code is transport secret material, not business payload. The
  // approval identity is material: the same cart posted under a different or
  // no approval is a different operation and must conflict on key reuse.
  if (input.approval !== undefined) canonical.approval = { approvalId: input.approval.approvalId };
  if (input.credit !== undefined) {
    canonical.credit = { ...input.credit };
    delete (canonical.credit as Record<string, unknown>).approvalCode;
  }
  return canonical;
}

/**
 * Approval policy overlay for price overrides, evaluated against the CURRENT
 * database state of whoever calls it. The evaluateActionPolicy contract
 * requires a validated server-side actor context, so direct domain callers
 * without one keep the capability-only trust split; the HTTP integration
 * always passes the authenticated context. Runs twice per non-replay posting:
 * once before the approval preflight (so policy denials never consume
 * validation artifacts) and once inside the posting transaction as the
 * authoritative consume-time evaluation, because policy and item prices may
 * drift between the two.
 */
function assertSalePriceOverridePolicy(db: DatabaseSync, input: SaleDocumentInput, approvalBacked: boolean): void {
  const anyOverride = input.lines.some((line) => isOverrideLine(db, line));
  if (!anyOverride || input.actorContext === undefined) return;
  const decision = evaluateActionPolicy(db, input.actorContext, 'sale.price_override', {
    locationId: input.locationId,
    amountMinor: overrideDiscountAmountMinor(db, input.lines),
  });
  // A hard deny rule binds everyone: approvals may only authorize
  // exceptions, never force a posting current policy forbids outright.
  if (decision.decision === 'deny') throw new SalePolicyDeniedError();
  // A require-approval policy is satisfied only by consuming an approval;
  // boolean capability alone is insufficient, so the override surfaces the
  // same approval-required denial the HTTP boundary turns into a draft.
  if (decision.decision === 'require-approval' && !approvalBacked) throw new SaleApprovalRequiredError();
}

function sameExactDecimalText(leftText: string, right: number): boolean {
  const left = parseExactDecimal(leftText);
  const legacy = parseExactDecimal(right);
  return left.coefficient === legacy.coefficient && left.scale === legacy.scale;
}

function minorTextToMajorText(value: string): string {
  const minor = parseMoneyMinorString(value).units;
  const sign = minor < 0n ? '-' : '';
  const absolute = minor < 0n ? -minor : minor;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString(10).padStart(2, '0').replace(/0+$/, '');
  return `${sign}${whole.toString(10)}.${fraction === '' ? '0' : fraction}`;
}

function exactMinorToLegacyNumber(value: bigint, label: string): number {
  const text = minorTextToMajorText(value.toString(10));
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || !sameExactDecimalText(text, numeric)) throw new TypeError(`${label} cannot be represented exactly in the legacy numeric boundary`);
  return numeric;
}

function minorUnitsOfLegacyMoney(value: number): bigint {
  const decimal = parseExactDecimal(value);
  if (decimal.scale > 2) {
    const divisor = 10n ** BigInt(decimal.scale - 2);
    if (decimal.coefficient % divisor !== 0n) throw new Error('legacy drawer money precision unsupported');
    return decimal.coefficient / divisor;
  }
  return decimal.coefficient * (10n ** BigInt(2 - decimal.scale));
}

function exactOrLegacyMinor(value: number, exactMinor: bigint | null, label: string): bigint {
  if (exactMinor === null) return minorUnitsOfLegacyMoney(value);
  const legacyMinor = minorUnitsOfLegacyMoney(value);
  if (legacyMinor !== exactMinor) throw new Error(`${label} legacy money conflicts with exact evidence`);
  return exactMinor;
}

function assertExactSaleInputMatchesLegacy(input: SaleDocumentInput): void {
  const exact = input.exactInput;
  if (exact === undefined) return;
  if (!Array.isArray(exact.lines) || !Array.isArray(exact.payments)) throw new TypeError('exact sale input must contain line and payment arrays');
  if (exact.lines.length !== input.lines.length || exact.payments.length !== input.payments.length) throw new Error('legacy and exact sale inputs conflict');
  exact.lines.forEach((line, index) => {
    const legacy = input.lines[index];
    if (typeof line !== 'object' || line === null) throw new TypeError('exact sale line must be an object');
    assertNoUnknownKeys(line as unknown as Record<string, unknown>, ['itemId', 'qty', 'unitPriceMinor', 'discountPercent'], 'exact sale line');
    parseQuantityString(line.qty);
    parseMoneyMinorString(line.unitPriceMinor);
    if (line.discountPercent !== undefined) parsePercentString(line.discountPercent);
    if (line.itemId !== legacy.itemId || !sameExactDecimalText(line.qty, legacy.qty) || !sameExactDecimalText(minorTextToMajorText(line.unitPriceMinor), legacy.unitPrice)) throw new Error('legacy and exact sale inputs conflict');
    if (!sameExactDecimalText(line.discountPercent ?? '0', legacy.discountPercent ?? 0)) throw new Error('legacy and exact sale inputs conflict');
  });
  exact.payments.forEach((payment, index) => {
    const legacy = input.payments[index];
    if (typeof payment !== 'object' || payment === null) throw new TypeError('exact sale payment must be an object');
    assertNoUnknownKeys(payment as unknown as Record<string, unknown>, ['channelCode', 'amountMinor', 'bankId'], 'exact sale payment');
    parseMoneyMinorString(payment.amountMinor);
    if (payment.channelCode !== legacy.channelCode || payment.bankId !== legacy.bankId || !sameExactDecimalText(minorTextToMajorText(payment.amountMinor), legacy.amount)) throw new Error('legacy and exact sale inputs conflict');
  });
}

interface PreparedSaleCredit {
  monetaryPayments: PaymentInput[];
  monetaryExactPayments: ExactSaleDocumentPaymentInput[];
  financingPayments: PaymentInput[];
  totalFinanced: number;
  totalFinancedMinor: bigint;
  credit?: SaleCreditContractInput;
  transactionDate?: string;
  dueDate?: string;
  dueDateSource?: 'transaction_override' | 'customer' | 'tier' | 'global';
  cartHash?: string;
  sourceDocumentHash?: string;
  approvalPayload?: Record<string, unknown>;
  consumeInput?: ApprovalConsumeInput;
}

function prepareSaleCredit(db: DatabaseSync, input: SaleDocumentInput): PreparedSaleCredit {
  assertExactSaleInputMatchesLegacy(input);
  const monetaryPayments: PaymentInput[] = [];
  const monetaryExactPayments: ExactSaleDocumentPaymentInput[] = [];
  const financingPayments: PaymentInput[] = [];
  let totalFinanced = 0;
  let totalFinancedMinor = 0n;
  for (const [paymentIndex, payment] of input.payments.entries()) {
    const channel = db.prepare('SELECT * FROM payment_channels WHERE code = ? AND active = 1').get(payment.channelCode) as Record<string, unknown> | undefined;
    if (!channel) throw new Error('payment channel not found or inactive');
    if (channel.requires_bank) {
      if (payment.bankId === undefined) throw new Error('settlement bank required');
      activeBank(db, payment.bankId);
    } else if (payment.bankId !== undefined) throw new Error('settlement bank not allowed for this channel');
    const amountMinor = roundHalfUpToMinorUnits(parseExactDecimal(payment.amount), 2);
    if ((payment as unknown as Record<string, unknown>).customerId !== undefined && (payment as unknown as Record<string, unknown>).customerId !== input.credit?.customerId) throw new Error('cross-customer financing is not allowed');
    if (Number(channel.creates_receivable) === 1) {
      if (input.exactInput === undefined) throw new Error('credit financing channel cannot be used as a monetary sale tender');
      if (payment.channelCode !== 'customer_credit' || Number(channel.usable_for_credit_sale) !== 1) throw new Error('unsupported credit financing channel');
      financingPayments.push(payment);
      totalFinanced += payment.amount;
      totalFinancedMinor += amountMinor;
    } else {
      monetaryPayments.push(payment);
      const exactPayment = input.exactInput?.payments[paymentIndex];
      if (exactPayment !== undefined) monetaryExactPayments.push(exactPayment);
    }
  }
  if (financingPayments.length === 0) {
    if (input.credit !== undefined) throw new Error('credit contract requires financing payment');
    return { monetaryPayments, monetaryExactPayments, financingPayments, totalFinanced, totalFinancedMinor };
  }
  if (input.credit === undefined) throw new Error('credit contract required for financing payment');
  if (input.exactInput === undefined) throw new Error('credit sale requires exact minor input');
  if (!input.actor.permissions.includes('sale.credit_create')) throw new PostingPermissionError('sale.credit_create');
  const credit = input.credit;
  assertNoUnknownKeys(credit as unknown as Record<string, unknown>, ['customerId', 'dueDate', 'dueDateOverrideReason', 'approvalId', 'approvalCode'], 'credit contract');
  if (typeof credit.customerId !== 'string' || credit.customerId.trim() === '') throw new TypeError('credit customerId must be non-empty string');
  if (totalFinancedMinor <= 0n) throw new Error('financed amount must be positive');
  const creditTotalsInput = exactSaleTotalsInput(input.lines, monetaryPayments, { lines: input.exactInput.lines, payments: monetaryExactPayments });
  const totals = exactSaleTotals(creditTotalsInput.lines, creditTotalsInput.payments, totalFinancedMinor);
  const transactionDate = new Date().toISOString().slice(0, 10);
  const requestedDueDate = credit.dueDate ?? undefined;
  const dueResolution = resolveCustomerCreditDueDateForPosting(db, credit.customerId, transactionDate, requestedDueDate);
  if (dueResolution.dueDateSource === 'transaction_override') {
    if (!input.actor.permissions.includes('sale.credit_due_date.override')) throw new PostingPermissionError('sale.credit_due_date.override');
    if (typeof credit.dueDateOverrideReason !== 'string' || credit.dueDateOverrideReason.trim() === '') throw new Error('credit due date override reason required');
  } else if (credit.dueDateOverrideReason != null) throw new Error('credit due date override reason requires an actual due date override');
  const cartHash = canonicalPayloadHash({ locationId: input.locationId, cashSessionId: input.cashSessionId, lines: input.exactInput.lines, payments: input.exactInput.payments });
  const sourceDocumentHash = canonicalPayloadHash({ cartHash, customerId: credit.customerId, financedAmountMinor: totalFinancedMinor.toString(10), locationId: input.locationId, cashSessionId: input.cashSessionId });
  const approvalPayload: Record<string, unknown> = {
    actionType: 'sale.credit_create', version: 'sale-credit-v1', customerId: credit.customerId, transactionDate, dueDate: dueResolution.dueDate,
    dueDateSource: dueResolution.dueDateSource, saleDueMinor: totals.collectibleMinor.toString(10),
    totalTenderedMinor: totals.totalPaidMinor.toString(10), financedAmountMinor: totalFinancedMinor.toString(10),
    changeMinor: totals.changeMinor.toString(10), sourceDocumentHash,
    locationId: input.locationId, deviceId: input.deviceId, cashierUserId: input.actorContext.userId,
  };
  let consumeInput: ApprovalConsumeInput | undefined;
  const approvalId = credit.approvalId ?? undefined;
  const approvalCode = credit.approvalCode ?? undefined;
  if (approvalId !== undefined || approvalCode !== undefined) {
    if (typeof approvalId !== 'string' || approvalId.trim() === '' || typeof approvalCode !== 'string') throw new TypeError('credit approvalId and approvalCode must both be supplied');
    consumeInput = { approvalId, code: approvalCode, actionType: 'sale.credit_create', payload: approvalPayload, actor: input.actorContext, idempotencyKey: consumeIdempotencyKey(input.idempotencyKey, 'credit') };
  }
  return {
    monetaryPayments, monetaryExactPayments, financingPayments, totalFinanced, totalFinancedMinor, credit, transactionDate,
    dueDate: dueResolution.dueDate, dueDateSource: dueResolution.dueDateSource, cartHash, sourceDocumentHash,
    approvalPayload, ...(consumeInput === undefined ? {} : { consumeInput }),
  };
}

export function postSaleDocument(db: DatabaseSync, input: SaleDocumentInput, policy: PostingPolicy, auditContext: PostingAuditContext = {}): SaleDocumentResult {
  assertId(input.locationId, 'locationId'); assertId(input.cashSessionId, 'cashSessionId'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('sale lines required');
  if (!Array.isArray(input.payments) || input.payments.length === 0) throw new Error('payments required');
  assertSaleLineShape(input.lines);
  assertSalePaymentShape(input.payments);
  assertFullActorContext(input.actorContext);
  const preflightCreditPlan = prepareSaleCredit(db, input);

  let consumeInput: ApprovalConsumeInput | null = null;
  if (input.approval !== undefined) {
    const approval = input.approval;
    if (typeof approval !== 'object' || approval === null) throw new TypeError('sale approval must be an object');
    if (typeof approval.approvalId !== 'string' || approval.approvalId.trim().length === 0) throw new TypeError('approvalId must be non-empty string');
    if (typeof approval.code !== 'string') throw new TypeError('approval code must be string');
    if (input.actorContext === undefined) throw new TypeError('sale approval requires actor context');
    if (typeof input.overrideReason !== 'string' || input.overrideReason.trim().length === 0) {
      throw new Error('overrideReason must be non-empty string');
    }
    if (!input.lines.some((line) => isOverrideLine(db, line))) throw new Error('approval requires a price override line');
    const payload = salePriceOverridePayload(db, {
      locationId: input.locationId,
      cashSessionId: input.cashSessionId,
      lines: input.lines,
      payments: input.payments,
      reason: input.overrideReason,
      ...(input.exactInput === undefined ? {} : { exactLines: input.exactInput.lines, exactPayments: input.exactInput.payments }),
    });
    consumeInput = {
      approvalId: approval.approvalId,
      code: approval.code,
      actionType: 'sale.price_override',
      payload,
      actor: input.actorContext,
      idempotencyKey: consumeIdempotencyKey(input.idempotencyKey),
    };
  }

  // Classify the idempotent operation before touching one-time resources. A
  // key spent on a different payload is a conflict and must surface before any
  // approval preflight burns wrong-attempt budget or validation artifacts. An
  // exact replay re-reads a committed outcome with no new business effect, so
  // it skips both the policy overlay and the approval preflight: the consume
  // already committed with the original sale and can never validate again,
  // and a policy tightened since the commit must not convert the idempotent
  // retry into a failure the client would read as license to sell twice.
  const idempotencyPayload = { op: 'sale-document', input: canonicalSaleIdempotencyInput(input), policy };
  const requestState = classifyPostingRequest(db, input.idempotencyKey, idempotencyPayload);
  if (requestState === 'conflict') throw new Error('idempotency key conflict');
  const isReplay = requestState === 'replay';

  if (!isReplay) {
    // The overlay runs before the preflight so policy denials never consume
    // validation artifacts. It is not the authoritative evaluation: the same
    // overlay runs again inside the posting transaction against current
    // prices and policy, because state may drift between this preflight and
    // the transaction body.
    assertSalePriceOverridePolicy(db, input, consumeInput !== null);

    // Preflight runs before the business transaction so wrong-attempt counting
    // and denial audits commit independently even when the posting never runs
    // or rolls back later.
    if (consumeInput !== null) validateApprovalForConsumption(db, consumeInput);
    if (preflightCreditPlan.consumeInput !== undefined) validateApprovalForConsumption(db, preflightCreditPlan.consumeInput);
  }

  const approvalBacked = consumeInput !== null;
  const postingActor: Actor = approvalBacked && !input.actor.permissions.includes('sale.price_override')
    ? { ...input.actor, permissions: [...input.actor.permissions, 'sale.price_override'] }
    : input.actor;

  return executePosting(db, input.idempotencyKey, idempotencyPayload, () => transacted(db, () => {
    const creditPlan = prepareSaleCredit(db, input);
    if (preflightCreditPlan.approvalPayload !== undefined && canonicalPayloadHash(creditPlan.approvalPayload) !== canonicalPayloadHash(preflightCreditPlan.approvalPayload)) throw new Error('approval payload mismatch');
    const session = openSession(db, input.cashSessionId);
    if (session.locationId !== input.locationId) throw new Error('drawer session location mismatch');
    if (session.deviceId !== input.deviceId) throw new Error('drawer session device mismatch');
    // Consume-time revalidation inside the posting transaction, per the plan's
    // consume contract ("consume revalidasi payload hash exact, item price
    // current, stock/policy current"). The policy overlay is re-evaluated here
    // against current rules and current item prices because both may have
    // drifted since the pre-transaction evaluation; a hardened policy binds
    // even behind a valid approval.
    assertSalePriceOverridePolicy(db, input, consumeInput !== null);
    if (consumeInput !== null && input.overrideReason !== undefined) {
      // The canonical payload embeds server-computed listPrices. Reconstruct
      // it against item prices read inside this transaction and require the
      // exact hash the preflight validated: any price drift between preflight
      // and posting invalidates the consume instead of posting against prices
      // the approver never saw.
      const currentPayload = salePriceOverridePayload(db, {
        locationId: input.locationId,
        cashSessionId: input.cashSessionId,
        lines: input.lines,
        payments: input.payments,
        reason: input.overrideReason,
        ...(input.exactInput === undefined ? {} : { exactLines: input.exactInput.lines, exactPayments: input.exactInput.payments }),
      });
      if (canonicalPayloadHash(currentPayload) !== canonicalPayloadHash(consumeInput.payload)) {
        throw new Error('approval payload mismatch');
      }
    }
    // Drawer/session/device revalidation above, then the conditional exactly-once
    // consume. consumeApproval revalidates the exact payload hash, live
    // session/device/user state, validation proof, and code inside this same
    // transaction, so consume, sale document, movements, allocations, and audit
    // commit or roll back together. A business failure after this point leaves
    // the approval approved for exact retry within expiry.
    if (consumeInput !== null) consumeApproval(db, consumeInput);
    const exactMonetaryEvidence = input.exactInput === undefined ? undefined : { lines: input.exactInput.lines, payments: creditPlan.monetaryExactPayments };
    const saleTotalsInput = exactSaleTotalsInput(input.lines, creditPlan.monetaryPayments, exactMonetaryEvidence);
    const exactTotals = exactSaleTotals(saleTotalsInput.lines, saleTotalsInput.payments, creditPlan.totalFinancedMinor);
    let total: number;
    let totalPaid: number;
    let change: number;
    total = exactMinorToLegacyNumber(exactTotals.collectibleMinor, 'total');
    totalPaid = exactMinorToLegacyNumber(exactTotals.totalPaidMinor, 'totalPaid');
    change = exactMinorToLegacyNumber(exactTotals.changeMinor, 'change');
    const refId = input.refId ?? nextDocumentRef(db, 'JL', input.locationId);

    let receivableDocumentId: string | undefined;
    let policySnapshotHash: string | undefined;
    let policyDecision: string | undefined;
    let financingLineage: { amountMinor: bigint; counterpartyType: string; counterpartyId: string } | undefined;
    let insertReceivableDocument: ((journalId: string) => void) | undefined;
    if (creditPlan.credit !== undefined) {
      const credit = creditPlan.credit;
      const evaluation = evaluateCustomerCreditForPosting(db, input.actorContext, credit.customerId, {
        proposedFinancedAmountMinor: creditPlan.totalFinancedMinor.toString(10),
        transactionDate: creditPlan.transactionDate as string,
        ...(credit.dueDate == null ? {} : { dueDate: credit.dueDate }),
        sourceDocumentHash: creditPlan.sourceDocumentHash as string,
      }, () => openReceivablesForPolicy(db, credit.customerId));
      if (evaluation.dueDate !== creditPlan.dueDate || evaluation.dueDateSource !== creditPlan.dueDateSource) throw new Error('credit due date resolution drifted');
      if (evaluation.decision === 'blocked') throw new SaleCreditPolicyBlockedError(evaluation.blockingReasons.map((reason) => reason.code));
      if (evaluation.decision === 'override_required') {
        if (creditPlan.consumeInput === undefined) {
          throw new SaleCreditApprovalRequiredError({
            blockingReasonCodes: evaluation.blockingReasons.map((reason) => reason.code),
            approvalPayload: creditPlan.approvalPayload as Record<string, unknown>,
          });
        }
        consumeApproval(db, creditPlan.consumeInput);
      } else if (creditPlan.consumeInput !== undefined) {
        throw new Error('credit approval supplied for a sale that does not require override');
      }
      const counterparty = ensureCustomerCounterparty(db, credit.customerId, input.actorContext.userId);
      const policySnapshot = {
        schema: 'sale-credit-policy-v1',
        evaluationId: evaluation.evaluationId,
        decision: evaluation.decision,
        customerId: credit.customerId,
        transactionDate: creditPlan.transactionDate,
        dueDate: evaluation.dueDate,
        dueDateSource: evaluation.dueDateSource,
        proposedFinancedAmountMinor: creditPlan.totalFinancedMinor.toString(10),
        projectedOutstandingAmountMinor: evaluation.projectedOutstandingAmountMinor,
        projectedOpenDocumentCount: evaluation.projectedOpenDocumentCount,
        currentMaxOverdueDays: evaluation.currentMaxOverdueDays,
        inputHash: evaluation.inputHash,
        policyHash: evaluation.policyHash,
        sourceDocumentHash: creditPlan.sourceDocumentHash,
        resolvedPolicy: evaluation.resolvedPolicy,
      };
      policySnapshotHash = canonicalPayloadHash(policySnapshot);
      policyDecision = evaluation.decision;
      financingLineage = {
        amountMinor: creditPlan.totalFinancedMinor,
        counterpartyType: 'customer',
        counterpartyId: counterparty.counterpartyId,
      };
      insertReceivableDocument = (journalId: string) => {
        const invoiceId = `rcv_${randomUUID()}`;
        db.prepare(`INSERT INTO receivable_documents(
          id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
          original_amount_minor, original_amount_unknown, initial_outstanding_minor, origin_location_id,
          due_date_source, policy_snapshot_json, policy_snapshot_hash, policy_input_hash, approval_id,
          journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
        ) VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          invoiceId, `AR-${refId}`, credit.customerId, refId, creditPlan.transactionDate as string, evaluation.dueDate,
          creditPlan.totalFinancedMinor, creditPlan.totalFinancedMinor, input.locationId,
          evaluation.dueDateSource, JSON.stringify(policySnapshot), policySnapshotHash as string, evaluation.inputHash,
          (credit.approvalId ?? null), journalId, input.actorContext.userId, input.actorContext.sessionId,
          input.actorContext.deviceId, input.actorContext.locationId, `${input.idempotencyKey}:receivable`,
        );
        receivableDocumentId = invoiceId;
      };
    }

    if (isExactMoneyEm10RetirementComplete(db)) {
      db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, actor_id, device_id, customer_id, total_minor, total_tendered_minor, total_financed_minor, change_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(refId, input.idempotencyKey, input.locationId, input.cashSessionId, input.actor.id, input.deviceId, creditPlan.credit?.customerId ?? null, exactTotals.collectibleMinor, exactTotals.totalPaidMinor, creditPlan.totalFinancedMinor, exactTotals.changeMinor);
    } else if (isExactMoneyAuthorityActive(db)) {
      db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, customer_id, total_minor, total_tendered_minor, total_financed_minor, change_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(refId, input.idempotencyKey, input.locationId, input.cashSessionId, total, totalPaid, change, input.actor.id, input.deviceId, creditPlan.credit?.customerId ?? null, exactTotals.collectibleMinor, exactTotals.totalPaidMinor, creditPlan.totalFinancedMinor, exactTotals.changeMinor);
    } else {
      db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, customer_id, total_tendered_minor, total_financed_minor, change_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(refId, input.idempotencyKey, input.locationId, input.cashSessionId, total, totalPaid, change, input.actor.id, input.deviceId, creditPlan.credit?.customerId ?? null, exactTotals.totalPaidMinor, creditPlan.totalFinancedMinor, exactTotals.changeMinor);
    }
    const movementIds: number[] = [];
    const movementIdsByLine: number[] = [];
    input.lines.forEach((line, index) => {
      const posted = postSale(db, {
        itemId: line.itemId, locationId: input.locationId, qty: line.qty, unitPrice: line.unitPrice,
        discountPercent: line.discountPercent, actor: postingActor, deviceId: input.deviceId,
        idempotencyKey: `${input.idempotencyKey}:line:${index}`, refId, note: input.note,
        ...(input.exactInput === undefined ? {} : { exactInput: input.exactInput.lines[index] }),
      }, policy, auditContext);
      if (posted.movementIds.length !== 1) throw new Error('sale line movement evidence invalid');
      movementIds.push(...posted.movementIds);
      movementIdsByLine.push(posted.movementIds[0]);
    });
    const paymentAllocationIds = input.payments.map((payment, index) => {
      const exactPayment = input.exactInput?.payments[index];
      const amountMinor = exactPayment === undefined ? minorUnitsOfLegacyMoney(payment.amount) : parseMoneyMinorString(exactPayment.amountMinor).units;
      if (amountMinor !== minorUnitsOfLegacyMoney(payment.amount)) throw new Error('legacy and exact sale inputs conflict');
      const inserted = isExactMoneyEm10RetirementComplete(db)
        ? db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount_minor, idempotency_key) VALUES (?, ?, ?, ?, ?)')
          .run(refId, payment.channelCode, payment.bankId ?? null, amountMinor, `${input.idempotencyKey}:payment:${index}`)
        : isExactMoneyAuthorityActive(db)
          ? db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, amount_minor, idempotency_key) VALUES (?, ?, ?, ?, ?, ?)')
            .run(refId, payment.channelCode, payment.bankId ?? null, payment.amount, amountMinor, `${input.idempotencyKey}:payment:${index}`)
          : db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key) VALUES (?, ?, ?, ?, ?)')
            .run(refId, payment.channelCode, payment.bankId ?? null, payment.amount, `${input.idempotencyKey}:payment:${index}`);
      return Number(inserted.lastInsertRowid);
    });
    if (input.exactInput !== undefined) {
      input.exactInput.lines.forEach((line, index) => captureSaleLineEvidence(db, {
        movementId: movementIdsByLine[index] as number,
        saleRef: refId,
        itemId: line.itemId,
        qty: line.qty,
        unitPriceMinor: line.unitPriceMinor,
        ...(line.discountPercent === undefined ? {} : { discountPercent: line.discountPercent }),
      }));
      input.exactInput.payments.forEach((payment, index) => captureSalePaymentEvidence(db, {
        allocationId: paymentAllocationIds[index] as number,
        saleRef: refId,
        channelCode: payment.channelCode,
        ...(payment.bankId === undefined ? {} : { bankId: payment.bankId }),
        amountMinor: payment.amountMinor,
      }));
    }
    writeSaleDocumentPostedAudit(db, {
      actorContext: input.actorContext,
      saleRef: refId,
      locationId: input.locationId,
      cashSessionId: input.cashSessionId,
      lineCount: input.lines.length,
      paymentCount: input.payments.length,
      totalMinor: exactTotals.collectibleMinor,
      totalPaidMinor: exactTotals.totalPaidMinor,
      totalFinancedMinor: creditPlan.totalFinancedMinor,
      changeMinor: exactTotals.changeMinor,
    }, auditContext.networkContext);
    const journalResult = postSaleAccountingJournal(db, {
      refId,
      locationId: input.locationId,
      cashSessionId: input.cashSessionId,
      actorContext: input.actorContext,
      idempotencyKey: input.idempotencyKey,
      lines: input.lines,
      payments: input.payments,
      monetaryPayments: creditPlan.monetaryPayments,
      movementIdsByLine,
      ...(exactMonetaryEvidence === undefined ? {} : { exactInput: exactMonetaryEvidence }),
      ...(financingLineage === undefined ? {} : { financing: financingLineage }),
      ...(insertReceivableDocument === undefined ? {} : { businessWrite: insertReceivableDocument }),
      ...(input.note === undefined ? {} : { note: input.note }),
      ...(input.approval === undefined ? {} : { approvalId: input.approval.approvalId }),
    });
    if (creditPlan.credit !== undefined) {
      if (receivableDocumentId === undefined) throw new Error('receivable document evidence missing');
      writeAuditEvent(db, {
        actor: input.actorContext,
        action: 'sale.credit_posted',
        objectType: 'sale_document',
        objectId: refId,
        outcome: 'success',
        after: {
          refId,
          customerId: creditPlan.credit.customerId,
          receivableDocumentId,
          journalId: journalResult.journalId,
          evaluationDecision: policyDecision,
          policySnapshotHash,
          saleDueMinor: exactTotals.collectibleMinor.toString(10),
          totalTenderedMinor: exactTotals.totalPaidMinor.toString(10),
          totalFinancedMinor: creditPlan.totalFinancedMinor.toString(10),
          changeMinor: exactTotals.changeMinor.toString(10),
          dueDate: creditPlan.dueDate,
          dueDateSource: creditPlan.dueDateSource,
        },
        networkContext: auditContext.networkContext,
      });
      if (creditPlan.dueDateSource === 'transaction_override') {
        writeAuditEvent(db, {
          actor: input.actorContext,
          action: 'sale.credit_due_date_overridden',
          objectType: 'sale_document',
          objectId: refId,
          outcome: 'success',
          reason: creditPlan.credit.dueDateOverrideReason ?? undefined,
          after: { dueDate: creditPlan.dueDate, customerId: creditPlan.credit.customerId },
          networkContext: auditContext.networkContext,
        });
      }
    }
    if (consumeInput !== null && input.approval !== undefined) {
      // consumeInput.actor is the validated server-side actor context snapshot;
      // approval input construction already rejected approval-bearing sales
      // without one, so no client-shaped fallback actor is ever needed here.
      // No correlation identifier is written: the sale idempotency key is
      // caller-controlled and may embed the approval code, so any unkeyed
      // fingerprint of it would be a brute-force oracle. The forensic join
      // already exists through objectId (the sale ref) and the approval id.
      writeAuditEvent(db, {
        actor: consumeInput.actor,
        action: 'sale.price_override.approval_used',
        objectType: 'sale_document',
        objectId: refId,
        outcome: 'success',
        approvalId: input.approval.approvalId,
        after: {
          approvalId: input.approval.approvalId,
          refId,
          total,
          totalPaid,
          lineCount: input.lines.length,
        },
        networkContext: auditContext.networkContext,
      });
    }
    return {
      movementIds, refId, total, totalPaid, change, paymentAllocationIds,
      totalMinor: exactTotals.collectibleMinor.toString(10),
      totalTenderedMinor: exactTotals.totalPaidMinor.toString(10),
      totalFinancedMinor: creditPlan.totalFinancedMinor.toString(10),
      changeMinor: exactTotals.changeMinor.toString(10),
      journalId: journalResult.journalId,
      ...(receivableDocumentId === undefined ? {} : { receivableDocumentId }),
      ...(policySnapshotHash === undefined ? {} : { policySnapshotHash }),
      ...(policyDecision === undefined ? {} : { policyDecision }),
    };
  }));
}


export interface DrawerCashComponentsMinor {
  readonly openingFloatMinor: bigint;
  readonly saleCashEffectMinor: bigint;
  readonly receivablePaymentCashEffectMinor: bigint;
  readonly receivableReversalCashEffectMinor: bigint;
  readonly refundCashEffectMinor: bigint;
  readonly salesReturnReversalCashEffectMinor: bigint;
  readonly movementMinor: bigint;
  readonly expectedMinor: bigint;
}

function sqliteMinor(value: number | bigint, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`${label} is not exact integer minor evidence`);
}

export function expectedDrawerCashComponentsMinor(db: DatabaseSync, sessionId: number): DrawerCashComponentsMinor {
  const retired = isExactMoneyEm10RetirementComplete(db);
  const exactAuthority = retired || isExactMoneyAuthorityActive(db);
  const session = (exactAuthority
    ? db.prepare('SELECT opening_float_minor AS openingFloatMinor FROM cash_sessions WHERE id = ?').get(sessionId) as { openingFloatMinor: number | bigint | null } | undefined
    : db.prepare('SELECT opening_float AS openingFloat FROM cash_sessions WHERE id = ?').get(sessionId) as { openingFloat: number } | undefined);
  if (!session) throw new Error('drawer session not found');

  const openingFloatMinor = exactAuthority
    ? sqliteMinor((session as { openingFloatMinor: number | bigint | null }).openingFloatMinor ?? (() => { throw new Error('drawer opening exact evidence unavailable'); })(), 'drawer opening float')
    : minorUnitsOfLegacyMoney((session as { openingFloat: number }).openingFloat);
  let saleCashTenderMinor = 0n;
  let saleCashChangeMinor = 0n;
  let receivablePaymentCashEffectMinor = 0n;
  let receivableReversalCashEffectMinor = 0n;
  let refundCashEffectMinor = 0n;
  let salesReturnReversalCashEffectMinor = 0n;

  const cashEvidenceJoin = `
    FROM payment_allocations pa
    JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
    LEFT JOIN fraud_sale_payment_evidence exact_evidence ON exact_evidence.allocation_id = pa.id
    WHERE sd.cash_session_id = ? AND (
      (exact_evidence.allocation_id IS NOT NULL AND exact_evidence.posted_affects_cash_drawer = 1)
      OR (exact_evidence.allocation_id IS NULL AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer = 1))
    )
  `;
  const cashSql = retired
    ? `SELECT pa.amount_minor AS exactAmountMinor ${cashEvidenceJoin}`
    : exactAuthority
      ? `SELECT pa.amount, pa.amount_minor AS exactAmountMinor ${cashEvidenceJoin}`
      : `SELECT pa.amount, exact_evidence.amount_minor AS exactEvidenceAmountMinor ${cashEvidenceJoin}`;
  const cashStatement = db.prepare(cashSql);
  cashStatement.setReadBigInts(true);
  const cashRows = cashStatement.all(sessionId) as Array<{ amount?: number; exactAmountMinor?: bigint | number | null; exactEvidenceAmountMinor?: bigint | number | null }>;
  for (const row of cashRows) {
    if (exactAuthority) {
      if (row.exactAmountMinor === null || row.exactAmountMinor === undefined) throw new Error('sale cash payment exact evidence unavailable');
      const exactMinor = sqliteMinor(row.exactAmountMinor, 'sale cash payment');
      saleCashTenderMinor += retired ? exactMinor : exactOrLegacyMinor(row.amount as number, exactMinor, 'sale cash payment');
    } else if (row.exactEvidenceAmountMinor === null || row.exactEvidenceAmountMinor === undefined) {
      saleCashTenderMinor += minorUnitsOfLegacyMoney(row.amount as number);
    } else {
      saleCashTenderMinor += exactOrLegacyMinor(row.amount as number, sqliteMinor(row.exactEvidenceAmountMinor, 'sale cash payment'), 'sale cash payment');
    }
  }

  const saleStatement = db.prepare(retired
    ? 'SELECT change_minor AS exactChangeMinor FROM sale_documents WHERE cash_session_id = ?'
    : 'SELECT change_amount AS amount, change_minor AS exactChangeMinor FROM sale_documents WHERE cash_session_id = ?');
  saleStatement.setReadBigInts(true);
  const saleRows = saleStatement.all(sessionId) as Array<{ amount?: number; exactChangeMinor: bigint | number | null }>;
  for (const row of saleRows) {
    if (row.exactChangeMinor === null) {
      if (exactAuthority) throw new Error('sale cash change exact evidence unavailable');
      saleCashChangeMinor += minorUnitsOfLegacyMoney(row.amount as number);
    } else if (retired) {
      saleCashChangeMinor += sqliteMinor(row.exactChangeMinor, 'sale cash change');
    } else {
      saleCashChangeMinor += exactOrLegacyMinor(row.amount as number, sqliteMinor(row.exactChangeMinor, 'sale cash change'), 'sale cash change');
    }
  }

  const receivablePaymentStatement = db.prepare(`
    SELECT (CASE WHEN t.custody = 'cash_drawer' THEN t.gross_minor ELSE 0 END - t.change_minor) AS minor
    FROM receivable_payment_tenders t
    JOIN receivable_payment_documents pd ON pd.id = t.payment_document_id
    WHERE pd.cash_session_id = ? AND pd.collection_context = 'counter' AND pd.document_kind = 'payment'
  `);
  receivablePaymentStatement.setReadBigInts(true);
  const receivablePaymentRows = receivablePaymentStatement.all(sessionId) as Array<{ minor: number | bigint }>;
  for (const row of receivablePaymentRows) receivablePaymentCashEffectMinor += sqliteMinor(row.minor, 'receivable payment drawer effect');

  const receivableReversalStatement = db.prepare(`
    SELECT (CASE WHEN original_tender.custody = 'cash_drawer' THEN original_tender.gross_minor ELSE 0 END - original_tender.change_minor) AS minor
    FROM receivable_payment_documents reversal_doc
    JOIN receivable_payment_documents original_doc ON original_doc.id = reversal_doc.reversal_of_payment_id
    JOIN receivable_payment_tenders original_tender ON original_tender.payment_document_id = original_doc.id
    WHERE reversal_doc.cash_session_id = ? AND reversal_doc.collection_context = 'counter' AND reversal_doc.document_kind = 'reversal'
  `);
  receivableReversalStatement.setReadBigInts(true);
  const receivableReversalRows = receivableReversalStatement.all(sessionId) as Array<{ minor: number | bigint }>;
  for (const row of receivableReversalRows) receivableReversalCashEffectMinor -= sqliteMinor(row.minor, 'receivable reversal drawer effect');

  const refundStatement = db.prepare("SELECT amount_minor AS minor FROM refund_allocations WHERE cash_session_id = ? AND settlement_kind = 'drawer_cash_out'");
  refundStatement.setReadBigInts(true);
  const refundRows = refundStatement.all(sessionId) as Array<{ minor: number | bigint }>;
  for (const row of refundRows) refundCashEffectMinor -= sqliteMinor(row.minor, 'refund drawer effect');

  const reversalStatement = db.prepare(`
    SELECT ra.amount_minor AS minor FROM sales_return_reversals rr
    JOIN refund_allocations ra ON ra.return_id = rr.return_id
    WHERE rr.cash_session_id = ? AND ra.settlement_kind = 'drawer_cash_out'
  `);
  reversalStatement.setReadBigInts(true);
  const reversalRows = reversalStatement.all(sessionId) as Array<{ minor: number | bigint }>;
  for (const row of reversalRows) salesReturnReversalCashEffectMinor += sqliteMinor(row.minor, 'sales return reversal drawer effect');

  const saleCashEffectMinor = saleCashTenderMinor - saleCashChangeMinor;
  const movementMinor = saleCashEffectMinor
    + receivablePaymentCashEffectMinor
    + receivableReversalCashEffectMinor
    + refundCashEffectMinor
    + salesReturnReversalCashEffectMinor;
  return Object.freeze({
    openingFloatMinor,
    saleCashEffectMinor,
    receivablePaymentCashEffectMinor,
    receivableReversalCashEffectMinor,
    refundCashEffectMinor,
    salesReturnReversalCashEffectMinor,
    movementMinor,
    expectedMinor: openingFloatMinor + movementMinor,
  });
}

export function expectedDrawerCashMinor(db: DatabaseSync, sessionId: number): bigint {
  return expectedDrawerCashComponentsMinor(db, sessionId).expectedMinor;
}

export function closeDrawerSession(db: DatabaseSync, input: CloseDrawerInput): CloseDrawerResult {
  assertId(input.sessionId, 'sessionId'); assertMoney(input.countedCash, 'countedCash'); assertText(input.actor.id, 'actor.id'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (!input.actor.permissions.includes('drawer.close')) throw new PostingPermissionError('drawer.close');
  return executePosting(db, input.idempotencyKey, { op: 'close-drawer', input: canonicalActorPayloadInput(input) }, () => transacted(db, () => {
    const session = openSession(db, input.sessionId);
    if (session.deviceId !== input.deviceId) throw new Error('drawer session device mismatch');
    if (session.cashierId !== input.actor.id && !input.actor.permissions.includes('drawer.close_other')) {
      throw new PostingPermissionError('drawer.close_other');
    }
    const expectedCashMinor = expectedDrawerCashMinor(db, input.sessionId);
    const expectedCash = exactMinorToLegacyNumber(expectedCashMinor, 'expected drawer cash');
    const legacyCountedMinor = minorUnitsOfLegacyMoney(input.countedCash);
    const countedCashMinor = input.countedCashMinor === undefined ? legacyCountedMinor : parseMoneyMinorString(input.countedCashMinor).units;
    if (countedCashMinor !== legacyCountedMinor) throw new Error('legacy and exact drawer inputs conflict');
    const differenceMinor = countedCashMinor - expectedCashMinor;
    const countedCash = exactMinorToLegacyNumber(countedCashMinor, 'counted drawer cash');
    const difference = exactMinorToLegacyNumber(differenceMinor, 'drawer cash difference');
    if (isExactMoneyEm10RetirementComplete(db)) {
      db.prepare("UPDATE cash_sessions SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), close_note = ?, closed_by = ?, close_idempotency_key = ?, expected_cash_minor = ?, counted_cash_minor = ?, difference_minor = ? WHERE id = ?")
        .run(input.note ?? null, input.actor.id, input.idempotencyKey, expectedCashMinor, countedCashMinor, differenceMinor, input.sessionId);
    } else if (isExactMoneyAuthorityActive(db)) {
      db.prepare("UPDATE cash_sessions SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ?, expected_cash_minor = ?, counted_cash_minor = ?, difference_minor = ? WHERE id = ?")
        .run(expectedCash, countedCash, difference, input.note ?? null, input.actor.id, input.idempotencyKey, expectedCashMinor, countedCashMinor, differenceMinor, input.sessionId);
    } else {
      db.prepare("UPDATE cash_sessions SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ? WHERE id = ?")
        .run(expectedCash, countedCash, difference, input.note ?? null, input.actor.id, input.idempotencyKey, input.sessionId);
    }
    const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(input.sessionId) as Record<string, unknown>;
    writeDrawerCloseAudit(db, {
      actorUserId: input.actor.id,
      ...(input.actor.sessionId === undefined ? {} : { actorSessionId: input.actor.sessionId }),
      deviceId: input.deviceId,
      sessionId: input.sessionId,
      locationId: session.locationId,
      cashierId: session.cashierId,
      openedAt: session.openedAt,
      closedAt: String(row.closed_at),
      openingFloat: session.openingFloat,
      expectedCash,
      countedCash,
      difference,
      closedBy: input.actor.id,
    });
    return sessionFrom(row) as CloseDrawerResult;
  }));
}
