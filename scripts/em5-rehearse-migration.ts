import { createHash } from 'node:crypto';
import { constants, copyFileSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ExactMoneyRehearsalError, runExactMoneyRehearsalMigration } from '../src/db/exact-money-rehearsal.ts';
import { SCHEMA_VERSION } from '../src/db/schema.ts';
import { parseEm0Args, writeEm0Report, em0OperationalStatus } from './em0-rehearsal-lib.ts';

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function sqlitePathLiteral(path: string): string {
  if (path.includes('\0')) throw new Error('sqlite path must not contain NUL');
  return `'${path.replace(/'/g, "''")}'`;
}

function userVersion(path: string): number {
  const db = new DatabaseSync(path);
  try {
    return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  } finally {
    db.close();
  }
}

const options = parseEm0Args(process.argv.slice(2), ['db', 'pre-copy', 'work-copy', 'report']);
if (options.db === options['pre-copy'] || options.db === options['work-copy'] || options['pre-copy'] === options['work-copy']) {
  throw new Error('EM-5 rehearsal source, pre-copy, and work-copy paths must be distinct');
}

const source = new DatabaseSync(options.db, { readOnly: true });
try {
  const sourceSchemaVersion = Number((source.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (sourceSchemaVersion !== SCHEMA_VERSION) {
    throw new Error(`EM-5 rehearsal source schema ${sourceSchemaVersion} is not the current pre-migration schema ${SCHEMA_VERSION}`);
  }
  source.exec(`VACUUM INTO ${sqlitePathLiteral(options['pre-copy'])}`);
} finally {
  source.close();
}
copyFileSync(options['pre-copy'], options['work-copy'], constants.COPYFILE_EXCL);

const artifactBase = {
  formatVersion: 1 as const,
  rehearsalId: 'em5-copy-only-migration-rehearsal-v1' as const,
  copyOnly: true as const,
  productionMutation: false as const,
  source: { path: options.db, schemaVersion: userVersion(options.db) },
  preCopy: { path: options['pre-copy'], sha256: sha256File(options['pre-copy']), schemaVersion: userVersion(options['pre-copy']) },
  workCopy: { path: options['work-copy'] },
  operationalStatus: em0OperationalStatus(),
};

const work = new DatabaseSync(options['work-copy']);
let exitCode = 0;
try {
  const migrationReport = runExactMoneyRehearsalMigration(work);
  writeEm0Report(options.report, {
    ...artifactBase,
    migrationReport,
    workCopy: { ...artifactBase.workCopy, schemaVersion: userVersion(options['work-copy']) },
  });
} catch (error) {
  exitCode = 1;
  if (!(error instanceof ExactMoneyRehearsalError)) throw error;
  writeEm0Report(options.report, {
    ...artifactBase,
    migrationReport: error.report,
    failure: { code: error.code, message: error.message },
    workCopy: { ...artifactBase.workCopy, schemaVersion: userVersion(options['work-copy']) },
  });
} finally {
  work.close();
}
process.exitCode = exitCode;
