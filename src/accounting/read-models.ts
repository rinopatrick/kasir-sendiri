import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits } from '../lib/exact-number.ts';
import { readJournalEntry, type JournalEntryView } from './journal-service.ts';

const ACCESS_DENIED = 'access denied';

function rows<T extends object>(statement: StatementSync, ...params: unknown[]): T[] {
  statement.setReadBigInts(true);
  return statement.all(...params as never[]) as T[];
}

function minor(value: bigint | number | string | null): string {
  return BigInt(value ?? 0).toString(10);
}

function companyRead(db: DatabaseSync, actor: ActorContext): boolean {
  return requireCapability(db, actor, 'accounting.company.read').allowed;
}

function allLocations(db: DatabaseSync): number[] {
  return (db.prepare('SELECT id FROM locations ORDER BY id').all() as Array<{ id: number }>).map((row) => Number(row.id));
}

function accessibleLocations(db: DatabaseSync, actor: ActorContext): number[] {
  return allLocations(db).filter((locationId) => canAccessLocation(db, actor, locationId));
}

function requireReadCapability(db: DatabaseSync, actor: ActorContext, key: string, locationIds: readonly number[]): void {
  if (companyRead(db, actor)) return;
  const probe = locationIds[0] ?? accessibleLocations(db, actor)[0] ?? actor.locationId;
  const access = requireCapability(db, actor, key, { locationId: probe });
  if (!access.allowed) throw new Error(ACCESS_DENIED);
  for (const locationId of locationIds) {
    if (!canAccessLocation(db, actor, locationId)) throw new Error(ACCESS_DENIED);
  }
}

function requireReportScope(db: DatabaseSync, actor: ActorContext, key: string, locationId?: number): void {
  if (locationId === undefined) {
    if (!companyRead(db, actor)) throw new Error(ACCESS_DENIED);
    return;
  }
  requireReadCapability(db, actor, key, [locationId]);
}

function journalLocations(db: DatabaseSync, journalId: string): number[] {
  const values = rows<{ location_id: number | null; origin_location_id: number | null }>(
    db.prepare('SELECT location_id, origin_location_id FROM accounting_journal_lines WHERE journal_id = ?'), journalId,
  );
  return [...new Set(values.flatMap((row) => [row.location_id, row.origin_location_id]).filter((value): value is number => value !== null).map((value) => Number(value)))]
    .sort((left, right) => left - right);
}

function journalVisible(db: DatabaseSync, actor: ActorContext, journalId: string): boolean {
  if (companyRead(db, actor)) return true;
  const locations = journalLocations(db, journalId);
  const allowed = new Set(accessibleLocations(db, actor));
  return locations.every((locationId) => allowed.has(locationId));
}

function invisibleJournalIds(db: DatabaseSync, actor: ActorContext): Set<string> {
  const accessible = accessibleLocations(db, actor);
  const placeholders = accessible.map(() => '?').join(',');
  const locationClause = accessible.length === 0
    ? 'location_id IS NOT NULL'
    : `location_id IS NOT NULL AND location_id NOT IN (${placeholders})`;
  const originClause = accessible.length === 0
    ? 'origin_location_id IS NOT NULL'
    : `origin_location_id IS NOT NULL AND origin_location_id NOT IN (${placeholders})`;
  const params = accessible.length === 0 ? [] : [...accessible, ...accessible];
  const invisible = db.prepare(`
    SELECT DISTINCT journal_id FROM accounting_journal_lines
    WHERE (${locationClause}) OR (${originClause})
  `).all(...params as never[]) as Array<{ journal_id: string }>;
  return new Set(invisible.map((row) => String(row.journal_id)));
}

function requireJournalVisibility(db: DatabaseSync, actor: ActorContext, journalId: string): void {
  const locations = journalLocations(db, journalId);
  requireReadCapability(db, actor, 'accounting.journal.read', locations);
  if (!journalVisible(db, actor, journalId)) throw new Error(ACCESS_DENIED);
}

export interface JournalListFilters {
  from?: string;
  to?: string;
  sourceType?: string;
  accountCode?: string;
  accountId?: number;
  locationId?: number;
}

function serializeJournal(entry: JournalEntryView): Record<string, unknown> {
  return {
    journalId: entry.journalId,
    journalNo: entry.journalNo,
    sourceType: entry.sourceType,
    sourceId: entry.sourceId,
    sourceEventVersion: entry.sourceEventVersion,
    documentDate: entry.documentDate,
    postedAt: entry.postedAt,
    reversalOf: entry.reversalOf,
    correctionOf: entry.correctionOf,
    actorUserId: entry.actorUserId,
    actorDeviceId: entry.actorDeviceId,
    actorLocationId: entry.actorLocationId,
    totalDebitMinor: entry.totalDebitMinor.toString(10),
    totalCreditMinor: entry.totalCreditMinor.toString(10),
    lines: entry.lines.map((line) => ({
      lineNo: line.lineNo,
      accountId: line.accountId,
      accountSlot: line.accountSlot,
      accountCode: line.accountCode,
      accountName: line.accountName,
      normalBalance: line.normalBalance,
      debitMinor: line.debitMinor.toString(10),
      creditMinor: line.creditMinor.toString(10),
      dimensions: line.dimensions,
      memo: line.memo,
    })),
  };
}

export function listJournalEntries(db: DatabaseSync, actor: ActorContext, filters: JournalListFilters): { entries: Array<Record<string, unknown>> } {
  if (filters.locationId !== undefined) requireReportScope(db, actor, 'accounting.journal.read', filters.locationId);
  else requireReadCapability(db, actor, 'accounting.journal.read', []);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.from !== undefined) { clauses.push('e.document_date >= ?'); params.push(filters.from); }
  if (filters.to !== undefined) { clauses.push('e.document_date <= ?'); params.push(filters.to); }
  if (filters.sourceType !== undefined) { clauses.push('e.source_type = ?'); params.push(filters.sourceType); }
  const lineFilters: string[] = [];
  if (filters.accountCode !== undefined) { lineFilters.push('lf.account_code_snapshot = ?'); params.push(filters.accountCode); }
  if (filters.accountId !== undefined) { lineFilters.push('lf.account_id = ?'); params.push(filters.accountId); }
  if (filters.locationId !== undefined) { lineFilters.push('lf.location_id = ?'); params.push(filters.locationId); }
  if (lineFilters.length > 0) {
    clauses.push(`e.id IN (SELECT lf.journal_id FROM accounting_journal_lines lf WHERE ${lineFilters.map((filter) => `(${filter})`).join(' AND ')})`);
  }
  const rowsAll = rows<Record<string, unknown>>(db.prepare(`
    SELECT e.id, e.journal_no, e.source_type, e.source_id, e.source_event_version, e.document_date, e.posted_at,
      e.reversal_of, e.correction_of,
      COUNT(l.line_no) AS line_count, COALESCE(SUM(l.debit_minor), 0) AS total_debit, COALESCE(SUM(l.credit_minor), 0) AS total_credit
    FROM accounting_journal_entries e
    JOIN accounting_journal_lines l ON l.journal_id = e.id
    ${clauses.length === 0 ? '' : `WHERE ${clauses.join(' AND ')}`}
    GROUP BY e.id
    ORDER BY e.posted_at DESC, e.journal_no DESC
  `), ...params);
  const unrestricted = companyRead(db, actor);
  const invisible = unrestricted ? new Set<string>() : invisibleJournalIds(db, actor);
  const entries = rowsAll.filter((row) => {
    const id = String(row.id);
    if (!unrestricted && invisible.has(id)) return false;
    return true;
  }).map((row) => ({
    journalId: String(row.id),
    journalNo: String(row.journal_no),
    sourceType: String(row.source_type),
    sourceId: String(row.source_id),
    sourceEventVersion: Number(row.source_event_version),
    documentDate: String(row.document_date),
    postedAt: String(row.posted_at),
    reversalOf: row.reversal_of === null ? null : String(row.reversal_of),
    correctionOf: row.correction_of === null ? null : String(row.correction_of),
    lineCount: Number(row.line_count),
    totalDebitMinor: minor(row.total_debit as bigint),
    totalCreditMinor: minor(row.total_credit as bigint),
  }));
  return { entries };
}

export function readJournalDetail(db: DatabaseSync, actor: ActorContext, journalId: string): Record<string, unknown> {
  requireJournalVisibility(db, actor, journalId);
  return serializeJournal(readJournalEntry(db, actor, journalId));
}

interface ReportFilters { from?: string; to?: string; locationId?: number }

function reportWhere(filters: ReportFilters): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.from !== undefined) { clauses.push('e.document_date >= ?'); params.push(filters.from); }
  if (filters.to !== undefined) { clauses.push('e.document_date <= ?'); params.push(filters.to); }
  if (filters.locationId !== undefined) { clauses.push('l.location_id = ?'); params.push(filters.locationId); }
  return { where: clauses.length === 0 ? '' : `WHERE ${clauses.join(' AND ')}`, params };
}

export function trialBalance(db: DatabaseSync, actor: ActorContext, filters: ReportFilters): Record<string, unknown> {
  requireReportScope(db, actor, 'accounting.journal.read', filters.locationId);
  const { where, params } = reportWhere(filters);
  const accountRows = rows<Record<string, unknown>>(db.prepare(`
    SELECT a.id AS account_id, a.code, a.name, a.normal_balance,
      COALESCE(SUM(l.debit_minor), 0) AS debit, COALESCE(SUM(l.credit_minor), 0) AS credit
    FROM accounting_accounts a
    JOIN accounting_journal_lines l ON l.account_id = a.id
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    ${where}
    GROUP BY a.id
    ORDER BY a.code
  `), ...params);
  let debit = 0n;
  let credit = 0n;
  const resultRows = accountRows.map((row) => {
    const rowDebit = BigInt(row.debit as bigint);
    const rowCredit = BigInt(row.credit as bigint);
    debit += rowDebit;
    credit += rowCredit;
    return {
      accountId: Number(row.account_id), accountCode: String(row.code), accountName: String(row.name), normalBalance: String(row.normal_balance),
      debitMinor: rowDebit.toString(10), creditMinor: rowCredit.toString(10), balanceMinor: (rowDebit - rowCredit).toString(10),
    };
  });
  return { rows: resultRows, totals: { debitMinor: debit.toString(10), creditMinor: credit.toString(10), balanced: debit === credit } };
}

export function generalLedger(db: DatabaseSync, actor: ActorContext, filters: ReportFilters & { accountId: number }): Record<string, unknown> {
  requireReportScope(db, actor, 'accounting.journal.read', filters.locationId);
  if (!Number.isSafeInteger(filters.accountId) || filters.accountId <= 0) throw new TypeError('accountId must be positive integer');
  const clauses = ['l.account_id = ?'];
  const params: unknown[] = [filters.accountId];
  if (filters.from !== undefined) { clauses.push('e.document_date >= ?'); params.push(filters.from); }
  if (filters.to !== undefined) { clauses.push('e.document_date <= ?'); params.push(filters.to); }
  if (filters.locationId !== undefined) { clauses.push('l.location_id = ?'); params.push(filters.locationId); }
  const lineRows = rows<Record<string, unknown>>(db.prepare(`
    SELECT e.id AS journal_id, e.journal_no, e.source_type, e.source_id, e.document_date, e.posted_at,
      l.line_no, l.debit_minor, l.credit_minor, l.memo, l.location_id, l.origin_location_id, l.item_id
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY e.document_date, e.posted_at, e.journal_no, l.line_no
  `), ...params);
  let running = 0n;
  return {
    rows: lineRows.map((row) => {
      const debit = BigInt(row.debit_minor as bigint);
      const credit = BigInt(row.credit_minor as bigint);
      running += debit - credit;
      return {
        journalId: String(row.journal_id), journalNo: String(row.journal_no), sourceType: String(row.source_type), sourceId: String(row.source_id),
        documentDate: String(row.document_date), postedAt: String(row.posted_at), lineNo: Number(row.line_no),
        debitMinor: debit.toString(10), creditMinor: credit.toString(10), runningBalanceMinor: running.toString(10),
        locationId: row.location_id === null ? null : Number(row.location_id),
        originLocationId: row.origin_location_id === null ? null : Number(row.origin_location_id),
        itemId: row.item_id === null ? null : Number(row.item_id), memo: row.memo === null ? null : String(row.memo),
      };
    }),
  };
}

function evidenceKey(itemId: number, locationId: number): string {
  return `${itemId}:${locationId}`;
}

function addEvidence(map: Map<string, { itemId: number; locationId: number; amount: bigint }>, itemId: number, locationId: number, amount: bigint): void {
  const key = evidenceKey(itemId, locationId);
  const existing = map.get(key) ?? { itemId, locationId, amount: 0n };
  existing.amount += amount;
  map.set(key, existing);
}

function movementAmount(qty: number, unitCost: number): bigint {
  return roundHalfUpToMinorUnits(multiplyExactDecimal(parseExactDecimal(Math.abs(qty)), parseExactDecimal(unitCost)), 2);
}

function movementInventoryEvidence(db: DatabaseSync, locationId?: number): Map<string, { itemId: number; locationId: number; amount: bigint }> {
  const params: unknown[] = [];
  let where = 'WHERE unit_cost IS NOT NULL';
  if (locationId !== undefined) { where += ' AND (from_loc = ? OR to_loc = ?)'; params.push(locationId, locationId); }
  const movementRows = rows<Record<string, unknown>>(db.prepare(`SELECT item_id, qty, from_loc, to_loc, unit_cost FROM movements ${where}`), ...params);
  const evidence = new Map<string, { itemId: number; locationId: number; amount: bigint }>();
  for (const row of movementRows) {
    const qty = Number(row.qty);
    const cost = Number(row.unit_cost);
    const itemId = Number(row.item_id);
    const amount = movementAmount(qty, cost);
    if (qty > 0) {
      const destination = row.to_loc === null ? null : Number(row.to_loc);
      if (destination !== null && (locationId === undefined || destination === locationId)) addEvidence(evidence, itemId, destination, amount);
    } else {
      const origin = row.from_loc === null ? null : Number(row.from_loc);
      if (origin !== null && (locationId === undefined || origin === locationId)) addEvidence(evidence, itemId, origin, -amount);
    }
  }
  return evidence;
}

function journalInventoryEvidence(db: DatabaseSync, locationId?: number): Map<string, { itemId: number; locationId: number; amount: bigint }> {
  const params: unknown[] = [];
  let where = `WHERE l.account_code_snapshot = '1200' AND l.item_id IS NOT NULL AND l.location_id IS NOT NULL`;
  if (locationId !== undefined) { where += ' AND l.location_id = ?'; params.push(locationId); }
  const lineRows = rows<Record<string, unknown>>(db.prepare(`
    SELECT l.item_id, l.location_id, l.debit_minor, l.credit_minor
    FROM accounting_journal_lines l ${where}
  `), ...params);
  const evidence = new Map<string, { itemId: number; locationId: number; amount: bigint }>();
  for (const row of lineRows) {
    addEvidence(
      evidence,
      Number(row.item_id),
      Number(row.location_id),
      BigInt(row.debit_minor as bigint) - BigInt(row.credit_minor as bigint),
    );
  }
  return evidence;
}

export function inventoryReconciliation(db: DatabaseSync, actor: ActorContext, locationId?: number): Record<string, unknown> {
  requireReportScope(db, actor, 'accounting.reconciliation.read', locationId);
  const movement = movementInventoryEvidence(db, locationId);
  const journal = journalInventoryEvidence(db, locationId);
  const keys = [...new Set([...movement.keys(), ...journal.keys()])].sort();
  const rowsOut = keys.map((key) => {
    const movementRow = movement.get(key);
    const journalRow = journal.get(key);
    const itemId = (journalRow ?? movementRow)!.itemId;
    const rowLocationId = (journalRow ?? movementRow)!.locationId;
    const movementAmountMinor = movementRow?.amount ?? 0n;
    const journalAmountMinor = journalRow?.amount ?? 0n;
    const difference = journalAmountMinor - movementAmountMinor;
    return {
      itemId,
      locationId: rowLocationId,
      movementValuationMinor: movementAmountMinor.toString(10),
      journalValuationMinor: journalAmountMinor.toString(10),
      differenceMinor: difference.toString(10),
      status: difference === 0n ? 'matched' : 'unexplained_difference',
    };
  });
  return {
    status: rowsOut.every((row) => row.status === 'matched') ? 'matched' : 'unexplained_difference',
    rows: rowsOut,
  };
}

function balanceLines(db: DatabaseSync, accountCode: string, locationId?: number): Array<Record<string, unknown>> {
  const params: unknown[] = [accountCode];
  let where = 'WHERE l.account_code_snapshot = ?';
  if (locationId !== undefined) { where += ' AND l.location_id = ?'; params.push(locationId); }
  return rows<Record<string, unknown>>(db.prepare(`
    SELECT l.location_id, l.payment_channel_code, l.bank_id,
      COALESCE(SUM(l.debit_minor), 0) AS debit, COALESCE(SUM(l.credit_minor), 0) AS credit,
      MIN(e.document_date) AS oldest_document_date, MAX(e.document_date) AS newest_document_date
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    ${where}
    GROUP BY l.location_id, l.payment_channel_code, l.bank_id
    ORDER BY l.location_id, l.payment_channel_code, l.bank_id
  `), ...params);
}

export function clearingReconciliation(db: DatabaseSync, actor: ActorContext, locationId?: number): Record<string, unknown> {
  requireReportScope(db, actor, 'accounting.reconciliation.read', locationId);
  const rowsOut = balanceLines(db, '1020', locationId).map((row) => {
    const balance = BigInt(row.debit as bigint) - BigInt(row.credit as bigint);
    return {
      locationId: row.location_id === null ? null : Number(row.location_id),
      channelCode: row.payment_channel_code === null ? null : String(row.payment_channel_code),
      bankId: row.bank_id === null ? null : Number(row.bank_id),
      balanceMinor: balance.toString(10),
      oldestDocumentDate: row.oldest_document_date === null ? null : String(row.oldest_document_date),
      newestDocumentDate: row.newest_document_date === null ? null : String(row.newest_document_date),
      status: balance === 0n ? 'matched' : 'unexplained_difference',
    };
  });
  return { status: rowsOut.every((row) => row.status === 'matched') ? 'matched' : 'unexplained_difference', rows: rowsOut };
}

export function cashBankReconciliation(db: DatabaseSync, actor: ActorContext, locationId?: number): Record<string, unknown> {
  requireReportScope(db, actor, 'accounting.reconciliation.read', locationId);
  const rowsOut = ['1000', '1010', '1030'].flatMap((accountCode) => balanceLines(db, accountCode, locationId).map((row) => {
    const balance = BigInt(row.debit as bigint) - BigInt(row.credit as bigint);
    return {
      accountCode,
      locationId: row.location_id === null ? null : Number(row.location_id),
      bankId: row.bank_id === null ? null : Number(row.bank_id),
      channelCode: row.payment_channel_code === null ? null : String(row.payment_channel_code),
      journalBalanceMinor: balance.toString(10),
      status: 'matched',
    };
  }));
  return { status: 'matched', rows: rowsOut };
}

function parseDimensions(text: string | null): Record<string, unknown> {
  if (text === null) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

export function readCutoverBatch(db: DatabaseSync, actor: ActorContext, batchId: string): Record<string, unknown> {
  const batch = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as Record<string, unknown> | undefined;
  if (!batch) throw new Error('opening balance batch not found');
  const lineRows = rows<Record<string, unknown>>(db.prepare(`
    SELECT l.*, a.code AS account_code, a.name AS account_name
    FROM accounting_opening_balance_lines l
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.batch_id = ? ORDER BY l.line_no
  `), batchId);
  const locations = [...new Set(lineRows.flatMap((row) => {
    const dimensions = parseDimensions(row.dimensions_json as string | null);
    return [dimensions.locationId, dimensions.originLocationId].filter((value): value is number => typeof value === 'number');
  }))];
  requireReadCapability(db, actor, 'accounting.cutover.read', locations);
  return {
    id: String(batch.id),
    status: String(batch.status),
    cutoverDate: String(batch.cutover_date),
    source: String(batch.source),
    evidenceSummary: String(batch.evidence_summary),
    journalId: batch.journal_id === null ? null : String(batch.journal_id),
    lines: lineRows.map((row) => ({
      lineNo: Number(row.line_no),
      accountCode: String(row.account_code),
      accountName: String(row.account_name),
      debitMinor: minor(row.debit_minor as bigint),
      creditMinor: minor(row.credit_minor as bigint),
      dimensions: parseDimensions(row.dimensions_json as string | null),
      evidenceRef: String(row.evidence_ref),
      memo: row.memo === null ? null : String(row.memo),
    })),
  };
}
