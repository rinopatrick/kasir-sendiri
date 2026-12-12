import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDurableKasirDatabase } from '../../src/db/durability.ts';
import { executeExactMoneyEm10Retirement } from '../../src/db/exact-money-em10-retirement.ts';
import { EM10_EXTRA_ARTIFACTS, seedCanonicalExecutionEvidence } from '../../tests/helpers/exact-money-em8-em10-execution-evidence.ts';

const [dbPath, checkpoint, markerDir, em9ActivationReportHash] = process.argv.slice(2);
if (!dbPath || !checkpoint || !markerDir || !em9ActivationReportHash) throw new Error('usage: em10-retirement-crash-child <db> <checkpoint> <marker-dir> <em9-hash>');

const sleepBuffer = new Int32Array(new SharedArrayBuffer(4));
function blockAt(point: string): void {
  if (point !== checkpoint) return;
  writeFileSync(join(markerDir, `checkpoint-${point}`), JSON.stringify({ pid: process.pid, checkpoint: point }), 'utf8');
  const release = join(markerDir, `release-${point}`);
  while (!existsSync(release)) Atomics.wait(sleepBuffer, 0, 0, 25);
}

const handle = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 5_000 });
const db = handle.db as any;
const originalExec = db.exec.bind(db);
db.exec = (sql: string) => {
  const normalized = sql.trim().replace(/\s+/g, ' ').toUpperCase();
  if (checkpoint === 'before-commit' && normalized === 'COMMIT') blockAt('before-commit');
  const result = originalExec(sql);
  if (checkpoint === 'after-legacy-drop' && normalized === 'DROP TABLE ITEMS') blockAt('after-legacy-drop');
  if (checkpoint === 'during-copy-back' && normalized === 'INSERT INTO ITEMS SELECT * FROM ITEMS_EM10_NEW') blockAt('during-copy-back');
  if (checkpoint === 'after-commit' && normalized === 'COMMIT') blockAt('after-commit');
  return result;
};
const originalPrepare = db.prepare.bind(db);
db.prepare = (sql: string) => {
  if (checkpoint === 'before-report-insert' && sql.includes('INSERT INTO exact_money_migration_reports')) blockAt('before-report-insert');
  const statement = originalPrepare(sql) as any;
  if (checkpoint === 'after-report-insert' && sql.includes('INSERT INTO exact_money_migration_reports')) {
    const originalRun = statement.run.bind(statement);
    let first = true;
    statement.run = (...args: unknown[]) => {
      const result = originalRun(...args);
      if (first) {
        first = false;
        blockAt('after-report-insert');
      }
      return result;
    };
  }
  return statement;
};

const seed = seedCanonicalExecutionEvidence(db, {
  installationId: 'em10-crash-install', schemaVersion: 905, backupId: 'em10-crash-backup', verificationId: 9901,
  actor: 'em10-crash', process: 'node-crash-drill', extraArtifacts: EM10_EXTRA_ARTIFACTS,
});
try {
  executeExactMoneyEm10Retirement(db, {
    actor: 'em10-crash',
    process: 'node-crash-drill',
    preconditions: { ...seed.evidence, em9ActivationReportHash },
  });
  writeFileSync(join(markerDir, 'completed'), 'completed', 'utf8');
} finally {
  seed.cleanup();
}
