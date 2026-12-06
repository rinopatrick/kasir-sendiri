import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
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
export interface OpeningBalanceBatchInput { cutoverDate: string; source: string; evidenceSummary: string; lines: OpeningBalanceLineInput[] }
export interface OpeningBalanceBatch { id: string; status: 'draft' | 'approved' | 'posted'; cutoverDate: string; source: string; evidenceSummary: string; journalId: string | null }

function text(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  return value.trim();
}
function access(db: DatabaseSync, actor: ActorContext, key: string, locationId: number | null): void {
  if (!requireCapability(db, actor, key, { locationId }).allowed) throw new Error('access denied');
}
function accountId(db: DatabaseSync, code: string): number {
  const row = db.prepare('SELECT id FROM accounting_accounts WHERE code = ? AND active = 1').get(code) as { id: number } | undefined;
  if (!row) throw new Error('unknown or inactive account');
  return row.id;
}
function validateLine(db: DatabaseSync, line: OpeningBalanceLineInput): void {
  text(line.evidenceRef, 'evidence reference');
  const debit = line.debitMinor ?? 0n, credit = line.creditMinor ?? 0n;
  if (typeof debit !== 'bigint' || typeof credit !== 'bigint' || debit < 0n || credit < 0n || (debit > 0n) === (credit > 0n)) throw new TypeError('opening balance line amount invalid');
  if ((line.accountCode === '1000' || line.accountCode === '1010') && /unknown|unclear|tidak diketahui/i.test(line.evidenceRef)) throw new Error('unknown settlement must not become cash/bank');
  if ((line.accountCode === '1100' || line.accountCode === '2000') && (!line.dimensions?.counterpartyType || !line.dimensions?.counterpartyId)) throw new Error('counterparty dimension required');
  const d = line.dimensions ?? {};
  if (line.accountCode === '1200' && (!d.itemId || !d.locationId)) throw new Error('inventory dimensions required');
  if (line.accountCode === '1000' && !d.locationId) throw new Error('cash location dimension required');
  if (line.accountCode === '1010' && !d.bankId) throw new Error('bank dimension required');
  if (line.accountCode === '1020' && (!d.paymentChannelCode || !d.bankId)) throw new Error('clearing dimensions required');
  accountId(db, line.accountCode);
}
function totals(lines: OpeningBalanceLineInput[]): [bigint, bigint] {
  return [lines.reduce((sum, line) => sum + (line.debitMinor ?? 0n), 0n), lines.reduce((sum, line) => sum + (line.creditMinor ?? 0n), 0n)];
}
function row(db: DatabaseSync, id: string): Record<string, unknown> {
  const found = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!found) throw new Error('opening balance batch not found');
  return found;
}
function view(r: Record<string, unknown>): OpeningBalanceBatch {
  return { id: String(r.id), status: r.status as OpeningBalanceBatch['status'], cutoverDate: String(r.cutover_date), source: String(r.source), evidenceSummary: String(r.evidence_summary), journalId: r.journal_id === null ? null : String(r.journal_id) };
}
export function createOpeningBalanceBatch(db: DatabaseSync, actor: ActorContext, input: OpeningBalanceBatchInput): OpeningBalanceBatch {
  if (!Array.isArray(input?.lines) || input.lines.length === 0) throw new TypeError('opening balance lines required');
  text(input.cutoverDate, 'cutover date'); text(input.source, 'source'); text(input.evidenceSummary, 'evidence summary');
  access(db, actor, 'accounting.cutover.post', actor.locationId);
  for (const line of input.lines) validateLine(db, line);
  const [debit, credit] = totals(input.lines);
  if (debit !== credit || debit === 0n) throw new Error('opening balance batch must be balanced');
  return transacted(db, () => {
    const id = `obb_${randomUUID()}`;
    db.prepare('INSERT INTO accounting_opening_balance_batches(id,status,cutover_date,source,evidence_summary,created_by) VALUES(?,?,?,?,?,?)')
      .run(id, 'draft', input.cutoverDate, input.source.trim(), input.evidenceSummary.trim(), actor.userId);
    input.lines.forEach((line, index) => db.prepare('INSERT INTO accounting_opening_balance_lines(batch_id,line_no,account_id,debit_minor,credit_minor,dimensions_json,evidence_ref,memo) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, index + 1, accountId(db, line.accountCode), line.debitMinor ?? 0n, line.creditMinor ?? 0n, JSON.stringify(line.dimensions ?? {}), line.evidenceRef.trim(), line.memo ?? null));
    writeAuditEvent(db, { actor, action: 'accounting.cutover.batch_created', objectType: 'opening_balance_batch', objectId: id, outcome: 'success', after: { batchId: id, lineCount: input.lines.length, totalDebitMinor: debit.toString(10) } });
    return view(row(db, id));
  });
}
export function approveOpeningBalanceBatch(db: DatabaseSync, actor: ActorContext, batchId: string, approval?: { approvalId: string }): OpeningBalanceBatch {
  access(db, actor, 'accounting.cutover.post', actor.locationId);
  return transacted(db, () => {
    const current = row(db, batchId);
    if (current.status !== 'draft') throw new Error('opening balance batch is not draft');
    db.prepare("UPDATE accounting_opening_balance_batches SET status='approved', approved_by=?, approval_id=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(actor.userId, approval?.approvalId ?? null, batchId);
    writeAuditEvent(db, { actor, action: 'accounting.cutover.batch_approved', objectType: 'opening_balance_batch', objectId: batchId, outcome: 'success', approvalId: approval?.approvalId, after: { batchId, status: 'approved' } });
    return view(row(db, batchId));
  });
}
export function postOpeningBalanceBatch(db: DatabaseSync, actor: ActorContext, batchId: string, idempotencyKey: string): PostedJournalResult {
  text(idempotencyKey, 'idempotency key');
  access(db, actor, 'accounting.cutover.post', actor.locationId);
  const batch = row(db, batchId);
  if (batch.status === 'posted' && batch.journal_id) {
    const journal = db.prepare('SELECT * FROM accounting_journal_entries WHERE id = ?').get(String(batch.journal_id)) as Record<string, unknown>;
    return { journalId: String(journal.id), journalNo: String(journal.journal_no), lineCount: linesCount(db, String(journal.id)), totalDebitMinor: journalTotals(db, String(journal.id))[0], totalCreditMinor: journalTotals(db, String(journal.id))[1], replay: true };
  }
  if (batch.status !== 'approved') throw new Error('opening balance batch is not approved');
  const lines = db.prepare('SELECT l.*, a.code FROM accounting_opening_balance_lines l JOIN accounting_accounts a ON a.id=l.account_id WHERE batch_id=? ORDER BY line_no').all(batchId) as Array<Record<string, unknown>>;
  const journalLines: JournalLineInput[] = lines.map((line) => ({ accountSlot: `opening.account.${String(line.code)}`, debitMinor: BigInt(line.debit_minor as bigint), creditMinor: BigInt(line.credit_minor as bigint), dimensions: JSON.parse(String(line.dimensions_json)) as JournalDimensions, memo: line.memo === null ? undefined : String(line.memo) }));
  return transacted(db, () => {
    const posted = postBusinessDocument(db, {
      sourceType: 'opening_balance', sourceId: batchId, sourceEventVersion: 1, documentDate: String(batch.cutover_date), idempotencyKey, actor,
      payload: { batchId, evidenceSummary: batch.evidence_summary }, lines: journalLines, reason: 'opening balance cutover',
    });
    const changed = db.prepare("UPDATE accounting_opening_balance_batches SET status='posted', journal_id=?, idempotency_key=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='approved'").run(posted.journalId, idempotencyKey, batchId);
    if (Number(changed.changes) !== 1) throw new Error('opening balance batch post transition failed');
    writeAuditEvent(db, { actor, action: 'accounting.cutover.batch_posted', objectType: 'opening_balance_batch', objectId: batchId, outcome: 'success', after: { batchId, journalId: posted.journalId, status: 'posted' } });
    return posted;
  });
}
function journalTotals(db: DatabaseSync, journalId: string): [bigint, bigint] {
  const row = db.prepare('SELECT COALESCE(SUM(debit_minor),0) AS debit, COALESCE(SUM(credit_minor),0) AS credit FROM accounting_journal_lines WHERE journal_id=?').get(journalId) as { debit: bigint; credit: bigint };
  return [BigInt(row.debit), BigInt(row.credit)];
}
function linesCount(db: DatabaseSync, journalId: string): number {
  return Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_lines WHERE journal_id=?').get(journalId) as { count: number }).count);
}
