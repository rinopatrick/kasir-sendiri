import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { postBusinessDocument } from './journal-service.ts';
import type { JournalDimensions, JournalLineInput, PostedJournalResult } from './types.ts';

export interface OpeningBalanceLineInput {
  accountCode: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
  dimensions?: JournalDimensions;
  evidenceRef: string;
  memo?: string;
}

export interface OpeningBalanceBatchInput {
  cutoverDate: string;
  source: string;
  evidenceSummary: string;
  idempotencyKey: string;
  lines: OpeningBalanceLineInput[];
}

export interface OpeningBalanceBatchView {
  id: string;
  status: 'draft' | 'approved' | 'posted';
  cutoverDate: string;
  source: string;
  evidenceSummary: string;
  journalId: string | null;
}

const ACCESS_DENIED = 'access denied';
const ACTION_TYPE = 'accounting.cutover.post';
const UNKNOWN_EVIDENCE = new Set(['unknown', 'missing', 'unverified', 'tidak diketahui', 'unknown settlement']);

function assertText(value: unknown, name: string, max = 500): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertPositiveId(value: unknown, name: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${name} must be a positive integer`);
}

function assertMinor(value: unknown, name: string): asserts value is bigint {
  if (typeof value !== 'bigint' || value <= 0n) throw new TypeError(`${name} must be positive bigint minor units`);
}

function batchFrom(row: Record<string, unknown>): OpeningBalanceBatchView {
  return {
    id: String(row.id),
    status: row.status as OpeningBalanceBatchView['status'],
    cutoverDate: String(row.cutover_date),
    source: String(row.source),
    evidenceSummary: String(row.evidence_summary),
    journalId: row.journal_id === null ? null : String(row.journal_id),
  };
}

function loadBatch(db: DatabaseSync, batchId: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('opening balance batch not found');
  return row;
}

function requireCutoverCapability(db: DatabaseSync, actor: ActorContext, locationIds: number[]): void {
  if (locationIds.length === 0) throw new Error('opening balance requires a location dimension for authorization');
  for (const locationId of locationIds) {
    const access = requireCapability(db, actor, 'accounting.cutover.post', { locationId });
    if (!access.allowed) throw new Error(ACCESS_DENIED);
  }
}

function lineLocations(lines: OpeningBalanceLineInput[], actor: ActorContext): number[] {
  const locations = new Set<number>();
  for (const line of lines) {
    for (const value of [line.dimensions?.locationId, line.dimensions?.originLocationId]) {
      if (value !== undefined) assertPositiveId(value, 'line location dimension');
      if (value !== undefined) locations.add(value);
    }
  }
  if (locations.size === 0 && actor.locationId !== null) locations.add(actor.locationId);
  return [...locations].sort((left, right) => left - right);
}

function validateDimensions(db: DatabaseSync, accountCode: string, dimensions: JournalDimensions): void {
  const need = (key: keyof JournalDimensions, label: string) => {
    const value = dimensions[key];
    if (value === undefined || value === null || value === '') throw new Error(`missing ${label} dimension for opening account ${accountCode}`);
  };
  if (accountCode === '1200') {
    need('itemId', 'item');
    need('locationId', 'location');
    assertPositiveId(dimensions.itemId, 'itemId');
    if (!db.prepare('SELECT id FROM items WHERE id = ?').get(dimensions.itemId)) throw new Error('inventory item dimension not found');
  }
  if (accountCode === '1100' || accountCode === '2000') {
    need('counterpartyType', 'counterparty type');
    need('counterpartyId', 'counterparty');
    need('originLocationId', 'origin location');
  }
  if (accountCode === '1300') {
    need('counterpartyType', 'counterparty type');
    need('counterpartyId', 'counterparty');
    need('locationId', 'location');
  }
  if (accountCode === '1000') need('locationId', 'location');
  if (accountCode === '1010') need('bankId', 'bank');
  if (accountCode === '1020') {
    need('paymentChannelCode', 'payment channel');
    need('bankId', 'bank');
  }
  if (dimensions.counterpartyId !== undefined) {
    const counterparty = db.prepare('SELECT type, active FROM accounting_counterparties WHERE id = ?').get(dimensions.counterpartyId) as { type: string; active: number } | undefined;
    if (!counterparty || counterparty.type !== dimensions.counterpartyType || Number(counterparty.active) !== 1) {
      throw new Error('counterparty dimension not found or inactive');
    }
  }
  if (dimensions.locationId !== undefined && !db.prepare('SELECT id FROM locations WHERE id = ?').get(dimensions.locationId)) throw new Error('location dimension not found');
  if (dimensions.originLocationId !== undefined && !db.prepare('SELECT id FROM locations WHERE id = ?').get(dimensions.originLocationId)) throw new Error('origin location dimension not found');
  if (dimensions.bankId !== undefined) {
    const bank = db.prepare('SELECT active FROM banks WHERE id = ?').get(dimensions.bankId) as { active: number } | undefined;
    if (!bank || Number(bank.active) !== 1) throw new Error('bank dimension not found or inactive');
  }
  if (dimensions.paymentChannelCode !== undefined && !db.prepare('SELECT code FROM payment_channels WHERE code = ? AND active = 1').get(dimensions.paymentChannelCode)) {
    throw new Error('payment channel dimension not found or inactive');
  }
}

const OPENING_BALANCE_ACCOUNT_CODES = new Set(['1000', '1010', '1020', '1100', '1200', '1300', '2000', '2100', '2200', '3000', '3900']);

interface NormalizedOpeningLine {
  accountCode: string;
  accountId: number;
  debitMinor: bigint;
  creditMinor: bigint;
  dimensions: JournalDimensions;
  evidenceRef: string;
  memo?: string;
}

function normalizeLines(db: DatabaseSync, inputLines: OpeningBalanceLineInput[]): NormalizedOpeningLine[] {
  if (!Array.isArray(inputLines) || inputLines.length === 0) throw new TypeError('opening balance lines required');
  if (inputLines.length > 500) throw new TypeError('opening balance lines exceed maximum breadth');
  return inputLines.map((line, index) => {
    if (typeof line !== 'object' || line === null) throw new TypeError('opening balance line must be an object');
    assertText(line.accountCode, 'accountCode', 32);
    assertText(line.evidenceRef, 'evidenceRef');
    if (line.memo !== undefined) assertText(line.memo, 'memo');
    const debit = line.debitMinor ?? 0n;
    const credit = line.creditMinor ?? 0n;
    if ((debit === 0n) === (credit === 0n)) throw new Error('opening balance line must have exactly one nonzero side');
    if (debit !== 0n) assertMinor(debit, `line ${index + 1} debit`);
    if (credit !== 0n) assertMinor(credit, `line ${index + 1} credit`);
    const account = db.prepare('SELECT id, active FROM accounting_accounts WHERE code = ?').get(line.accountCode) as { id: number; active: number } | undefined;
    if (!account) throw new Error('opening balance account not found');
    if (Number(account.active) !== 1) throw new Error('opening balance account inactive');
    if (!OPENING_BALANCE_ACCOUNT_CODES.has(line.accountCode)) throw new Error('opening balance account is not allowed by the approved opening-account whitelist');
    const dimensions = line.dimensions ?? {};
    if (typeof dimensions !== 'object' || dimensions === null || Array.isArray(dimensions)) throw new TypeError('line dimensions must be an object');
    validateDimensions(db, line.accountCode, dimensions);
    if ((line.accountCode === '1000' || line.accountCode === '1010' || line.accountCode === '1020') && UNKNOWN_EVIDENCE.has(line.evidenceRef.trim().toLowerCase())) {
      throw new Error('unknown settlement evidence cannot become cash or bank opening balance');
    }
    return {
      accountCode: line.accountCode,
      accountId: Number(account.id),
      debitMinor: debit,
      creditMinor: credit,
      dimensions: { ...dimensions },
      evidenceRef: line.evidenceRef.trim(),
      ...(line.memo === undefined ? {} : { memo: line.memo }),
    };
  });
}

function totals(lines: Array<Pick<NormalizedOpeningLine, 'debitMinor' | 'creditMinor'>>): { debit: bigint; credit: bigint } {
  return {
    debit: lines.reduce((sum, line) => sum + line.debitMinor, 0n),
    credit: lines.reduce((sum, line) => sum + line.creditMinor, 0n),
  };
}

function validateBalanceShape(lines: NormalizedOpeningLine[]): void {
  const explicitOffset = lines.some((line) => line.accountCode === '3900');
  const total = totals(lines);
  if (explicitOffset) {
    if (total.debit !== total.credit) throw new Error('opening balance batch with explicit 3900 offset must be balanced');
    return;
  }
  if (total.debit === total.credit) throw new Error('opening balance batch requires a nonzero automatic 3900 offset');
}

function canonicalInput(input: OpeningBalanceBatchInput, lines: NormalizedOpeningLine[]): Record<string, unknown> {
  return {
    cutoverDate: input.cutoverDate,
    source: input.source,
    evidenceSummary: input.evidenceSummary,
    lines: lines.map((line) => ({
      accountCode: line.accountCode,
      debitMinor: line.debitMinor.toString(10),
      creditMinor: line.creditMinor.toString(10),
      dimensions: line.dimensions,
      evidenceRef: line.evidenceRef,
      memo: line.memo ?? null,
    })),
  };
}

export function createOpeningBalanceBatch(db: DatabaseSync, actor: ActorContext, input: OpeningBalanceBatchInput): OpeningBalanceBatchView {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor context is required');
  if (typeof input !== 'object' || input === null) throw new TypeError('opening balance input must be an object');
  assertText(input.cutoverDate, 'cutover date', 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.cutoverDate)) throw new TypeError('cutover date must be ISO date text');
  assertText(input.source, 'source', 100);
  assertText(input.evidenceSummary, 'evidence summary', 1000);
  assertText(input.idempotencyKey, 'idempotency key', 200);
  const lines = normalizeLines(db, input.lines);
  validateBalanceShape(lines);
  requireCutoverCapability(db, actor, lineLocations(lines, actor));
  const payloadHash = canonicalPayloadHash(canonicalInput(input, lines));

  const existing = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE idempotency_key = ?').get(input.idempotencyKey) as Record<string, unknown> | undefined;
  if (existing !== undefined) {
    if (String(existing.canonical_hash) !== payloadHash) throw new Error('idempotency key reuse with different opening balance payload');
    return batchFrom(existing);
  }

  return transacted(db, () => {
    const id = `obb_${randomUUID()}`;
    db.prepare(`
      INSERT INTO accounting_opening_balance_batches(
        id, status, cutover_date, source, evidence_summary, canonical_hash,
        created_by, idempotency_key
      ) VALUES (?, 'draft', ?, ?, ?, ?, ?, ?)
    `).run(id, input.cutoverDate, input.source, input.evidenceSummary, payloadHash, actor.userId, input.idempotencyKey);
    const insertLine = db.prepare(`
      INSERT INTO accounting_opening_balance_lines(
        batch_id, line_no, account_id, debit_minor, credit_minor, dimensions_json, evidence_ref, memo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    lines.forEach((line, index) => {
      insertLine.run(id, index + 1, line.accountId, line.debitMinor, line.creditMinor, JSON.stringify(line.dimensions), line.evidenceRef, line.memo ?? null);
    });
    writeAuditEvent(db, {
      actor,
      action: 'accounting.opening_balance.created',
      objectType: 'accounting_opening_balance_batch',
      objectId: id,
      outcome: 'success',
      after: {
        batchId: id,
        cutoverDate: input.cutoverDate,
        source: input.source,
        evidenceSummary: input.evidenceSummary,
        lineCount: lines.length,
        totalDebitMinor: totals(lines).debit.toString(10),
        totalCreditMinor: totals(lines).credit.toString(10),
      },
    });
    return batchFrom(loadBatch(db, id));
  });
}

function batchLines(db: DatabaseSync, batchId: string): Array<NormalizedOpeningLine & { lineNo: number }> {
  const statement = db.prepare(`
    SELECT l.line_no AS lineNo, l.debit_minor AS debitMinor, l.credit_minor AS creditMinor,
      l.dimensions_json AS dimensionsJson, l.evidence_ref AS evidenceRef, l.memo,
      a.code AS accountCode, a.id AS accountId
    FROM accounting_opening_balance_lines l JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.batch_id = ? ORDER BY l.line_no
  `);
  statement.setReadBigInts(true);
  return (statement.all(batchId) as Array<Record<string, unknown>>).map((row) => ({
    lineNo: Number(row.lineNo),
    accountCode: String(row.accountCode),
    accountId: Number(row.accountId),
    debitMinor: BigInt(row.debitMinor as bigint),
    creditMinor: BigInt(row.creditMinor as bigint),
    dimensions: JSON.parse(String(row.dimensionsJson)) as JournalDimensions,
    evidenceRef: String(row.evidenceRef),
    memo: row.memo === null ? undefined : String(row.memo),
  }));
}

function batchLocationIds(lines: Array<Pick<NormalizedOpeningLine, 'dimensions'>>): number[] {
  const locations = new Set<number>();
  for (const line of lines) {
    if (line.dimensions.locationId !== undefined) locations.add(line.dimensions.locationId);
    if (line.dimensions.originLocationId !== undefined) locations.add(line.dimensions.originLocationId);
  }
  return [...locations].sort((left, right) => left - right);
}

function approvalPayload(batch: OpeningBalanceBatchView, lines: Array<Pick<NormalizedOpeningLine, 'debitMinor' | 'dimensions'>>, locationId: number): Record<string, unknown> {
  const evidenceDebit = lines.reduce((sum, line) => sum + line.debitMinor, 0n);
  return {
    actionType: ACTION_TYPE,
    batchId: batch.id,
    cutoverDate: batch.cutoverDate,
    locationId,
    totalDebitMinor: evidenceDebit.toString(10),
  };
}

function cutoverPolicy(
  db: DatabaseSync,
  actor: ActorContext,
  lines: Array<Pick<NormalizedOpeningLine, 'debitMinor' | 'dimensions'>>,
) {
  const locations = batchLocationIds(lines);
  if (locations.length === 0) throw new Error('opening balance requires a location dimension for authorization');
  const evidenceDebit = lines.reduce((sum, line) => sum + line.debitMinor, 0n);
  const policyAmount = evidenceDebit > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(evidenceDebit);
  return {
    locations,
    policy: evaluateActionPolicy(db, actor, ACTION_TYPE, { locationId: locations[0], amountMinor: policyAmount }),
  };
}

function prepareApproval(
  db: DatabaseSync,
  actor: ActorContext,
  batch: OpeningBalanceBatchView,
  lines: Array<Pick<NormalizedOpeningLine, 'debitMinor' | 'dimensions'>>,
  approval: { approvalId: string; code: string } | undefined,
): ApprovalConsumeInput | null {
  const { locations, policy } = cutoverPolicy(db, actor, lines);
  let allowed = true;
  for (const locationId of locations) {
    const access = requireCapability(db, actor, 'accounting.cutover.post', { locationId });
    if (!access.allowed) allowed = false;
  }
  if (policy.decision === 'deny') throw new Error('opening balance cutover denied by policy');
  if (!allowed && approval === undefined) throw new Error(ACCESS_DENIED);
  if (policy.decision === 'require-approval' && approval === undefined) throw new Error('approval required');
  if (approval === undefined) return null;
  if (db.isTransaction) throw new Error('approval preflight must run outside caller transaction');
  const consumeInput: ApprovalConsumeInput = {
    approvalId: approval.approvalId,
    code: approval.code,
    actionType: ACTION_TYPE,
    payload: approvalPayload(batch, lines, locations[0]),
    actor,
    idempotencyKey: `cutover-approval-consume:${createHash('sha256').update(batch.id, 'utf8').digest('hex')}`,
  };
  validateApprovalForConsumption(db, consumeInput);
  return consumeInput;
}

export function approveOpeningBalanceBatch(
  db: DatabaseSync,
  actor: ActorContext,
  batchId: string,
  approval?: { approvalId: string; code: string },
): OpeningBalanceBatchView {
  assertText(batchId, 'batch id', 200);
  const batch = batchFrom(loadBatch(db, batchId));
  if (batch.status !== 'draft') throw new Error('opening balance batch must be draft for approval');
  const lines = batchLines(db, batchId);
  const consumeInput = prepareApproval(db, actor, batch, lines, approval);
  return transacted(db, () => {
    db.prepare(`
      UPDATE accounting_opening_balance_batches
      SET status = 'approved', approved_by = ?, approval_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ? AND status = 'draft'
    `).run(actor.userId, consumeInput?.approvalId ?? null, batchId);
    if (consumeInput !== null) consumeApproval(db, consumeInput);
    writeAuditEvent(db, {
      actor,
      action: 'accounting.opening_balance.approved',
      objectType: 'accounting_opening_balance_batch',
      objectId: batchId,
      outcome: 'success',
      after: { batchId, status: 'approved', approvalId: consumeInput?.approvalId ?? null },
    });
    return batchFrom(loadBatch(db, batchId));
  });
}

function journalLinesForBatch(lines: NormalizedOpeningLine[]): JournalLineInput[] {
  const output: JournalLineInput[] = lines.map((line) => ({
    accountSlot: `opening.account.${line.accountCode}`,
    ...(line.debitMinor > 0n ? { debitMinor: line.debitMinor } : {}),
    ...(line.creditMinor > 0n ? { creditMinor: line.creditMinor } : {}),
    dimensions: { ...line.dimensions, transferReference: line.evidenceRef },
    memo: line.memo,
  }));
  if (!lines.some((line) => line.accountCode === '3900')) {
    const total = totals(lines);
    const net = total.debit - total.credit;
    if (net === 0n) throw new Error('opening balance automatic offset cannot be zero');
    output.push({
      accountSlot: 'opening.offset',
      ...(net > 0n ? { creditMinor: net } : { debitMinor: -net }),
      dimensions: {},
      memo: 'automatic opening balance equity offset',
    });
  }
  return output;
}

function storedPostedResult(db: DatabaseSync, journalId: string, replay: boolean): PostedJournalResult {
  const row = db.prepare('SELECT journal_no AS journalNo FROM accounting_journal_entries WHERE id = ?').get(journalId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('posted opening balance journal missing');
  const statement = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(debit_minor), 0) AS totalDebit, COALESCE(SUM(credit_minor), 0) AS totalCredit
    FROM accounting_journal_lines WHERE journal_id = ?
  `);
  statement.setReadBigInts(true);
  const totalsRow = statement.get(journalId) as Record<string, unknown>;
  return {
    journalId,
    journalNo: String(row.journalNo),
    lineCount: Number(totalsRow.count),
    totalDebitMinor: BigInt(totalsRow.totalDebit as bigint),
    totalCreditMinor: BigInt(totalsRow.totalCredit as bigint),
    replay,
  };
}

export function postOpeningBalanceBatch(db: DatabaseSync, actor: ActorContext, batchId: string, idempotencyKey: string, approvalId?: string): PostedJournalResult {
  assertText(batchId, 'batch id', 200);
  assertText(idempotencyKey, 'idempotency key', 200);
  const row = loadBatch(db, batchId);
  const batch = batchFrom(row);
  const lines = batchLines(db, batchId);
  requireCutoverCapability(db, actor, batchLocationIds(lines));
  if (batch.status === 'posted') {
    if (String(row.posting_idempotency_key) !== idempotencyKey) throw new Error('posting idempotency key does not match posted batch');
    return storedPostedResult(db, batch.journalId!, true);
  }
  if (batch.status !== 'approved') throw new Error('opening balance batch must be approved before posting');
  const { policy } = cutoverPolicy(db, actor, lines);
  if (policy.decision === 'deny') throw new Error('opening balance cutover denied by policy');
  if (policy.decision === 'require-approval' && row.approval_id === null && approvalId === undefined) throw new Error('approval required');
  const journalLines = journalLinesForBatch(lines);
  return postBusinessDocument(db, {
    sourceType: 'opening_balance',
    sourceId: `opening-balance:${batchId}`,
    sourceEventVersion: 1,
    documentDate: batch.cutoverDate,
    idempotencyKey,
    actor,
    ...(approvalId === undefined ? {} : { approvalId }),
    payload: {
      batchId,
      cutoverDate: batch.cutoverDate,
      source: batch.source,
      evidenceSummary: batch.evidenceSummary,
      evidenceRefs: lines.map((line) => line.evidenceRef),
    },
    lines: journalLines,
    reason: 'approved opening balance cutover evidence',
    memo: `opening balance batch ${batchId}`,
    businessWrite: (journalId) => {
      const updated = db.prepare(`
        UPDATE accounting_opening_balance_batches
        SET status = 'posted', journal_id = ?, posting_idempotency_key = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ? AND status = 'approved'
      `).run(journalId, idempotencyKey, batchId);
      if (Number(updated.changes) !== 1) throw new Error('opening balance batch state changed before posting');
      writeAuditEvent(db, {
        actor,
        action: 'accounting.opening_balance.posted',
        objectType: 'accounting_opening_balance_batch',
        objectId: batchId,
        outcome: 'success',
        after: { batchId, journalId, status: 'posted' },
      });
    },
  });
}
