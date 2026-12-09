import { createHash } from 'node:crypto';
import { constants, copyFileSync, readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { EXACT_MONEY_REHEARSAL_SCHEMA_VERSION } from '../src/db/exact-money-rehearsal.ts';

export interface ExactMoneyRehearsalSnapshot {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly schemaVersion: number;
}

export interface ExactMoneyRehearsalRestoreVerification {
  readonly result: 'pass';
  readonly mechanism: 'lane_local_file_restore_drill';
  readonly productionRestoreActive: false;
  readonly schemaVersion: number;
  readonly hashMatch: true;
  readonly bytesMatch: true;
  readonly integrityOk: true;
  readonly foreignKeyOk: true;
  readonly rehearsalCounts?: Record<string, number>;
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function sqlitePathLiteral(path: string): string {
  if (path.includes('\0')) throw new Error('sqlite path must not contain NUL');
  return `'${path.replace(/'/g, "''")}'`;
}

function schemaVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
}

export function createExactMoneyRehearsalSnapshot(dbPath: string, snapshotPath: string): ExactMoneyRehearsalSnapshot {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`VACUUM INTO ${sqlitePathLiteral(snapshotPath)}`);
    return {
      path: snapshotPath,
      sha256: sha256File(snapshotPath),
      bytes: statSync(snapshotPath).size,
      schemaVersion: schemaVersion(db),
    };
  } finally {
    db.close();
  }
}

function postMigrationCounts(db: DatabaseSync): Record<string, number> {
  return {
    movements: count(db, 'movements'),
    movementStaging: count(db, 'exact_money_rehearsal_movement_staging'),
    movementRebuild: count(db, 'exact_money_rehearsal_movements_rebuild'),
    saleDocuments: count(db, 'sale_documents'),
    saleStaging: count(db, 'exact_money_rehearsal_sale_staging'),
    saleRebuild: count(db, 'exact_money_rehearsal_sale_documents_rebuild'),
    paymentAllocations: count(db, 'payment_allocations'),
    paymentStaging: count(db, 'exact_money_rehearsal_payment_allocation_staging'),
    paymentRebuild: count(db, 'exact_money_rehearsal_payment_allocations_rebuild'),
  };
}

function validatePostMigrationRehearsalApplication(db: DatabaseSync): Record<string, number> {
  const counts = postMigrationCounts(db);
  const groups: readonly [string, string, string][] = [
    ['movements', 'movementStaging', 'movementRebuild'],
    ['saleDocuments', 'saleStaging', 'saleRebuild'],
    ['paymentAllocations', 'paymentStaging', 'paymentRebuild'],
  ];
  for (const [source, staging, rebuild] of groups) {
    if (counts[source] !== counts[staging] || counts[source] !== counts[rebuild]) {
      throw new Error(`post-migration rehearsal artifact count mismatch: ${source}/${staging}/${rebuild}`);
    }
  }
  const missingMutable = Number((db.prepare(`SELECT
    (SELECT COUNT(*) FROM items WHERE price_minor IS NULL) +
    (SELECT COUNT(*) FROM cash_sessions WHERE opening_float_minor IS NULL) +
    (SELECT COUNT(*) FROM receivable_reminder_outbox_items WHERE amount_minor IS NULL) AS c`).get() as { c: number }).c);
  if (missingMutable !== 0) throw new Error('post-migration rehearsal mutable exact backfill incomplete');
  return counts;
}

export function restoreExactMoneyRehearsalSnapshot(
  snapshot: ExactMoneyRehearsalSnapshot,
  restorePath: string,
  expectedSchemaVersion: number,
): ExactMoneyRehearsalRestoreVerification {
  if (snapshot.schemaVersion !== expectedSchemaVersion) {
    throw new Error(`snapshot schema ${snapshot.schemaVersion} does not match rehearsal app schema ${expectedSchemaVersion}`);
  }
  copyFileSync(snapshot.path, restorePath, constants.COPYFILE_EXCL);
  const restoredBytes = statSync(restorePath).size;
  const restoredHash = sha256File(restorePath);
  if (restoredBytes !== snapshot.bytes || restoredHash !== snapshot.sha256) {
    throw new Error('restored rehearsal snapshot hash or byte size mismatch');
  }
  const db = new DatabaseSync(restorePath);
  try {
    const actualVersion = schemaVersion(db);
    if (actualVersion !== expectedSchemaVersion) throw new Error(`restored schema ${actualVersion} does not match rehearsal app schema ${expectedSchemaVersion}`);
    const integrityOk = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check) === 'ok';
    if (!integrityOk) throw new Error('restored rehearsal snapshot failed integrity_check');
    const foreignKeyOk = db.prepare('PRAGMA foreign_key_check').all().length === 0;
    if (!foreignKeyOk) throw new Error('restored rehearsal snapshot failed foreign_key_check');
    const rehearsalCounts = expectedSchemaVersion === EXACT_MONEY_REHEARSAL_SCHEMA_VERSION
      ? validatePostMigrationRehearsalApplication(db)
      : undefined;
    return {
      result: 'pass',
      mechanism: 'lane_local_file_restore_drill',
      productionRestoreActive: false,
      schemaVersion: actualVersion,
      hashMatch: true,
      bytesMatch: true,
      integrityOk,
      foreignKeyOk,
      ...(rehearsalCounts === undefined ? {} : { rehearsalCounts }),
    };
  } finally {
    db.close();
  }
}
