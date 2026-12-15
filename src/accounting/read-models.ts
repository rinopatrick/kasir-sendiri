import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import {
  addExactDecimal,
  divideExactDecimal,
  exactDecimalToString,
  minorUnitsToApiString,
  multiplyExactDecimal,
  parseExactDecimal,
  roundHalfUpToMinorUnits,
  subtractExactDecimal,
  type ExactDecimal,
} from '../lib/exact-number.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

const ACCESS_DENIED = 'access denied';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface JournalListFilter {
  from?: string;
  to?: string;
  sourceType?: string;
  sourceId?: string;
  accountCode?: string;
  locationId?: number;
  accountId?: number;
  reversalOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface ReportPeriodFilter {
  from?: string;
  to?: string;
  locationId?: number;
}

export interface TrialBalanceFilter extends ReportPeriodFilter {
  // Backward-compatible alias for `to`; supplying both with different dates is rejected as ambiguous.
  asOf?: string;
}

export interface AsOfFilter {
  asOf?: string;
  to?: string;
  locationId?: number;
}

interface AccountRow {
  id: number;
  code: string;
  name: string;
  type: string;
  normal_balance: string;
  active: number;
}

interface JournalLineRow {
  journal_id: string;
  line_no: number;
  account_id: number;
  account_slot_snapshot: string | null;
  account_code_snapshot: string;
  account_name_snapshot: string;
  normal_balance_snapshot: string;
  debit_minor: bigint;
  credit_minor: bigint;
  counterparty_type: string | null;
  counterparty_id: string | null;
  location_id: number | null;
  origin_location_id: number | null;
  item_id: number | null;
  payment_channel_code: string | null;
  bank_id: number | null;
  cash_session_id: number | null;
  source_line_id: string | null;
  transfer_reference: string | null;
  tax_rate_basis_points: number | null;
  tax_rule: string | null;
  memo: string | null;
}

interface JournalEntryRow {
  id: string;
  journal_no: string;
  source_type: string;
  source_id: string;
  source_event_version: number;
  document_date: string;
  posted_at: string;
  actor_user_id: string;
  actor_device_id: string;
  actor_location_id: number | null;
  reversal_of: string | null;
  correction_of: string | null;
  reason: string | null;
  memo: string | null;
}

interface FinancialLineRow {
  journal_id: string;
  journal_no: string;
  source_type: string;
  source_id: string;
  document_date: string;
  posted_at: string;
  line_no: number;
  account_id: number;
  account_code: string;
  account_name: string;
  account_type: string;
  normal_balance: string;
  debit_minor: bigint;
  credit_minor: bigint;
  location_id: number | null;
  origin_location_id: number | null;
  item_id: number | null;
  payment_channel_code: string | null;
  bank_id: number | null;
  cash_session_id: number | null;
}

function assertDate(value: string | undefined, name: string): void {
  if (value === undefined) return;
  if (!DATE_PATTERN.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) throw new TypeError(`${name} invalid`);
}

function assertFilterDates(filter: { from?: string; to?: string }): void {
  assertDate(filter.from, 'from date');
  assertDate(filter.to, 'to date');
  if (filter.from !== undefined && filter.to !== undefined && filter.from > filter.to) throw new TypeError('date range invalid');
}

function assertPositiveInteger(value: number | undefined, name: string): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0)) throw new TypeError(`${name} invalid`);
}

function apiMinor(value: bigint): string {
  return minorUnitsToApiString(value);
}

function signedBalance(debit: bigint, credit: bigint, normalBalance: string): bigint {
  return normalBalance === 'debit' ? debit - credit : credit - debit;
}

function movementBalance(debit: bigint, credit: bigint): bigint {
  return debit - credit;
}

function locationRows(db: DatabaseSync): Array<{ id: number; name: string }> {
  return db.prepare('SELECT id, name FROM locations WHERE id <> 0 ORDER BY id').all() as unknown as Array<{ id: number; name: string }>;
}

function locationName(db: DatabaseSync, locationId: number | null): string | null {
  if (locationId === null) return null;
  const row = db.prepare('SELECT name FROM locations WHERE id = ?').get(locationId) as { name: string } | undefined;
  return row?.name ?? `Lokasi ${locationId}`;
}

function accountingLocations(db: DatabaseSync, actor: ActorContext, capability: 'accounting.journal.read' | 'accounting.reconciliation.read'): number[] {
  return locationRows(db)
    .filter((location) => requireCapability(db, actor, capability, { locationId: location.id }).allowed)
    .map((location) => location.id);
}

function journalLocations(db: DatabaseSync, actor: ActorContext): number[] {
  return accountingLocations(db, actor, 'accounting.journal.read');
}

function hasCompanyAccess(db: DatabaseSync, actor: ActorContext, capability: 'accounting.journal.read' | 'accounting.reconciliation.read' = 'accounting.journal.read'): boolean {
  return requireCapability(db, actor, 'accounting.company.read').allowed && accountingLocations(db, actor, capability).length > 0;
}

function assertJournalAccessAt(db: DatabaseSync, actor: ActorContext, locationId: number): void {
  assertAccountingAccessAt(db, actor, locationId, 'accounting.journal.read');
}

function assertAccountingAccessAt(db: DatabaseSync, actor: ActorContext, locationId: number, capability: 'accounting.journal.read' | 'accounting.reconciliation.read'): void {
  if (!Number.isSafeInteger(locationId) || locationId <= 0) throw new TypeError('locationId invalid');
  if (!requireCapability(db, actor, capability, { locationId }).allowed) throw new Error(ACCESS_DENIED);
}

function reportLocation(db: DatabaseSync, actor: ActorContext, locationId: number | undefined, capability: 'accounting.journal.read' | 'accounting.reconciliation.read' = 'accounting.journal.read'): number | null {
  if (locationId !== undefined) {
    assertAccountingAccessAt(db, actor, locationId, capability);
    return locationId;
  }
  if (hasCompanyAccess(db, actor, capability)) return null;
  throw new Error(ACCESS_DENIED);
}

function costVisibleAt(db: DatabaseSync, actor: ActorContext, locationId: number | null): boolean {
  if (locationId === null) return false;
  return requireCapability(db, actor, 'inventory.cost.read', { locationId }).allowed;
}

function entryLineRows(db: DatabaseSync, journalId: string): JournalLineRow[] {
  const statement = db.prepare('SELECT * FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no');
  statement.setReadBigInts(true);
  return (statement.all(journalId) as unknown as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    line_no: Number(row.line_no),
    account_id: Number(row.account_id),
    location_id: row.location_id === null ? null : Number(row.location_id),
    origin_location_id: row.origin_location_id === null ? null : Number(row.origin_location_id),
    item_id: row.item_id === null ? null : Number(row.item_id),
    bank_id: row.bank_id === null ? null : Number(row.bank_id),
    cash_session_id: row.cash_session_id === null ? null : Number(row.cash_session_id),
    tax_rate_basis_points: row.tax_rate_basis_points === null ? null : Number(row.tax_rate_basis_points),
  })) as unknown as JournalLineRow[];
}

function entryLocations(lines: readonly JournalLineRow[]): number[] {
  const values = new Set<number>();
  for (const line of lines) {
    if (line.location_id !== null) values.add(Number(line.location_id));
    if (line.origin_location_id !== null) values.add(Number(line.origin_location_id));
  }
  return [...values].sort((left, right) => left - right);
}

function canReadEntryLocations(db: DatabaseSync, actor: ActorContext, locations: readonly number[]): boolean {
  if (hasCompanyAccess(db, actor)) return true;
  const allowed = new Set(journalLocations(db, actor));
  if (locations.length === 0) return allowed.size > 0;
  return locations.every((locationId) => allowed.has(locationId));
}

function lineDimensions(line: JournalLineRow) {
  return Object.fromEntries(Object.entries({
    counterpartyType: line.counterparty_type,
    counterpartyId: line.counterparty_id,
    locationId: line.location_id,
    originLocationId: line.origin_location_id,
    itemId: line.item_id,
    paymentChannelCode: line.payment_channel_code,
    bankId: line.bank_id,
    cashSessionId: line.cash_session_id,
    sourceLineId: line.source_line_id,
    transferReference: line.transfer_reference,
    taxRateBasisPoints: line.tax_rate_basis_points,
    taxRule: line.tax_rule,
  }).filter(([, value]) => value !== null && value !== undefined));
}

function entrySummary(row: JournalEntryRow, lines: readonly JournalLineRow[]) {
  const totalDebit = lines.reduce((sum, line) => sum + line.debit_minor, 0n);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit_minor, 0n);
  return {
    journalId: row.id,
    journalNo: row.journal_no,
    sourceType: row.source_type,
    sourceId: row.source_id,
    sourceEventVersion: row.source_event_version,
    documentDate: row.document_date,
    postedAt: row.posted_at,
    actorUserId: row.actor_user_id,
    actorDeviceId: row.actor_device_id,
    actorLocationId: row.actor_location_id,
    reversalOf: row.reversal_of,
    correctionOf: row.correction_of,
    reason: row.reason,
    memo: row.memo,
    totalDebitMinor: apiMinor(totalDebit),
    totalCreditMinor: apiMinor(totalCredit),
    lineCount: lines.length,
    locationIds: entryLocations(lines),
  };
}

export function listJournalEntries(db: DatabaseSync, actor: ActorContext, filter: JournalListFilter) {
  assertFilterDates(filter);
  assertPositiveInteger(filter.locationId, 'locationId');
  assertPositiveInteger(filter.accountId, 'accountId');
  assertPositiveInteger(filter.limit, 'limit');
  if (filter.offset !== undefined && (!Number.isSafeInteger(filter.offset) || filter.offset < 0)) throw new TypeError('offset invalid');
  const companyWide = hasCompanyAccess(db, actor);
  const accessible = journalLocations(db, actor);
  if (filter.locationId !== undefined) assertJournalAccessAt(db, actor, filter.locationId);
  else if (!companyWide && accessible.length === 0) throw new Error(ACCESS_DENIED);

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter.from !== undefined) { conditions.push('e.document_date >= ?'); params.push(filter.from); }
  if (filter.to !== undefined) { conditions.push('e.document_date <= ?'); params.push(filter.to); }
  if (filter.sourceType !== undefined) { conditions.push('e.source_type = ?'); params.push(filter.sourceType); }
  if (filter.sourceId !== undefined) { conditions.push('e.source_id = ?'); params.push(filter.sourceId); }
  if (filter.reversalOnly === true) conditions.push('e.reversal_of IS NOT NULL');
  const lineFilters: string[] = [];
  if (filter.accountId !== undefined) { lineFilters.push('lf.account_id = ?'); params.push(filter.accountId); }
  if (filter.accountCode !== undefined) { lineFilters.push('lf.account_code_snapshot = ?'); params.push(filter.accountCode); }
  if (filter.locationId !== undefined) { lineFilters.push('lf.location_id = ?'); params.push(filter.locationId); }
  if (lineFilters.length > 0) {
    conditions.push(`e.id IN (SELECT lf.journal_id FROM accounting_journal_lines lf WHERE ${lineFilters.map((lineFilter) => `(${lineFilter})`).join(' AND ')})`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const statement = db.prepare(`
    SELECT e.id, e.journal_no, e.source_type, e.source_id, e.source_event_version, e.document_date, e.posted_at,
      e.actor_user_id, e.actor_device_id, e.actor_location_id, e.reversal_of, e.correction_of, e.reason, e.memo,
      COUNT(l.line_no) AS line_count, COALESCE(SUM(l.debit_minor), 0) AS total_debit, COALESCE(SUM(l.credit_minor), 0) AS total_credit,
      GROUP_CONCAT(DISTINCT l.location_id) AS location_ids, GROUP_CONCAT(DISTINCT l.origin_location_id) AS origin_location_ids
    FROM accounting_journal_entries e
    JOIN accounting_journal_lines l ON l.journal_id = e.id
    ${where}
    GROUP BY e.id
    ORDER BY e.document_date DESC, e.posted_at DESC, e.journal_no DESC
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(...params as never[]) as unknown as Array<Record<string, unknown>>;

  let invisible = new Set<string>();
  if (!companyWide) {
    const placeholders = accessible.map(() => '?').join(',');
    const locationClause = accessible.length === 0
      ? 'location_id IS NOT NULL'
      : `location_id IS NOT NULL AND location_id NOT IN (${placeholders})`;
    const originClause = accessible.length === 0
      ? 'origin_location_id IS NOT NULL'
      : `origin_location_id IS NOT NULL AND origin_location_id NOT IN (${placeholders})`;
    const invisibleParams = accessible.length === 0 ? [] : [...accessible, ...accessible];
    invisible = new Set((db.prepare(`
      SELECT DISTINCT journal_id FROM accounting_journal_lines
      WHERE (${locationClause}) OR (${originClause})
    `).all(...invisibleParams as never[]) as Array<{ journal_id: string }>).map((row) => String(row.journal_id)));
  }

  const visibleRows = rows.filter((row) => companyWide || !invisible.has(String(row.id)));
  const limit = filter.limit === undefined ? undefined : Math.min(filter.limit, 1000);
  const offset = filter.offset ?? 0;
  const pageRows = limit === undefined ? visibleRows.slice(offset) : visibleRows.slice(offset, offset + limit);
  const entries = pageRows.map((row) => {
    const locationIds = new Set<number>();
    for (const key of ['location_ids', 'origin_location_ids']) {
      const raw = row[key];
      if (raw === null || raw === undefined) continue;
      for (const part of String(raw).split(',')) if (part !== '') locationIds.add(Number(part));
    }
    return {
      journalId: String(row.id),
      journalNo: String(row.journal_no),
      sourceType: String(row.source_type),
      sourceId: String(row.source_id),
      sourceEventVersion: Number(row.source_event_version),
      documentDate: String(row.document_date),
      postedAt: String(row.posted_at),
      actorUserId: String(row.actor_user_id),
      actorDeviceId: String(row.actor_device_id),
      actorLocationId: row.actor_location_id === null ? null : Number(row.actor_location_id),
      reversalOf: row.reversal_of === null ? null : String(row.reversal_of),
      correctionOf: row.correction_of === null ? null : String(row.correction_of),
      reason: row.reason === null ? null : String(row.reason),
      memo: row.memo === null ? null : String(row.memo),
      totalDebitMinor: apiMinor(BigInt(row.total_debit as bigint)),
      totalCreditMinor: apiMinor(BigInt(row.total_credit as bigint)),
      lineCount: Number(row.line_count),
      locationIds: [...locationIds].sort((left, right) => left - right),
    };
  });
  return {
    entries,
    ...(limit === undefined ? {} : { limit }),
    offset,
    total: visibleRows.length,
  };
}

export function getJournalDetail(db: DatabaseSync, actor: ActorContext, journalId: string) {
  if (typeof journalId !== 'string' || journalId.trim() === '') throw new TypeError('journal id invalid');
  const row = db.prepare('SELECT * FROM accounting_journal_entries WHERE id = ?').get(journalId) as JournalEntryRow | undefined;
  if (row === undefined) throw new Error('journal not found');
  const lines = entryLineRows(db, journalId);
  if (!canReadEntryLocations(db, actor, entryLocations(lines))) throw new Error(ACCESS_DENIED);
  const relatedRows = db.prepare(`
    SELECT id, journal_no, source_type, source_id, document_date, posted_at, reversal_of, correction_of
    FROM accounting_journal_entries
    WHERE reversal_of = ? OR correction_of = ?
    ORDER BY posted_at, journal_no
  `).all(journalId, journalId) as unknown as Array<Pick<JournalEntryRow, 'id' | 'journal_no' | 'source_type' | 'source_id' | 'document_date' | 'posted_at' | 'reversal_of' | 'correction_of'>>;
  const related = relatedRows.map((entry) => ({
    journalId: entry.id,
    journalNo: entry.journal_no,
    sourceType: entry.source_type,
    sourceId: entry.source_id,
    documentDate: entry.document_date,
    postedAt: entry.posted_at,
  }));
  return {
    ...entrySummary(row, lines),
    lines: lines.map((line) => ({
      lineNo: line.line_no,
      accountId: line.account_id,
      accountSlot: line.account_slot_snapshot,
      accountCode: line.account_code_snapshot,
      accountName: line.account_name_snapshot,
      normalBalance: line.normal_balance_snapshot,
      debitMinor: apiMinor(line.debit_minor),
      creditMinor: apiMinor(line.credit_minor),
      dimensions: lineDimensions(line),
      memo: line.memo,
    })),
    reversals: related.filter((entry) => relatedRows.find((raw) => raw.id === entry.journalId)?.reversal_of === journalId),
    corrections: related.filter((entry) => relatedRows.find((raw) => raw.id === entry.journalId)?.correction_of === journalId),
  };
}

function accounts(db: DatabaseSync): AccountRow[] {
  return db.prepare('SELECT id, code, name, type, normal_balance, active FROM accounting_accounts ORDER BY code').all() as unknown as AccountRow[];
}

export interface ReportAggregateQuery {
  sql: string;
  params: readonly unknown[];
}

interface ReportAggregateOptions {
  locationId: number | null;
  from?: string;
  to?: string;
}

function aggregateConditions(options: ReportAggregateOptions): { conditions: string[]; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (options.locationId !== null) { conditions.push('l.location_id = ?'); params.push(options.locationId); }
  if (options.from !== undefined) { conditions.push('e.document_date >= ?'); params.push(options.from); }
  if (options.to !== undefined) { conditions.push('e.document_date <= ?'); params.push(options.to); }
  return { conditions, params };
}

function aggregateWhere(options: ReportAggregateOptions): { where: string; params: unknown[]; conditions: string[] } {
  const filter = aggregateConditions(options);
  return { where: filter.conditions.length > 0 ? `WHERE ${filter.conditions.join(' AND ')}` : '', params: filter.params, conditions: filter.conditions };
}

export function buildTrialBalanceAggregateQuery(options: ReportAggregateOptions): ReportAggregateQuery {
  const filter = aggregateWhere(options);
  return {
    sql: `
      SELECT l.account_id,
        SUM(l.debit_minor) AS debit_minor,
        SUM(l.credit_minor) AS credit_minor
      FROM accounting_journal_lines l
      JOIN accounting_journal_entries e ON e.id = l.journal_id
      ${filter.where}
      GROUP BY l.account_id
    `,
    params: filter.params,
  };
}

export function buildIncomeStatementAggregateQuery(options: ReportAggregateOptions): ReportAggregateQuery {
  const filter = aggregateWhere(options);
  const types = ['revenue', 'contra_revenue', 'expense', 'income'];
  const conditions = [
    'l.account_id = a.id',
    'e.id = l.journal_id',
    ...filter.conditions,
    `a.type IN (${types.map(() => '?').join(',')})`,
  ];
  return {
    sql: `
      SELECT l.account_id,
        a.code AS account_code,
        a.name AS account_name,
        a.type AS account_type,
        SUM(l.debit_minor) AS debit_minor,
        SUM(l.credit_minor) AS credit_minor
      FROM accounting_accounts a
      CROSS JOIN accounting_journal_lines l
      CROSS JOIN accounting_journal_entries e
      WHERE ${conditions.join(' AND ')}
      GROUP BY a.id
    `,
    params: [...filter.params, ...types],
  };
}

function exactIntegerColumn(value: unknown, name: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new TypeError(`${name} aggregate is not an exact integer`);
}

function trialBalanceAggregates(db: DatabaseSync, options: ReportAggregateOptions): Map<number, { debit: bigint; credit: bigint }> {
  const query = buildTrialBalanceAggregateQuery(options);
  const statement = db.prepare(query.sql);
  statement.setReadBigInts(true);
  const rows = statement.all(...query.params as never[]) as Array<Record<string, unknown>>;
  const aggregates = new Map<number, { debit: bigint; credit: bigint }>();
  for (const row of rows) {
    aggregates.set(Number(row.account_id), {
      debit: exactIntegerColumn(row.debit_minor, 'debit_minor'),
      credit: exactIntegerColumn(row.credit_minor, 'credit_minor'),
    });
  }
  return aggregates;
}

interface IncomeStatementAggregate {
  accountId: number;
  accountCode: string;
  accountName: string;
  accountType: string;
  debit: bigint;
  credit: bigint;
}

function incomeStatementAggregates(db: DatabaseSync, options: ReportAggregateOptions): IncomeStatementAggregate[] {
  const query = buildIncomeStatementAggregateQuery(options);
  const statement = db.prepare(query.sql);
  statement.setReadBigInts(true);
  const rows = statement.all(...query.params as never[]) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    accountId: Number(row.account_id),
    accountCode: String(row.account_code),
    accountName: String(row.account_name),
    accountType: String(row.account_type),
    debit: exactIntegerColumn(row.debit_minor, 'debit_minor'),
    credit: exactIntegerColumn(row.credit_minor, 'credit_minor'),
  }));
}

function financialLines(db: DatabaseSync, options: {
  locationId: number | null;
  from?: string;
  to?: string;
  before?: string;
  accountId?: number;
  types?: readonly string[];
}): FinancialLineRow[] {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (options.locationId !== null) { conditions.push('l.location_id = ?'); params.push(options.locationId); }
  if (options.from !== undefined) { conditions.push('e.document_date >= ?'); params.push(options.from); }
  if (options.to !== undefined) { conditions.push('e.document_date <= ?'); params.push(options.to); }
  if (options.before !== undefined) { conditions.push('e.document_date < ?'); params.push(options.before); }
  if (options.accountId !== undefined) { conditions.push('l.account_id = ?'); params.push(options.accountId); }
  if (options.types !== undefined && options.types.length > 0) {
    conditions.push(`a.type IN (${options.types.map(() => '?').join(',')})`);
    params.push(...options.types);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const statement = db.prepare(`
    SELECT e.id AS journal_id, e.journal_no, e.source_type, e.source_id, e.document_date, e.posted_at,
      l.line_no, l.account_id, a.code AS account_code, a.name AS account_name, a.type AS account_type,
      l.normal_balance_snapshot AS normal_balance, l.debit_minor, l.credit_minor,
      l.location_id, l.origin_location_id, l.item_id, l.payment_channel_code, l.bank_id, l.cash_session_id
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    JOIN accounting_accounts a ON a.id = l.account_id
    ${where}
    ORDER BY e.document_date, e.posted_at, e.journal_no, l.line_no
  `);
  statement.setReadBigInts(true);
  return (statement.all(...params as never[]) as unknown as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    line_no: Number(row.line_no),
    account_id: Number(row.account_id),
    location_id: row.location_id === null ? null : Number(row.location_id),
    origin_location_id: row.origin_location_id === null ? null : Number(row.origin_location_id),
    item_id: row.item_id === null ? null : Number(row.item_id),
    bank_id: row.bank_id === null ? null : Number(row.bank_id),
    cash_session_id: row.cash_session_id === null ? null : Number(row.cash_session_id),
  })) as unknown as FinancialLineRow[];
}

function trialBalanceUpperBound(filter: TrialBalanceFilter): string | undefined {
  if (filter.to !== undefined && filter.asOf !== undefined && filter.to !== filter.asOf) throw new TypeError('asOf and to conflict');
  return filter.to ?? filter.asOf;
}

export function trialBalance(db: DatabaseSync, actor: ActorContext, filter: TrialBalanceFilter) {
  const to = trialBalanceUpperBound(filter);
  assertFilterDates({ from: filter.from, to });
  assertPositiveInteger(filter.locationId, 'locationId');
  const locationId = reportLocation(db, actor, filter.locationId);
  const movement = trialBalanceAggregates(db, { locationId, from: filter.from, to });
  const reportRows = accounts(db).filter((account) => Number(account.active) === 1).map((account) => {
    const sums = movement.get(Number(account.id)) ?? { debit: 0n, credit: 0n };
    return {
      accountId: Number(account.id),
      accountCode: account.code,
      accountName: account.name,
      accountType: account.type,
      normalBalance: account.normal_balance,
      debitMinor: apiMinor(sums.debit),
      creditMinor: apiMinor(sums.credit),
      balanceMinor: apiMinor(signedBalance(sums.debit, sums.credit, account.normal_balance)),
    };
  });
  const totals = reportRows.reduce((sum, row) => ({
    debit: sum.debit + BigInt(row.debitMinor),
    credit: sum.credit + BigInt(row.creditMinor),
  }), { debit: 0n, credit: 0n });
  return {
    filter: { from: filter.from ?? null, to: to ?? null, locationId },
    locationName: locationName(db, locationId),
    rows: reportRows,
    totals: { debitMinor: apiMinor(totals.debit), creditMinor: apiMinor(totals.credit), balanced: totals.debit === totals.credit },
  };
}

export function generalLedger(db: DatabaseSync, actor: ActorContext, filter: ReportPeriodFilter & { accountId: number }) {
  assertFilterDates(filter);
  assertPositiveInteger(filter.accountId, 'accountId');
  assertPositiveInteger(filter.locationId, 'locationId');
  const locationId = reportLocation(db, actor, filter.locationId);
  const account = accounts(db).find((candidate) => Number(candidate.id) === filter.accountId);
  if (account === undefined) throw new Error('account not found');
  const openingRows = filter.from === undefined ? [] : financialLines(db, { locationId, before: filter.from, accountId: filter.accountId });
  const openingMovement = openingRows.reduce((sum, row) => sum + movementBalance(row.debit_minor, row.credit_minor), 0n);
  const opening = account.normal_balance === 'debit' ? openingMovement : -openingMovement;
  const rows = financialLines(db, { locationId, from: filter.from, to: filter.to, accountId: filter.accountId });
  let running = opening;
  const ledgerRows = rows.map((row) => {
    const movement = signedBalance(row.debit_minor, row.credit_minor, account.normal_balance);
    running += movement;
    return {
      journalId: row.journal_id,
      journalNo: row.journal_no,
      sourceType: row.source_type,
      sourceId: row.source_id,
      documentDate: row.document_date,
      postedAt: row.posted_at,
      lineNo: row.line_no,
      debitMinor: apiMinor(row.debit_minor),
      creditMinor: apiMinor(row.credit_minor),
      movementMinor: apiMinor(movement),
      runningBalanceMinor: apiMinor(running),
      locationId: row.location_id,
      originLocationId: row.origin_location_id,
    };
  });
  return {
    filter: { from: filter.from ?? null, to: filter.to ?? null, locationId },
    locationName: locationName(db, locationId),
    account: {
      accountId: Number(account.id),
      code: account.code,
      name: account.name,
      type: account.type,
      normalBalance: account.normal_balance,
    },
    openingBalanceMinor: apiMinor(opening),
    rows: ledgerRows,
    closingBalanceMinor: apiMinor(running),
  };
}

function sumByAccount(rows: readonly FinancialLineRow[]): Map<number, { debit: bigint; credit: bigint; row: FinancialLineRow }> {
  const grouped = new Map<number, { debit: bigint; credit: bigint; row: FinancialLineRow }>();
  for (const row of rows) {
    const current = grouped.get(row.account_id) ?? { debit: 0n, credit: 0n, row };
    current.debit += row.debit_minor;
    current.credit += row.credit_minor;
    grouped.set(row.account_id, current);
  }
  return grouped;
}

function profitLossAmount(debit: bigint, credit: bigint, accountType: string): bigint {
  return accountType === 'revenue' || accountType === 'income' ? credit - debit : debit - credit;
}

export function incomeStatement(db: DatabaseSync, actor: ActorContext, filter: ReportPeriodFilter) {
  assertFilterDates(filter);
  const locationId = reportLocation(db, actor, filter.locationId);
  const aggregates = incomeStatementAggregates(db, { locationId, from: filter.from, to: filter.to });
  const sections = {
    revenue: [] as Array<Record<string, string | number>>,
    contraRevenue: [] as Array<Record<string, string | number>>,
    expense: [] as Array<Record<string, string | number>>,
    income: [] as Array<Record<string, string | number>>,
  };
  let grossRevenue = 0n;
  let contraRevenue = 0n;
  let expense = 0n;
  let otherIncome = 0n;
  for (const sums of aggregates) {
    const amount = profitLossAmount(sums.debit, sums.credit, sums.accountType);
    const row = {
      accountId: sums.accountId,
      accountCode: sums.accountCode,
      accountName: sums.accountName,
      amountMinor: apiMinor(amount),
    };
    if (sums.accountType === 'revenue') { sections.revenue.push(row); grossRevenue += amount; }
    else if (sums.accountType === 'contra_revenue') { sections.contraRevenue.push(row); contraRevenue += amount; }
    else if (sums.accountType === 'expense') { sections.expense.push(row); expense += amount; }
    else { sections.income.push(row); otherIncome += amount; }
  }
  const byAccountCode = (left: Record<string, string | number>, right: Record<string, string | number>) =>
    String(left.accountCode).localeCompare(String(right.accountCode));
  sections.revenue.sort(byAccountCode);
  sections.contraRevenue.sort(byAccountCode);
  sections.expense.sort(byAccountCode);
  sections.income.sort(byAccountCode);
  const netRevenue = grossRevenue - contraRevenue;
  const netIncome = netRevenue + otherIncome - expense;
  return {
    filter: { from: filter.from ?? null, to: filter.to ?? null, locationId },
    locationName: locationName(db, locationId),
    sections,
    totals: {
      grossRevenueMinor: apiMinor(grossRevenue),
      contraRevenueMinor: apiMinor(contraRevenue),
      netRevenueMinor: apiMinor(netRevenue),
      otherIncomeMinor: apiMinor(otherIncome),
      expenseMinor: apiMinor(expense),
      netIncomeMinor: apiMinor(netIncome),
    },
  };
}

export function balanceSheet(db: DatabaseSync, actor: ActorContext, filter: AsOfFilter) {
  const to = filter.to ?? filter.asOf;
  assertDate(to, 'as of date');
  const locationId = reportLocation(db, actor, filter.locationId);
  const rows = financialLines(db, { locationId, to });
  const grouped = sumByAccount(rows);
  const makeRows = (types: readonly string[]) => {
    const result = [] as Array<Record<string, string | number>>;
    let total = 0n;
    for (const [accountId, sums] of grouped) {
      if (!types.includes(sums.row.account_type)) continue;
      const amount = signedBalance(sums.debit, sums.credit, sums.row.normal_balance);
      total += amount;
      result.push({
        accountId,
        accountCode: sums.row.account_code,
        accountName: sums.row.account_name,
        amountMinor: apiMinor(amount),
      });
    }
    result.sort((left, right) => String(left.accountCode).localeCompare(String(right.accountCode)));
    return { rows: result, total };
  };
  const assets = makeRows(['asset']);
  const liabilities = makeRows(['liability']);
  const equity = makeRows(['equity']);
  let earnings = 0n;
  for (const sums of grouped.values()) {
    if (['revenue', 'contra_revenue', 'expense', 'income'].includes(sums.row.account_type)) {
      const amount = profitLossAmount(sums.debit, sums.credit, sums.row.account_type);
      earnings += sums.row.account_type === 'revenue' || sums.row.account_type === 'income'
        ? amount
        : -amount;
    }
  }
  return {
    filter: { asOf: to ?? null, locationId },
    locationName: locationName(db, locationId),
    sections: { assets: assets.rows, liabilities: liabilities.rows, equity: equity.rows },
    totals: {
      assetMinor: apiMinor(assets.total),
      liabilityMinor: apiMinor(liabilities.total),
      equityBeforeEarningsMinor: apiMinor(equity.total),
      currentEarningsMinor: apiMinor(earnings),
      liabilitiesAndEquityMinor: apiMinor(liabilities.total + equity.total + earnings),
      balanced: assets.total === liabilities.total + equity.total + earnings,
    },
  };
}

const CASH_ACCOUNT_CODES = ['1000', '1010', '1020', '1030'];

export function cashFlowReport(db: DatabaseSync, actor: ActorContext, filter: ReportPeriodFilter) {
  assertFilterDates(filter);
  const locationId = reportLocation(db, actor, filter.locationId);
  const cashAccountIds = accounts(db).filter((account) => CASH_ACCOUNT_CODES.includes(account.code)).map((account) => Number(account.id));
  const inPeriod = financialLines(db, { locationId, from: filter.from, to: filter.to })
    .filter((row) => cashAccountIds.includes(Number(row.account_id)));
  const beforeRows = filter.from === undefined ? [] : financialLines(db, { locationId, before: filter.from })
    .filter((row) => cashAccountIds.includes(Number(row.account_id)));
  const opening = beforeRows.reduce((sum, row) => sum + movementBalance(row.debit_minor, row.credit_minor), 0n);
  const grouped = new Map<string, { inflow: bigint; outflow: bigint; accounts: Set<string> }>();
  for (const row of inPeriod) {
    const current = grouped.get(row.source_type) ?? { inflow: 0n, outflow: 0n, accounts: new Set<string>() };
    current.inflow += row.debit_minor;
    current.outflow += row.credit_minor;
    current.accounts.add(row.account_code);
    grouped.set(row.source_type, current);
  }
  const rows = [...grouped.entries()].map(([sourceType, sums]) => ({
    sourceType,
    accountCodes: [...sums.accounts].sort(),
    inflowMinor: apiMinor(sums.inflow),
    outflowMinor: apiMinor(sums.outflow),
    netMinor: apiMinor(sums.inflow - sums.outflow),
  })).sort((left, right) => left.sourceType.localeCompare(right.sourceType));
  const net = rows.reduce((sum, row) => sum + BigInt(row.netMinor), 0n);
  return {
    filter: { from: filter.from ?? null, to: filter.to ?? null, locationId },
    locationName: locationName(db, locationId),
    rows,
    totals: {
      openingCashMinor: apiMinor(opening),
      netCashMovementMinor: apiMinor(net),
      closingCashMinor: apiMinor(opening + net),
    },
  };
}

export function cashBankPosition(db: DatabaseSync, actor: ActorContext, filter: AsOfFilter) {
  const to = filter.to ?? filter.asOf;
  assertDate(to, 'as of date');
  const locationId = reportLocation(db, actor, filter.locationId, 'accounting.reconciliation.read');
  const rows = financialLines(db, { locationId, to })
    .filter((row) => CASH_ACCOUNT_CODES.includes(row.account_code));
  const grouped = new Map<string, {
    accountId: number; accountCode: string; accountName: string; locationId: number | null;
    bankId: number | null; channelCode: string | null; cashSessionId: number | null; balance: bigint;
  }>();
  for (const row of rows) {
    const key = [row.account_id, row.location_id ?? 'company', row.bank_id ?? 'none', row.payment_channel_code ?? 'none', row.cash_session_id ?? 'none'].join('|');
    const current = grouped.get(key) ?? {
      accountId: Number(row.account_id), accountCode: row.account_code, accountName: row.account_name,
      locationId: row.location_id, bankId: row.bank_id, channelCode: row.payment_channel_code,
      cashSessionId: row.cash_session_id, balance: 0n,
    };
    current.balance += movementBalance(row.debit_minor, row.credit_minor);
    grouped.set(key, current);
  }
  const bankNames = new Map<number, string>((db.prepare('SELECT id, name FROM banks').all() as Array<{ id: number; name: string }>).map((bank) => [Number(bank.id), bank.name]));
  const resultRows = [...grouped.values()].map((row) => ({
    accountId: row.accountId,
    accountCode: row.accountCode,
    accountName: row.accountName,
    locationId: row.locationId,
    locationName: locationName(db, row.locationId),
    bankId: row.bankId,
    bankName: row.bankId === null ? null : bankNames.get(row.bankId) ?? null,
    channelCode: row.channelCode,
    cashSessionId: row.cashSessionId,
    balanceMinor: apiMinor(row.balance),
  })).sort((left, right) => left.accountCode.localeCompare(right.accountCode) || String(left.channelCode).localeCompare(String(right.channelCode)));
  const total = resultRows.reduce((sum, row) => sum + BigInt(row.balanceMinor), 0n);
  return {
    filter: { asOf: to ?? null, locationId },
    locationName: locationName(db, locationId),
    rows: resultRows,
    totals: { balanceMinor: apiMinor(total) },
  };
}

export function clearingAging(db: DatabaseSync, actor: ActorContext, filter: AsOfFilter) {
  const asOf = filter.asOf ?? filter.to ?? new Date().toISOString().slice(0, 10);
  assertDate(asOf, 'as of date');
  const locationId = reportLocation(db, actor, filter.locationId, 'accounting.reconciliation.read');
  const rows = financialLines(db, { locationId, to: asOf }).filter((row) => row.account_code === '1020');
  const grouped = new Map<string, {
    locationId: number | null;
    channelCode: string | null;
    bankId: number | null;
    balance: bigint;
    creditExcess: bigint;
    debitLots: Array<{ date: string; remaining: bigint }>;
  }>();
  for (const row of rows) {
    const key = [row.location_id ?? 'company', row.payment_channel_code ?? 'unknown', row.bank_id ?? 'none'].join('|');
    const current = grouped.get(key) ?? {
      locationId: row.location_id, channelCode: row.payment_channel_code, bankId: row.bank_id,
      balance: 0n, creditExcess: 0n, debitLots: [],
    };
    current.balance += movementBalance(row.debit_minor, row.credit_minor);
    if (row.debit_minor > 0n) {
      let debit = row.debit_minor;
      const offsetsNegativeBalance = debit < current.creditExcess ? debit : current.creditExcess;
      current.creditExcess -= offsetsNegativeBalance;
      debit -= offsetsNegativeBalance;
      if (debit > 0n) current.debitLots.push({ date: row.document_date, remaining: debit });
    }
    if (row.credit_minor > 0n) {
      let credit = row.credit_minor;
      while (credit > 0n && current.debitLots.length > 0) {
        const oldest = current.debitLots[0];
        const applied = credit < oldest.remaining ? credit : oldest.remaining;
        oldest.remaining -= applied;
        credit -= applied;
        if (oldest.remaining === 0n) current.debitLots.shift();
      }
      if (credit > 0n) current.creditExcess += credit;
    }
    grouped.set(key, current);
  }
  const bankNames = new Map<number, string>((db.prepare('SELECT id, name FROM banks').all() as Array<{ id: number; name: string }>).map((bank) => [Number(bank.id), bank.name]));
  const asOfTime = Date.parse(`${asOf}T00:00:00Z`);
  const resultRows = [...grouped.values()].filter((row) => row.balance !== 0n).map((row) => {
    const oldestDebitDate = row.balance > 0n ? row.debitLots[0]?.date ?? null : null;
    const ageDays = row.balance > 0n && oldestDebitDate !== null
      ? Math.max(0, Math.floor((asOfTime - Date.parse(`${oldestDebitDate}T00:00:00Z`)) / 86_400_000))
      : 0;
    return {
      locationId: row.locationId,
      locationName: locationName(db, row.locationId),
      channelCode: row.channelCode,
      bankId: row.bankId,
      bankName: row.bankId === null ? null : bankNames.get(row.bankId) ?? null,
      balanceMinor: apiMinor(row.balance),
      oldestDebitDate,
      ageDays,
    };
  }).sort((left, right) => right.ageDays - left.ageDays);
  const total = resultRows.reduce((sum, row) => sum + BigInt(row.balanceMinor), 0n);
  return {
    filter: { asOf, locationId },
    locationName: locationName(db, locationId),
    rows: resultRows,
    totals: {
      balanceMinor: apiMinor(total),
      currentMinor: apiMinor(resultRows.filter((row) => row.ageDays <= 7).reduce((sum, row) => sum + BigInt(row.balanceMinor), 0n)),
      eightToThirtyMinor: apiMinor(resultRows.filter((row) => row.ageDays >= 8 && row.ageDays <= 30).reduce((sum, row) => sum + BigInt(row.balanceMinor), 0n)),
      overThirtyMinor: apiMinor(resultRows.filter((row) => row.ageDays > 30).reduce((sum, row) => sum + BigInt(row.balanceMinor), 0n)),
    },
  };
}

function exactZero(): ExactDecimal {
  return parseExactDecimal('0');
}

function exactQuantityString(value: ExactDecimal): string {
  return exactDecimalToString(value);
}

function integerUnits(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error('exact integer evidence invalid');
}
function divideIntegerHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  return numerator % denominator * 2n >= denominator ? quotient + 1n : quotient;
}
function companyMovingAverageCostMinor(db: DatabaseSync, itemId: number): bigint | null {
  if (isExactMoneyEm10RetirementComplete(db)) {
    const statement = db.prepare('SELECT qty_scaled, unit_cost_minor FROM movements WHERE item_id = ? AND unit_cost_minor IS NOT NULL');
    statement.setReadBigInts(true);
    const exactRows = statement.all(itemId) as unknown as Array<{ qty_scaled: bigint | number; unit_cost_minor: bigint | number }>;
    let quantityUnits = 0n, costUnits = 0n;
    for (const row of exactRows) {
      const qty = integerUnits(row.qty_scaled);
      quantityUnits += qty;
      costUnits += qty * integerUnits(row.unit_cost_minor);
    }
    return quantityUnits <= 0n || costUnits === 0n ? null : divideIntegerHalfUp(costUnits, quantityUnits);
  }
  const rows = db.prepare('SELECT qty, unit_cost FROM movements WHERE item_id = ? AND unit_cost IS NOT NULL').all(itemId) as Array<{ qty: number; unit_cost: number }>;
  let quantity = exactZero();
  let cost = exactZero();
  for (const row of rows) {
    const qty = parseExactDecimal(row.qty);
    const unitCost = parseExactDecimal(row.unit_cost);
    quantity = addExactDecimal(quantity, qty);
    cost = addExactDecimal(cost, multiplyExactDecimal(qty, unitCost));
  }
  if (quantity.coefficient <= 0n || cost.coefficient === 0n) return null;
  return roundHalfUpToMinorUnits(divideExactDecimal(cost, quantity), 2);
}

function stockQuantities(db: DatabaseSync, locationId: number | null): Map<string, ExactDecimal> {
  const params: unknown[] = [];
  if (locationId !== null) params.push(locationId, locationId);
  const retired = isExactMoneyEm10RetirementComplete(db);
  const grouped = new Map<string, ExactDecimal>();
  if (retired) {
    const statement = db.prepare(`
      SELECT item_id, qty_scaled AS qtyEvidence, from_loc, to_loc FROM movements
      WHERE 1 = 1 ${locationId === null ? '' : 'AND (from_loc = ? OR to_loc = ?)'}
    `);
    statement.setReadBigInts(true);
    const rows = statement.all(...params as never[]) as unknown as Array<{ item_id: number | bigint; qtyEvidence: number | bigint; from_loc: number | bigint | null; to_loc: number | bigint | null }>;
    for (const row of rows) {
      const qty = Object.freeze({ coefficient: integerUnits(row.qtyEvidence), scale: 6 });
      const rowLocationValue = qty.coefficient < 0n ? row.from_loc : row.to_loc;
      const rowLocation = rowLocationValue === null ? null : Number(rowLocationValue);
      if (rowLocation === null || (locationId !== null && rowLocation !== locationId)) continue;
      const key = `${row.item_id}|${rowLocation}`;
      grouped.set(key, addExactDecimal(grouped.get(key) ?? exactZero(), qty));
    }
    return grouped;
  }
  const rows = db.prepare(`
    SELECT item_id, qty, from_loc, to_loc FROM movements
    WHERE 1 = 1 ${locationId === null ? '' : 'AND (from_loc = ? OR to_loc = ?)'}
  `).all(...params as never[]) as Array<{ item_id: number; qty: number; from_loc: number | null; to_loc: number | null }>;
  for (const row of rows) {
    const rowLocation = row.qty < 0 ? row.from_loc : row.to_loc;
    if (rowLocation === null || (locationId !== null && rowLocation !== locationId)) continue;
    const key = `${row.item_id}|${rowLocation}`;
    grouped.set(key, addExactDecimal(grouped.get(key) ?? exactZero(), parseExactDecimal(row.qty)));
  }
  return grouped;
}

function movementInventoryEvidence(db: DatabaseSync, locationId: number | null): Map<string, bigint> {
  const params: unknown[] = [];
  const retired = isExactMoneyEm10RetirementComplete(db);
  const evidence = new Map<string, bigint>();
  const add = (itemId: number, rowLocationId: number, amount: bigint) => {
    const key = `${itemId}|${rowLocationId}`;
    evidence.set(key, (evidence.get(key) ?? 0n) + amount);
  };
  if (retired) {
    let where = 'WHERE unit_cost_minor IS NOT NULL';
    if (locationId !== null) { where += ' AND (from_loc = ? OR to_loc = ?)'; params.push(locationId, locationId); }
    const statement = db.prepare(`SELECT item_id, qty_scaled AS qtyEvidence, unit_cost_minor AS costEvidence, from_loc, to_loc FROM movements ${where}`);
    statement.setReadBigInts(true);
    const movementRows = statement.all(...params as never[]) as unknown as Array<{ item_id: number | bigint; qtyEvidence: number | bigint; costEvidence: number | bigint; from_loc: number | bigint | null; to_loc: number | bigint | null }>;
    for (const row of movementRows) {
      const qtyUnits = integerUnits(row.qtyEvidence);
      const qtySign = qtyUnits > 0n ? 1 : qtyUnits < 0n ? -1 : 0;
      const amount = divideIntegerHalfUp((qtyUnits < 0n ? -qtyUnits : qtyUnits) * integerUnits(row.costEvidence), 1_000_000n);
      const toLocationId = row.to_loc === null ? null : Number(row.to_loc);
      const fromLocationId = row.from_loc === null ? null : Number(row.from_loc);
      if (qtySign > 0) {
        if (toLocationId !== null && (locationId === null || toLocationId === locationId)) add(Number(row.item_id), toLocationId, amount);
      } else if (qtySign < 0 && fromLocationId !== null && (locationId === null || fromLocationId === locationId)) {
        add(Number(row.item_id), fromLocationId, -amount);
      }
    }
    return evidence;
  }
  let where = 'WHERE unit_cost IS NOT NULL';
  if (locationId !== null) { where += ' AND (from_loc = ? OR to_loc = ?)'; params.push(locationId, locationId); }
  const movementRows = db.prepare(`SELECT item_id, qty, from_loc, to_loc, unit_cost FROM movements ${where}`)
    .all(...params as never[]) as Array<{ item_id: number; qty: number; from_loc: number | null; to_loc: number | null; unit_cost: number }>;
  for (const row of movementRows) {
    const qty = Number(row.qty);
    const amount = roundHalfUpToMinorUnits(multiplyExactDecimal(parseExactDecimal(Math.abs(qty)), parseExactDecimal(Number(row.unit_cost))), 2);
    if (qty > 0) {
      if (row.to_loc !== null && (locationId === null || row.to_loc === locationId)) add(Number(row.item_id), Number(row.to_loc), amount);
    } else if (row.from_loc !== null && (locationId === null || row.from_loc === locationId)) {
      add(Number(row.item_id), Number(row.from_loc), -amount);
    }
  }
  return evidence;
}

function inventoryJournalBalances(db: DatabaseSync, locationId: number | null): Map<string, bigint> {
  const conditions = ["a.code = '1200'", 'l.item_id IS NOT NULL', 'l.location_id IS NOT NULL'];
  const params: unknown[] = [];
  if (locationId !== null) { conditions.push('l.location_id = ?'); params.push(locationId); }
  const statement = db.prepare(`
    SELECT l.item_id, l.location_id, l.debit_minor, l.credit_minor
    FROM accounting_journal_lines l
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE ${conditions.join(' AND ')}
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(...params as never[]) as unknown as Array<{ item_id: number; location_id: number; debit_minor: bigint; credit_minor: bigint }>;
  const grouped = new Map<string, bigint>();
  for (const row of rows) {
    const key = `${row.item_id}|${row.location_id}`;
    grouped.set(key, (grouped.get(key) ?? 0n) + row.debit_minor - row.credit_minor);
  }
  return grouped;
}

export function inventoryValuationReconciliation(db: DatabaseSync, actor: ActorContext, filter: { locationId?: number; itemId?: number }) {
  assertPositiveInteger(filter.locationId, 'locationId');
  assertPositiveInteger(filter.itemId, 'itemId');
  const locationId = reportLocation(db, actor, filter.locationId, 'accounting.reconciliation.read');
  const quantities = stockQuantities(db, locationId);
  const journalBalances = inventoryJournalBalances(db, locationId);
  const movementEvidence = movementInventoryEvidence(db, locationId);
  const keys = new Set([...quantities.keys(), ...journalBalances.keys(), ...movementEvidence.keys()]);
  const itemRows = db.prepare('SELECT id, sku, name FROM items ORDER BY sku').all() as Array<{ id: number; sku: string; name: string }>;
  const itemMap = new Map(itemRows.map((item) => [Number(item.id), item]));
  const averages = new Map<number, bigint | null>();
  const rows = [...keys].map((key) => {
    const [itemText, locationText] = key.split('|');
    const itemId = Number(itemText);
    const rowLocationId = Number(locationText);
    const item = itemMap.get(itemId);
    if (!averages.has(itemId)) averages.set(itemId, companyMovingAverageCostMinor(db, itemId));
    const average = averages.get(itemId) ?? null;
    const quantity = quantities.get(key) ?? exactZero();
    const journalBalance = journalBalances.get(key) ?? 0n;
    const costVisible = costVisibleAt(db, actor, rowLocationId);
    const valuation = movementEvidence.get(key) ?? 0n;
    const movingAverageValuation = average === null ? null : roundHalfUpToMinorUnits(multiplyExactDecimal(quantity, { coefficient: average, scale: 2 }), 2);
    const difference = valuation - journalBalance;
    return {
      itemId,
      sku: item?.sku ?? `item-${itemId}`,
      itemName: item?.name ?? `Item ${itemId}`,
      locationId: rowLocationId,
      locationName: locationName(db, rowLocationId),
      quantity: exactQuantityString(quantity),
      companyAverageCostMinor: costVisible && average !== null ? apiMinor(average) : null,
      movementValuationMinor: costVisible ? apiMinor(valuation) : null,
      movingAverageValuationMinor: costVisible && movingAverageValuation !== null ? apiMinor(movingAverageValuation) : null,
      journalBalanceMinor: costVisible ? apiMinor(journalBalance) : null,
      differenceMinor: costVisible ? apiMinor(difference) : null,
      status: !costVisible ? 'cost_hidden' : average === null ? 'unvalued' : difference === 0n ? 'matched' : 'unexplained_difference',
    };
  }).filter((row) => filter.itemId === undefined || row.itemId === filter.itemId)
    .sort((left, right) => left.sku.localeCompare(right.sku) || left.locationId - right.locationId);
  return {
    filter: { locationId, itemId: filter.itemId ?? null },
    status: rows.every((row) => row.status === 'matched' || row.status === 'cost_hidden') ? 'matched' : 'unexplained_difference',
    rows,
    totals: {
      movementValuationMinor: rows.some((row) => row.movementValuationMinor === null) ? null : apiMinor(rows.reduce((sum, row) => sum + BigInt(row.movementValuationMinor ?? '0'), 0n)),
      journalBalanceMinor: rows.some((row) => row.journalBalanceMinor === null) ? null : apiMinor(rows.reduce((sum, row) => sum + BigInt(row.journalBalanceMinor ?? '0'), 0n)),
      unexplainedRowCount: rows.filter((row) => row.status === 'unexplained_difference').length,
    },
  };
}


export function cutoverBatchDetail(db: DatabaseSync, actor: ActorContext, batchId: string) {
  if (typeof batchId !== 'string' || batchId.trim() === '') throw new TypeError('batch id invalid');
  const cutoverAllowed = locationRows(db).some((location) => requireCapability(db, actor, 'accounting.cutover.read', { locationId: location.id }).allowed);
  if (!cutoverAllowed) throw new Error(ACCESS_DENIED);
  const batch = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as Record<string, unknown> | undefined;
  if (batch === undefined) throw new Error('cutover batch not found');
  const statement = db.prepare(`
    SELECT l.*, a.code AS account_code, a.name AS account_name
    FROM accounting_opening_balance_lines l
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.batch_id = ? ORDER BY l.line_no
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(batchId) as unknown as Array<Record<string, unknown>>;
  return {
    id: String(batch.id),
    status: String(batch.status),
    cutoverDate: String(batch.cutover_date),
    source: String(batch.source),
    evidenceSummary: String(batch.evidence_summary),
    journalId: batch.journal_id === null ? null : String(batch.journal_id),
    createdBy: String(batch.created_by),
    approvedBy: batch.approved_by === null ? null : String(batch.approved_by),
    approvalId: batch.approval_id === null ? null : String(batch.approval_id),
    createdAt: String(batch.created_at),
    updatedAt: String(batch.updated_at),
    lines: rows.map((row) => ({
      lineNo: Number(row.line_no),
      accountId: Number(row.account_id),
      accountCode: String(row.account_code),
      accountName: String(row.account_name),
      debitMinor: apiMinor(BigInt(row.debit_minor as bigint)),
      creditMinor: apiMinor(BigInt(row.credit_minor as bigint)),
      dimensions: JSON.parse(String(row.dimensions_json)),
      evidenceRef: String(row.evidence_ref),
      memo: row.memo === null ? null : String(row.memo),
    })),
  };
}
