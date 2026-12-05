import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { consumeApproval, validateApprovalForConsumption } from './identity/approvals.ts';
import { redactCorrelationFragments, writeAuditEvent } from './identity/audit.ts';
import { evaluateActionPolicy } from './identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from './identity/types.ts';
import { CANONICAL_PAYLOAD_MAX_BREADTH, canonicalPayloadHash } from './lib/canonical-json.ts';
import { canonicalActorPayloadInput, classifyPostingRequest, executePosting, nextDocumentRef, postSale, PostingPermissionError, transacted, type Actor, type PostingAuditContext, type PostingPolicy, type PostingResult } from './posting.ts';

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
  actorContext?: ActorContext;
}
export interface SaleDocumentResult extends PostingResult {
  refId: string; total: number; totalPaid: number; change: number; paymentAllocationIds: number[];
}
export interface DrawerSession {
  sessionId: number; locationId: number; cashierId: string; openingFloat: number; openedAt: string;
  closedAt: string | null; expectedCash: number | null; countedCash: number | null; difference: number | null; deviceId: string; closedBy: string | null;
}
export interface OpenDrawerInput { locationId: number; cashierId: string; openingFloat: number; deviceId: string; idempotencyKey: string }
export interface CloseDrawerInput { sessionId: number; countedCash: number; actor: Actor; deviceId: string; idempotencyKey: string; note?: string }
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
function sessionFrom(row: Record<string, unknown>): DrawerSession {
  return {
    sessionId: Number(row.id), locationId: Number(row.location_id), cashierId: String(row.cashier_id),
    openingFloat: Number(row.opening_float), openedAt: String(row.opened_at), closedAt: row.closed_at === null ? null : String(row.closed_at),
    expectedCash: row.expected_cash === null ? null : Number(row.expected_cash), countedCash: row.counted_cash === null ? null : Number(row.counted_cash),
    difference: row.difference === null ? null : Number(row.difference), deviceId: String(row.device_id), closedBy: row.closed_by === null ? null : String(row.closed_by),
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
  return (db.prepare('SELECT * FROM payment_channels WHERE active = 1 ORDER BY sort_order, code').all() as Array<Record<string, unknown>>).map(channelFrom);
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
    const result = db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (?, ?, ?, ?, ?)')
      .run(input.locationId, input.cashierId, input.openingFloat, input.deviceId, input.idempotencyKey);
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
  const lines = fields.lines.map((line) => {
    if (!itemIds.includes(line.itemId)) itemIds.push(line.itemId);
    return {
      itemId: line.itemId,
      qty: decimalText(line.qty),
      unitPrice: decimalText(line.unitPrice),
      discountPercent: decimalText(line.discountPercent ?? 0),
    };
  });
  const payments = fields.payments.map((payment) => ({
    channelCode: payment.channelCode,
    bankId: payment.bankId ?? null,
    amount: decimalText(payment.amount),
  }));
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
const APPROVAL_LINE_KEYS = ['itemId', 'qty', 'unitPrice', 'discountPercent'] as const;
const APPROVAL_PAYMENT_KEYS = ['channelCode', 'amount', 'bankId'] as const;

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
  const lines = rawLines.map((line): SaleDocumentLine => {
    if (!isPlainObject(line)) throw new TypeError('approval payload line must be an object');
    assertNoUnknownKeys(line, APPROVAL_LINE_KEYS, 'approval payload line');
    const normalized: SaleDocumentLine = {
      itemId: line.itemId as number,
      qty: line.qty as number,
      unitPrice: line.unitPrice as number,
    };
    if (line.discountPercent !== undefined) normalized.discountPercent = line.discountPercent as number;
    return normalized;
  });
  const payments = rawPayments.map((payment): PaymentInput => {
    if (!isPlainObject(payment)) throw new TypeError('approval payload payment must be an object');
    assertNoUnknownKeys(payment, APPROVAL_PAYMENT_KEYS, 'approval payload payment');
    const normalized: PaymentInput = {
      channelCode: payment.channelCode as string,
      amount: payment.amount as number,
    };
    if (payment.bankId !== undefined) normalized.bankId = payment.bankId as number;
    return normalized;
  });
  assertSaleLineShape(lines);
  assertSalePaymentShape(payments);
  if (!lines.some((line) => isOverrideLine(db, line))) throw new Error('approval requires a price override line');

  const payload = salePriceOverridePayload(db, { locationId: locationId as number, cashSessionId: cashSessionId as number, lines, payments, reason });
  const summaryLines = lines.map((line) => {
    const listUnitPrice = itemListPrice(db, line.itemId);
    const discountPercent = line.discountPercent ?? 0;
    const effectiveUnitPrice = line.unitPrice * (1 - discountPercent / 100);
    return {
      itemId: line.itemId,
      qty: line.qty,
      requestedUnitPrice: line.unitPrice,
      listUnitPrice,
      discountPercent,
      discountMinor: Math.round((listUnitPrice - effectiveUnitPrice) * line.qty),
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
 * Exact decimal value represented as mantissa x 10^exponent. Policy threshold
 * evaluation is a security control, so it must not inherit binary floating
 * point noise: a discount whose exact decimal value sits on a rounding
 * boundary must round deterministically, never one rupiah short because a
 * double could not represent the decimal inputs exactly.
 */
interface ExactDecimal {
  mantissa: bigint;
  exponent: number;
}

/**
 * Parses a finite number into exact decimal form through its shortest
 * round-trip representation. This is the same decimal text the canonical
 * approval payload binds (`decimalText`), so the policy amount and the
 * approved payload always describe the same decimal values.
 */
function parseExactDecimal(value: number): ExactDecimal {
  if (!Number.isFinite(value)) throw new Error('decimal value must be finite');
  const text = JSON.stringify(value) as string;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match) throw new Error('decimal value is not parseable');
  const [, sign, integerPart, fractionPart = '', exponentPart] = match;
  const digits = `${integerPart}${fractionPart}`;
  const exponent = (exponentPart === undefined ? 0 : Number.parseInt(exponentPart, 10)) - fractionPart.length;
  const mantissa = BigInt(sign === '-' ? `-${digits}` : digits);
  return { mantissa, exponent };
}

function multiplyExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  return { mantissa: left.mantissa * right.mantissa, exponent: left.exponent + right.exponent };
}

function alignExactDecimals(left: ExactDecimal, right: ExactDecimal): { leftMantissa: bigint; rightMantissa: bigint; exponent: number } {
  const exponent = Math.min(left.exponent, right.exponent);
  return {
    leftMantissa: left.mantissa * 10n ** BigInt(left.exponent - exponent),
    rightMantissa: right.mantissa * 10n ** BigInt(right.exponent - exponent),
    exponent,
  };
}

function subtractExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const aligned = alignExactDecimals(left, right);
  return { mantissa: aligned.leftMantissa - aligned.rightMantissa, exponent: aligned.exponent };
}

function addExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const aligned = alignExactDecimals(left, right);
  return { mantissa: aligned.leftMantissa + aligned.rightMantissa, exponent: aligned.exponent };
}

/** Round half-up to an integer. Only meaningful for non-negative values; the policy discount sum is never negative. */
function roundHalfUpExactDecimal(value: ExactDecimal): bigint {
  if (value.exponent >= 0) return value.mantissa * 10n ** BigInt(value.exponent);
  const divisor = 10n ** BigInt(-value.exponent);
  const quotient = value.mantissa / divisor;
  const remainder = value.mantissa % divisor;
  return remainder * 2n >= divisor ? quotient + 1n : quotient;
}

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
function overrideDiscountAmountMinor(db: DatabaseSync, lines: readonly SaleDocumentLine[]): number {
  const hundred: ExactDecimal = { mantissa: 100n, exponent: 0 };
  const zero: ExactDecimal = { mantissa: 0n, exponent: 0 };
  let total: ExactDecimal = zero;
  for (const line of lines) {
    const unitPrice = parseExactDecimal(line.unitPrice);
    const discountPercent = parseExactDecimal(line.discountPercent ?? 0);
    const listPrice = parseExactDecimal(itemListPrice(db, line.itemId));
    const effective = multiplyExactDecimal(unitPrice, subtractExactDecimal(hundred, discountPercent));
    // Division by 100 is exact in decimal arithmetic: shift the exponent.
    const effectiveUnitPrice: ExactDecimal = { mantissa: effective.mantissa, exponent: effective.exponent - 2 };
    const concededPerUnit = subtractExactDecimal(listPrice, effectiveUnitPrice);
    // Per-line clamp: negative concession (a price increase) never offsets
    // discounts on other lines.
    if (concededPerUnit.mantissa <= 0n) continue;
    total = addExactDecimal(total, multiplyExactDecimal(concededPerUnit, parseExactDecimal(line.qty)));
  }
  const rounded = roundHalfUpExactDecimal(total);
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) return Number.MAX_SAFE_INTEGER;
  return Number(rounded);
}

const CONSUME_KEY_MAX_LENGTH = 128;

function consumeIdempotencyKey(saleIdempotencyKey: string): string {
  // The consume key must stay within the approval identifier cap while binding
  // exactly one sale posting operation. Long sale keys fall back to a keyed
  // digest form rather than truncation, which could collide distinct sales.
  const direct = `${saleIdempotencyKey}:approval-consume`;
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

export function postSaleDocument(db: DatabaseSync, input: SaleDocumentInput, policy: PostingPolicy, auditContext: PostingAuditContext = {}): SaleDocumentResult {
  assertId(input.locationId, 'locationId'); assertId(input.cashSessionId, 'cashSessionId'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('sale lines required');
  if (!Array.isArray(input.payments) || input.payments.length === 0) throw new Error('payments required');
  assertSaleLineShape(input.lines);
  assertSalePaymentShape(input.payments);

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
  }

  const approvalBacked = consumeInput !== null;
  const postingActor: Actor = approvalBacked && !input.actor.permissions.includes('sale.price_override')
    ? { ...input.actor, permissions: [...input.actor.permissions, 'sale.price_override'] }
    : input.actor;

  const postingAuditContext: PostingAuditContext = consumeInput === null
    ? auditContext
    : { ...auditContext, correlationRedactions: [...(auditContext.correlationRedactions ?? []), consumeInput.code ?? ''] };
  return executePosting(db, input.idempotencyKey, idempotencyPayload, () => transacted(db, () => {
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
    const total = input.lines.reduce((sum, line) => {
      const discount = line.discountPercent ?? 0;
      return sum + line.qty * line.unitPrice * (1 - discount / 100);
    }, 0);
    const totalPaid = input.payments.reduce((sum, payment) => {
      const channel = db.prepare('SELECT * FROM payment_channels WHERE code = ? AND active = 1').get(payment.channelCode) as Record<string, unknown> | undefined;
      if (!channel) throw new Error('payment channel not found or inactive');
      if (channel.requires_bank) {
        if (payment.bankId === undefined) throw new Error('settlement bank required');
        activeBank(db, payment.bankId);
      } else if (payment.bankId !== undefined) {
        throw new Error('settlement bank not allowed for this channel');
      }
      return sum + payment.amount;
    }, 0);
    if (totalPaid + 1e-9 < total) throw new Error('payment total is less than sale total');
    const change = Math.max(0, totalPaid - total);
    const refId = input.refId ?? nextDocumentRef(db, 'JL', input.locationId);
    db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(refId, input.idempotencyKey, input.locationId, input.cashSessionId, total, totalPaid, change, input.actor.id, input.deviceId);
    const movementIds: number[] = [];
    input.lines.forEach((line, index) => {
      const posted = postSale(db, {
        itemId: line.itemId, locationId: input.locationId, qty: line.qty, unitPrice: line.unitPrice,
        discountPercent: line.discountPercent, actor: postingActor, deviceId: input.deviceId,
        idempotencyKey: `${input.idempotencyKey}:line:${index}`, refId, note: input.note,
      }, policy, postingAuditContext);
      movementIds.push(...posted.movementIds);
    });
    const paymentAllocationIds = input.payments.map((payment, index) => Number(db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key) VALUES (?, ?, ?, ?, ?)')
      .run(refId, payment.channelCode, payment.bankId ?? null, payment.amount, `${input.idempotencyKey}:payment:${index}`).lastInsertRowid));
    if (consumeInput !== null && input.approval !== undefined) {
      // consumeInput.actor is the validated server-side actor context snapshot;
      // approval input construction already rejected approval-bearing sales
      // without one, so no client-shaped fallback actor is ever needed here.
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
        correlationId: redactCorrelationFragments(input.idempotencyKey, [consumeInput.code]),
        networkContext: auditContext.networkContext,
      });
    }
    return { movementIds, refId, total, totalPaid, change, paymentAllocationIds };
  }));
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
    const cashIn = db.prepare(`
      SELECT COALESCE(SUM(pa.amount), 0) AS amount
      FROM payment_allocations pa JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
      WHERE sd.cash_session_id = ? AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer = 1)
    `).get(input.sessionId) as { amount: number };
    const changes = db.prepare('SELECT COALESCE(SUM(change_amount), 0) AS amount FROM sale_documents WHERE cash_session_id = ?').get(input.sessionId) as { amount: number };
    const expectedCash = session.openingFloat + cashIn.amount - changes.amount;
    const difference = input.countedCash - expectedCash;
    db.prepare("UPDATE cash_sessions SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ? WHERE id = ?")
      .run(expectedCash, input.countedCash, difference, input.note ?? null, input.actor.id, input.idempotencyKey, input.sessionId);
    const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(input.sessionId) as Record<string, unknown>;
    return sessionFrom(row) as CloseDrawerResult;
  }));
}
