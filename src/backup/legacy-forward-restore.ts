import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../db/schema.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { canonicalExistingLocalPath, prepareContainedDirectory } from '../lib/local-paths.ts';
import { assertBackupCapability } from './capability-matrix.ts';
import { decryptSnapshotBytes } from './crypto-envelope.ts';
import { verifyBackupCustodyChain } from './custody.ts';
import { parseBackupManifestV2, type BackupManifestV2 } from './manifest.ts';
import { verifyProtectedBackupAuthenticity } from './protected-service.ts';
import { BackupError } from './service.ts';
import type { BackupSigner } from './signing.ts';

export const MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION = 7;

interface TableCapture {
  rowCount: number;
  fingerprint: string;
}

interface InvariantCapture {
  tables: Record<string, TableCapture>;
  moneyTotals: Record<string, number | string>;
  fingerprint: string;
}

export interface LegacyRestoreInvariantValidation {
  result: 'pass' | 'fail';
  comparedTables: string[];
  rowCountsMatch: boolean;
  tableFingerprintsMatch: boolean;
  moneyConservationMatch: boolean;
  inventoryConservationMatch: boolean;
  auditEventsFingerprintMatch: boolean;
  rowCounts: Record<string, { before: number; after: number }>;
  mismatches: string[];
}

export interface ForwardMigrationEvidence {
  status: 'pass';
  sourceSchemaVersion: number;
  targetSchemaVersion: number;
  migrationApplied: boolean;
  integrityOk: boolean;
  foreignKeyOk: boolean;
  installationMatch: boolean;
  installationIdentityBoundFromSignedManifest: boolean;
  preMigrationEvidenceHash: string;
  postMigrationEvidenceHash: string;
  migrationEvidenceHash: string;
  invariants: LegacyRestoreInvariantValidation;
  semanticCounts: Record<string, number>;
}

export interface LegacyForwardRestoreResult extends ForwardMigrationEvidence {
  backupId: string;
  restoredDatabasePath: string;
  custodyChainVerified: boolean;
  evidenceHash: string;
  productionActivationAttempted: false;
}

const INVARIANT_TABLES: Record<string, { columns: readonly string[]; orderBy: string }> = {
  locations: { columns: ['id', 'name'], orderBy: 'id' },
  banks: { columns: ['id', 'name', 'kind', 'active', 'created_at'], orderBy: 'id' },
  auth_users: { columns: ['id', 'username', 'display_name', 'status', 'password_verifier', 'pin_verifier', 'pin_enabled', 'must_change_password', 'location_scope_mode', 'auth_version', 'created_at', 'updated_at', 'disabled_at', 'disabled_reason'], orderBy: 'id' },
  items: { columns: ['id', 'sku', 'name', 'price', 'barcode', 'unit', 'category_id'], orderBy: 'id' },
  movements: { columns: ['id', 'type', 'item_id', 'qty', 'from_loc', 'to_loc', 'ref_id', 'created_at', 'device_id', 'idempotency_key'], orderBy: 'id' },
  cash_sessions: { columns: ['id', 'location_id', 'cashier_id', 'opening_float', 'opened_at', 'closed_at', 'expected_cash', 'counted_cash', 'difference', 'close_note', 'closed_by', 'device_id', 'open_idempotency_key', 'close_idempotency_key'], orderBy: 'id' },
  sale_documents: { columns: ['ref_id', 'idempotency_key', 'location_id', 'cash_session_id', 'total', 'total_paid', 'change_amount', 'actor_id', 'device_id', 'created_at'], orderBy: 'ref_id' },
  payment_allocations: { columns: ['id', 'sale_ref', 'channel_code', 'bank_id', 'amount', 'idempotency_key', 'created_at'], orderBy: 'id' },
  accounting_journal_entries: { columns: ['id', 'journal_no', 'source_type', 'source_id', 'source_event_version', 'document_date', 'posted_at', 'posting_rule_set_id', 'payload_hash', 'actor_user_id', 'actor_session_id', 'actor_device_id', 'actor_location_id', 'is_remote', 'approval_id', 'reversal_of', 'correction_of', 'reason', 'memo', 'idempotency_key'], orderBy: 'id' },
  accounting_journal_lines: { columns: ['journal_id', 'line_no', 'account_id', 'account_slot_snapshot', 'account_code_snapshot', 'account_name_snapshot', 'normal_balance_snapshot', 'debit_minor', 'credit_minor', 'currency_code', 'counterparty_type', 'counterparty_id', 'location_id', 'origin_location_id', 'item_id', 'payment_channel_code', 'bank_id', 'cash_session_id', 'source_line_id', 'transfer_reference', 'tax_rate_basis_points', 'tax_rule', 'memo', 'metadata_json'], orderBy: 'journal_id,line_no' },
  audit_events: { columns: ['id', 'occurred_at', 'actor_user_id', 'actor_session_id', 'actor_device_id', 'location_id', 'is_remote', 'action', 'object_type', 'object_id', 'outcome', 'reason', 'before_json', 'after_json', 'payload_hash', 'approval_id', 'correlation_id', 'network_context_json'], orderBy: 'id' },
};

function fail(code: string, message: string): never {
  throw new BackupError(code, message);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function normalize(value: unknown): unknown {
  if (typeof value === 'bigint') return { bigint: value.toString() };
  if (typeof value === 'number' && Object.is(value, -0)) return { negativeZero: true };
  if (typeof value === 'number' && !Number.isFinite(value)) return { nonFiniteNumber: String(value) };
  if (value instanceof Uint8Array) return { byteLength: value.byteLength, sha256: sha256(value) };
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = normalize(entry);
    return out;
  }
  return value;
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function canonicalDatabaseJson(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalDatabaseJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0)).map(([key, entry]) => `${JSON.stringify(key)}:${canonicalDatabaseJson(entry)}`).join(',')}}`;
  }
  throw new Error('sqlite invariant value is not canonically serializable');
}

function exactIntegerValue(value: unknown): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isInteger(value)) return BigInt(value);
  throw new Error('exact integer invariant column is missing, non-integer, or unreadable');
}

function captureInvariants(db: DatabaseSync): InvariantCapture {
  const tables: Record<string, TableCapture> = {};
  const moneyTotals: Record<string, number | string> = {
    movementQtySum: 0,
    saleDocumentCount: 0,
    saleTotalSum: 0,
    saleTotalPaidSum: 0,
    saleChangeAmountSum: 0,
    paymentAllocationCount: 0,
    paymentAllocationAmountSum: 0,
    accountingJournalDebitMinorSum: '0',
    accountingJournalCreditMinorSum: '0',
  };
  let movementQtySum = 0;
  let saleTotalSum = 0;
  let saleTotalPaidSum = 0;
  let saleChangeAmountSum = 0;
  let paymentAllocationAmountSum = 0;
  let accountingJournalDebitMinorSum = 0n;
  let accountingJournalCreditMinorSum = 0n;
  for (const [table, spec] of Object.entries(INVARIANT_TABLES)) {
    if (!tableExists(db, table)) continue;
    const statement = db.prepare(`SELECT ${spec.columns.join(',')} FROM ${table} ORDER BY ${spec.orderBy}`);
    statement.setReadBigInts(true);
    const hash = createHash('sha256');
    let rowCount = 0;
    for (const rowValue of statement.iterate()) {
      const row = rowValue as Record<string, unknown>;
      rowCount += 1;
      hash.update(canonicalDatabaseJson(normalize(row)), 'utf8');
      hash.update(String.fromCharCode(10), 'utf8');
      if (table === 'movements') movementQtySum += Number(row.qty ?? 0);
      if (table === 'sale_documents') {
        saleTotalSum += Number(row.total ?? 0);
        saleTotalPaidSum += Number(row.total_paid ?? 0);
        saleChangeAmountSum += Number(row.change_amount ?? 0);
      }
      if (table === 'payment_allocations') paymentAllocationAmountSum += Number(row.amount ?? 0);
      if (table === 'accounting_journal_lines') {
        accountingJournalDebitMinorSum += exactIntegerValue(row.debit_minor);
        accountingJournalCreditMinorSum += exactIntegerValue(row.credit_minor);
      }
    }
    tables[table] = { rowCount, fingerprint: hash.digest('hex') };
  }
  moneyTotals.movementQtySum = movementQtySum;
  moneyTotals.saleTotalSum = saleTotalSum;
  moneyTotals.saleTotalPaidSum = saleTotalPaidSum;
  moneyTotals.saleChangeAmountSum = saleChangeAmountSum;
  moneyTotals.paymentAllocationAmountSum = paymentAllocationAmountSum;
  moneyTotals.accountingJournalDebitMinorSum = accountingJournalDebitMinorSum.toString();
  moneyTotals.accountingJournalCreditMinorSum = accountingJournalCreditMinorSum.toString();
  moneyTotals.saleDocumentCount = tables.sale_documents?.rowCount ?? 0;
  moneyTotals.paymentAllocationCount = tables.payment_allocations?.rowCount ?? 0;
  const publicTables = Object.fromEntries(Object.entries(tables).map(([table, capture]) => [table, { rowCount: capture.rowCount, fingerprint: capture.fingerprint }]));
  const fingerprint = canonicalPayloadHash({ tables: publicTables, moneyTotals });
  return { tables, moneyTotals, fingerprint };
}

function compareInvariants(before: InvariantCapture, after: InvariantCapture): LegacyRestoreInvariantValidation {
  const comparedTables = Object.keys(before.tables);
  const rowCounts: Record<string, { before: number; after: number }> = {};
  const mismatches: string[] = [];
  let rowCountsMatch = true;
  let tableFingerprintsMatch = true;
  for (const table of comparedTables) {
    const beforeCapture = before.tables[table]!;
    const afterCapture = after.tables[table];
    rowCounts[table] = { before: beforeCapture.rowCount, after: afterCapture?.rowCount ?? -1 };
    if (!afterCapture) {
      rowCountsMatch = false;
      tableFingerprintsMatch = false;
      mismatches.push(`${table}: missing after migration`);
      continue;
    }
    if (afterCapture.rowCount !== beforeCapture.rowCount) {
      rowCountsMatch = false;
      mismatches.push(`${table}: row count ${beforeCapture.rowCount} -> ${afterCapture.rowCount}`);
    }
    if (afterCapture.fingerprint !== beforeCapture.fingerprint) {
      tableFingerprintsMatch = false;
      mismatches.push(`${table}: stable business-column fingerprint changed`);
    }
  }
  const moneyConservationMatch = canonicalDatabaseJson(before.moneyTotals) === canonicalDatabaseJson(after.moneyTotals);
  if (!moneyConservationMatch) mismatches.push('money or quantity conservation totals changed');
  const inventoryConservationMatch = before.moneyTotals.movementQtySum === after.moneyTotals.movementQtySum
    && before.tables.items?.fingerprint === after.tables.items?.fingerprint
    && before.tables.locations?.fingerprint === after.tables.locations?.fingerprint;
  if (!inventoryConservationMatch) mismatches.push('inventory locations, items, or movement quantity conservation changed');
  const auditEventsFingerprintMatch = before.tables.audit_events === undefined
    || before.tables.audit_events.fingerprint === after.tables.audit_events?.fingerprint;
  if (!auditEventsFingerprintMatch) mismatches.push('audit event fingerprint changed');
  const result = rowCountsMatch && tableFingerprintsMatch && moneyConservationMatch && inventoryConservationMatch && auditEventsFingerprintMatch ? 'pass' : 'fail';
  return { result, comparedTables, rowCountsMatch, tableFingerprintsMatch, moneyConservationMatch, inventoryConservationMatch, auditEventsFingerprintMatch, rowCounts, mismatches };
}

function databaseHealth(db: DatabaseSync): { integrityOk: boolean; foreignKeyOk: boolean } {
  const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
  const foreignRows = db.prepare('PRAGMA foreign_key_check').all() as unknown[];
  return { integrityOk: integrity?.integrity_check === 'ok', foreignKeyOk: foreignRows.length === 0 };
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: unknown }).user_version);
}

function countIfPresent(db: DatabaseSync, table: string): number {
  if (!tableExists(db, table)) return 0;
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

function bindOrValidateInstallationIdentity(db: DatabaseSync, expectedInstallationId: string, sourceSchemaVersion: number): { installationMatch: boolean; bound: boolean } {
  if (!tableExists(db, 'installation_identity')) return { installationMatch: false, bound: false };
  const row = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (row) return { installationMatch: row.installation_id === expectedInstallationId, bound: false };
  if (sourceSchemaVersion >= 11) return { installationMatch: false, bound: false };
  db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(expectedInstallationId);
  return { installationMatch: true, bound: true };
}

export function validateAndForwardMigrateRestoredDatabase(input: {
  scratchDatabasePath: string;
  expectedSourceSchemaVersion: number;
  expectedInstallationId: string;
  targetSchemaVersion?: number;
}): ForwardMigrationEvidence {
  const targetSchemaVersion = input.targetSchemaVersion ?? SCHEMA_VERSION;
  if (!Number.isInteger(targetSchemaVersion) || targetSchemaVersion < 1) fail('invalid_migration_target', 'forward migration target schema must be a positive integer');
  if (input.expectedSourceSchemaVersion < MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION) {
    fail('unsupported_legacy_schema', `unsupported legacy schema ${input.expectedSourceSchemaVersion}; validated forward-restore coverage starts at schema ${MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION}`);
  }
  if (input.expectedSourceSchemaVersion > targetSchemaVersion) {
    fail('schema_newer_than_app', `backup schema ${input.expectedSourceSchemaVersion} is newer than migration target ${targetSchemaVersion}`);
  }
  const scratchDb = new DatabaseSync(input.scratchDatabasePath);
  try {
    const sourceSchemaVersion = userVersion(scratchDb);
    if (sourceSchemaVersion !== input.expectedSourceSchemaVersion) {
      fail('manifest_schema_mismatch', `decrypted database schema ${sourceSchemaVersion} does not match signed manifest schema ${input.expectedSourceSchemaVersion}`);
    }
    const beforeHealth = databaseHealth(scratchDb);
    if (!beforeHealth.integrityOk || !beforeHealth.foreignKeyOk) fail('legacy_snapshot_integrity_failed', 'decrypted legacy snapshot fails SQLite integrity or foreign-key checks before migration');
    const before = captureInvariants(scratchDb);
    const preMigrationEvidenceHash = canonicalPayloadHash({ schemaVersion: sourceSchemaVersion, invariantFingerprint: before.fingerprint, health: beforeHealth });
    const migrationApplied = sourceSchemaVersion < targetSchemaVersion;
    if (migrationApplied) applyMigrations(scratchDb, targetSchemaVersion);
    const afterHealth = databaseHealth(scratchDb);
    if (!afterHealth.integrityOk || !afterHealth.foreignKeyOk) fail('forward_migration_integrity_failed', 'forward-migrated scratch database fails SQLite integrity or foreign-key checks');
    if (userVersion(scratchDb) !== targetSchemaVersion) fail('forward_migration_incomplete', 'forward migration did not reach the requested target schema');
    const installation = bindOrValidateInstallationIdentity(scratchDb, input.expectedInstallationId, sourceSchemaVersion);
    if (!installation.installationMatch) fail('installation_mismatch', 'restored database installation identity does not match the signed backup manifest');
    const after = captureInvariants(scratchDb);
    const postMigrationEvidenceHash = canonicalPayloadHash({ schemaVersion: targetSchemaVersion, invariantFingerprint: after.fingerprint, health: afterHealth });
    const invariants = compareInvariants(before, after);
    if (invariants.result !== 'pass') {
      fail('restore_invariant_failed', `forward migration invariant validation failed: ${invariants.mismatches.join('; ')}`);
    }
    const semanticCounts: Record<string, number> = {
      schemaVersion: targetSchemaVersion,
      authUsers: countIfPresent(scratchDb, 'auth_users'),
      items: countIfPresent(scratchDb, 'items'),
      movements: countIfPresent(scratchDb, 'movements'),
      auditEvents: countIfPresent(scratchDb, 'audit_events'),
      saleDocuments: countIfPresent(scratchDb, 'sale_documents'),
      paymentAllocations: countIfPresent(scratchDb, 'payment_allocations'),
    };
    const migrationEvidenceHash = canonicalPayloadHash({
      sourceSchemaVersion,
      targetSchemaVersion,
      migrationApplied,
      preMigrationEvidenceHash,
      postMigrationEvidenceHash,
      invariantResult: invariants.result,
      invariantMismatches: invariants.mismatches,
      installationIdentityBoundFromSignedManifest: installation.bound,
    });
    return {
      status: 'pass',
      sourceSchemaVersion,
      targetSchemaVersion,
      migrationApplied,
      integrityOk: afterHealth.integrityOk,
      foreignKeyOk: afterHealth.foreignKeyOk,
      installationMatch: installation.installationMatch,
      installationIdentityBoundFromSignedManifest: installation.bound,
      preMigrationEvidenceHash,
      postMigrationEvidenceHash,
      migrationEvidenceHash,
      invariants,
      semanticCounts,
    };
  } finally {
    scratchDb.close();
  }
}

interface InventoryRow { id: string; installation_id: string; manifest_json: string }
interface ProtectionRow { payload_path: string; plaintext_sha256: string }

export function restoreProtectedBackupToMigratedScratch(db: DatabaseSync, actor: ActorContext, backupId: string, options: {
  scratchRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  ownerRecoveryPrivateKeyPem: string;
  targetSchemaVersion?: number;
}): LegacyForwardRestoreResult {
  assertBackupCapability(db, actor, 'drill');
  const targetSchemaVersion = options.targetSchemaVersion ?? SCHEMA_VERSION;
  const verification = verifyProtectedBackupAuthenticity(db, actor, backupId, { catalogPath: options.catalogPath, signer: options.signer });
  if (verification.result !== 'pass') {
    fail('authenticity_failed', `protected backup authenticity cannot be proven: ${verification.reason ?? verification.result}`);
  }
  const custody = verifyBackupCustodyChain(db, backupId);
  if (custody.result !== 'pass') {
    fail('custody_chain_invalid', `protected backup custody evidence cannot be proven: ${custody.reason ?? 'chain verification failed'}`);
  }
  const row = db.prepare('SELECT id,installation_id,manifest_json FROM backup_inventory WHERE id=?').get(backupId) as InventoryRow | undefined;
  if (!row) fail('backup_not_found', `backup not found: ${backupId}`);
  const protection = db.prepare('SELECT payload_path,plaintext_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backupId) as ProtectionRow | undefined;
  if (!protection) fail('protected_payload_missing', 'protected payload metadata is missing');
  const manifest = parseBackupManifestV2(row.manifest_json) as BackupManifestV2;
  if (manifest.schemaVersion > targetSchemaVersion) fail('schema_newer_than_app', `backup schema ${manifest.schemaVersion} is newer than migration target ${targetSchemaVersion}`);
  if (manifest.schemaVersion < MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION) {
    fail('unsupported_legacy_schema', `unsupported legacy schema ${manifest.schemaVersion}; validated forward-restore coverage starts at schema ${MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION}`);
  }

  const scratch = prepareContainedDirectory(options.scratchRoot, `legacy-restore-${randomUUID()}`);
  try {
    const packageBytes = readFileSync(canonicalExistingLocalPath(protection.payload_path));
    const decrypted = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: options.ownerRecoveryPrivateKeyPem }).plaintext;
    if (sha256(decrypted) !== protection.plaintext_sha256 || sha256(decrypted) !== manifest.snapshotSha256) {
      fail('plaintext_hash_mismatch', 'decrypted plaintext hash does not match the signed manifest');
    }
    const restoredPath = join(scratch, 'restored.sqlite');
    writeFileSync(restoredPath, decrypted, { flag: 'wx', mode: 0o600 });
    if (!resolve(restoredPath).startsWith(resolve(scratch))) fail('scratch_isolation_failed', 'restored database path escapes scratch isolation');
    const migration = validateAndForwardMigrateRestoredDatabase({
      scratchDatabasePath: restoredPath,
      expectedSourceSchemaVersion: manifest.schemaVersion,
      expectedInstallationId: manifest.installationId,
      targetSchemaVersion,
    });
    if (manifest.installationId !== row.installation_id) fail('installation_mismatch', 'signed manifest installation does not match backup inventory');
    const evidenceHash = canonicalPayloadHash({
      formatVersion: 1,
      backupId,
      sourceSchemaVersion: migration.sourceSchemaVersion,
      targetSchemaVersion: migration.targetSchemaVersion,
      manifestSnapshotSha256: manifest.snapshotSha256,
      manifestPayloadSha256: manifest.payloadSha256,
      preMigrationEvidenceHash: migration.preMigrationEvidenceHash,
      postMigrationEvidenceHash: migration.postMigrationEvidenceHash,
      migrationEvidenceHash: migration.migrationEvidenceHash,
      custodyChainVerified: true,
    });
    return {
      ...migration,
      backupId,
      restoredDatabasePath: restoredPath,
      custodyChainVerified: true,
      evidenceHash,
      productionActivationAttempted: false,
    };
  } catch (error) {
    rmSync(scratch, { recursive: true, force: true });
    throw error;
  }
}
