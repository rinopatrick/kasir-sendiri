import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { multiplyExactDecimal, parseExactDecimal } from '../lib/exact-number.ts';
import { transacted } from '../posting.ts';
import { expectedDrawerCashComponentsMinor } from '../payments.ts';
import { postBusinessDocument } from './journal-service.ts';
import type { JournalLineInput } from './types.ts';
import { buildDrawerVarianceJournalLines } from './posting-rules.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

export interface DrawerVarianceDecisionInput {
  cashSessionId: number;
  decision: 'accept_short' | 'accept_over' | 'no_variance';
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
  supersedesDecisionId?: string;
}

export interface DrawerVarianceExceptionView {
  cashSessionId: number;
  locationId: number;
  expectedMinor: string;
  countedMinor: string;
  varianceMinor: string;
  closedAt: string;
}

const ACCESS_DENIED = 'access denied';
const ACTION_TYPE = 'accounting.drawer_variance_decision';

function assertText(value: unknown, name: string, max = 500): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertId(value: unknown, name: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${name} must be a positive integer`);
}

function exactMinorUnits(value: number, label: string): bigint {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite`);
  const scaled = multiplyExactDecimal(parseExactDecimal(value), parseExactDecimal(100));
  if (scaled.scale !== 0) throw new Error(`stored money ${label} is not exact minor-unit representable`);
  return scaled.coefficient;
}

function drawerMinorEvidence(value: unknown, label: string, retired: boolean): bigint {
  return retired ? exactBigInt(value, label) : exactMinorUnits(Number(value), label);
}

export interface CashSessionJournalReconciliation {
  cashSessionId: number;
  locationId: number;
  status: 'matched' | 'discrepancy';
  openingFloatMinor: string;
  expectedCashMinor: string;
  operationalMovementMinor: string;
  journalCashNetMinor: string;
  varianceCashNetMinor: string;
  operationalJournalCashNetMinor: string;
  discrepancyMinor: string;
  discrepancies: Array<{ code: string; message: string; operationalMinor: string; journalMinor: string }>;
}

function cashJournalNetMinor(db: DatabaseSync, cashSessionId: number): bigint {
  const statement = db.prepare(`
    SELECT COALESCE(SUM(debit_minor - credit_minor), 0) AS net
    FROM accounting_journal_lines
    WHERE cash_session_id = ? AND account_code_snapshot = '1000'
  `);
  statement.setReadBigInts(true);
  const row = statement.get(cashSessionId) as { net: bigint };
  return row.net;
}

function cashJournalNetBySourceType(db: DatabaseSync, cashSessionId: number): Map<string, bigint> {
  const statement = db.prepare(`
    SELECT e.source_type AS sourceType, COALESCE(SUM(l.debit_minor - l.credit_minor), 0) AS net
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    WHERE l.cash_session_id = ? AND l.account_code_snapshot = '1000'
    GROUP BY e.source_type
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(cashSessionId) as Array<{ sourceType: string; net: bigint }>;
  return new Map(rows.map((row) => [row.sourceType, row.net]));
}

function sourceNet(nets: ReadonlyMap<string, bigint>, sourceType: string): bigint {
  return nets.get(sourceType) ?? 0n;
}

export function reconcileCashSessionJournal(db: DatabaseSync, cashSessionId: number): CashSessionJournalReconciliation {
  assertId(cashSessionId, 'cashSessionId');
  const session = db.prepare('SELECT location_id AS locationId FROM cash_sessions WHERE id = ?').get(cashSessionId) as { locationId: number } | undefined;
  if (!session) throw new Error('drawer session not found');
  const components = expectedDrawerCashComponentsMinor(db, cashSessionId);
  const openingFloatMinor = components.openingFloatMinor;
  const expectedCashMinor = components.expectedMinor;
  const operationalMovementMinor = components.movementMinor;
  const journalCashNetMinor = cashJournalNetMinor(db, cashSessionId);
  const journalNets = cashJournalNetBySourceType(db, cashSessionId);
  const varianceCashNetMinor = sourceNet(journalNets, 'drawer_variance');
  const operationalJournalCashNetMinor = journalCashNetMinor - varianceCashNetMinor;
  const discrepancyMinor = operationalMovementMinor - operationalJournalCashNetMinor;
  const discrepancies: Array<{ code: string; message: string; operationalMinor: string; journalMinor: string }> = [];
  const checkComponent = (code: string, message: string, operationalMinor: bigint, journalMinor: bigint): void => {
    if (operationalMinor === journalMinor) return;
    discrepancies.push({
      code,
      message,
      operationalMinor: operationalMinor.toString(10),
      journalMinor: journalMinor.toString(10),
    });
  };
  checkComponent(
    'sale_cash_journal_mismatch',
    'sale cash tender net of sale cash change does not match sale journal cash lines for this session; inspect the sale posting journal or missing sale journal evidence',
    components.saleCashEffectMinor,
    sourceNet(journalNets, 'sale'),
  );
  checkComponent(
    'receivable_payment_cash_journal_mismatch',
    'counter receivable payment cash effect does not match receivable payment journal cash lines for this session; inspect payment tenders and journal dimensions',
    components.receivablePaymentCashEffectMinor,
    sourceNet(journalNets, 'receivable_payment'),
  );
  checkComponent(
    'receivable_reversal_cash_journal_mismatch',
    'counter receivable reversal cash effect does not match reversal journal cash lines for this session; inspect reversal-session attribution and original tender inversion',
    components.receivableReversalCashEffectMinor,
    sourceNet(journalNets, 'receivable_payment_reversal'),
  );
  const returnOperationalMinor = components.refundCashEffectMinor + components.salesReturnReversalCashEffectMinor;
  const returnJournalMinor = sourceNet(journalNets, 'sales_return') + sourceNet(journalNets, 'sales_return_refund_clearing');
  checkComponent(
    'sales_return_cash_journal_mismatch',
    'drawer cash effects from refund and sales-return reversal facts do not match sales-return journal cash lines; inspect return/refund settlement journals without modifying operational refund facts',
    returnOperationalMinor,
    returnJournalMinor,
  );
  const classifiedJournalMinor = sourceNet(journalNets, 'sale')
    + sourceNet(journalNets, 'receivable_payment')
    + sourceNet(journalNets, 'receivable_payment_reversal')
    + returnJournalMinor;
  const unclassifiedJournalMinor = operationalJournalCashNetMinor - classifiedJournalMinor;
  checkComponent(
    'unclassified_cash_journal_lines',
    'cash account 1000 contains session-dimensional journal lines outside recognized operational source types; classify or correct those journal lines before relying on drawer reconciliation',
    0n,
    unclassifiedJournalMinor,
  );
  return {
    cashSessionId,
    locationId: session.locationId,
    status: discrepancies.length === 0 && discrepancyMinor === 0n ? 'matched' : 'discrepancy',
    openingFloatMinor: openingFloatMinor.toString(10),
    expectedCashMinor: expectedCashMinor.toString(10),
    operationalMovementMinor: operationalMovementMinor.toString(10),
    journalCashNetMinor: journalCashNetMinor.toString(10),
    varianceCashNetMinor: varianceCashNetMinor.toString(10),
    operationalJournalCashNetMinor: operationalJournalCashNetMinor.toString(10),
    discrepancyMinor: discrepancyMinor.toString(10),
    discrepancies,
  };
}

export interface ReceivableJournalReconciliationRow {
  customerId: string;
  originLocationId: number;
  status: 'matched' | 'discrepancy';
  operationalOutstandingMinor: string;
  journalBalanceMinor: string;
  discrepancyMinor: string;
}

export interface ReceivableJournalReconciliation {
  status: 'matched' | 'discrepancy';
  unassignedJournalEvidence: { lineCount: number; netMinor: string };
  rows: ReceivableJournalReconciliationRow[];
  discrepancies: Array<ReceivableJournalReconciliationRow & { code: string; message: string }>;
}

function exactBigInt(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`${label} is not exact integer minor evidence`);
}

function operationalReceivableRows(db: DatabaseSync): Map<string, { customerId: string; originLocationId: number; amountMinor: bigint }> {
  const statement = db.prepare(`
    SELECT rd.customer_id AS customerId, rd.origin_location_id AS originLocationId,
      SUM(rd.initial_outstanding_minor - COALESCE(alloc.allocated_minor, 0) - COALESCE(cancel.cancelled_amount_minor, 0)) AS amountMinor
    FROM receivable_documents rd
    LEFT JOIN (
      SELECT receivable_id, SUM(CASE WHEN allocation_type = 'payment' THEN amount_minor ELSE -amount_minor END) AS allocated_minor
      FROM receivable_payment_allocations
      GROUP BY receivable_id
    ) alloc ON alloc.receivable_id = rd.id
    LEFT JOIN receivable_document_cancellations cancel ON cancel.receivable_id = rd.id
    GROUP BY rd.customer_id, rd.origin_location_id
  `);
  statement.setReadBigInts(true);
  const rows = statement.all() as Array<Record<string, unknown>>;
  const result = new Map<string, { customerId: string; originLocationId: number; amountMinor: bigint }>();
  for (const row of rows) {
    const customerId = String(row.customerId);
    const originLocationId = Number(row.originLocationId);
    result.set(`${customerId}:${originLocationId}`, {
      customerId,
      originLocationId,
      amountMinor: exactBigInt(row.amountMinor, 'operational receivable outstanding'),
    });
  }
  return result;
}

function journalReceivableRows(db: DatabaseSync): Map<string, { customerId: string; originLocationId: number; amountMinor: bigint }> {
  const statement = db.prepare(`
    SELECT counterparty_id AS customerId, origin_location_id AS originLocationId,
      SUM(debit_minor - credit_minor) AS amountMinor
    FROM accounting_journal_lines
    WHERE account_code_snapshot = '1100'
      AND counterparty_type = 'customer'
      AND counterparty_id IS NOT NULL
      AND origin_location_id IS NOT NULL
    GROUP BY counterparty_id, origin_location_id
  `);
  statement.setReadBigInts(true);
  const rows = statement.all() as Array<Record<string, unknown>>;
  const result = new Map<string, { customerId: string; originLocationId: number; amountMinor: bigint }>();
  for (const row of rows) {
    const customerId = String(row.customerId);
    const originLocationId = Number(row.originLocationId);
    result.set(`${customerId}:${originLocationId}`, {
      customerId,
      originLocationId,
      amountMinor: exactBigInt(row.amountMinor, 'journal receivable balance'),
    });
  }
  return result;
}

function unassignedReceivableJournalEvidence(db: DatabaseSync): { lineCount: number; netMinor: bigint } {
  const statement = db.prepare(`
    SELECT COUNT(*) AS lineCount, COALESCE(SUM(debit_minor - credit_minor), 0) AS netMinor
    FROM accounting_journal_lines
    WHERE account_code_snapshot = '1100'
      AND (
        counterparty_type IS NULL OR counterparty_type <> 'customer'
        OR counterparty_id IS NULL OR origin_location_id IS NULL
      )
  `);
  statement.setReadBigInts(true);
  const row = statement.get() as { lineCount: bigint; netMinor: bigint };
  return { lineCount: Number(row.lineCount), netMinor: row.netMinor };
}

export function reconcileReceivablesJournal(db: DatabaseSync): ReceivableJournalReconciliation {
  const operational = operationalReceivableRows(db);
  const journal = journalReceivableRows(db);
  const keys = [...new Set([...operational.keys(), ...journal.keys()])].sort();
  const rows = keys.map((key) => {
    const operationalRow = operational.get(key);
    const journalRow = journal.get(key);
    const customerId = operationalRow?.customerId ?? journalRow?.customerId;
    const originLocationId = operationalRow?.originLocationId ?? journalRow?.originLocationId;
    if (customerId === undefined || originLocationId === undefined) throw new Error('receivable reconciliation key lacks dimensions');
    const operationalMinor = operationalRow?.amountMinor ?? 0n;
    const journalMinor = journalRow?.amountMinor ?? 0n;
    const discrepancyMinor = operationalMinor - journalMinor;
    return {
      customerId,
      originLocationId,
      status: discrepancyMinor === 0n ? 'matched' as const : 'discrepancy' as const,
      operationalOutstandingMinor: operationalMinor.toString(10),
      journalBalanceMinor: journalMinor.toString(10),
      discrepancyMinor: discrepancyMinor.toString(10),
    };
  });
  const discrepancies = rows.filter((row) => row.status === 'discrepancy').map((row) => ({
    ...row,
    code: 'receivable_journal_balance_mismatch',
    message: 'operational receivable outstanding does not match journal account 1100 for this customer and origin; inspect missing, extra, or mis-dimensioned invoice/payment/reversal/cancellation journal lines',
  }));
  const unassigned = unassignedReceivableJournalEvidence(db);
  if (unassigned.lineCount > 0) {
    discrepancies.push({
      customerId: '(unassigned)',
      originLocationId: 0,
      status: 'discrepancy',
      operationalOutstandingMinor: '0',
      journalBalanceMinor: unassigned.netMinor.toString(10),
      discrepancyMinor: (-unassigned.netMinor).toString(10),
      code: 'receivable_journal_missing_dimensions',
      message: 'journal account 1100 contains lines without complete customer counterparty and origin dimensions; correct or reverse those lines because they cannot be reconciled per customer/origin',
    });
  }
  return {
    status: discrepancies.length === 0 ? 'matched' : 'discrepancy',
    unassignedJournalEvidence: { lineCount: unassigned.lineCount, netMinor: unassigned.netMinor.toString(10) },
    rows,
    discrepancies,
  };
}

function sessionRow(db: DatabaseSync, cashSessionId: number): { locationId: number; varianceMinor: bigint } {
  const retired = isExactMoneyEm10RetirementComplete(db);
  let row: Record<string, unknown> | undefined;
  let varianceEvidence: unknown;
  if (retired) {
    const statement = db.prepare('SELECT location_id, closed_at, difference_minor AS varianceEvidence FROM cash_sessions WHERE id = ?');
    statement.setReadBigInts(true);
    row = statement.get(cashSessionId) as Record<string, unknown> | undefined;
    varianceEvidence = row?.varianceEvidence;
  } else {
    row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(cashSessionId) as Record<string, unknown> | undefined;
    varianceEvidence = row?.difference;
  }
  if (!row) throw new Error('drawer session not found');
  if (row.closed_at === null || varianceEvidence === null) throw new Error('drawer session must be closed before variance decision');
  return {
    locationId: Number(row.location_id),
    varianceMinor: drawerMinorEvidence(varianceEvidence, 'drawer variance', retired),
  };
}

export function readDrawerVarianceSnapshot(db: DatabaseSync, cashSessionId: number): { locationId: number; varianceMinor: bigint } {
  assertId(cashSessionId, 'cashSessionId');
  return sessionRow(db, cashSessionId);
}

function decisionPayload(cashSessionId: number, locationId: number, varianceMinor: bigint, input: DrawerVarianceDecisionInput): Record<string, unknown> {
  return {
    drawerId: cashSessionId,
    locationId,
    varianceMinor: varianceMinor.toString(10),
    decision: input.decision,
    reason: input.reason,
  };
}

function prepareApproval(
  db: DatabaseSync,
  actor: ActorContext,
  cashSessionId: number,
  locationId: number,
  varianceMinor: bigint,
  input: DrawerVarianceDecisionInput,
): ApprovalConsumeInput | null {
  const access = requireCapability(db, actor, 'accounting.reconciliation.decide', { locationId });
  const absolute = varianceMinor < 0n ? -varianceMinor : varianceMinor;
  const policyAmount = absolute;
  const policy = evaluateActionPolicy(db, actor, ACTION_TYPE, { locationId, amountMinor: policyAmount });
  if (policy.decision === 'deny') throw new Error('drawer variance decision denied by policy');
  if (!access.allowed && input.approval === undefined) throw new Error(ACCESS_DENIED);
  if (policy.decision === 'require-approval' && input.approval === undefined) throw new Error('approval required');
  if (input.approval === undefined) return null;
  if (db.isTransaction) throw new Error('approval preflight must run outside caller transaction');
  const consumeInput: ApprovalConsumeInput = {
    approvalId: input.approval.approvalId,
    code: input.approval.code,
    actionType: ACTION_TYPE,
    payload: decisionPayload(cashSessionId, locationId, varianceMinor, input),
    actor,
    idempotencyKey: `drawer-approval-consume:${createHash('sha256').update(input.idempotencyKey, 'utf8').digest('hex')}`,
  };
  validateApprovalForConsumption(db, consumeInput);
  return consumeInput;
}

function validateDecisionSign(decision: DrawerVarianceDecisionInput['decision'], varianceMinor: bigint): void {
  if (decision === 'accept_short' && varianceMinor >= 0n) throw new Error('drawer variance decision sign mismatch');
  if (decision === 'accept_over' && varianceMinor <= 0n) throw new Error('drawer variance decision sign mismatch');
  if (decision === 'no_variance' && varianceMinor !== 0n) throw new Error('drawer variance decision sign mismatch');
}

function writeDecisionAudit(
  db: DatabaseSync,
  actor: ActorContext,
  cashSessionId: number,
  decisionId: string,
  input: DrawerVarianceDecisionInput,
  varianceMinor: bigint,
  journalId: string | null,
  supersedesDecisionId: string | null,
): void {
  writeAuditEvent(db, {
    actor,
    action: 'accounting.drawer_variance.decided',
    objectType: 'cash_session',
    objectId: String(cashSessionId),
    outcome: 'success',
    after: {
      decisionId,
      drawerId: cashSessionId,
      journalId,
      decision: input.decision,
      varianceMinor: varianceMinor.toString(10),
      reason: input.reason,
      supersedesDecisionId,
    },
  });
}

function insertDecision(
  db: DatabaseSync,
  actor: ActorContext,
  input: DrawerVarianceDecisionInput,
  decisionId: string,
  varianceMinor: bigint,
  journalId: string | null,
  approvalId: string | null,
): void {
  db.prepare(`
    INSERT INTO accounting_drawer_variance_decisions(
      id, cash_session_id, decision, variance_minor, reason, actor_user_id,
      approval_id, journal_id, supersedes_decision_id, status, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    decisionId,
    input.cashSessionId,
    input.decision,
    varianceMinor,
    input.reason,
    actor.userId,
    approvalId,
    journalId,
    input.supersedesDecisionId ?? null,
    input.idempotencyKey,
  );
}

function inverseJournalLines(db: DatabaseSync, journalId: string): JournalLineInput[] {
  const statement = db.prepare(`
    SELECT account_slot_snapshot AS slot, debit_minor AS debit, credit_minor AS credit,
      location_id AS locationId, cash_session_id AS cashSessionId, transfer_reference AS transferReference
    FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(journalId) as Array<Record<string, unknown>>;
  return rows.map((row) => {
    if (typeof row.slot !== 'string') throw new Error('original drawer journal line lacks account slot snapshot');
    const dimensions = {
      ...(row.locationId === null ? {} : { locationId: Number(row.locationId) }),
      ...(row.cashSessionId === null ? {} : { cashSessionId: Number(row.cashSessionId) }),
      ...(row.transferReference === null ? {} : { transferReference: String(row.transferReference) }),
    };
    return {
      accountSlot: row.slot,
      ...(BigInt(row.credit as bigint) > 0n ? { debitMinor: BigInt(row.credit as bigint) } : {}),
      ...(BigInt(row.debit as bigint) > 0n ? { creditMinor: BigInt(row.debit as bigint) } : {}),
      dimensions,
    };
  });
}

function reverseSupersededDecision(
  db: DatabaseSync,
  actor: ActorContext,
  input: DrawerVarianceDecisionInput,
  superseded: Record<string, unknown>,
): void {
  const journalId = superseded.journal_id as string | null;
  if (journalId === null) return;
  postBusinessDocument(db, {
    sourceType: 'drawer_variance',
    sourceId: `drawer-variance:${String(superseded.id)}`,
    sourceEventVersion: 2,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: `${input.idempotencyKey}:supersede-reversal`,
    actor,
    payload: {
      reversalOfDecisionId: String(superseded.id),
      correctedBy: input.idempotencyKey,
      reason: input.reason,
    },
    lines: inverseJournalLines(db, journalId),
    reason: input.reason,
    reversalOf: journalId,
  });
}

function persistDecisionState(
  db: DatabaseSync,
  actor: ActorContext,
  input: DrawerVarianceDecisionInput,
  decisionId: string,
  varianceMinor: bigint,
  journalId: string | null,
  approval: ApprovalConsumeInput | null,
): void {
  if (input.supersedesDecisionId !== undefined) {
    db.prepare("UPDATE accounting_drawer_variance_decisions SET status = 'superseded' WHERE id = ? AND status = 'active'")
      .run(input.supersedesDecisionId);
  }
  insertDecision(db, actor, input, decisionId, varianceMinor, journalId, approval?.approvalId ?? null);
  if (approval !== null) consumeApproval(db, approval);
  writeDecisionAudit(db, actor, input.cashSessionId, decisionId, input, varianceMinor, journalId, input.supersedesDecisionId ?? null);
}

export function listDrawerVarianceExceptions(
  db: DatabaseSync,
  actor: ActorContext,
  filter: { locationId?: number; includeDecided?: boolean },
): DrawerVarianceExceptionView[] {
  const selectedLocationId = filter.locationId ?? actor.locationId ?? undefined;
  let locationIds: number[];
  if (selectedLocationId !== undefined) {
    assertId(selectedLocationId, 'locationId');
    const access = requireCapability(db, actor, 'accounting.reconciliation.read', { locationId: selectedLocationId });
    if (!access.allowed) throw new Error(ACCESS_DENIED);
    locationIds = [selectedLocationId];
  } else {
    locationIds = (db.prepare('SELECT id FROM locations ORDER BY id').all() as Array<{ id: number }>)
      .map((row) => Number(row.id))
      .filter((locationId) => requireCapability(db, actor, 'accounting.reconciliation.read', { locationId }).allowed);
    if (locationIds.length === 0) throw new Error(ACCESS_DENIED);
  }
  const retired = isExactMoneyEm10RetirementComplete(db);
  if (retired) {
    const statement = db.prepare(`
      SELECT cs.id, cs.location_id AS locationId,
        cs.expected_cash_minor AS expectedCashEvidence,
        cs.counted_cash_minor AS countedCashEvidence,
        cs.difference_minor AS varianceEvidence,
        cs.closed_at AS closedAt, d.id AS decisionId
      FROM cash_sessions cs
      LEFT JOIN accounting_drawer_variance_decisions d ON d.cash_session_id = cs.id AND d.status = 'active'
      WHERE cs.closed_at IS NOT NULL AND cs.location_id IN (${locationIds.map(() => '?').join(',')})
      ORDER BY cs.closed_at DESC, cs.id DESC
    `);
    statement.setReadBigInts(true);
    const rows = statement.all(...locationIds) as Array<Record<string, unknown>>;
    return rows
      .filter((row) => filter.includeDecided === true || row.decisionId === null)
      .map((row) => ({
        cashSessionId: Number(row.id),
        locationId: Number(row.locationId),
        expectedMinor: drawerMinorEvidence(row.expectedCashEvidence, 'expected cash', true).toString(10),
        countedMinor: drawerMinorEvidence(row.countedCashEvidence, 'counted cash', true).toString(10),
        varianceMinor: drawerMinorEvidence(row.varianceEvidence, 'drawer variance', true).toString(10),
        closedAt: String(row.closedAt),
      }));
  }
  const rows = db.prepare(`
    SELECT cs.id, cs.location_id AS locationId, cs.expected_cash AS expectedCash, cs.counted_cash AS countedCash,
      cs.difference, cs.closed_at AS closedAt, d.id AS decisionId
    FROM cash_sessions cs
    LEFT JOIN accounting_drawer_variance_decisions d ON d.cash_session_id = cs.id AND d.status = 'active'
    WHERE cs.closed_at IS NOT NULL AND cs.location_id IN (${locationIds.map(() => '?').join(',')})
    ORDER BY cs.closed_at DESC, cs.id DESC
  `).all(...locationIds) as Array<Record<string, unknown>>;
  return rows
    .filter((row) => filter.includeDecided === true || row.decisionId === null)
    .map((row) => ({
      cashSessionId: Number(row.id),
      locationId: Number(row.locationId),
      expectedMinor: exactMinorUnits(Number(row.expectedCash), 'expected cash').toString(10),
      countedMinor: exactMinorUnits(Number(row.countedCash), 'counted cash').toString(10),
      varianceMinor: exactMinorUnits(Number(row.difference), 'drawer variance').toString(10),
      closedAt: String(row.closedAt),
    }));
}

export function decideDrawerVariance(
  db: DatabaseSync,
  actor: ActorContext,
  input: DrawerVarianceDecisionInput,
): { decisionId: string; journalId: string | null } {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor context is required');
  if (typeof input !== 'object' || input === null) throw new TypeError('drawer variance input must be an object');
  assertId(input.cashSessionId, 'cashSessionId');
  if (!['accept_short', 'accept_over', 'no_variance'].includes(input.decision)) throw new TypeError('decision invalid');
  assertText(input.reason, 'reason');
  assertText(input.idempotencyKey, 'idempotency key', 200);
  if (input.supersedesDecisionId !== undefined) assertText(input.supersedesDecisionId, 'supersedes decision id', 200);

  const replay = db.prepare('SELECT id, cash_session_id AS cashSessionId, decision, reason, journal_id AS journalId FROM accounting_drawer_variance_decisions WHERE idempotency_key = ?')
    .get(input.idempotencyKey) as Record<string, unknown> | undefined;
  if (replay !== undefined) {
    if (Number(replay.cashSessionId) !== input.cashSessionId || String(replay.decision) !== input.decision || String(replay.reason) !== input.reason) {
      throw new Error('idempotency key reuse with different drawer decision payload');
    }
    return { decisionId: String(replay.id), journalId: replay.journalId === null ? null : String(replay.journalId) };
  }

  const session = sessionRow(db, input.cashSessionId);
  const locationId = session.locationId;
  const varianceMinor = session.varianceMinor;
  validateDecisionSign(input.decision, varianceMinor);

  const active = db.prepare("SELECT * FROM accounting_drawer_variance_decisions WHERE cash_session_id = ? AND status = 'active'")
    .get(input.cashSessionId) as Record<string, unknown> | undefined;
  let superseded: Record<string, unknown> | undefined;
  if (input.supersedesDecisionId === undefined) {
    if (active !== undefined) throw new Error('drawer variance already decided');
  } else {
    superseded = db.prepare('SELECT * FROM accounting_drawer_variance_decisions WHERE id = ?').get(input.supersedesDecisionId) as Record<string, unknown> | undefined;
    if (superseded === undefined || Number(superseded.cash_session_id) !== input.cashSessionId || String(superseded.status) !== 'active') {
      throw new Error('supersede target is not the active drawer variance decision');
    }
    if (active === undefined || String(active.id) !== input.supersedesDecisionId) throw new Error('supersede target is not the active drawer variance decision');
  }

  const approval = prepareApproval(db, actor, input.cashSessionId, locationId, varianceMinor, input);
  const decisionId = `dvd_${randomUUID()}`;

  return transacted(db, () => {
    if (superseded !== undefined) reverseSupersededDecision(db, actor, input, superseded);
    if (input.decision === 'no_variance') {
      persistDecisionState(db, actor, input, decisionId, varianceMinor, null, approval);
      return { decisionId, journalId: null };
    }
    const amountMinor = varianceMinor < 0n ? -varianceMinor : varianceMinor;
    const posted = postBusinessDocument(db, {
      sourceType: 'drawer_variance',
      sourceId: `drawer-variance:${decisionId}`,
      sourceEventVersion: 1,
      documentDate: new Date().toISOString().slice(0, 10),
      idempotencyKey: input.idempotencyKey,
      actor,
      payload: {
        drawerId: input.cashSessionId,
        locationId,
        varianceMinor: varianceMinor.toString(10),
        decision: input.decision,
        reason: input.reason,
        supersedesDecisionId: input.supersedesDecisionId ?? null,
      },
      lines: buildDrawerVarianceJournalLines({
        amountMinor,
        direction: input.decision === 'accept_short' ? 'short' : 'over',
        cashSessionId: input.cashSessionId,
        locationId,
        decisionReference: decisionId,
      }),
      reason: input.reason,
      memo: `drawer variance decision ${decisionId}`,
      correctionOf: superseded !== undefined && superseded.journal_id !== null ? String(superseded.journal_id) : undefined,
      businessWrite: (journalId) => {
        persistDecisionState(db, actor, input, decisionId, varianceMinor, journalId, approval);
      },
    });
    return { decisionId, journalId: posted.journalId };
  });
}
