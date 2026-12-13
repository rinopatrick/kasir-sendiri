import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { migrateThroughEm8, activateEm9, retireEm10 } from '../../tests/helpers/exact-money-chain.ts';

const [sourceDb, outputJson] = process.argv.slice(2);
if (!sourceDb || !outputJson) throw new Error('usage: node migrate-scale-exact-only.ts <scale.sqlite> <output.json>');
const workDb = join(tmpdir(), `kasir-scale-r2-exact-only-${process.pid}.sqlite`);
mkdirSync(dirname(outputJson), { recursive: true });
copyFileSync(sourceDb, workDb);
const db = new DatabaseSync(workDb);
const timings: Record<string, number> = {};
function timed<T>(name: string, fn: () => T): T {
  const started = performance.now();
  const result = fn();
  timings[name] = performance.now() - started;
  return result;
}
function scalar(sql: string): unknown {
  try { return Object.values(db.prepare(sql).get() as Record<string, unknown>)[0]; } catch { return null; }
}
try {
  const before = {
    userVersion: scalar('PRAGMA user_version'),
    saleDocuments: scalar('SELECT COUNT(*) FROM sale_documents'),
    movements: scalar('SELECT COUNT(*) FROM movements'),
    journalLines: scalar('SELECT COUNT(*) FROM accounting_journal_lines'),
  };
  const chain = timed('migrateThroughEm8Ms', () => migrateThroughEm8(db, 'scale-r2-exact-install', 'scale-r2-exact', 9200));
  const activation = timed('activateEm9Ms', () => activateEm9(db, 'scale-r2-exact-install', 'scale-r2-exact', 9203, chain.em8ReportHash));
  const activationHash = String((activation as Record<string, unknown>).checksum ?? (activation as Record<string, unknown>).activationReportHash ?? (activation as Record<string, unknown>).reportHash);
  const retirement = timed('retireEm10Ms', () => retireEm10(db, 'scale-r2-exact-install', 'scale-r2-exact', 9204, activationHash));
  const after = {
    userVersion: scalar('PRAGMA user_version'),
    retirementStatus: scalar("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'"),
    saleDocuments: scalar('SELECT COUNT(*) FROM sale_documents'),
    movements: scalar('SELECT COUNT(*) FROM movements'),
    journalLines: scalar('SELECT COUNT(*) FROM accounting_journal_lines'),
    itemColumns: db.prepare('PRAGMA table_info(items)').all().map((row) => String((row as Record<string, unknown>).name)),
    movementColumns: db.prepare('PRAGMA table_info(movements)').all().map((row) => String((row as Record<string, unknown>).name)),
  };
  const output = { generatedAt: new Date().toISOString(), sourceDb, workDb, before, after, timings, migrationReportHash: (retirement as Record<string, unknown>).reportHash ?? (retirement as Record<string, unknown>).checksum ?? null };
  writeFileSync(outputJson, JSON.stringify(output, null, 2));
  console.log(JSON.stringify({ outputJson, workDb, after, timings }));
} catch (error) {
  const output = { generatedAt: new Date().toISOString(), sourceDb, workDb, timings, error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error) };
  writeFileSync(outputJson, JSON.stringify(output, null, 2));
  console.error(JSON.stringify(output.error));
  throw error;
} finally {
  db.close();
}
