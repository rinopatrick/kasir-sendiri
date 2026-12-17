import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const CUTOFF_AGE_DAYS = Object.freeze([14, 30, 62, 90] as const);
export const PATH_PREFLIGHT_THRESHOLD_CHARS = 240;
const DAY_MS = 86_400_000;
const UUID_SHAPE = '00000000-0000-0000-0000-000000000000';

interface CountRow { count: number | bigint }
interface DayRow { day: string | null; count: number | bigint }
interface MinMaxRow { first: string | null; last: string | null }

interface StreamSpec {
  readonly key: string;
  readonly table: string;
  readonly timestampColumn: string;
  readonly relationSql?: string;
  readonly timestampSql?: string;
  readonly joinTable?: string;
}

export interface HistogramDay { date: string; count: number }
export interface HistogramMonth { month: string; count: number }

export interface StreamProfile {
  table: string;
  timestampColumn: string;
  missing: boolean;
  totalRows: number;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  malformedTimestampRows: number;
  futureRows: number;
  daily: HistogramDay[];
  monthly: HistogramMonth[];
}

interface PathCheck {
  path: string;
  length: number;
  status: 'pass' | 'fail';
  exists: boolean | null;
}

export interface PathPreflightReport {
  thresholdChars: number;
  overallStatus: 'pass' | 'fail';
  input: PathCheck;
  sidecars: PathCheck[];
  continuityProbe: PathCheck | null;
  notes: string[];
}

interface AgeBucket {
  key: string;
  minDays: number;
  maxDays: number | null;
  count: number;
}

interface ReceivableAgeBucket extends AgeBucket {
  open: number;
  partial: number;
  outstandingMinor: string;
}

interface CutoffStreamEstimate {
  timeRows: number;
  referenceClosureRows: number;
  estimatedSelectedRows: number;
}

interface CutoffEstimate {
  ageDays: number;
  boundary: string;
  rowsByStream: Record<string, CutoffStreamEstimate>;
  totals: CutoffStreamEstimate;
}

interface ProfileOptions {
  referenceNow?: string;
  scratchRoot?: string;
}

const STREAMS: readonly StreamSpec[] = Object.freeze([
  { key: 'sales', table: 'sale_documents', timestampColumn: 'created_at' },
  { key: 'movements', table: 'movements', timestampColumn: 'created_at' },
  { key: 'paymentAllocations', table: 'payment_allocations', timestampColumn: 'created_at' },
  { key: 'journalEntries', table: 'accounting_journal_entries', timestampColumn: 'posted_at' },
  {
    key: 'journalLines', table: 'accounting_journal_lines', timestampColumn: 'posted_at', joinTable: 'accounting_journal_entries',
    relationSql: 'accounting_journal_lines l JOIN accounting_journal_entries e ON e.id = l.journal_id', timestampSql: 'e.posted_at',
  },
  { key: 'attachments', table: 'attachments', timestampColumn: 'uploaded_at' },
  { key: 'attachmentLinks', table: 'attachment_links', timestampColumn: 'linked_at' },
  { key: 'auditEvents', table: 'audit_events', timestampColumn: 'occurred_at' },
  { key: 'cashSessions', table: 'cash_sessions', timestampColumn: 'opened_at' },
  { key: 'stockOpnameSessions', table: 'stock_opname_sessions', timestampColumn: 'created_at' },
  { key: 'receivableDocuments', table: 'receivable_documents', timestampColumn: 'document_date' },
  { key: 'receivablePaymentDocuments', table: 'receivable_payment_documents', timestampColumn: 'received_at' },
  { key: 'receivablePaymentAllocations', table: 'receivable_payment_allocations', timestampColumn: 'created_at' },
  { key: 'salesReturnDocuments', table: 'sales_return_documents', timestampColumn: 'created_at' },
]);

function numeric(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function tableExists(db: DatabaseSync, table: string): boolean {
  const row = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type IN ('table','view') AND name = ?").get(table) as CountRow | undefined;
  return numeric(row?.count) > 0;
}

function scalarCount(db: DatabaseSync, sql: string, params: readonly unknown[] = []): number {
  const row = db.prepare(sql).get(...params as never[]) as CountRow | undefined;
  return numeric(row?.count);
}

function allRows<T>(db: DatabaseSync, sql: string, params: readonly unknown[] = []): T[] {
  return db.prepare(sql).all(...params as never[]) as unknown as T[];
}

function relation(spec: StreamSpec): string {
  return spec.relationSql ?? spec.table;
}

function timestampSql(spec: StreamSpec): string {
  return spec.timestampSql ?? spec.timestampColumn;
}

function validDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

function parseTimestamp(value: string, label: string): number {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) throw new Error(`${label} is not a valid ISO timestamp: ${value}`);
  return ms;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function referenceNowCeiling(latestBusinessIso: string): string {
  const ms = parseTimestamp(latestBusinessIso, 'latest business timestamp');
  return iso(Math.floor(ms / DAY_MS) * DAY_MS + DAY_MS);
}

function streamProfile(db: DatabaseSync, spec: StreamSpec, referenceNow: string): StreamProfile {
  const base: StreamProfile = {
    table: spec.table,
    timestampColumn: spec.timestampColumn,
    missing: false,
    totalRows: 0,
    firstTimestamp: null,
    lastTimestamp: null,
    malformedTimestampRows: 0,
    futureRows: 0,
    daily: [],
    monthly: [],
  };
  const tables = spec.joinTable === undefined ? [spec.table] : [spec.table, spec.joinTable];
  if (tables.some((table) => !tableExists(db, table))) return { ...base, missing: true };
  const ts = timestampSql(spec);
  const rel = relation(spec);
  base.totalRows = scalarCount(db, `SELECT COUNT(*) AS count FROM ${rel}`);
  const minMax = db.prepare(`SELECT MIN(${ts}) AS first, MAX(${ts}) AS last FROM ${rel}`).get() as MinMaxRow | undefined;
  base.firstTimestamp = minMax?.first ?? null;
  base.lastTimestamp = minMax?.last ?? null;
  const dayRows = allRows<DayRow>(db, `SELECT substr(CAST(${ts} AS TEXT), 1, 10) AS day, COUNT(*) AS count FROM ${rel} GROUP BY day ORDER BY day`);
  const monthCounts = new Map<string, number>();
  const daily: HistogramDay[] = [];
  let malformed = 0;
  for (const row of dayRows) {
    const count = numeric(row.count);
    if (row.day === null || !validDateKey(row.day)) {
      malformed += count;
      continue;
    }
    daily.push({ date: row.day, count });
    const month = row.day.slice(0, 7);
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + count);
  }
  base.malformedTimestampRows = malformed;
  base.daily = daily;
  base.monthly = [...monthCounts.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([month, count]) => ({ month, count }));
  base.futureRows = scalarCount(db, `SELECT COUNT(*) AS count FROM ${rel} WHERE datetime(${ts}) >= datetime(?)`, [referenceNow]);
  return base;
}

function timeRows(db: DatabaseSync, spec: StreamSpec, boundary: string, referenceNow: string): number {
  if (spec.joinTable !== undefined && (!tableExists(db, spec.table) || !tableExists(db, spec.joinTable))) return 0;
  if (spec.joinTable === undefined && !tableExists(db, spec.table)) return 0;
  const rel = relation(spec);
  const ts = timestampSql(spec);
  return scalarCount(db, `SELECT COUNT(*) AS count FROM ${rel} WHERE datetime(${ts}) >= datetime(?) AND datetime(${ts}) < datetime(?)`, [boundary, referenceNow]);
}

function selectedSalesCte(boundary: string, referenceNow: string): { sql: string; params: unknown[] } {
  return {
    sql: `selected_sales AS (
      SELECT s.ref_id
      FROM sale_documents s
      WHERE (datetime(s.created_at) >= datetime(?) AND datetime(s.created_at) < datetime(?))
        OR EXISTS (
          SELECT 1 FROM receivable_documents rd
          JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
          WHERE rd.sale_ref = s.ref_id AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
        )
        OR EXISTS (SELECT 1 FROM cash_sessions cs WHERE cs.id = s.cash_session_id AND cs.closed_at IS NULL)
    )`,
    params: [boundary, referenceNow],
  };
}

function countWithCte(db: DatabaseSync, cte: string, sql: string, params: readonly unknown[]): number {
  return scalarCount(db, `WITH ${cte} ${sql}`, params);
}

function referenceClosureRows(db: DatabaseSync, key: string, boundary: string, referenceNow: string): number {
  const hasCore = tableExists(db, 'sale_documents');
  const sales = selectedSalesCte(boundary, referenceNow);
  const saleTimeNot = "NOT (datetime(created_at) >= datetime(?) AND datetime(created_at) < datetime(?))";
  switch (key) {
    case 'sales':
      if (!hasCore) return 0;
      return scalarCount(db, `SELECT COUNT(*) AS count FROM sale_documents s
        WHERE NOT (datetime(s.created_at) >= datetime(?) AND datetime(s.created_at) < datetime(?))
          AND (EXISTS (
            SELECT 1 FROM receivable_documents rd JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
            WHERE rd.sale_ref = s.ref_id AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
          ) OR EXISTS (SELECT 1 FROM cash_sessions cs WHERE cs.id = s.cash_session_id AND cs.closed_at IS NULL))`, [boundary, referenceNow]);
    case 'paymentAllocations':
      if (!tableExists(db, 'payment_allocations') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM payment_allocations p
        WHERE NOT (datetime(p.created_at) >= datetime(?) AND datetime(p.created_at) < datetime(?))
          AND p.sale_ref IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'movements':
      if (!tableExists(db, 'movements') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM movements m
        WHERE NOT (datetime(m.created_at) >= datetime(?) AND datetime(m.created_at) < datetime(?))
          AND m.ref_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'journalEntries':
      if (!tableExists(db, 'accounting_journal_entries') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM accounting_journal_entries e
        WHERE NOT (datetime(e.posted_at) >= datetime(?) AND datetime(e.posted_at) < datetime(?))
          AND e.source_type = 'sale' AND e.source_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'journalLines':
      if (!tableExists(db, 'accounting_journal_lines') || !tableExists(db, 'accounting_journal_entries') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM accounting_journal_lines l
        JOIN accounting_journal_entries e ON e.id = l.journal_id
        WHERE NOT (datetime(e.posted_at) >= datetime(?) AND datetime(e.posted_at) < datetime(?))
          AND e.source_type = 'sale' AND e.source_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'attachments':
      if (!tableExists(db, 'attachments') || !tableExists(db, 'attachment_links') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(DISTINCT a.id) AS count FROM attachments a
        JOIN attachment_links al ON al.attachment_id = a.id
        WHERE NOT (datetime(a.uploaded_at) >= datetime(?) AND datetime(a.uploaded_at) < datetime(?))
          AND al.object_type = 'sale' AND al.object_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'attachmentLinks':
      if (!tableExists(db, 'attachment_links') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM attachment_links al
        WHERE NOT (datetime(al.linked_at) >= datetime(?) AND datetime(al.linked_at) < datetime(?))
          AND al.object_type = 'sale' AND al.object_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'auditEvents':
      if (!tableExists(db, 'audit_events') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM audit_events ae
        WHERE NOT (datetime(ae.occurred_at) >= datetime(?) AND datetime(ae.occurred_at) < datetime(?))
          AND ae.object_type = 'sale' AND ae.object_id IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    case 'cashSessions':
      if (!tableExists(db, 'cash_sessions')) return 0;
      return scalarCount(db, `SELECT COUNT(*) AS count FROM cash_sessions
        WHERE closed_at IS NULL AND NOT (datetime(opened_at) >= datetime(?) AND datetime(opened_at) < datetime(?))`, [boundary, referenceNow]);
    case 'stockOpnameSessions':
      if (!tableExists(db, 'stock_opname_sessions')) return 0;
      return scalarCount(db, `SELECT COUNT(*) AS count FROM stock_opname_sessions
        WHERE status IN ('draft','counting','in_review','approved') AND ${saleTimeNot}`, [boundary, referenceNow]);
    case 'receivableDocuments':
      if (!tableExists(db, 'receivable_documents') || !tableExists(db, 'receivable_outstanding_derived')) return 0;
      return scalarCount(db, `SELECT COUNT(*) AS count FROM receivable_documents rd
        JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
        WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
          AND NOT (datetime(rd.document_date) >= datetime(?) AND datetime(rd.document_date) < datetime(?))`, [boundary, referenceNow]);
    case 'receivablePaymentDocuments':
      if (!tableExists(db, 'receivable_payment_documents') || !tableExists(db, 'receivable_payment_allocations')) return 0;
      return scalarCount(db, `SELECT COUNT(DISTINCT pd.id) AS count FROM receivable_payment_documents pd
        JOIN receivable_payment_allocations pa ON pa.payment_document_id = pd.id
        JOIN receivable_outstanding_derived rod ON rod.receivable_id = pa.receivable_id
        WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
          AND NOT (datetime(pd.received_at) >= datetime(?) AND datetime(pd.received_at) < datetime(?))`, [boundary, referenceNow]);
    case 'receivablePaymentAllocations':
      if (!tableExists(db, 'receivable_payment_allocations')) return 0;
      return scalarCount(db, `SELECT COUNT(*) AS count FROM receivable_payment_allocations pa
        JOIN receivable_outstanding_derived rod ON rod.receivable_id = pa.receivable_id
        WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
          AND NOT (datetime(pa.created_at) >= datetime(?) AND datetime(pa.created_at) < datetime(?))`, [boundary, referenceNow]);
    case 'salesReturnDocuments':
      if (!tableExists(db, 'sales_return_documents') || !hasCore) return 0;
      return countWithCte(db, sales.sql, `SELECT COUNT(*) AS count FROM sales_return_documents r
        WHERE NOT (datetime(r.created_at) >= datetime(?) AND datetime(r.created_at) < datetime(?))
          AND r.reference_sale_ref IN (SELECT ref_id FROM selected_sales)`, [...sales.params, boundary, referenceNow]);
    default:
      return 0;
  }
}

function emptyAgeBuckets(): AgeBucket[] {
  return [
    { key: '0-7', minDays: 0, maxDays: 7, count: 0 },
    { key: '8-14', minDays: 8, maxDays: 14, count: 0 },
    { key: '15-30', minDays: 15, maxDays: 30, count: 0 },
    { key: '31-62', minDays: 31, maxDays: 62, count: 0 },
    { key: '63-90', minDays: 63, maxDays: 90, count: 0 },
    { key: '91+', minDays: 91, maxDays: null, count: 0 },
  ];
}

function bigintText(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  return 0n;
}

function openReceivableProfile(db: DatabaseSync, referenceNow: string) {
  const empty = {
    missing: true,
    totalOpenOrPartial: 0,
    byStatus: { open: 0, partial: 0 },
    oldestDocumentDate: null as string | null,
    ageBuckets: emptyAgeBuckets().map((bucket) => ({ ...bucket, open: 0, partial: 0, outstandingMinor: '0' })) as ReceivableAgeBucket[],
  };
  if (!tableExists(db, 'receivable_documents') || !tableExists(db, 'receivable_outstanding_derived')) return empty;
  interface BucketRow { bucket: string; count: number | bigint; open: number | bigint; partial: number | bigint; outstanding: unknown }
  const rows = allRows<BucketRow>(db, `WITH aged AS (
    SELECT rd.document_date, rod.derived_status, rod.outstanding_minor,
      CAST(julianday(?) - julianday(datetime(rd.document_date)) AS INTEGER) AS age_days
    FROM receivable_documents rd
    JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
    WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0
  ), bucketed AS (
    SELECT *, CASE
      WHEN age_days <= 7 THEN '0-7'
      WHEN age_days <= 14 THEN '8-14'
      WHEN age_days <= 30 THEN '15-30'
      WHEN age_days <= 62 THEN '31-62'
      WHEN age_days <= 90 THEN '63-90'
      ELSE '91+'
    END AS bucket
    FROM aged
  )
  SELECT bucket, COUNT(*) AS count,
    SUM(CASE WHEN derived_status = 'open' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN derived_status = 'partial' THEN 1 ELSE 0 END) AS partial,
    SUM(outstanding_minor) AS outstanding
  FROM bucketed GROUP BY bucket`, [referenceNow]);
  const totals = db.prepare(`SELECT COUNT(*) AS count,
    SUM(CASE WHEN rod.derived_status = 'open' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN rod.derived_status = 'partial' THEN 1 ELSE 0 END) AS partial,
    MIN(rd.document_date) AS oldest
    FROM receivable_documents rd JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
    WHERE rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0`).get() as { count: number | bigint; open: number | bigint | null; partial: number | bigint | null; oldest: string | null } | undefined;
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  const buckets = emptyAgeBuckets().map((bucket) => {
    const row = byBucket.get(bucket.key);
    return {
      ...bucket,
      open: numeric(row?.open),
      partial: numeric(row?.partial),
      outstandingMinor: bigintText(row?.outstanding).toString(),
    };
  });
  for (const bucket of buckets) bucket.count = numeric(byBucket.get(bucket.key)?.count);
  return {
    missing: false,
    totalOpenOrPartial: numeric(totals?.count),
    byStatus: { open: numeric(totals?.open), partial: numeric(totals?.partial) },
    oldestDocumentDate: totals?.oldest ?? null,
    ageBuckets: buckets,
  };
}

function aggregateTail(db: DatabaseSync, table: string, timestampColumn: string, whereSql: string, referenceNow: string): { activeCount: number; oldest: string | null; ageBuckets: AgeBucket[] } {
  const summary = db.prepare(`SELECT COUNT(*) AS count, MIN(${timestampColumn}) AS oldest FROM ${table} WHERE ${whereSql}`).get() as { count: number | bigint; oldest: string | null } | undefined;
  interface TailBucketRow { bucket: string; count: number | bigint }
  const rows = allRows<TailBucketRow>(db, `WITH aged AS (
    SELECT CAST(julianday(?) - julianday(datetime(${timestampColumn})) AS INTEGER) AS age_days
    FROM ${table} WHERE ${whereSql}
  ), bucketed AS (
    SELECT CASE
      WHEN age_days <= 7 THEN '0-7'
      WHEN age_days <= 14 THEN '8-14'
      WHEN age_days <= 30 THEN '15-30'
      WHEN age_days <= 62 THEN '31-62'
      WHEN age_days <= 90 THEN '63-90'
      ELSE '91+'
    END AS bucket
    FROM aged
  )
  SELECT bucket, COUNT(*) AS count FROM bucketed GROUP BY bucket`, [referenceNow]);
  const byBucket = new Map(rows.map((row) => [row.bucket, numeric(row.count)]));
  return {
    activeCount: numeric(summary?.count),
    oldest: summary?.oldest ?? null,
    ageBuckets: emptyAgeBuckets().map((bucket) => ({ ...bucket, count: byBucket.get(bucket.key) ?? 0 })),
  };
}

function activeTailProfile(db: DatabaseSync, referenceNow: string) {
  const cash = tableExists(db, 'cash_sessions')
    ? aggregateTail(db, 'cash_sessions', 'opened_at', 'closed_at IS NULL', referenceNow)
    : { activeCount: 0, oldest: null, ageBuckets: emptyAgeBuckets() };
  const opname = tableExists(db, 'stock_opname_sessions')
    ? aggregateTail(db, 'stock_opname_sessions', 'created_at', "status IN ('draft','counting','in_review','approved')", referenceNow)
    : { activeCount: 0, oldest: null, ageBuckets: emptyAgeBuckets() };
  const opnameStatus: Record<string, number> = {};
  if (tableExists(db, 'stock_opname_sessions')) {
    const statusRows = allRows<{ status: string; count: number | bigint }>(db, "SELECT status, COUNT(*) AS count FROM stock_opname_sessions WHERE status IN ('draft','counting','in_review','approved') GROUP BY status");
    for (const row of statusRows) opnameStatus[row.status] = numeric(row.count);
  }
  return {
    cashSessions: {
      activeCount: cash.activeCount,
      oldestOpenedAt: cash.oldest,
      ageBuckets: cash.ageBuckets,
    },
    stockOpnameSessions: {
      activeCount: opname.activeCount,
      oldestCreatedAt: opname.oldest,
      byStatus: opnameStatus,
      ageBuckets: opname.ageBuckets,
    },
  };
}

function checkPath(path: string, exists: boolean | null): PathCheck {
  return {
    path,
    length: path.length,
    status: path.length >= PATH_PREFLIGHT_THRESHOLD_CHARS ? 'fail' : 'pass',
    exists,
  };
}

export function evaluatePathPreflight(inputPath: string, options: { scratchRoot?: string } = {}): PathPreflightReport {
  const resolvedInput = resolve(inputPath);
  const checks: PathCheck[] = [
    checkPath(resolvedInput, existsSync(resolvedInput)),
    checkPath(`${resolvedInput}-wal`, existsSync(`${resolvedInput}-wal`)),
    checkPath(`${resolvedInput}-shm`, existsSync(`${resolvedInput}-shm`)),
  ];
  let continuityProbe: PathCheck | null = null;
  if (options.scratchRoot !== undefined) {
    const probe = join(
      resolve(options.scratchRoot),
      `drill-${UUID_SHAPE}`,
      'work-continuity',
      'protected-backup',
      UUID_SHAPE,
      `${UUID_SHAPE}.sqlite`,
    );
    continuityProbe = checkPath(probe, null);
    checks.push(continuityProbe);
  }
  return {
    thresholdChars: PATH_PREFLIGHT_THRESHOLD_CHARS,
    overallStatus: checks.some((check) => check.status === 'fail') ? 'fail' : 'pass',
    input: checks[0],
    sidecars: checks.slice(1, 3),
    continuityProbe,
    notes: [
      '240 characters is the conservative operator stop threshold documented for the Windows continuity-snapshot path; it is stricter than the measured 252-character SQLite failure boundary.',
      'Input and SQLite sidecar lengths are measured with JavaScript UTF-16 string length, matching the Windows path character accounting relevant to this lane.',
    ],
  };
}

function deriveReferenceNow(db: DatabaseSync): string {
  let latestMs = Number.NEGATIVE_INFINITY;
  let latestRaw: string | null = null;
  for (const spec of STREAMS) {
    if (spec.joinTable !== undefined && (!tableExists(db, spec.table) || !tableExists(db, spec.joinTable))) continue;
    if (spec.joinTable === undefined && !tableExists(db, spec.table)) continue;
    const row = db.prepare(`SELECT MAX(${timestampSql(spec)}) AS last FROM ${relation(spec)}`).get() as { last: string | null } | undefined;
    if (row?.last == null) continue;
    try {
      const ms = parseTimestamp(row.last, `${spec.key} latest timestamp`);
      if (ms > latestMs) {
        latestMs = ms;
        latestRaw = row.last;
      }
    } catch {
      // Malformed legacy timestamps are reported per stream and intentionally do not choose the snapshot reference.
    }
  }
  if (latestRaw === null) throw new Error('cannot derive reference now: no business timestamps found in known streams');
  return referenceNowCeiling(latestRaw);
}

export function profileDatabaseFile(inputPath: string, options: ProfileOptions = {}) {
  const resolvedInput = resolve(inputPath);
  if (!existsSync(resolvedInput)) throw new Error(`SQLite copy does not exist: ${resolvedInput}`);
  const referenceNow = options.referenceNow ?? (() => {
    const discovery = new DatabaseSync(resolvedInput, { readOnly: true });
    try { return deriveReferenceNow(discovery); } finally { discovery.close(); }
  })();
  parseTimestamp(referenceNow, 'reference now');
  const db = new DatabaseSync(resolvedInput, { readOnly: true });
  try {
    const streamEntries = STREAMS.map((spec) => [spec.key, streamProfile(db, spec, referenceNow)] as const);
    const streams = Object.fromEntries(streamEntries) as Record<string, StreamProfile>;
    const cutoffEstimates: CutoffEstimate[] = CUTOFF_AGE_DAYS.map((ageDays) => {
      const boundary = iso(parseTimestamp(referenceNow, 'reference now') - ageDays * DAY_MS);
      const rowsByStream: Record<string, CutoffStreamEstimate> = {};
      const totals: CutoffStreamEstimate = { timeRows: 0, referenceClosureRows: 0, estimatedSelectedRows: 0 };
      for (const spec of STREAMS) {
        const time = timeRows(db, spec, boundary, referenceNow);
        const closure = referenceClosureRows(db, spec.key, boundary, referenceNow);
        const estimate = { timeRows: time, referenceClosureRows: closure, estimatedSelectedRows: time + closure };
        rowsByStream[spec.key] = estimate;
        totals.timeRows += time;
        totals.referenceClosureRows += closure;
        totals.estimatedSelectedRows += time + closure;
      }
      return { ageDays, boundary, rowsByStream, totals };
    });
    const stat = statSync(resolvedInput);
    return {
      schemaVersion: 1,
      lane: 'WS-03a-cutoff-profile',
      input: {
        path: inputPath,
        resolvedPath: resolvedInput,
        directory: dirname(resolvedInput),
        bytes: stat.size,
        openedReadOnly: true,
      },
      reference: {
        now: referenceNow,
        source: options.referenceNow === undefined ? 'maxObservedBusinessTimestampNextUtcMidnight' : 'cli',
        cutoffDays: [...CUTOFF_AGE_DAYS],
      },
      streams,
      salesDailyHistogram: streams.sales?.daily ?? [],
      openReceivables: openReceivableProfile(db, referenceNow),
      activeOperationalTail: activeTailProfile(db, referenceNow),
      cutoffEstimates,
      pathPreflight: evaluatePathPreflight(resolvedInput, options),
      selectionNotes: [
        'timeRows count rows whose stream timestamp is inside [cutoffBoundary, referenceNow).',
        'referenceClosureRows is the estimated additional old-row tail pulled by open/partial receivables, open cash sessions, active opname sessions, and direct sale evidence links; it is a profiling estimate, not the final canonical partition oracle.',
        'Inventory/accounting opening baseline rows are intentionally not counted as activity rows; WS-03b/WS-03d must derive and prove them separately.',
      ],
    };
  } finally {
    db.close();
  }
}
