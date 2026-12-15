import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson } from './canonical-json.ts';
import { applicationVersion } from './app-meta.ts';

export const EXACT_MONEY_SEMANTIC_TABLES = [
  'items','movements','sale_documents','payment_allocations','cash_sessions',
  'receivable_documents','receivable_payment_documents','receivable_payment_tenders','receivable_payment_allocations','receivable_document_cancellations',
  'receivable_reminder_outbox_items','customer_credit_policies','customer_credit_evaluations','auth_policy_rules','approvals',
  'accounting_journal_entries','accounting_journal_lines',
] as const;

function canonicalNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('semantic snapshot numeric values must be finite');
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error('semantic snapshot numeric value is not serializable');
  return serialized;
}

function canonicalDatabaseValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return canonicalNumber(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'bigint') return `{"bigint":${JSON.stringify(value.toString(10))}}`;
  throw new Error(`semantic snapshot database value is not canonically serializable: ${typeof value}`);
}

function canonicalDatabaseRow(row: Record<string, unknown>): string {
  const entries = Object.entries(row);
  entries.sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
  return `{${entries.map(([key, value]) => `${JSON.stringify(key)}:${canonicalDatabaseValue(value)}`).join(',')}}`;
}

function checksumRows(table: string, rows: Iterable<unknown>): { rowCount: number; checksum: string } {
  const hash = createHash('sha256');
  hash.update('kasir-sendiri/exact-money-semantic-table/v1\0', 'utf8');
  hash.update(table, 'utf8');
  hash.update('\0', 'utf8');
  let rowCount = 0;
  for (const row of rows) {
    rowCount += 1;
    const canonicalRow = canonicalDatabaseRow(row as Record<string, unknown>);
    const rowDigest = createHash('sha256').update(canonicalRow, 'utf8').digest();
    hash.update(rowDigest);
  }
  return { rowCount, checksum: hash.digest('hex') };
}

export interface ExactMoneySemanticSnapshot {
  formatVersion: 2;
  schemaVersion: number;
  appVersion: string;
  tables: Record<string, { rowCount: number; checksum: string }>;
  checksum: string;
}

export function buildExactMoneySemanticSnapshot(db: DatabaseSync): ExactMoneySemanticSnapshot {
  const schemaVersion = Number((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version);
  const tables: ExactMoneySemanticSnapshot['tables'] = {};
  for (const table of EXACT_MONEY_SEMANTIC_TABLES) {
    const statement = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`);
    statement.setReadBigInts(true);
    tables[table] = checksumRows(table, statement.iterate());
  }
  const core = { formatVersion: 2 as const, schemaVersion, appVersion: applicationVersion(), tables };
  return { ...core, checksum: createHash('sha256').update(canonicalJson(core),'utf8').digest('hex') };
}

export function writeExactMoneySemanticSnapshot(db: DatabaseSync, reportPath: string): ExactMoneySemanticSnapshot {
  const snapshot = buildExactMoneySemanticSnapshot(db);
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding:'utf8', flag:'wx' });
  return snapshot;
}
