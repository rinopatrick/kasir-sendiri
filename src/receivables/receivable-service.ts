import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { postBusinessDocument } from '../accounting/journal-service.ts';
import type { ChannelCustody } from '../accounting/types.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { moneyMinorFromUnits } from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { classifyPostingRequest, executePosting } from '../posting.ts';
import { calculatePaymentTotals } from './allocation.ts';
import { buildReceivablePaymentJournalLines } from './payment-journal.ts';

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

const INPUT_KEYS = new Set(['customerId', 'collectionContext', 'locationId', 'deviceId', 'cashSessionId', 'receivedAt', 'tenders', 'allocations', 'overpaymentOutcome', 'settlementReference', 'reason', 'idempotencyKey']);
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
  const today = new Date().toISOString().slice(0, 10);
  if (receivedAt > today) throw new Error('receivedAt cannot be in the future');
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
    JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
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
    const row = readBigOne(db, 'SELECT outstanding_minor FROM receivable_outstanding_derived WHERE receivable_id = ?', receivableId);
    if (!row) throw new Error('receivable outstanding evidence missing');
    result[receivableId] = exactSqliteBigInt(row.outstanding_minor, 'outstanding minor').toString(10);
  }
  return result;
}

export function postReceivablePayment(
  db: DatabaseSync,
  input: PostReceivablePaymentInput,
  actorContext: ActorContext,
): PostReceivablePaymentResult {
  const normalized = normalizeInput(input);
  if (typeof actorContext !== 'object' || actorContext === null) throw new TypeError('actor context is required');
  if (normalized.collectionContext === 'backoffice') throw new Error('backoffice receivable payment is not active in V1 core');
  if (actorContext.deviceType !== 'counter') throw new Error('counter receivable payment requires a counter device');
  if (actorContext.deviceId !== normalized.deviceId) throw new Error('payment device does not match actor device');
  if (actorContext.locationId !== normalized.locationId) throw new Error('payment location does not match actor location');

  const access = requireCapability(db, actorContext, 'piutang.payment.create', { locationId: normalized.locationId });
  if (!access.allowed) throw new Error('access denied');

  const idempotencyPayload = { op: 'receivable-payment', actorUserId: actorContext.userId, input: normalized };
  const requestState = classifyPostingRequest(db, normalized.idempotencyKey, idempotencyPayload);
  if (requestState === 'conflict') throw new Error('idempotency key conflict');

  const posted = executePosting(db, normalized.idempotencyKey, idempotencyPayload, () => {
    const plans = tenderPlans(db, normalized);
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

    const paymentId = `rpay_${randomUUID()}`;
    const paymentNo = `PTG-${randomUUID()}`;
    const policySnapshot = {
      schema: 'receivable-payment-core-policy-v1',
      collectionContext: normalized.collectionContext,
      overpaymentOutcome: normalized.overpaymentOutcome,
      cashChangeRule: 'counter_open_drawer_only',
      depositOverpayment: 'rejected_v1',
      backofficePayments: 'inactive_v1_core',
      multiTenderEnabled: true,
      drawerRequired: requiresDrawer,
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
      payload: paymentPayload(normalized, plans, paymentId, paymentNo, policySnapshotHash),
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
            settlement_reference, reason, journal_id,
            actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
          ) VALUES (?, ?, ?, 'payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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

    writeAuditEvent(db, {
      actor: actorContext,
      action: 'receivable.payment_posted',
      objectType: 'receivable_payment',
      objectId: paymentId,
      outcome: 'success',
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
