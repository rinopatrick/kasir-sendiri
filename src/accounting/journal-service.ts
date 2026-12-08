import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { canAccessLocation, evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { transacted } from '../posting.ts';
import { activePostingRuleSet } from './coa.ts';
import type { JournalDimensions, JournalLineInput, PostedJournalResult } from './types.ts';

export interface BusinessDocumentJournalInput {
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  idempotencyKey: string;
  actor: ActorContext;
  payload: unknown;
  lines: JournalLineInput[];
  reason?: string;
  memo?: string;
  businessWrite?: (journalId: string) => void;
  reversalOf?: string;
  correctionOf?: string;
  approvalId?: string;
  journalKeyOverride?: string;
}

export interface JournalEntryLineView {
  lineNo: number;
  accountId: number;
  accountSlot: string | null;
  accountCode: string;
  accountName: string;
  normalBalance: 'debit' | 'credit';
  debitMinor: bigint;
  creditMinor: bigint;
  dimensions: JournalDimensions;
  memo: string | null;
}

export interface JournalEntryView {
  journalId: string;
  journalNo: string;
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  postedAt: string;
  reversalOf: string | null;
  correctionOf: string | null;
  actorUserId: string;
  actorDeviceId: string;
  actorLocationId: number | null;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  lines: JournalEntryLineView[];
}

interface RuleMapping {
  accountId: number;
  accountCode: string;
  accountName: string;
  normalBalance: 'debit' | 'credit';
  active: boolean;
  requiredDimensions: string[];
}

const ACCESS_DENIED = 'access denied';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function assertText(value: unknown, name: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertInput(input: BusinessDocumentJournalInput): void {
  if (typeof input !== 'object' || input === null) throw new TypeError('journal input must be object');
  assertText(input.sourceType, 'source type');
  assertText(input.sourceId, 'source id');
  assertText(input.idempotencyKey, 'idempotency key');
  if (!Number.isSafeInteger(input.sourceEventVersion) || input.sourceEventVersion <= 0) throw new TypeError('source event version invalid');
  if (!DATE_PATTERN.test(input.documentDate) || !Number.isFinite(Date.parse(`${input.documentDate}T00:00:00Z`))) throw new TypeError('document date invalid');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new TypeError('journal lines required');
  if (typeof input.actor !== 'object' || input.actor === null) throw new TypeError('actor context is required');
  const today = new Date().toISOString().slice(0, 10);
  if (input.documentDate < today && input.sourceType !== 'opening_balance') {
    const payload = typeof input.payload === 'object' && input.payload !== null ? input.payload as Record<string, unknown> : {};
    const evidence = typeof payload.backdateEvidence === 'object' && payload.backdateEvidence !== null ? payload.backdateEvidence as Record<string, unknown> : null;
    let evidenceHashMatches = false;
    try {
      evidenceHashMatches = typeof payload.operationPayload === 'object' && payload.operationPayload !== null
        && typeof evidence?.inputHash === 'string' && canonicalPayloadHash(payload.operationPayload) === evidence.inputHash;
    } catch { evidenceHashMatches = false; }
    const evidenceShapeValid = evidence?.validated === true
      && typeof evidence.inputHash === 'string' && /^[0-9a-f]{64}$/.test(evidence.inputHash)
      && Number.isSafeInteger(evidence.backdateDays) && Number(evidence.backdateDays) > 0
      && (evidence.ruleId === null || typeof evidence.ruleId === 'string')
      && (evidence.approvalId === null || typeof evidence.approvalId === 'string')
      && (evidence.decision === 'allow' || evidence.decision === 'require-approval')
      && (evidence.decision !== 'require-approval' || typeof evidence.approvalId === 'string');
    const narrowReceivablePath = (input.sourceType === 'receivable_payment' || input.sourceType === 'receivable_payment_reversal') && evidenceShapeValid && evidenceHashMatches;
    if (!narrowReceivablePath) throw new Error('operational document backdating is not allowed without validated receivable evidence');
  }
}

function deriveJournalIdempotencyKey(parts: Array<string | number>): string {
  return `acct:${createHash('sha256').update(canonicalJson(parts), 'utf8').digest('hex')}`;
}

function documentIdempotencyKey(input: Pick<BusinessDocumentJournalInput, 'sourceType' | 'sourceId' | 'sourceEventVersion' | 'idempotencyKey'>, mode?: 'reverse' | 'correct'): string {
  const parts: Array<string | number> = [input.sourceType, input.sourceId, String(input.sourceEventVersion), input.idempotencyKey];
  if (mode !== undefined) parts.push(mode);
  return deriveJournalIdempotencyKey(parts);
}

function dimensionPayload(dimensions: JournalDimensions | undefined): Record<string, unknown> {
  if (dimensions === undefined) return {};
  return Object.fromEntries(Object.entries(dimensions).filter(([, value]) => value !== undefined));
}

function stringShapedLines(lines: JournalLineInput[]): Array<Record<string, unknown>> {
  return lines.map((line) => ({
    accountSlot: line.accountSlot,
    debitMinor: line.debitMinor?.toString(10),
    creditMinor: line.creditMinor?.toString(10),
    dimensions: dimensionPayload(line.dimensions),
    memo: line.memo,
  }));
}

function semanticHash(input: BusinessDocumentJournalInput, ruleSetId: string): string {
  return canonicalPayloadHash({
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceEventVersion: input.sourceEventVersion,
    documentDate: input.documentDate,
    payload: input.payload,
    ruleSetId,
    lines: stringShapedLines(input.lines),
  });
}

function readBig<T extends object>(statement: StatementSync): T | undefined {
  statement.setReadBigInts(true);
  return statement.get() as T | undefined;
}

function readBigAll<T extends object>(statement: StatementSync, ...params: unknown[]): T[] {
  statement.setReadBigInts(true);
  return statement.all(...params as never[]) as T[];
}

function nextJournalNo(db: DatabaseSync, documentDate: string): string {
  const sequenceDate = documentDate;
  db.prepare('INSERT OR IGNORE INTO accounting_journal_sequences(sequence_date, next_seq) VALUES (?, 1)').run(sequenceDate);
  const row = db.prepare('SELECT next_seq FROM accounting_journal_sequences WHERE sequence_date = ?').get(sequenceDate) as { next_seq: number };
  const sequence = Number(row.next_seq);
  db.prepare('UPDATE accounting_journal_sequences SET next_seq = ? WHERE sequence_date = ?').run(sequence + 1, sequenceDate);
  return `JRN/${documentDate.replaceAll('-', '')}/${String(sequence).padStart(6, '0')}`;
}

function loadRuleMappings(db: DatabaseSync, ruleSetId: string): Map<string, RuleMapping> {
  const rows = db.prepare(`
    SELECT l.slot, l.required_dimensions_json, a.id AS account_id, a.code, a.name, a.normal_balance, a.active
    FROM accounting_posting_rule_lines l
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.rule_set_id = ?
  `).all(ruleSetId) as Array<Record<string, unknown>>;
  return new Map(rows.map((row) => [String(row.slot), {
    accountId: Number(row.account_id),
    accountCode: String(row.code),
    accountName: String(row.name),
    normalBalance: row.normal_balance as 'debit' | 'credit',
    active: Number(row.active) === 1,
    requiredDimensions: JSON.parse(String(row.required_dimensions_json)) as string[],
  }]));
}

function validateLines(db: DatabaseSync, mappings: Map<string, RuleMapping>, lines: JournalLineInput[]): { totalDebit: bigint; totalCredit: bigint } {
  let totalDebit = 0n;
  let totalCredit = 0n;
  for (const line of lines) {
    if (typeof line !== 'object' || line === null) throw new TypeError('journal line must be object');
    assertText(line.accountSlot, 'journal line account slot');
    const debit = line.debitMinor ?? 0n;
    const credit = line.creditMinor ?? 0n;
    if (typeof debit !== 'bigint' || typeof credit !== 'bigint') throw new TypeError('journal amounts must be bigint minor units');
    if (debit < 0n || credit < 0n) throw new TypeError('journal amounts must be non-negative');
    if ((debit > 0n) === (credit > 0n)) throw new Error('journal line must have exactly one nonzero side');
    const mapping = mappings.get(line.accountSlot);
    if (mapping === undefined) throw new Error(`missing account mapping for slot ${line.accountSlot}`);
    if (!mapping.active) throw new Error('account inactive');
    const dimensions = line.dimensions ?? {};
    for (const key of mapping.requiredDimensions) {
      const value = (dimensions as Record<string, unknown>)[key];
      if (value === undefined || value === null || value === '') throw new Error(`missing dimension ${key}`);
    }
    if (dimensions.counterpartyId !== undefined || dimensions.counterpartyType !== undefined) {
      if (dimensions.counterpartyId === undefined || dimensions.counterpartyType === undefined) throw new Error('counterparty dimension incomplete');
      const counterparty = db.prepare('SELECT type, active FROM accounting_counterparties WHERE id = ?').get(dimensions.counterpartyId) as { type: string; active: number } | undefined;
      if (!counterparty || counterparty.type !== dimensions.counterpartyType || Number(counterparty.active) !== 1) throw new Error('counterparty dimension not found or inactive');
    }
    totalDebit += debit;
    totalCredit += credit;
  }
  if (totalDebit !== totalCredit || totalDebit === 0n) throw new Error('journal must be balanced with nonzero totals');
  return { totalDebit, totalCredit };
}

function insertJournalLines(db: DatabaseSync, journalId: string, lines: JournalLineInput[], mappings: Map<string, RuleMapping>): void {
  const insert = db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot, normal_balance_snapshot,
      debit_minor, credit_minor, counterparty_type, counterparty_id, location_id, origin_location_id, item_id,
      payment_channel_code, bank_id, cash_session_id, source_line_id, transfer_reference,
      tax_rate_basis_points, tax_rule, memo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  lines.forEach((line, index) => {
    const mapping = mappings.get(line.accountSlot);
    if (mapping === undefined) throw new Error(`missing account mapping for slot ${line.accountSlot}`);
    const dimensions = line.dimensions ?? {};
    insert.run(
      journalId,
      index + 1,
      mapping.accountId,
      line.accountSlot,
      mapping.accountCode,
      mapping.accountName,
      mapping.normalBalance,
      line.debitMinor ?? 0n,
      line.creditMinor ?? 0n,
      dimensions.counterpartyType ?? null,
      dimensions.counterpartyId ?? null,
      dimensions.locationId ?? null,
      dimensions.originLocationId ?? null,
      dimensions.itemId ?? null,
      dimensions.paymentChannelCode ?? null,
      dimensions.bankId ?? null,
      dimensions.cashSessionId ?? null,
      dimensions.sourceLineId ?? null,
      dimensions.transferReference ?? null,
      dimensions.taxRateBasisPoints ?? null,
      dimensions.taxRule ?? null,
      line.memo ?? null,
    );
  });
}

function resultFromRow(row: Record<string, unknown>, replay: boolean): PostedJournalResult {
  return {
    journalId: String(row.id),
    journalNo: String(row.journal_no),
    lineCount: Number(row.line_count),
    totalDebitMinor: exactSqliteBigInt(row.total_debit, 'journal total debit'),
    totalCreditMinor: exactSqliteBigInt(row.total_credit, 'journal total credit'),
    replay,
  };
}

function storedResult(db: DatabaseSync, journalId: string, replay: boolean): PostedJournalResult {
  const statement = db.prepare(`
    SELECT e.id, e.journal_no, COUNT(l.line_no) AS line_count,
      COALESCE(SUM(l.debit_minor), 0) AS total_debit,
      COALESCE(SUM(l.credit_minor), 0) AS total_credit
    FROM accounting_journal_entries e
    JOIN accounting_journal_lines l ON l.journal_id = e.id
    WHERE e.id = ?
    GROUP BY e.id
  `);
  statement.setReadBigInts(true);
  const row = statement.get(journalId) as Record<string, unknown>;
  return resultFromRow(row, replay);
}

export function postBusinessDocument(db: DatabaseSync, input: BusinessDocumentJournalInput): PostedJournalResult {
  assertInput(input);
  const access = requireCapability(db, input.actor, 'bootstrap.read', { locationId: input.actor.locationId });
  if (!access.allowed) throw new Error(ACCESS_DENIED);
  const journalKey = input.journalKeyOverride ?? documentIdempotencyKey(input);
  return transacted(db, () => {
    const existing = db.prepare('SELECT id, payload_hash, posting_rule_set_id, actor_user_id FROM accounting_journal_entries WHERE idempotency_key = ?').get(journalKey) as { id: string; payload_hash: string; posting_rule_set_id: string; actor_user_id: string } | undefined;
    if (existing !== undefined) {
      const expectedHash = semanticHash(input, existing.posting_rule_set_id);
      if (existing.actor_user_id !== input.actor.userId || existing.payload_hash !== expectedHash) throw new Error('idempotency key conflict');
      return storedResult(db, existing.id, true);
    }

    const ruleSet = activePostingRuleSet(db, input.sourceType);
    const payloadHash = semanticHash(input, ruleSet.id);
    const mappings = loadRuleMappings(db, ruleSet.id);
    const { totalDebit, totalCredit } = validateLines(db, mappings, input.lines);
    const journalId = `jrn_${randomUUID()}`;
    const journalNo = nextJournalNo(db, input.documentDate);
    db.prepare(`
      INSERT INTO accounting_journal_entries(
        id, journal_no, source_type, source_id, source_event_version, document_date,
        posting_rule_set_id, payload_hash, actor_user_id, actor_session_id, actor_device_id,
        actor_location_id, is_remote, approval_id, reversal_of, correction_of, reason, memo, idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      journalId,
      journalNo,
      input.sourceType,
      input.sourceId,
      input.sourceEventVersion,
      input.documentDate,
      ruleSet.id,
      payloadHash,
      input.actor.userId,
      input.actor.sessionId,
      input.actor.deviceId,
      input.actor.locationId,
      input.actor.isRemote ? 1 : 0,
      input.approvalId ?? null,
      input.reversalOf ?? null,
      input.correctionOf ?? null,
      input.reason ?? null,
      input.memo ?? null,
      journalKey,
    );
    insertJournalLines(db, journalId, input.lines, mappings);
    writeAuditEvent(db, {
      actor: input.actor,
      action: 'accounting.journal.posted',
      objectType: 'accounting_journal',
      objectId: journalId,
      outcome: 'success',
      after: {
        journalId,
        journalNo,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        lineCount: input.lines.length,
        totalDebitMinor: totalDebit.toString(10),
        totalCreditMinor: totalCredit.toString(10),
        payloadHash,
      },
    });
    input.businessWrite?.(journalId);
    return {
      journalId,
      journalNo,
      lineCount: input.lines.length,
      totalDebitMinor: totalDebit,
      totalCreditMinor: totalCredit,
      replay: false,
    };
  });
}

function rowToEntry(db: DatabaseSync, row: Record<string, unknown>): JournalEntryView {
  const lines = readBigAll<Record<string, unknown>>(db.prepare(`
    SELECT * FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no
  `), row.id).map((line) => ({
    lineNo: Number(line.line_no),
    accountId: Number(line.account_id),
    accountSlot: line.account_slot_snapshot === null ? null : String(line.account_slot_snapshot),
    accountCode: String(line.account_code_snapshot),
    accountName: String(line.account_name_snapshot),
    normalBalance: line.normal_balance_snapshot as 'debit' | 'credit',
    debitMinor: BigInt(line.debit_minor as bigint),
    creditMinor: BigInt(line.credit_minor as bigint),
    dimensions: Object.fromEntries(Object.entries({
      counterpartyType: line.counterparty_type,
      counterpartyId: line.counterparty_id,
      locationId: line.location_id === null ? null : Number(line.location_id),
      originLocationId: line.origin_location_id === null ? null : Number(line.origin_location_id),
      itemId: line.item_id === null ? null : Number(line.item_id),
      paymentChannelCode: line.payment_channel_code,
      bankId: line.bank_id === null ? null : Number(line.bank_id),
      cashSessionId: line.cash_session_id === null ? null : Number(line.cash_session_id),
      sourceLineId: line.source_line_id,
      transferReference: line.transfer_reference,
      taxRateBasisPoints: line.tax_rate_basis_points === null ? null : Number(line.tax_rate_basis_points),
      taxRule: line.tax_rule,
    }).filter(([, value]) => value !== null && value !== undefined)),
    memo: line.memo === null ? null : String(line.memo),
  }));
  return {
    journalId: String(row.id),
    journalNo: String(row.journal_no),
    sourceType: String(row.source_type),
    sourceId: String(row.source_id),
    sourceEventVersion: Number(row.source_event_version),
    documentDate: String(row.document_date),
    postedAt: String(row.posted_at),
    reversalOf: row.reversal_of === null ? null : String(row.reversal_of),
    correctionOf: row.correction_of === null ? null : String(row.correction_of),
    actorUserId: String(row.actor_user_id),
    actorDeviceId: String(row.actor_device_id),
    actorLocationId: row.actor_location_id === null ? null : Number(row.actor_location_id),
    totalDebitMinor: lines.reduce((sum, line) => sum + line.debitMinor, 0n),
    totalCreditMinor: lines.reduce((sum, line) => sum + line.creditMinor, 0n),
    lines,
  };
}

function loadJournalRow(db: DatabaseSync, journalId: string): Record<string, unknown> {
  assertText(journalId, 'journal id');
  const row = db.prepare('SELECT * FROM accounting_journal_entries WHERE id = ?').get(journalId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('journal not found');
  return row;
}

function journalLocationIds(entry: JournalEntryView): number[] {
  const values = new Set<number>();
  for (const line of entry.lines) {
    if (typeof line.dimensions.locationId === 'number') values.add(line.dimensions.locationId);
    if (typeof line.dimensions.originLocationId === 'number') values.add(line.dimensions.originLocationId);
  }
  return [...values].sort((left, right) => left - right);
}

export function readJournalEntry(db: DatabaseSync, actor: ActorContext, journalId: string): JournalEntryView {
  const entry = rowToEntry(db, loadJournalRow(db, journalId));
  const locationIds = journalLocationIds(entry);
  const companyAccess = requireCapability(db, actor, 'accounting.company.read');
  if (!companyAccess.allowed) {
    for (const locationId of locationIds) {
      if (!canAccessLocation(db, actor, locationId)) throw new Error(ACCESS_DENIED);
    }
    const probe = locationIds[0] ?? actor.locationId;
    const access = requireCapability(db, actor, 'accounting.journal.read', { locationId: probe });
    if (!access.allowed) throw new Error(ACCESS_DENIED);
  }
  return entry;
}

interface CorrectOrReverseInput {
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}

function approvalPayload(actionType: string, entry: JournalEntryView, locationIds: number[], reason: string): Record<string, unknown> {
  return {
    actionType,
    journalId: entry.journalId,
    journalNo: entry.journalNo,
    locationId: locationIds[0],
    locationIds,
    totalDebitMinor: entry.totalDebitMinor.toString(10),
    reason,
  };
}

function prepareApproval(
  db: DatabaseSync,
  actor: ActorContext,
  actionType: string,
  entry: JournalEntryView,
  input: CorrectOrReverseInput,
): ApprovalConsumeInput | null {
  const locationIds = journalLocationIds(entry);
  const permissionKey = actionType;
  const access = requireCapability(db, actor, permissionKey, { locationId: locationIds[0] ?? actor.locationId });
  const policyAmount = entry.totalDebitMinor > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(entry.totalDebitMinor);
  const policy = evaluateActionPolicy(db, actor, actionType, { locationId: locationIds[0] ?? actor.locationId, amountMinor: policyAmount });
  if (policy.decision === 'deny') throw new Error('accounting journal action denied by policy');
  const requiresApproval = policy.decision === 'require-approval';
  if (!access.allowed && input.approval === undefined) throw new Error(ACCESS_DENIED);
  if (requiresApproval && input.approval === undefined) throw new Error('approval required');
  if (input.approval === undefined) return null;
  if (db.isTransaction) throw new Error('approval preflight must run outside caller transaction');
  const payload = approvalPayload(actionType, entry, locationIds, input.reason);
  const consumeInput: ApprovalConsumeInput = {
    approvalId: input.approval.approvalId,
    code: input.approval.code,
    actionType,
    payload,
    actor,
    idempotencyKey: `acct-approval-consume:${createHash('sha256').update(input.idempotencyKey, 'utf8').digest('hex')}`,
  };
  validateApprovalForConsumption(db, consumeInput);
  return consumeInput;
}

function inverseLines(lines: JournalEntryLineView[]): JournalLineInput[] {
  return lines.map((line) => {
    if (line.accountSlot === null) throw new Error('original journal line lacks account slot snapshot');
    return {
      accountSlot: line.accountSlot,
      ...(line.creditMinor > 0n ? { debitMinor: line.creditMinor } : {}),
      ...(line.debitMinor > 0n ? { creditMinor: line.debitMinor } : {}),
      dimensions: line.dimensions,
      memo: line.memo ?? undefined,
    };
  });
}

export function reverseJournal(db: DatabaseSync, actor: ActorContext, journalId: string, input: CorrectOrReverseInput): PostedJournalResult {
  assertText(input.reason, 'reason', 500);
  assertText(input.idempotencyKey, 'idempotency key');
  const original = rowToEntry(db, loadJournalRow(db, journalId));
  const key = documentIdempotencyKey({
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    sourceEventVersion: original.sourceEventVersion,
    idempotencyKey: input.idempotencyKey,
  }, 'reverse');
  const lines = inverseLines(original.lines);
  const operation: BusinessDocumentJournalInput = {
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    sourceEventVersion: original.sourceEventVersion + 1,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: input.idempotencyKey,
    actor,
    payload: { reversalOf: original.journalId, reason: input.reason },
    lines,
    reason: input.reason,
    reversalOf: original.journalId,
    journalKeyOverride: key,
  };
  const existing = db.prepare('SELECT id, payload_hash, posting_rule_set_id, document_date FROM accounting_journal_entries WHERE idempotency_key = ?').get(key) as { id: string; payload_hash: string; posting_rule_set_id: string; document_date: string } | undefined;
  if (existing !== undefined) {
    const replayHash = semanticHash({ ...operation, documentDate: existing.document_date }, existing.posting_rule_set_id);
    if (existing.payload_hash !== replayHash) throw new Error('idempotency key conflict');
    return storedResult(db, existing.id, true);
  }
  if (db.prepare('SELECT id FROM accounting_journal_entries WHERE reversal_of = ?').get(journalId)) throw new Error('journal already reversed');
  const approval = prepareApproval(db, actor, 'accounting.journal.reverse', original, input);
  const result = postBusinessDocument(db, {
    ...operation,
    businessWrite: () => {
      if (approval !== null) consumeApproval(db, approval);
    },
  });
  return result;
}

export function correctJournal(db: DatabaseSync, actor: ActorContext, journalId: string, input: CorrectOrReverseInput & { correctionLines: JournalLineInput[] }): PostedJournalResult {
  assertText(input.reason, 'reason', 500);
  assertText(input.idempotencyKey, 'idempotency key');
  if (!Array.isArray(input.correctionLines) || input.correctionLines.length === 0) throw new TypeError('correction lines required');
  const original = rowToEntry(db, loadJournalRow(db, journalId));
  const originalLocations = new Set(journalLocationIds(original));
  for (const line of input.correctionLines) {
    const location = line.dimensions?.locationId;
    if (location !== undefined && !originalLocations.has(location)) throw new Error('correction dimensions incompatible with original journal');
  }
  const key = documentIdempotencyKey({
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    sourceEventVersion: original.sourceEventVersion,
    idempotencyKey: input.idempotencyKey,
  }, 'correct');
  const operation: BusinessDocumentJournalInput = {
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    sourceEventVersion: original.sourceEventVersion + 1,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: input.idempotencyKey,
    actor,
    payload: { correctionOf: original.journalId, reason: input.reason },
    lines: input.correctionLines,
    reason: input.reason,
    correctionOf: original.journalId,
    journalKeyOverride: key,
  };
  const existing = db.prepare('SELECT id, payload_hash, posting_rule_set_id, document_date FROM accounting_journal_entries WHERE idempotency_key = ?').get(key) as { id: string; payload_hash: string; posting_rule_set_id: string; document_date: string } | undefined;
  if (existing !== undefined) {
    const replayHash = semanticHash({ ...operation, documentDate: existing.document_date }, existing.posting_rule_set_id);
    if (existing.payload_hash !== replayHash) throw new Error('idempotency key conflict');
    return storedResult(db, existing.id, true);
  }
  const approval = prepareApproval(db, actor, 'accounting.journal.correct', original, input);
  const correction = postBusinessDocument(db, {
    ...operation,
    businessWrite: () => {
      if (approval !== null) consumeApproval(db, approval);
    },
  });
  return correction;
}
