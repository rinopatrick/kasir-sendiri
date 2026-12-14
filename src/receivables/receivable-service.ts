import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { postBusinessDocument } from '../accounting/journal-service.ts';
import type { ChannelCustody } from '../accounting/types.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { moneyMinorFromUnits } from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { classifyPostingRequest, executePosting } from '../posting.ts';
import { calculatePaymentTotals } from './allocation.ts';
import { buildReceivablePaymentJournalLines, buildReceivablePaymentReversalJournalLines } from './payment-journal.ts';

export interface ReceivablePaymentTenderInput {
  readonly channelCode: string;
  readonly grossMinor: bigint;
  readonly changeMinor?: bigint;
  readonly bankId?: number;
  readonly settlementReference?: string | null;
}

export interface ReceivablePaymentAllocationInput {
  readonly receivableId: string;
  readonly amountMinor: bigint;
}

export interface PostReceivablePaymentInput {
  readonly customerId: string;
  readonly collectionContext: 'counter' | 'backoffice';
  readonly locationId: number;
  readonly deviceId: string;
  readonly cashSessionId?: number | null;
  readonly receivedAt?: string;
  readonly tenders: readonly ReceivablePaymentTenderInput[];
  readonly allocations: readonly ReceivablePaymentAllocationInput[];
  readonly overpaymentOutcome?: 'none' | 'cash_change' | 'rejected' | 'deposit';
  readonly settlementReference?: string | null;
  readonly reason?: string | null;
  readonly approvalId?: string | null;
  readonly approvalCode?: string | null;
  readonly idempotencyKey: string;
}

export interface PostReceivablePaymentResult {
  readonly paymentId: string;
  readonly paymentNo: string;
  readonly journalId: string;
  readonly replay: boolean;
  readonly totalTenderedMinor: string;
  readonly cashChangeMinor: string;
  readonly totalAllocatedMinor: string;
  readonly outstandingByReceivableId: Readonly<Record<string, string>>;
}

interface NormalizedTender {
  readonly channelCode: string;
  readonly grossMinor: bigint;
  readonly changeMinor: bigint;
  readonly bankId?: number;
  readonly settlementReference: string | null;
}

interface NormalizedInput {
  readonly customerId: string;
  readonly collectionContext: 'counter' | 'backoffice';
  readonly locationId: number;
  readonly deviceId: string;
  readonly cashSessionId: number | null;
  readonly receivedAt: string;
  readonly tenders: readonly NormalizedTender[];
  readonly allocations: readonly ReceivablePaymentAllocationInput[];
  readonly overpaymentOutcome: 'none' | 'cash_change';
  readonly settlementReference: string | null;
  readonly reason: string | null;
  readonly approvalId: string | null;
  readonly approvalCode: string | null;
  readonly idempotencyKey: string;
}

interface TenderPlan extends NormalizedTender {
  readonly custody: ChannelCustody;
  readonly settlementBankId: number | null;
}

interface InvoicePlan {
  readonly receivableId: string;
  readonly customerId: string;
  readonly originLocationId: number;
  readonly outstandingMinor: bigint;
}

const INPUT_KEYS = new Set(['customerId', 'collectionContext', 'locationId', 'deviceId', 'cashSessionId', 'receivedAt', 'tenders', 'allocations', 'overpaymentOutcome', 'settlementReference', 'reason', 'approvalId', 'approvalCode', 'idempotencyKey']);
const TENDER_KEYS = new Set(['channelCode', 'grossMinor', 'changeMinor', 'bankId', 'settlementReference']);
const ALLOCATION_KEYS = new Set(['receivableId', 'amountMinor']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function assertNoUnknownKeys(value: object, allowed: ReadonlySet<string>, label: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new TypeError(`${label} contains unknown key ${key}`);
}

function assertText(value: unknown, field: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${field} exceeds maximum length`);
}

function optionalText(value: unknown, field: string, max = 500): string | null {
  if (value === undefined || value === null) return null;
  assertText(value, field, max);
  return value;
}

function assertPositiveId(value: unknown, field: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${field} must be positive integer`);
}

function assertMinor(value: unknown, field: string, allowZero = false): asserts value is bigint {
  if (typeof value !== 'bigint') throw new TypeError(`${field} must be bigint minor units`);
  if ((value as bigint) < 0n || (!allowZero && value === 0n)) throw new Error(`${field} must be ${allowZero ? 'non-negative' : 'positive'}`);
}

function businessDate(value: unknown, field: string): string {
  assertText(value, field, 10);
  if (!DATE_PATTERN.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) throw new TypeError(`${field} must be a valid YYYY-MM-DD date`);
  return value;
}

function readBigOne(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Record<string, unknown> | undefined {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.get(...params) as Record<string, unknown> | undefined;
}

function normalizeInput(input: PostReceivablePaymentInput): NormalizedInput {
  if (typeof input !== 'object' || input === null) throw new TypeError('receivable payment input must be object');
  assertNoUnknownKeys(input, INPUT_KEYS, 'receivable payment input');
  assertText(input.customerId, 'customerId');
  if (input.collectionContext !== 'counter' && input.collectionContext !== 'backoffice') throw new TypeError('collectionContext invalid');
  assertPositiveId(input.locationId, 'locationId');
  assertText(input.deviceId, 'deviceId');
  if (input.cashSessionId !== undefined && input.cashSessionId !== null) assertPositiveId(input.cashSessionId, 'cashSessionId');
  assertText(input.idempotencyKey, 'idempotencyKey', 180);
  if (!Array.isArray(input.tenders) || input.tenders.length === 0) throw new TypeError('payment tenders are required');
  if (!Array.isArray(input.allocations) || input.allocations.length === 0) throw new Error('allocation total must be positive');

  const tenders = input.tenders.map((tender, index) => {
    if (typeof tender !== 'object' || tender === null) throw new TypeError(`tenders[${index}] must be object`);
    assertNoUnknownKeys(tender, TENDER_KEYS, `tenders[${index}]`);
    assertText(tender.channelCode, `tenders[${index}].channelCode`);
    assertMinor(tender.grossMinor, `tenders[${index}].grossMinor`);
    const changeMinor = tender.changeMinor ?? 0n;
    assertMinor(changeMinor, `tenders[${index}].changeMinor`, true);
    if (changeMinor > tender.grossMinor) throw new Error('tender change must not exceed gross tender');
    if (tender.bankId !== undefined) assertPositiveId(tender.bankId, `tenders[${index}].bankId`);
    return Object.freeze({
      channelCode: tender.channelCode,
      grossMinor: tender.grossMinor,
      changeMinor,
      ...(tender.bankId === undefined ? {} : { bankId: tender.bankId }),
      settlementReference: optionalText(tender.settlementReference, `tenders[${index}].settlementReference`),
    });
  });
  const allocations = input.allocations.map((allocation, index) => {
    if (typeof allocation !== 'object' || allocation === null) throw new TypeError(`allocations[${index}] must be object`);
    assertNoUnknownKeys(allocation, ALLOCATION_KEYS, `allocations[${index}]`);
    assertText(allocation.receivableId, `allocations[${index}].receivableId`);
    assertMinor(allocation.amountMinor, `allocations[${index}].amountMinor`);
    return Object.freeze({ receivableId: allocation.receivableId, amountMinor: allocation.amountMinor });
  });

  const totalChange = tenders.reduce((sum, tender) => sum + tender.changeMinor, 0n);
  if (input.overpaymentOutcome === 'deposit') throw new Error('deposit overpayment is reserved and rejected in V1');
  if (input.overpaymentOutcome === 'rejected') throw new Error('rejected is a server outcome, not a postable client outcome');
  const derivedOutcome = totalChange > 0n ? 'cash_change' as const : 'none' as const;
  if (input.overpaymentOutcome !== undefined && input.overpaymentOutcome !== derivedOutcome) {
    throw new Error('overpayment outcome inconsistent with tender change');
  }

  const receivedAt = businessDate(input.receivedAt ?? new Date().toISOString().slice(0, 10), 'receivedAt');
  return Object.freeze({
    customerId: input.customerId,
    collectionContext: input.collectionContext,
    locationId: input.locationId,
    deviceId: input.deviceId,
    cashSessionId: input.cashSessionId ?? null,
    receivedAt,
    tenders: Object.freeze(tenders),
    allocations: Object.freeze(allocations),
    overpaymentOutcome: derivedOutcome,
    settlementReference: optionalText(input.settlementReference, 'settlementReference'),
    reason: optionalText(input.reason, 'reason'),
    approvalId: optionalText(input.approvalId, 'approvalId', 200),
    approvalCode: optionalText(input.approvalCode, 'approvalCode', 32),
    idempotencyKey: input.idempotencyKey,
  });
}

function activeBank(db: DatabaseSync, bankId: number): void {
  if (!db.prepare('SELECT id FROM banks WHERE id = ? AND active = 1').get(bankId)) throw new Error('settlement bank not found or inactive');
}

function tenderPlans(db: DatabaseSync, input: NormalizedInput): TenderPlan[] {
  return input.tenders.map((tender) => {
    const row = db.prepare(`
      SELECT pc.requires_bank, pc.affects_cash_drawer, pc.creates_receivable, pc.usable_for_receivable_payment,
        cc.custody, cc.bank_id AS custody_bank_id
      FROM payment_channels pc
      LEFT JOIN accounting_channel_custody_versions cc ON cc.channel_code = pc.code AND cc.active = 1
      WHERE pc.code = ? AND pc.active = 1
    `).get(tender.channelCode) as Record<string, unknown> | undefined;
    if (!row) throw new Error('payment channel not found or inactive');
    if (Number(row.creates_receivable) !== 0 || Number(row.usable_for_receivable_payment) !== 1) {
      throw new Error('credit receivable channel cannot tender receivable payment');
    }
    if (typeof row.custody !== 'string') throw new Error(`active channel custody mapping missing for ${tender.channelCode}`);
    const custody = row.custody as ChannelCustody;
    const affectsDrawer = Number(row.affects_cash_drawer) === 1;
    if (affectsDrawer !== (custody === 'cash_drawer')) throw new Error('payment channel drawer/custody metadata conflict');
    const custodyBankId = row.custody_bank_id === null || row.custody_bank_id === undefined ? null : Number(row.custody_bank_id);
    if (tender.bankId !== undefined && custodyBankId !== null && tender.bankId !== custodyBankId) throw new Error('settlement bank conflicts with channel custody');
    if (Number(row.requires_bank) === 1 && tender.bankId === undefined && custodyBankId === null) throw new Error('settlement bank required');
    if (Number(row.requires_bank) !== 1 && tender.bankId !== undefined) throw new Error('settlement bank not allowed for this channel');
    const bankId = tender.bankId ?? custodyBankId;
    if (bankId !== null) activeBank(db, bankId);
    return Object.freeze({ ...tender, custody, settlementBankId: bankId });
  });
}

function openDrawerSessionRow(db: DatabaseSync, cashSessionId: number): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ? AND closed_at IS NULL').get(cashSessionId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('open drawer session required');
  return row;
}

function invoicePlan(db: DatabaseSync, receivableId: string): InvoicePlan {
  const row = readBigOne(db, `
    SELECT rd.id, rd.customer_id, rd.origin_location_id, rod.outstanding_minor, rod.derived_status
    FROM receivable_documents rd
    JOIN receivable_outstanding_projection rod ON rod.receivable_id = rd.id
    WHERE rd.id = ?
  `, receivableId);
  if (!row) throw new Error('receivable invoice not found');
  const status = String(row.derived_status);
  const outstandingMinor = exactSqliteBigInt(row.outstanding_minor, 'outstanding minor');
  if ((status !== 'open' && status !== 'partial') || outstandingMinor <= 0n) throw new Error('receivable invoice is not open for payment');
  return Object.freeze({
    receivableId,
    customerId: String(row.customer_id),
    originLocationId: Number(row.origin_location_id),
    outstandingMinor,
  });
}

function paymentPayload(input: NormalizedInput, plans: readonly TenderPlan[], paymentId: string, paymentNo: string, policySnapshotHash: string): Record<string, unknown> {
  return {
    schema: 'receivable-payment-v1',
    paymentId,
    paymentNo,
    customerId: input.customerId,
    collectionContext: input.collectionContext,
    locationId: input.locationId,
    deviceId: input.deviceId,
    cashSessionId: input.cashSessionId,
    receivedAt: input.receivedAt,
    tenders: plans.map((tender) => ({
      channelCode: tender.channelCode,
      custody: tender.custody,
      bankId: tender.bankId ?? null,
      settlementBankId: tender.settlementBankId,
      grossMinor: tender.grossMinor.toString(10),
      changeMinor: tender.changeMinor.toString(10),
      settlementReference: tender.settlementReference,
    })),
    allocations: input.allocations.map((allocation) => ({
      receivableId: allocation.receivableId,
      amountMinor: allocation.amountMinor.toString(10),
    })),
    overpaymentOutcome: input.overpaymentOutcome,
    settlementReference: input.settlementReference,
    policySnapshotHash,
  };
}

function outstandingAfterCommit(db: DatabaseSync, receivableIds: readonly string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const receivableId of [...new Set(receivableIds)]) {
    const row = readBigOne(db, 'SELECT outstanding_minor FROM receivable_outstanding_projection WHERE receivable_id = ?', receivableId);
    if (!row) throw new Error('receivable outstanding evidence missing');
    result[receivableId] = exactSqliteBigInt(row.outstanding_minor, 'outstanding minor').toString(10);
  }
  return result;
}

function paymentOperationPayload(input: NormalizedInput): Record<string, unknown> {
  return {
    customerId: input.customerId, collectionContext: input.collectionContext, locationId: input.locationId,
    deviceId: input.deviceId, cashSessionId: input.cashSessionId, receivedAt: input.receivedAt,
    tenders: input.tenders.map((tender) => ({ channelCode: tender.channelCode, grossMinor: tender.grossMinor.toString(10), changeMinor: tender.changeMinor.toString(10), bankId: tender.bankId ?? null, settlementReference: tender.settlementReference })),
    allocations: input.allocations.map((allocation) => ({ receivableId: allocation.receivableId, amountMinor: allocation.amountMinor.toString(10) })),
    overpaymentOutcome: input.overpaymentOutcome, settlementReference: input.settlementReference, reason: input.reason,
  };
}
function utcDay(value: string): number { return Math.trunc(Date.parse(`${value}T00:00:00Z`) / 86_400_000); }
function buildBackdateApprovalPayload(input: NormalizedInput, actorUserId: string, inputHash: string, backdateDays: number): Record<string, unknown> {
  const totalAllocatedMinor = input.allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0n);
  return { actionType: 'piutang.payment.backdate', version: 'receivable-payment-backdate-v1', customerId: input.customerId,
    collectionContext: input.collectionContext, locationId: input.locationId, deviceId: input.deviceId, actorUserId, receivedAt: input.receivedAt,
    backdateDays, totalAllocatedMinor: totalAllocatedMinor.toString(10), inputHash };
}

function paymentBackdateDays(receivedAt: string): number {
  const today = new Date().toISOString().slice(0, 10);
  return Math.max(0, utcDay(today) - utcDay(receivedAt));
}

export function receivablePaymentBackdateApprovalPayload(input: PostReceivablePaymentInput, actorUserId: string): Record<string, unknown> {
  const normalized = normalizeInput(input);
  return buildBackdateApprovalPayload(normalized, actorUserId, canonicalPayloadHash(paymentOperationPayload(normalized)), paymentBackdateDays(normalized.receivedAt));
}

function assertApprovalActorBinding(db: DatabaseSync, actor: ActorContext, approvalId: string): void {
  const row = db.prepare('SELECT requester_user_id, requester_session_id, requester_device_id FROM approvals WHERE id = ?').get(approvalId) as { requester_user_id: string; requester_session_id: string; requester_device_id: string } | undefined;
  if (!row) throw new Error('approval not found');
  if (row.requester_user_id !== actor.userId || row.requester_session_id !== actor.sessionId || row.requester_device_id !== actor.deviceId) {
    throw new Error('approval actor binding mismatch');
  }
}


function futureDateToleranceDays(db: DatabaseSync): number {
  const row = db.prepare("SELECT value_json FROM auth_config WHERE key = 'piutang.payment.futureDateToleranceDays'").get() as { value_json: string } | undefined;
  if (!row) return 0;
  try {
    const value = JSON.parse(row.value_json) as unknown;
    return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 7 ? Number(value) : 0;
  } catch { return 0; }
}

function assertReceivedAtNotFuture(db: DatabaseSync, receivedAt: string): void {
  const today = new Date().toISOString().slice(0, 10);
  if (utcDay(receivedAt) - utcDay(today) > futureDateToleranceDays(db)) throw new Error('receivedAt cannot be in the future beyond configured tolerance');
}

function backdateRuleMaxDays(db: DatabaseSync, ruleId: string | null): number | null {
  if (ruleId === null) return null;
  const row = db.prepare("SELECT metric, limit_value FROM auth_policy_rules WHERE id = ?").get(ruleId) as { metric: string; limit_value: string } | undefined;
  if (!row || row.metric !== 'backdate_days' || !/^(0|[1-9]\d*)$/.test(row.limit_value)) return null;
  const value = BigInt(row.limit_value);
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : Number.MAX_SAFE_INTEGER;
}


export function postReceivablePayment(
  db: DatabaseSync,
  input: PostReceivablePaymentInput,
  actorContext: ActorContext,
): PostReceivablePaymentResult {
  const normalized = normalizeInput(input);
  assertReceivedAtNotFuture(db, normalized.receivedAt);
  if (typeof actorContext !== 'object' || actorContext === null) throw new TypeError('actor context is required');
  if (normalized.collectionContext === 'counter' && actorContext.deviceType !== 'counter') throw new Error('counter receivable payment requires a counter device');
  if (normalized.collectionContext === 'backoffice' && actorContext.deviceType === 'counter') throw new Error('backoffice receivable payment requires a non-counter device');
  if (actorContext.deviceId !== normalized.deviceId) throw new Error('payment device does not match actor device');
  if (actorContext.locationId !== null && actorContext.locationId !== normalized.locationId) throw new Error('payment location does not match actor location');
  if (normalized.collectionContext === 'counter' && actorContext.locationId !== normalized.locationId) throw new Error('payment location does not match actor location');
  if (normalized.collectionContext === 'backoffice' && normalized.cashSessionId !== null) throw new Error('backoffice payment cannot use drawer session');
  if ((normalized.approvalId === null) !== (normalized.approvalCode === null)) throw new Error('approval evidence incomplete');

  const access = requireCapability(db, actorContext, 'piutang.payment.create', { locationId: normalized.locationId });
  if (!access.allowed) throw new Error('access denied');

  const { approvalCode: _approvalCodeForEvidence, ...idempotentInput } = normalized;
  const idempotencyPayload = { op: 'receivable-payment', actorUserId: actorContext.userId, input: idempotentInput };
  const requestState = classifyPostingRequest(db, normalized.idempotencyKey, idempotencyPayload);
  if (requestState === 'conflict') throw new Error('idempotency key conflict');

  const operationPayload = paymentOperationPayload(normalized);
  const paymentInputHash = canonicalPayloadHash(operationPayload);
  const backdateDays = paymentBackdateDays(normalized.receivedAt);
  const backdatePolicy = backdateDays === 0 || requestState === 'replay' ? { decision: 'allow' as const, ruleId: null, reason: 'payment is not backdated' } : evaluateActionPolicy(db, actorContext, 'piutang.payment.backdate', { locationId: normalized.locationId, backdateDays, amountMinor: normalized.allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0n) });
  const backdateApprovalPayloadValue = buildBackdateApprovalPayload(normalized, actorContext.userId, paymentInputHash, backdateDays);
  let approvalConsumeInput = null as null | { approvalId: string; code: string; actionType: string; payload: Record<string, unknown>; actor: ActorContext; idempotencyKey: string };
  if (requestState !== 'replay' && backdateDays > 0 && backdatePolicy.decision === 'deny') throw new Error('backdate policy blocked');
  if (requestState !== 'replay' && backdateDays > 0 && backdatePolicy.decision === 'require-approval' && normalized.approvalId === null) throw new Error('approval required');
  if (normalized.approvalId !== null && normalized.approvalCode !== null) {
    assertApprovalActorBinding(db, actorContext, normalized.approvalId);
    approvalConsumeInput = { approvalId: normalized.approvalId, code: normalized.approvalCode, actionType: 'piutang.payment.backdate', payload: backdateApprovalPayloadValue, actor: actorContext, idempotencyKey: `${normalized.idempotencyKey}:approval` };
    if (requestState === 'absent') validateApprovalForConsumption(db, approvalConsumeInput);
  }

  const posted = executePosting(db, normalized.idempotencyKey, idempotencyPayload, () => {
    const plans = tenderPlans(db, normalized);
    if (normalized.collectionContext === 'backoffice') {
      for (const tender of plans) {
        if (tender.custody === 'cash_drawer') throw new Error('backoffice payment cannot use drawer channel');
        if (tender.custody === 'bank_direct') throw new Error('bank_direct forbidden for unverified backoffice payment');
        if (tender.settlementReference === null || tender.settlementReference.trim() === '') throw new Error('settlement reference required for backoffice non-cash tender');
      }
    }
    const invoices = new Map<string, InvoicePlan>();
    for (const allocation of normalized.allocations) {
      if (!invoices.has(allocation.receivableId)) invoices.set(allocation.receivableId, invoicePlan(db, allocation.receivableId));
    }
    for (const invoice of invoices.values()) {
      if (invoice.customerId !== normalized.customerId) throw new Error('cross-customer allocation is forbidden');
    }

    const totals = calculatePaymentTotals({
      customerId: normalized.customerId,
      tenders: plans.map((tender) => ({
        channelCode: tender.channelCode,
        grossMinor: moneyMinorFromUnits(tender.grossMinor),
        changeMinor: moneyMinorFromUnits(tender.changeMinor),
      })),
      allocations: normalized.allocations.map((allocation) => {
        const invoice = invoices.get(allocation.receivableId) as InvoicePlan;
        return {
          receivableId: allocation.receivableId,
          customerId: invoice.customerId,
          amountMinor: moneyMinorFromUnits(allocation.amountMinor),
          outstandingBeforeMinor: moneyMinorFromUnits(invoice.outstandingMinor),
        };
      }),
    });

    const requiresDrawer = plans.some((tender) => tender.custody === 'cash_drawer') || totals.cashChangeMinor.units > 0n;
    let cashSessionId: number | null = null;
    if (normalized.cashSessionId !== null) {
      const session = openDrawerSessionRow(db, normalized.cashSessionId);
      if (Number(session.location_id) !== normalized.locationId) throw new Error('drawer session location mismatch');
      if (String(session.device_id) !== normalized.deviceId) throw new Error('drawer session device mismatch');
      cashSessionId = normalized.cashSessionId;
    }
    if (requiresDrawer && cashSessionId === null) throw new Error('open drawer session required');

    const counterparty = db.prepare('SELECT type, active FROM accounting_counterparties WHERE id = ?').get(normalized.customerId) as { type: string; active: number } | undefined;
    if (!counterparty || counterparty.type !== 'customer' || Number(counterparty.active) !== 1) throw new Error('customer counterparty missing or inactive');
    if (approvalConsumeInput !== null) consumeApproval(db, approvalConsumeInput);

    const paymentId = `rpay_${randomUUID()}`;
    const paymentNo = `PTG-${randomUUID()}`;
    const policySnapshot = {
      schema: 'receivable-payment-policy-v1',
      collectionContext: normalized.collectionContext,
      multiTenderEnabled: true,
      allowedChannelCombinationHash: canonicalPayloadHash(plans.map((tender) => ({ channelCode: tender.channelCode, custody: tender.custody, settlementBankId: tender.settlementBankId }))),
      overpaymentOutcomePolicy: normalized.collectionContext === 'backoffice' ? 'rejected' : 'cash_change',
      overpaymentOutcome: normalized.overpaymentOutcome,
      cashChangeRule: 'counter_open_drawer_only',
      depositOverpayment: 'rejected_v1',
      backofficePayments: 'active_unverified_clearing_only',
      backdatePolicy: { maxBackdateDays: backdateRuleMaxDays(db, backdatePolicy.ruleId), requiresApproval: backdatePolicy.decision === 'require-approval', decision: backdatePolicy.decision, ...(backdatePolicy.ruleId === null ? {} : { ruleId: backdatePolicy.ruleId }), backdateDays },
      drawerPolicy: { cashDrawerRequired: requiresDrawer, ...(cashSessionId === null ? {} : { cashSessionId }), decision: requiresDrawer && cashSessionId === null ? 'deny' : 'allow' },
      approvalId: normalized.approvalId,
      policyVersionHash: canonicalPayloadHash({ schema: 'receivable-payment-policy-v1', custodyDecision: 'g5-opsi-d', backdateActionType: 'piutang.payment.backdate' }),
      inputHash: paymentInputHash,
      evaluatedAt: new Date().toISOString(),
    };
    const policySnapshotHash = canonicalPayloadHash(policySnapshot);
    const journal = buildReceivablePaymentJournalLines({
      locationId: normalized.locationId,
      cashSessionId,
      tenders: plans.map((tender) => ({
        ...tender,
        bankId: tender.settlementBankId ?? undefined,
      })),
      allocations: normalized.allocations.map((allocation) => {
        const invoice = invoices.get(allocation.receivableId) as InvoicePlan;
        return {
          receivableId: allocation.receivableId,
          amountMinor: allocation.amountMinor,
          counterpartyType: 'customer',
          counterpartyId: normalized.customerId,
          originLocationId: invoice.originLocationId,
        };
      }),
    });

    let insertedJournalId: string | null = null;
    const journalResult = postBusinessDocument(db, {
      sourceType: 'receivable_payment',
      sourceId: `receivable_payment:${paymentId}`,
      sourceEventVersion: 1,
      documentDate: normalized.receivedAt,
      idempotencyKey: normalized.idempotencyKey,
      actor: actorContext,
      ...(normalized.approvalId === null ? {} : { approvalId: normalized.approvalId }),
      payload: {
        ...paymentPayload(normalized, plans, paymentId, paymentNo, policySnapshotHash),
        operationPayload,
        approvalId: normalized.approvalId,
        backdateEvidence: { validated: true, decision: backdatePolicy.decision, ruleId: backdatePolicy.ruleId, approvalId: normalized.approvalId, backdateDays, inputHash: paymentInputHash },
      },
      lines: [...journal.lines],
      reason: normalized.reason ?? 'receivable payment posting',
      memo: `receivable payment ${paymentNo}`,
      businessWrite: (journalId) => {
        insertedJournalId = journalId;
        db.prepare(`
          INSERT INTO receivable_payment_documents(
            id, payment_no, customer_id, document_kind, collection_context, received_at,
            location_id, device_id, cash_session_id, overpayment_outcome,
            payment_policy_snapshot_json, payment_policy_snapshot_hash,
            total_tendered_minor, cash_change_minor, total_allocated_minor,
            settlement_reference, reason, approval_id, journal_id,
            actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
          ) VALUES (?, ?, ?, 'payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          paymentId,
          paymentNo,
          normalized.customerId,
          normalized.collectionContext,
          normalized.receivedAt,
          normalized.locationId,
          normalized.deviceId,
          cashSessionId,
          normalized.overpaymentOutcome,
          JSON.stringify(policySnapshot),
          policySnapshotHash,
          totals.totalTenderedMinor.units,
          totals.cashChangeMinor.units,
          totals.totalAllocatedMinor.units,
          normalized.settlementReference,
          normalized.reason,
          normalized.approvalId,
          journalId,
          actorContext.userId,
          actorContext.sessionId,
          actorContext.deviceId,
          actorContext.locationId,
          normalized.idempotencyKey,
        );

        const insertTender = db.prepare(`
          INSERT INTO receivable_payment_tenders(
            id, payment_document_id, line_no, channel_code, custody, bank_id, gross_minor,
            change_minor, settlement_bank_id, settlement_reference, settlement_status, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', ?)
        `);
        plans.forEach((tender, index) => {
          insertTender.run(
            `rpt_${randomUUID()}`,
            paymentId,
            index + 1,
            tender.channelCode,
            tender.custody,
            tender.bankId ?? null,
            tender.grossMinor,
            tender.changeMinor,
            tender.settlementBankId,
            tender.settlementReference,
            `${normalized.idempotencyKey}:tender:${index + 1}`,
          );
        });

        const insertAllocation = db.prepare(`
          INSERT INTO receivable_payment_allocations(
            id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor,
            origin_location_id, journal_line_no, idempotency_key
          ) VALUES (?, ?, ?, ?, 'payment', ?, ?, ?, ?)
        `);
        normalized.allocations.forEach((allocation, index) => {
          const invoice = invoices.get(allocation.receivableId) as InvoicePlan;
          insertAllocation.run(
            `rpa_${randomUUID()}`,
            paymentId,
            index + 1,
            allocation.receivableId,
            allocation.amountMinor,
            invoice.originLocationId,
            journal.allocationJournalLineNumbers[index],
            `${normalized.idempotencyKey}:allocation:${index + 1}`,
          );
        });
      },
    });
    if (journalResult.replay || insertedJournalId === null) throw new Error('receivable payment journal evidence missing');

    const storedPayment = db.prepare('SELECT recorded_at FROM receivable_payment_documents WHERE id = ?').get(paymentId) as { recorded_at: string };
    writeAuditEvent(db, {
      actor: actorContext,
      action: 'receivable.payment_posted',
      objectType: 'receivable_payment',
      objectId: paymentId,
      outcome: 'success',
      ...(normalized.approvalId === null ? {} : { approvalId: normalized.approvalId }),
      correlationId: normalized.idempotencyKey,
      after: {
        paymentId,
        paymentNo,
        customerId: normalized.customerId,
        journalId: insertedJournalId,
        collectionContext: normalized.collectionContext,
        locationId: normalized.locationId,
        cashSessionId,
        overpaymentOutcome: normalized.overpaymentOutcome,
        totalTenderedMinor: totals.totalTenderedMinor.units.toString(10),
        cashChangeMinor: totals.cashChangeMinor.units.toString(10),
        totalAllocatedMinor: totals.totalAllocatedMinor.units.toString(10),
        allocationCount: normalized.allocations.length,
        crossOriginCollection: new Set([...invoices.values()].map((invoice) => invoice.originLocationId)).size > 1,
        policySnapshotHash,
        receivedAt: normalized.receivedAt,
        recordedAt: storedPayment.recorded_at,
        approvalId: normalized.approvalId,
        idempotencyKey: normalized.idempotencyKey,
      },
    });

    return {
      paymentId,
      paymentNo,
      journalId: insertedJournalId,
      replay: false,
      totalTenderedMinor: totals.totalTenderedMinor.units.toString(10),
      cashChangeMinor: totals.cashChangeMinor.units.toString(10),
      totalAllocatedMinor: totals.totalAllocatedMinor.units.toString(10),
      outstandingByReceivableId: outstandingAfterCommit(db, normalized.allocations.map((allocation) => allocation.receivableId)),
    };
  });

  return Object.freeze({ ...posted, replay: requestState === 'replay' });
}


export interface ReverseReceivablePaymentInput {
  readonly reason: string;
  readonly mirrorOriginalTenders: true;
  readonly collectionContext: 'counter' | 'backoffice';
  readonly locationId: number;
  readonly deviceId: string;
  readonly cashSessionId?: number | null;
  readonly approvalId?: string | null;
  readonly approvalCode?: string | null;
  readonly idempotencyKey: string;
}

export interface ReceivableReversalTenderResult {
  readonly lineNo: number;
  readonly channelCode: string;
  readonly custody: ChannelCustody;
  readonly bankId: number | null;
  readonly grossMinor: string;
  readonly changeMinor: string;
  readonly settlementBankId: number | null;
  readonly settlementReference: string | null;
}

export interface ReverseReceivablePaymentResult {
  readonly reversalPaymentId: string;
  readonly reversalPaymentNo: string;
  readonly reversedPaymentId: string;
  readonly journalId: string;
  readonly replay: boolean;
  readonly totalTenderedMinor: string;
  readonly cashChangeMinor: string;
  readonly totalAllocatedMinor: string;
  readonly outstandingByReceivableId: Readonly<Record<string, string>>;
  readonly tenders: readonly ReceivableReversalTenderResult[];
}

interface NormalizedReversalInput {
  readonly reason: string;
  readonly mirrorOriginalTenders: true;
  readonly collectionContext: 'counter' | 'backoffice';
  readonly locationId: number;
  readonly deviceId: string;
  readonly cashSessionId: number | null;
  readonly receivedAt: string;
  readonly approvalId: string | null;
  readonly approvalCode: string | null;
  readonly idempotencyKey: string;
}

interface OriginalPaymentTender {
  readonly lineNo: number;
  readonly channelCode: string;
  readonly custody: ChannelCustody;
  readonly bankId: number | null;
  readonly grossMinor: bigint;
  readonly changeMinor: bigint;
  readonly settlementBankId: number | null;
  readonly settlementReference: string | null;
}

interface OriginalPaymentAllocation {
  readonly receivableId: string;
  readonly amountMinor: bigint;
  readonly originLocationId: number;
}

interface OriginalPaymentPlan {
  readonly paymentId: string;
  readonly paymentNo: string;
  readonly customerId: string;
  readonly collectionContext: 'counter' | 'backoffice';
  readonly journalId: string;
  readonly totalAllocatedMinor: bigint;
  readonly tenders: readonly OriginalPaymentTender[];
  readonly allocations: readonly OriginalPaymentAllocation[];
}

const REVERSAL_INPUT_KEYS = new Set(['reason', 'mirrorOriginalTenders', 'collectionContext', 'locationId', 'deviceId', 'cashSessionId', 'approvalId', 'approvalCode', 'idempotencyKey']);

function normalizeReversalInput(input: ReverseReceivablePaymentInput): NormalizedReversalInput {
  if (typeof input !== 'object' || input === null) throw new TypeError('receivable payment reversal input must be object');
  assertNoUnknownKeys(input, REVERSAL_INPUT_KEYS, 'receivable payment reversal input');
  assertText(input.reason, 'reason', 500);
  if (input.mirrorOriginalTenders !== true) throw new Error('mirrorOriginalTenders must be true; custom reversal tenders are forbidden');
  if (input.collectionContext !== 'counter' && input.collectionContext !== 'backoffice') throw new TypeError('collectionContext invalid');
  assertPositiveId(input.locationId, 'locationId');
  assertText(input.deviceId, 'deviceId');
  if (input.cashSessionId !== undefined && input.cashSessionId !== null) assertPositiveId(input.cashSessionId, 'cashSessionId');
  assertText(input.idempotencyKey, 'idempotencyKey', 180);
  return Object.freeze({
    reason: input.reason.trim(),
    mirrorOriginalTenders: true,
    collectionContext: input.collectionContext,
    locationId: input.locationId,
    deviceId: input.deviceId,
    cashSessionId: input.cashSessionId ?? null,
    receivedAt: new Date().toISOString().slice(0, 10),
    approvalId: optionalText(input.approvalId, 'approvalId', 200),
    approvalCode: optionalText(input.approvalCode, 'approvalCode', 32),
    idempotencyKey: input.idempotencyKey,
  });
}

function readBigMany(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Array<Record<string, unknown>> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as Array<Record<string, unknown>>;
}

function nullableId(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function readReversalTarget(db: DatabaseSync, paymentId: string): OriginalPaymentPlan {
  assertText(paymentId, 'paymentId');
  const row = readBigOne(db, `
    SELECT id, payment_no, customer_id, document_kind, collection_context, journal_id, total_allocated_minor
    FROM receivable_payment_documents WHERE id = ?
  `, paymentId);
  if (!row) throw new Error('receivable payment not found');
  if (String(row.document_kind) !== 'payment') throw new Error('reversal target must be an original payment');
  const existing = db.prepare("SELECT id FROM receivable_payment_documents WHERE reversal_of_payment_id = ? AND document_kind = 'reversal'").get(paymentId) as { id: string } | undefined;
  if (existing) throw new Error('receivable payment already reversed');
  const tenders = readBigMany(db, `
    SELECT line_no, channel_code, custody, bank_id, gross_minor, change_minor, settlement_bank_id, settlement_reference
    FROM receivable_payment_tenders WHERE payment_document_id = ? ORDER BY line_no
  `, paymentId).map((tender) => Object.freeze({
    lineNo: Number(tender.line_no),
    channelCode: String(tender.channel_code),
    custody: String(tender.custody) as ChannelCustody,
    bankId: nullableId(tender.bank_id),
    grossMinor: exactSqliteBigInt(tender.gross_minor, 'original tender gross'),
    changeMinor: exactSqliteBigInt(tender.change_minor, 'original tender change'),
    settlementBankId: nullableId(tender.settlement_bank_id),
    settlementReference: tender.settlement_reference === null || tender.settlement_reference === undefined ? null : String(tender.settlement_reference),
  }));
  const allocations = readBigMany(db, `
    SELECT receivable_id, amount_minor, origin_location_id FROM receivable_payment_allocations
    WHERE payment_document_id = ? AND allocation_type = 'payment' ORDER BY line_no
  `, paymentId).map((allocation) => Object.freeze({
    receivableId: String(allocation.receivable_id),
    amountMinor: exactSqliteBigInt(allocation.amount_minor, 'original allocation amount'),
    originLocationId: Number(allocation.origin_location_id),
  }));
  if (tenders.length === 0 || allocations.length === 0) throw new Error('original payment facts incomplete');
  return Object.freeze({
    paymentId,
    paymentNo: String(row.payment_no),
    customerId: String(row.customer_id),
    collectionContext: String(row.collection_context) as 'counter' | 'backoffice',
    journalId: String(row.journal_id),
    totalAllocatedMinor: exactSqliteBigInt(row.total_allocated_minor, 'original allocated total'),
    tenders: Object.freeze(tenders),
    allocations: Object.freeze(allocations),
  });
}

interface MirroredReversalTender {
  readonly lineNo: number;
  readonly channelCode: string;
  readonly custody: ChannelCustody;
  readonly bankId: number | null;
  readonly grossMinor: bigint;
  readonly settlementBankId: number | null;
}

function mirrorOriginalTendersForReversal(original: OriginalPaymentPlan): readonly MirroredReversalTender[] {
  let lineNo = 0;
  const mirrored: MirroredReversalTender[] = [];
  for (const tender of original.tenders) {
    const netMinor = tender.grossMinor - tender.changeMinor;
    if (netMinor < 0n) throw new Error('original payment tender facts are inconsistent');
    if (netMinor === 0n) continue;
    lineNo += 1;
    mirrored.push(Object.freeze({ lineNo, channelCode: tender.channelCode, custody: tender.custody, bankId: tender.bankId, grossMinor: netMinor, settlementBankId: tender.settlementBankId }));
  }
  const total = mirrored.reduce((sum, tender) => sum + tender.grossMinor, 0n);
  if (total !== original.totalAllocatedMinor || mirrored.length === 0) throw new Error('original payment net tender facts are inconsistent');
  return Object.freeze(mirrored);
}

function reversalOperationPayload(paymentId: string, input: NormalizedReversalInput): Record<string, unknown> {
  return {
    targetPaymentId: paymentId,
    reason: input.reason,
    mirrorOriginalTenders: input.mirrorOriginalTenders,
    collectionContext: input.collectionContext,
    locationId: input.locationId,
    deviceId: input.deviceId,
    cashSessionId: input.cashSessionId,
  };
}

function buildReversalApprovalPayload(input: NormalizedReversalInput, target: OriginalPaymentPlan, actorUserId: string, inputHash: string): Record<string, unknown> {
  return {
    actionType: 'piutang.payment.reverse',
    version: 'receivable-payment-reversal-v1',
    paymentId: target.paymentId,
    customerId: target.customerId,
    collectionContext: input.collectionContext,
    locationId: input.locationId,
    deviceId: input.deviceId,
    actorUserId,
    totalAllocatedMinor: target.totalAllocatedMinor.toString(10),
    inputHash,
  };
}

export function receivablePaymentReversalApprovalPayload(db: DatabaseSync, paymentId: string, input: ReverseReceivablePaymentInput, actorUserId: string): Record<string, unknown> {
  const normalized = normalizeReversalInput(input);
  const target = readReversalTarget(db, paymentId);
  return buildReversalApprovalPayload(normalized, target, actorUserId, canonicalPayloadHash(reversalOperationPayload(paymentId, normalized)));
}

function reversalTenderResult(tender: MirroredReversalTender): ReceivableReversalTenderResult {
  return Object.freeze({
    lineNo: tender.lineNo,
    channelCode: tender.channelCode,
    custody: tender.custody,
    bankId: tender.bankId,
    grossMinor: tender.grossMinor.toString(10),
    changeMinor: '0',
    settlementBankId: tender.settlementBankId,
    settlementReference: null,
  });
}

function validateReversalCashSession(db: DatabaseSync, input: NormalizedReversalInput, requiresDrawer: boolean): number | null {
  if (input.collectionContext === 'backoffice') {
    if (input.cashSessionId !== null) throw new Error('backoffice reversal cannot use drawer session');
    return null;
  }
  if (input.cashSessionId !== null) {
    const session = openDrawerSessionRow(db, input.cashSessionId);
    if (Number(session.location_id) !== input.locationId) throw new Error('drawer session location mismatch');
    if (String(session.device_id) !== input.deviceId) throw new Error('drawer session device mismatch');
    return input.cashSessionId;
  }
  if (requiresDrawer) throw new Error('open drawer session required for cash reversal');
  return null;
}

export function reverseReceivablePayment(
  db: DatabaseSync,
  paymentId: string,
  input: ReverseReceivablePaymentInput,
  actorContext: ActorContext,
): ReverseReceivablePaymentResult {
  const normalized = normalizeReversalInput(input);
  if (typeof actorContext !== 'object' || actorContext === null) throw new TypeError('actor context is required');
  if (normalized.collectionContext === 'counter' && actorContext.deviceType !== 'counter') throw new Error('counter receivable payment reversal requires a counter device');
  if (normalized.collectionContext === 'backoffice' && actorContext.deviceType === 'counter') throw new Error('backoffice receivable payment reversal requires a non-counter device');
  if (actorContext.deviceId !== normalized.deviceId) throw new Error('reversal device does not match actor device');
  if (actorContext.locationId !== null && actorContext.locationId !== normalized.locationId) throw new Error('reversal location does not match actor location');
  if (normalized.collectionContext === 'counter' && actorContext.locationId !== normalized.locationId) throw new Error('reversal location does not match actor location');
  if ((normalized.approvalId === null) !== (normalized.approvalCode === null)) throw new Error('approval evidence incomplete');

  const access = requireCapability(db, actorContext, 'piutang.payment.reverse', { locationId: normalized.locationId });
  if (!access.allowed) throw new Error('access denied');

  const { approvalCode: _approvalCodeForEvidence, receivedAt: _serverDerivedReceivedAt, ...idempotentInput } = normalized;
  const idempotencyPayload = { op: 'receivable-payment-reversal', actorUserId: actorContext.userId, targetPaymentId: paymentId, input: idempotentInput };
  const requestState = classifyPostingRequest(db, normalized.idempotencyKey, idempotencyPayload);
  if (requestState === 'conflict') throw new Error('idempotency key conflict');

  const targetOutsideTransaction = requestState === 'replay' ? null : readReversalTarget(db, paymentId);
  if (targetOutsideTransaction !== null && targetOutsideTransaction.collectionContext !== normalized.collectionContext) throw new Error('reversal collection context must match original payment');
  const operationPayload = reversalOperationPayload(paymentId, normalized);
  const reversalInputHash = canonicalPayloadHash(operationPayload);
  const reversalPolicy = requestState === 'replay' || targetOutsideTransaction === null
    ? { decision: 'allow' as const, ruleId: null, reason: 'reversal replay does not create a new business effect' }
    : evaluateActionPolicy(db, actorContext, 'piutang.payment.reverse', { locationId: normalized.locationId, amountMinor: targetOutsideTransaction.totalAllocatedMinor });
  if (requestState !== 'replay' && reversalPolicy.decision === 'deny') throw new Error('reversal policy blocked');
  if (requestState !== 'replay' && reversalPolicy.decision === 'require-approval' && normalized.approvalId === null) throw new Error('approval required');

  const approvalPayloadValue = targetOutsideTransaction === null ? {} : buildReversalApprovalPayload(normalized, targetOutsideTransaction, actorContext.userId, reversalInputHash);
  let approvalConsumeInput = null as null | { approvalId: string; code: string; actionType: string; payload: Record<string, unknown>; actor: ActorContext; idempotencyKey: string };
  if (normalized.approvalId !== null && normalized.approvalCode !== null && targetOutsideTransaction !== null) {
    assertApprovalActorBinding(db, actorContext, normalized.approvalId);
    approvalConsumeInput = { approvalId: normalized.approvalId, code: normalized.approvalCode, actionType: 'piutang.payment.reverse', payload: approvalPayloadValue, actor: actorContext, idempotencyKey: `${normalized.idempotencyKey}:approval` };
    if (requestState === 'absent') validateApprovalForConsumption(db, approvalConsumeInput);
  }

  const posted = executePosting(db, normalized.idempotencyKey, idempotencyPayload, () => {
    const target = readReversalTarget(db, paymentId);
    if (target.collectionContext !== normalized.collectionContext) throw new Error('reversal collection context must match original payment');
    const mirroredTenders = mirrorOriginalTendersForReversal(target);
    const requiresDrawer = target.tenders.some((tender) => tender.custody === 'cash_drawer' || tender.changeMinor > 0n);
    const cashSessionId = validateReversalCashSession(db, normalized, requiresDrawer);
    if (approvalConsumeInput !== null) consumeApproval(db, approvalConsumeInput);

    const reversalPaymentId = `rprev_${randomUUID()}`;
    const reversalPaymentNo = `PTG-R-${randomUUID()}`;
    const policySnapshot = {
      schema: 'receivable-payment-reversal-policy-v1',
      collectionContext: normalized.collectionContext,
      mirrorOriginalTenders: true,
      reversalPolicy: {
        decision: reversalPolicy.decision,
        ruleId: reversalPolicy.ruleId,
        requiresApproval: reversalPolicy.decision === 'require-approval',
        amountMinor: target.totalAllocatedMinor.toString(10),
        locationId: normalized.locationId,
      },
      drawerPolicy: { cashDrawerRequired: requiresDrawer, ...(cashSessionId === null ? {} : { cashSessionId }), decision: requiresDrawer && cashSessionId === null ? 'deny' : 'allow' },
      approvalId: normalized.approvalId,
      policyVersionHash: canonicalPayloadHash({ schema: 'receivable-payment-reversal-policy-v1', actionType: 'piutang.payment.reverse', mirrorOriginalTenders: true }),
      inputHash: reversalInputHash,
      evaluatedAt: new Date().toISOString(),
    };
    const policySnapshotHash = canonicalPayloadHash(policySnapshot);
    const journal = buildReceivablePaymentReversalJournalLines({
      locationId: normalized.locationId,
      cashSessionId,
      tenders: target.tenders.map((tender) => ({
        channelCode: tender.channelCode,
        custody: tender.custody,
        grossMinor: tender.grossMinor,
        changeMinor: tender.changeMinor,
        ...((tender.settlementBankId ?? tender.bankId) === null ? {} : { bankId: (tender.settlementBankId ?? tender.bankId) as number }),
      })),
      allocations: target.allocations.map((allocation) => ({
        receivableId: allocation.receivableId,
        amountMinor: allocation.amountMinor,
        counterpartyType: 'customer',
        counterpartyId: target.customerId,
        originLocationId: allocation.originLocationId,
      })),
    });

    let insertedJournalId: string | null = null;
    const journalResult = postBusinessDocument(db, {
      sourceType: 'receivable_payment_reversal',
      sourceId: `receivable_payment_reversal:${reversalPaymentId}`,
      sourceEventVersion: 1,
      documentDate: normalized.receivedAt,
      idempotencyKey: normalized.idempotencyKey,
      actor: actorContext,
      ...(normalized.approvalId === null ? {} : { approvalId: normalized.approvalId }),
      reversalOf: target.journalId,
      payload: {
        schema: 'receivable-payment-reversal-v1',
        reversalPaymentId,
        reversalPaymentNo,
        reversedPaymentId: target.paymentId,
        reversedPaymentNo: target.paymentNo,
        reversedJournalId: target.journalId,
        customerId: target.customerId,
        collectionContext: normalized.collectionContext,
        locationId: normalized.locationId,
        deviceId: normalized.deviceId,
        cashSessionId,
        receivedAt: normalized.receivedAt,
        mirrorOriginalTenders: true,
        tenders: mirroredTenders.map((tender) => ({
          channelCode: tender.channelCode,
          custody: tender.custody,
          bankId: tender.bankId,
          settlementBankId: tender.settlementBankId,
          grossMinor: tender.grossMinor.toString(10),
          changeMinor: '0',
          settlementReference: null,
        })),
        allocations: target.allocations.map((allocation) => ({ receivableId: allocation.receivableId, amountMinor: allocation.amountMinor.toString(10) })),
        operationPayload,
        approvalId: normalized.approvalId,
        policySnapshotHash,
      },
      lines: [...journal.lines],
      reason: normalized.reason,
      memo: `reversal of receivable payment ${target.paymentNo}`,
      businessWrite: (journalId) => {
        insertedJournalId = journalId;
        db.prepare(`
          INSERT INTO receivable_payment_documents(
            id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at,
            location_id, device_id, cash_session_id, overpayment_outcome,
            payment_policy_snapshot_json, payment_policy_snapshot_hash,
            total_tendered_minor, cash_change_minor, total_allocated_minor,
            settlement_reference, reason, approval_id, journal_id,
            actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
          ) VALUES (?, ?, ?, 'reversal', ?, ?, ?, ?, ?, ?, 'none', ?, ?, ?, 0, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          reversalPaymentId,
          reversalPaymentNo,
          target.customerId,
          target.paymentId,
          normalized.collectionContext,
          normalized.receivedAt,
          normalized.locationId,
          normalized.deviceId,
          cashSessionId,
          JSON.stringify(policySnapshot),
          policySnapshotHash,
          target.totalAllocatedMinor,
          target.totalAllocatedMinor,
          normalized.reason,
          normalized.approvalId,
          journalId,
          actorContext.userId,
          actorContext.sessionId,
          actorContext.deviceId,
          actorContext.locationId,
          normalized.idempotencyKey,
        );

        const insertTender = db.prepare(`
          INSERT INTO receivable_payment_tenders(
            id, payment_document_id, line_no, channel_code, custody, bank_id, gross_minor,
            change_minor, settlement_bank_id, settlement_reference, settlement_status, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, 'unverified', ?)
        `);
        for (const tender of mirroredTenders) {
          insertTender.run(
            `rprt_${randomUUID()}`,
            reversalPaymentId,
            tender.lineNo,
            tender.channelCode,
            tender.custody,
            tender.bankId,
            tender.grossMinor,
            tender.settlementBankId,
            `${normalized.idempotencyKey}:tender:${tender.lineNo}`,
          );
        }

        const insertAllocation = db.prepare(`
          INSERT INTO receivable_payment_allocations(
            id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor,
            origin_location_id, journal_line_no, idempotency_key
          ) VALUES (?, ?, ?, ?, 'reversal', ?, ?, ?, ?)
        `);
        target.allocations.forEach((allocation, index) => {
          insertAllocation.run(
            `rpra_${randomUUID()}`,
            reversalPaymentId,
            index + 1,
            allocation.receivableId,
            allocation.amountMinor,
            allocation.originLocationId,
            journal.allocationJournalLineNumbers[index],
            `${normalized.idempotencyKey}:allocation:${index + 1}`,
          );
        });
      },
    });
    if (journalResult.replay || insertedJournalId === null) throw new Error('receivable payment reversal journal evidence missing');

    const storedReversal = db.prepare('SELECT recorded_at FROM receivable_payment_documents WHERE id = ?').get(reversalPaymentId) as { recorded_at: string };
    writeAuditEvent(db, {
      actor: actorContext,
      action: 'receivable.payment_reversed',
      objectType: 'receivable_payment',
      objectId: reversalPaymentId,
      outcome: 'success',
      ...(normalized.approvalId === null ? {} : { approvalId: normalized.approvalId }),
      correlationId: normalized.idempotencyKey,
      after: {
        reversalPaymentId,
        reversalPaymentNo,
        reversedPaymentId: target.paymentId,
        reversedPaymentNo: target.paymentNo,
        customerId: target.customerId,
        journalId: insertedJournalId,
        reversedJournalId: target.journalId,
        collectionContext: normalized.collectionContext,
        locationId: normalized.locationId,
        cashSessionId,
        totalTenderedMinor: target.totalAllocatedMinor.toString(10),
        cashChangeMinor: '0',
        totalAllocatedMinor: target.totalAllocatedMinor.toString(10),
        allocationCount: target.allocations.length,
        reason: normalized.reason,
        policySnapshotHash,
        receivedAt: normalized.receivedAt,
        recordedAt: storedReversal.recorded_at,
        approvalId: normalized.approvalId,
        idempotencyKey: normalized.idempotencyKey,
      },
    });

    return {
      reversalPaymentId,
      reversalPaymentNo,
      reversedPaymentId: target.paymentId,
      journalId: insertedJournalId,
      replay: false,
      totalTenderedMinor: target.totalAllocatedMinor.toString(10),
      cashChangeMinor: '0',
      totalAllocatedMinor: target.totalAllocatedMinor.toString(10),
      outstandingByReceivableId: outstandingAfterCommit(db, target.allocations.map((allocation) => allocation.receivableId)),
      tenders: mirroredTenders.map(reversalTenderResult),
    };
  });

  return Object.freeze({ ...posted, replay: requestState === 'replay' });
}
