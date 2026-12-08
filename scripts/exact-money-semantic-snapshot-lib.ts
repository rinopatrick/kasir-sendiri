import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import { applicationVersion } from '../src/lib/app-meta.ts';

export const EXACT_MONEY_SEMANTIC_TABLES = [
  'items','movements','sale_documents','payment_allocations','cash_sessions',
  'receivable_documents','receivable_payment_documents','receivable_payment_tenders','receivable_payment_allocations','receivable_document_cancellations',
  'receivable_reminder_outbox_items','customer_credit_policies','customer_credit_evaluations','auth_policy_rules','approvals',
  'accounting_journal_entries','accounting_journal_lines',
] as const;

function normalize(value: unknown): unknown {
  if (typeof value === 'bigint') return { bigint: value.toString() };
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = normalize(entry);
    return out;
  }
  return value;
}

export interface ExactMoneySemanticSnapshot {
  formatVersion: 1;
  schemaVersion: number;
  appVersion: string;
  tables: Record<string, { rowCount: number; checksum: string }>;
  checksum: string;
}

export function buildExactMoneySemanticSnapshot(db: DatabaseSync): ExactMoneySemanticSnapshot {
  const schemaVersion = Number((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version);
  const tables: ExactMoneySemanticSnapshot['tables'] = {};
  for (const table of EXACT_MONEY_SEMANTIC_TABLES) {
    const rowCount = Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {c:number}).c);
    const statement = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`);
    statement.setReadBigInts(true);
    const rows = statement.all().map((row) => normalize(row));
    tables[table] = {
      rowCount,
      checksum: createHash('sha256').update(canonicalJson(rows),'utf8').digest('hex'),
    };
  }
  const core = { formatVersion: 1 as const, schemaVersion, appVersion: applicationVersion(), tables };
  return { ...core, checksum: createHash('sha256').update(canonicalJson(core),'utf8').digest('hex') };
}

export function writeExactMoneySemanticSnapshot(db: DatabaseSync, reportPath: string): ExactMoneySemanticSnapshot {
  const snapshot = buildExactMoneySemanticSnapshot(db);
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding:'utf8', flag:'wx' });
  return snapshot;
}
