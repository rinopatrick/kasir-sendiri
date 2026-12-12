import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import {
  constants,
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  openSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createAttachmentArtifactProvider } from '../../src/backup/attachment-artifact-provider.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { decryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { activatePreparedContinuityMode, completeContinuitySmokeTest, continuityOperationPrefix, recordContinuityReplayMerge } from '../../src/backup/continuity.ts';
import { createProtectedBackup } from '../../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import {
  prepareRestoreIncarnation,
  releaseContinuityMarker,
  type BackupRecord,
} from '../../src/backup/service.ts';
import { createEd25519Signer, type BackupSigner } from '../../src/backup/signing.ts';
import { moveToQuarantine, resolveAttachmentRoot, writeBlobAtomic, type AttachmentBlobMetadata } from '../../src/attachments/storage.ts';
import { openDurableKasirDatabase } from '../../src/db/durability.ts';
import { createBank, postSaleDocument } from '../../src/payments.ts';
import { EXACT_MONEY_REHEARSAL_SCHEMA_VERSION, exactMoneyRehearsalArtifactsPresent, runExactMoneyRehearsalMigration } from '../../src/db/exact-money-rehearsal.ts';
import { applyMigrations, SCHEMA_VERSION } from '../../src/db/schema.ts';
import { EXACT_MONEY_EM10_SCHEMA_VERSION, runExactMoneyEm10RetirementMigration } from '../../src/db/exact-money-em10-retirement.ts';
import { buildExactMoneyPreMigrationFixture } from '../../tests/helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8 } from '../../tests/helpers/exact-money-chain.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import { canonicalJson } from '../../src/lib/canonical-json.ts';
import { buildExactMoneySemanticSnapshot } from '../exact-money-semantic-snapshot-lib.ts';
import { createExactMoneyRehearsalSnapshot, restoreExactMoneyRehearsalSnapshot } from '../em5-restore-drill-lib.ts';
import { createExactMoneyFixtureDatabaseFile } from '../../tests/helpers/exact-money-pre-migration-fixture.ts';

export type DrillName = 'restore' | 'power-loss' | 'continuity' | 'rollback';
type JsonObject = Record<string, unknown>;
const APP_VERSION = applicationVersion();
const STORE_FINGERPRINT = 'f'.repeat(64);

function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || value === undefined || value.startsWith('--')) throw new Error(`invalid argument near ${String(key)}`);
    out[key.slice(2)] = value;
    index += 1;
  }
  for (const key of ['drill', 'work-dir', 'artifact']) if (!out[key]) throw new Error(`--${key} is required`);
  return out;
}

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function drillMigrationBinding(): JsonObject | undefined {
  const keys = ['migration-installation-id', 'migration-schema-version', 'migration-app-version', 'migration-backup-id', 'execution-window-id', 'execution-window-started-at', 'execution-window-ended-at'];
  const supplied = keys.filter((key) => rawOptions[key] !== undefined);
  if (supplied.length === 0) return undefined;
  if (supplied.length !== keys.length) throw new Error(`migration binding arguments are incomplete: missing ${keys.filter((key) => rawOptions[key] === undefined).join(',')}`);
  const schemaVersion = Number(rawOptions['migration-schema-version']);
  if (!Number.isInteger(schemaVersion) || schemaVersion <= 0) throw new Error('migration-schema-version must be a positive integer');
  for (const key of ['execution-window-started-at', 'execution-window-ended-at']) {
    if (!Number.isFinite(Date.parse(rawOptions[key] ?? ''))) throw new Error(`${key} must be an ISO timestamp`);
  }
  return {
    installationId: rawOptions['migration-installation-id'],
    schemaVersion,
    appVersion: rawOptions['migration-app-version'],
    backupId: rawOptions['migration-backup-id'],
    executionWindow: {
      id: rawOptions['execution-window-id'],
      startedAt: rawOptions['execution-window-started-at'],
      endsAt: rawOptions['execution-window-ended-at'],
    },
  };
}

function artifactBase(drill: string, status: string, evidence: JsonObject, manualOwnerChecklist: unknown[] = []): JsonObject {
  return {
    schemaVersion: 1,
    drill,
    status,
    generatedAt: new Date().toISOString(),
    environment: { platform: process.platform, node: process.version, appVersion: APP_VERSION, reproducibleCommand: `node scripts/drill/run-drills.ts --drill ${drill} --work-dir <work> --artifact <artifact>` },
    productionActivationAttempted: false,
    productionDataTouched: false,
    migrationBinding: drillMigrationBinding(),
    evidence,
    manualOwnerChecklist,
  };
}

function seedActor(db: DatabaseSync, userId: string, roleKey: 'owner' | 'cashier'): ActorContext {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key=?').get(roleKey) as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES (?,?,?,'active','drill-verifier','all',1)").run(userId, userId, `Drill ${userId}`);
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run(userId, role.id, userId);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by) VALUES (?,?,?,NULL,'active',?,?)").run(`${userId}-device`, `${userId} device`, 'backoffice', `secret-${userId}`, userId);
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at) VALUES (?,?,?,?,?,1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')").run(`${userId}-session`, userId, `${userId}-device`, `token-${userId}`, `csrf-${userId}`);
  return { userId, username: userId, displayName: `Drill ${userId}`, sessionId: `${userId}-session`, deviceId: `${userId}-device`, deviceType: 'backoffice', locationId: null, roles: [roleKey], isRemote: false, authVersion: 1, credentialKind: 'password' };
}

function openMigratedDb(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'drill utama','DUT'),(2,'drill cabang','DCG')");
  seedIdentityRoles(db);
  db.prepare('INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,?)').run(randomUUID());
  return db;
}


function seedExactMoneyRows(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO items(id,sku,name,price,barcode,unit) VALUES (1,'DRILL-A','drill exact item',15000,'drill-a','pcs');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key)
      VALUES (901,1,'drill-owner',100000,'drill-owner-device','drill-open-901');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,total_tendered_minor,total_financed_minor,change_minor)
      VALUES ('drill-sale-1','drill-sale-key-1',1,901,100000,100000,0,'drill-owner','drill-owner-device','2026-01-05T00:00:00.000Z',10000000,0,0);
    INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at)
      VALUES (1,'drill-sale-1','cash',NULL,100000,'drill-pay-cash','2026-01-05T00:00:00.000Z');
    INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,actor_id,qty_scaled,unit_cost_minor)
      VALUES (1,'purchase',1,2,NULL,1,NULL,'2026-01-05T00:00:00.000Z','drill-owner-device','drill-move-purchase','drill-owner',2000000,900000),
             (2,'sale',1,-1,1,NULL,'drill-sale-1','2026-01-05T00:00:01.000Z','drill-owner-device','drill-move-sale','drill-owner',-1000000,NULL);
  `);
}

function insertAttachmentRows(db: DatabaseSync, metadata: AttachmentBlobMetadata, id: string, blobState: 'active' | 'quarantined', status: 'active' | 'quarantined' | 'tombstoned'): void {
  db.prepare(`INSERT INTO attachment_blobs(sha256,byte_size,mime_type,storage_key,state,first_seen_at,first_uploaded_by)
    VALUES (?,?,?,?,?,?,?)`).run(metadata.sha256, metadata.byteSize, 'image/jpeg', metadata.storageKey, blobState, '2026-01-05T00:00:00.000Z', 'drill-owner');
  db.prepare(`INSERT INTO attachments(id,blob_sha256,original_filename,mime_type,byte_size,capture_source,normalization_json,status,uploaded_at,uploaded_by,location_id,upload_idempotency_key)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, metadata.sha256, `${id}.jpg`, 'image/jpeg', metadata.byteSize, 'file_picker', '{"drill":true}', status, '2026-01-05T00:00:00.000Z', 'drill-owner', 1, `ik-${id}`);
}

function makeKeys() {
  const publicEncoding = { type: 'spki' as const, format: 'pem' as const };
  const privateEncoding = { type: 'pkcs8' as const, format: 'pem' as const };
  return {
    recovery: generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: publicEncoding, privateKeyEncoding: privateEncoding }),
    signing: generateKeyPairSync('ed25519', { publicKeyEncoding: publicEncoding, privateKeyEncoding: privateEncoding }),
  };
}

function registerDrillKeys(db: DatabaseSync, owner: ActorContext, keys: ReturnType<typeof makeKeys>) {
  registerBackupPublicKey(db, owner, {
    keyKind: 'recovery', publicKeyPem: keys.recovery.publicKey, ownerDecisionRef: 'ADR-0019-BR-G4',
    custodyCopies: [
      { copyLabel: 'owner-safe-copy', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Drill custody copy is physically separate from shop media.' },
      { copyLabel: 'shop-lockbox-copy', storageClass: 'offline_usb', custodianLabel: 'shop-lockbox', separationAssertion: 'Drill second copy is physically separate from owner copy.' },
    ],
  });
  const signingEpoch = registerBackupPublicKey(db, owner, { keyKind: 'signing', publicKeyPem: keys.signing.publicKey, ownerDecisionRef: 'ADR-0019-BR-G18' });
  return { signingEpoch };
}

function configureDrillCatalog(db: DatabaseSync, owner: ActorContext, catalogPath: string): void {
  mkdirSync(dirname(catalogPath), { recursive: true });
  configureBackupCatalog(db, owner, { catalogPath, ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, ownerDecisionRef: 'ADR-0019-BR-G18', ownerApproval: true });
}

function exactProbe(db: DatabaseSync): JsonObject {
  const sale = db.prepare('SELECT total_tendered_minor,total_financed_minor,change_minor FROM sale_documents WHERE ref_id=?').get('drill-sale-1') as Record<string, unknown>;
  return {
    saleTotalTenderedMinor: String(sale.total_tendered_minor),
    saleTotalFinancedMinor: String(sale.total_financed_minor),
    saleChangeMinor: String(sale.change_minor),
  };
}


function normalizeDbValue(value: unknown): unknown {
  if (typeof value === 'bigint') return { bigint: value.toString() };
  if (value instanceof Uint8Array) return { byteLength: value.byteLength, sha256: sha256(value) };
  if (Array.isArray(value)) return value.map(normalizeDbValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = normalizeDbValue(entry);
    return out;
  }
  return value;
}

function sqliteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function buildDatabaseWideSnapshot(db: DatabaseSync): { tables: Record<string, { rowCount: number; checksum: string }>; checksum: string; comparedTables: number } {
  const tableRows = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>;
  const tables: Record<string, { rowCount: number; checksum: string }> = {};
  for (const { name } of tableRows) {
    const quoted = sqliteIdentifier(name);
    const rowCount = Number((db.prepare(`SELECT COUNT(*) AS c FROM ${quoted}`).get() as { c: number }).c);
    const statement = db.prepare(`SELECT * FROM ${quoted} ORDER BY rowid`);
    statement.setReadBigInts(true);
    const rows = statement.all().map((row) => normalizeDbValue(row));
    tables[name] = { rowCount, checksum: sha256(canonicalJson(rows)) };
  }
  return { tables, checksum: sha256(canonicalJson(tables)), comparedTables: tableRows.length };
}


function probeDestroyedDatabase(path: string): { unusable: boolean; errorMessage: string | null } {
  try {
    const probe = new DatabaseSync(path, { readOnly: true });
    try { probe.prepare('PRAGMA integrity_check').get(); } finally { probe.close(); }
    return { unusable: false, errorMessage: null };
  } catch (error) {
    return { unusable: true, errorMessage: error instanceof Error ? error.message : String(error) };
  }
}

function destroyFile(path: string): void {
  writeFileSync(path, Buffer.alloc(4096, 0x5a));
}

function expectThrowsMessage(fn: () => unknown): string {
  try { fn(); } catch (error) { return error instanceof Error ? error.message : String(error); }
  return '';
}

async function waitForOutput(child: ChildProcess, expected: string): Promise<string> {
  let output = '';
  return await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${expected}: ${output}`)), 10_000);
    child.stdout?.on('data', (chunk) => {
      output += String(chunk);
      if (output.includes(expected)) { clearTimeout(timer); resolve(output); }
    });
    child.stderr?.on('data', (chunk) => { output += String(chunk); });
    child.on('exit', (code) => reject(new Error(`child exited ${String(code)} before ${expected}: ${output}`)));
  });
}

async function waitForExit(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  await new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject); });
}

function rowNumber(row: Record<string, unknown>, key: string): number {
  return Number(row[key]);
}

async function runRestore(workDir: string): Promise<JsonObject> {
  mkdirSync(workDir, { recursive: true });
  const dbPath = join(workDir, 'source-working-copy.sqlite');
  const db = openMigratedDb(dbPath);
  const owner = seedActor(db, 'drill-owner', 'owner');
  seedExactMoneyRows(db);
  const keys = makeKeys();
  const { signingEpoch } = registerDrillKeys(db, owner, keys);
  const catalogPath = join(workDir, 'catalog', 'backup-catalog.jsonl');
  configureDrillCatalog(db, owner, catalogPath);
  const signer = createEd25519Signer({ privateKeyPem: keys.signing.privateKey, keyEpochId: signingEpoch.id });

  const attachmentRoot = resolveAttachmentRoot({ configuredRoot: join(workDir, 'attachment-source') });
  const active = writeBlobAtomic(attachmentRoot, Buffer.from('restore drill active attachment exact bytes', 'utf8'));
  const quarantined = writeBlobAtomic(attachmentRoot, Buffer.from('restore drill quarantined attachment exact bytes', 'utf8'));
  moveToQuarantine(attachmentRoot, quarantined);
  insertAttachmentRows(db, active, 'drill-att-active', 'active', 'active');
  insertAttachmentRows(db, quarantined, 'drill-att-quarantined', 'quarantined', 'quarantined');

  const backupRoot = join(workDir, 'backup');
  mkdirSync(backupRoot, { recursive: true });
  const sourceDatabaseWide = buildDatabaseWideSnapshot(db);
  const backup = createProtectedBackup(db, owner, {
    backupRoot, kind: 'drill', appVersion: APP_VERSION, signer,
    artifactProviders: [createAttachmentArtifactProvider({ sourceRoot: attachmentRoot.rootPath, storeFingerprint: STORE_FINGERPRINT })],
  });
  const sourceSemantic = buildExactMoneySemanticSnapshot(db);
  const sourceExactProbe = exactProbe(db);
  const sourceBlobs = (db.prepare('SELECT sha256,byte_size,state FROM attachment_blobs ORDER BY sha256').all() as Array<Record<string, unknown>>)
    .map((row) => ({ sha256: String(row.sha256), byteSize: rowNumber(row, 'byte_size'), state: String(row.state) }));
  const drill = runProtectedRestoreDrill(db, owner, backup.id, {
    scratchRoot: join(workDir, 'protected-scratch'), appVersion: APP_VERSION, catalogPath, signer,
    ownerRecoveryPrivateKeyPem: keys.recovery.privateKey, runNegativeTamperCase: true,
  });
  const drillEvidenceRow = db.prepare('SELECT evidence_json FROM backup_restore_drill_runs WHERE id=?').get(drill.drillRunId) as { evidence_json: string } | undefined;
  const protectedDrillEvidence = drillEvidenceRow === undefined ? null : JSON.parse(drillEvidenceRow.evidence_json) as unknown;
  db.close();

  destroyFile(dbPath);
  const destroyedBytesSha256 = sha256(readFileSync(dbPath));
  const destroyedProbe = probeDestroyedDatabase(dbPath);
  const packagePath = join(backupRoot, backup.installationId, `${backup.id}.ksbrpkg`);
  const packageBytes = readFileSync(packagePath);
  const restoredBytes = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: keys.recovery.privateKey }).plaintext;
  const restoredPath = join(workDir, 'restored-after-destroy.sqlite');
  writeFileSync(restoredPath, restoredBytes, { flag: 'wx' });
  const restored = new DatabaseSync(restoredPath);
  const restoredSemantic = buildExactMoneySemanticSnapshot(restored);
  const restoredDatabaseWide = buildDatabaseWideSnapshot(restored);
  const restoredExactProbe = exactProbe(restored);
  const restoredBlobs = (restored.prepare('SELECT sha256,byte_size,state FROM attachment_blobs ORDER BY sha256').all() as Array<Record<string, unknown>>)
    .map((row) => ({ sha256: String(row.sha256), byteSize: rowNumber(row, 'byte_size'), state: String(row.state) }));
  restored.close();

  const artifactDirectory = join(backupRoot, backup.installationId, `${backup.id}.artifacts`, 'attachment-external-bytes');
  const attachmentBlobs = sourceBlobs.map((blob) => {
    const artifactPath = join(artifactDirectory, 'blobs', blob.sha256.slice(0, 2), blob.sha256);
    const artifactHash = existsSync(artifactPath) ? sha256(readFileSync(artifactPath)) : null;
    return { ...blob, artifactPathPresent: artifactHash !== null, artifactHash, hashMatchesManifest: artifactHash === blob.sha256 };
  });
  const exactMinorProbes = Object.keys(sourceExactProbe).map((name) => ({ name, before: sourceExactProbe[name], after: restoredExactProbe[name], match: sourceExactProbe[name] === restoredExactProbe[name] }));
  const semanticEquality = {
    comparedTables: Object.keys(sourceSemantic.tables).length,
    rowCountsMatch: Object.keys(sourceSemantic.tables).every((table) => sourceSemantic.tables[table]?.rowCount === restoredSemantic.tables[table]?.rowCount),
    tableChecksumsMatch: sourceSemantic.checksum === restoredSemantic.checksum,
    sourceChecksum: sourceSemantic.checksum,
    restoredChecksum: restoredSemantic.checksum,
    exactMinorValuesMatch: exactMinorProbes.every((probe) => probe.match),
    exactMinorProbes,
    attachmentByteHashesMatch: attachmentBlobs.every((blob) => blob.hashMatchesManifest) && JSON.stringify(sourceBlobs) === JSON.stringify(restoredBlobs),
    databaseWideComparedTables: sourceDatabaseWide.comparedTables,
    databaseWideRowCountsMatch: Object.keys(sourceDatabaseWide.tables).every((table) => sourceDatabaseWide.tables[table]?.rowCount === restoredDatabaseWide.tables[table]?.rowCount),
    databaseWideChecksumsMatch: sourceDatabaseWide.checksum === restoredDatabaseWide.checksum,
    databaseWideChecksum: sourceDatabaseWide.checksum,
    restoredDatabaseWideChecksum: restoredDatabaseWide.checksum,
    databaseWideRowCountMismatches: Object.keys(sourceDatabaseWide.tables).filter((table) => sourceDatabaseWide.tables[table]?.rowCount !== restoredDatabaseWide.tables[table]?.rowCount),
    databaseWideChecksumMismatches: Object.keys(sourceDatabaseWide.tables).filter((table) => sourceDatabaseWide.tables[table]?.checksum !== restoredDatabaseWide.tables[table]?.checksum),
    attachmentBlobs,
  };
  const pass = drill.status === 'pass' && semanticEquality.rowCountsMatch && semanticEquality.tableChecksumsMatch && semanticEquality.exactMinorValuesMatch && semanticEquality.attachmentByteHashesMatch && semanticEquality.databaseWideRowCountsMatch && semanticEquality.databaseWideChecksumsMatch;
  return artifactBase('restore', pass ? 'pass' : 'fail', {
    backupId: backup.id,
    backupPackageSha256: sha256(packageBytes),
    workingCopyDestroyedBeforeRestore: true,
    destructionMethod: 'overwrite source working-copy bytes with deterministic non-SQLite filler after closing the source handle',
    destroyedWorkingCopySha256: destroyedBytesSha256,
    destroyedWorkingCopyUnusable: destroyedProbe.unusable,
    destroyedWorkingCopyProbeError: destroyedProbe.errorMessage,
    protectedDrill: drill,
    protectedDrillEvidence,
    restoredPathIsolatedFromSource: restoredPath !== dbPath,
    semanticEquality,
    artifactSha256: sha256(canonicalJson({ sourceSemantic, restoredSemantic, attachmentBlobs, drillStatus: drill.status })),
  });
}

async function waitForFile(path: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (!existsSync(path)) {
    if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for ${path}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const EM10_CRASH_EXACT_COLUMNS: Record<string, readonly string[]> = {
  items: ['id','sku','name','price_minor','barcode','unit','category_id'],
  cash_sessions: ['id','location_id','cashier_id','opening_float_minor','opened_at','closed_at','expected_cash_minor','counted_cash_minor','difference_minor','close_note','closed_by','device_id','open_idempotency_key','close_idempotency_key'],
  sale_documents: ['ref_id','idempotency_key','location_id','cash_session_id','total_minor','total_tendered_minor','total_financed_minor','change_minor','actor_id','device_id','created_at','customer_id','split_provenance','split_provenance_evidence_hash'],
  payment_allocations: ['id','sale_ref','channel_code','bank_id','amount_minor','idempotency_key','created_at'],
  movements: ['id','type','item_id','qty_scaled','from_loc','to_loc','ref_id','created_at','device_id','idempotency_key','unit_cost_minor','unit_price_minor','discount_percent_scaled','reversal_of','note','actor_id'],
  receivable_reminder_outbox_items: ['id','delivery_id','tenant_id','location_id','invoice_id','bucket','business_date','recipient_id','channel','amount_minor','status','error','created_at','updated_at'],
};

function em10ExactRowsHash(db: DatabaseSync): string {
  const tables: Record<string, unknown> = {};
  for (const [table, columns] of Object.entries(EM10_CRASH_EXACT_COLUMNS)) {
    const orderBy = table === 'sale_documents' ? 'ref_id' : 'id';
    const rows = db.prepare(`SELECT ${columns.join(',')} FROM ${sqliteIdentifier(table)} ORDER BY ${orderBy}`).all() as Array<Record<string, unknown>>;
    tables[table] = rows.map((row) => normalizeDbValue(row));
  }
  return sha256(canonicalJson(tables));
}

function tableColumns(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${sqliteIdentifier(table)})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function captureEm10CrashState(db: DatabaseSync): JsonObject {
  const objectRows = db.prepare("SELECT name,type FROM sqlite_master WHERE type IN ('table','view') ORDER BY name").all() as Array<Record<string, unknown>>;
  const objectNames = objectRows.map((row) => String(row.name));
  const relevantObjects = objectNames.filter((name) => name.endsWith('_em10_new')
    || ['items','cash_sessions','sale_documents','payment_allocations','movements','receivable_reminder_outbox_items','movement_stock','payment_entries','exact_money_em10_retirement_state','exact_money_em10_retirement_reports'].includes(name));
  const state = db.prepare("SELECT status,retired_at,precondition_evidence_hash,retirement_report_hash FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as Record<string, unknown> | undefined;
  const migrationReportCount = Number((db.prepare("SELECT COUNT(*) AS c FROM exact_money_migration_reports WHERE slice_id='em10'").get() as { c: number }).c);
  const retirementReportCount = Number((db.prepare('SELECT COUNT(*) AS c FROM exact_money_em10_retirement_reports').get() as { c: number }).c);
  const retirementReportHash = String((db.prepare('SELECT report_hash FROM exact_money_em10_retirement_reports ORDER BY rowid DESC LIMIT 1').get() as { report_hash?: string } | undefined)?.report_hash ?? '');
  const movementColumns = tableColumns(db, 'movements');
  const itemColumns = tableColumns(db, 'items');
  return {
    userVersion: Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version),
    journalMode: String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode),
    synchronous: Number((db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous),
    integrityCheck: String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check),
    foreignKeyViolations: db.prepare('PRAGMA foreign_key_check').all().length,
    relevantObjects,
    temporaryRetirementObjects: objectNames.filter((name) => name.endsWith('_em10_new')),
    legacyObjectMarkers: {
      movementStockObjectPresent: objectNames.includes('movement_stock'),
      paymentEntriesPresent: objectNames.includes('payment_entries'),
      movementsQtyPresent: movementColumns.includes('qty'),
      itemsPricePresent: itemColumns.includes('price'),
    },
    exactRowsHash: em10ExactRowsHash(db),
    retirementStatus: String(state?.status ?? 'missing'),
    retirementState: state === undefined ? null : normalizeDbValue(state),
    migrationReportCount,
    retirementReportCount,
    retirementReportHash,
  };
}

function classifyEm10CrashState(state: JsonObject, preExactRowsHash: string): 'pre-retirement' | 'post-retirement' | 'partial-state' {
  const durable = state.userVersion === EXACT_MONEY_EM10_SCHEMA_VERSION
    && String(state.journalMode).toLowerCase() === 'wal'
    && Number(state.synchronous) === 2
    && state.integrityCheck === 'ok'
    && Number(state.foreignKeyViolations) === 0
    && state.exactRowsHash === preExactRowsHash
    && (state.temporaryRetirementObjects as unknown[]).length === 0;
  const legacy = state.legacyObjectMarkers as Record<string, unknown>;
  const legacyPresent = legacy.movementStockObjectPresent === true || legacy.paymentEntriesPresent === true || legacy.movementsQtyPresent === true || legacy.itemsPricePresent === true;
  if (durable && legacyPresent && state.retirementStatus === 'dormant' && Number(state.migrationReportCount) === 0 && Number(state.retirementReportCount) === 0) return 'pre-retirement';
  if (durable && !legacyPresent && state.retirementStatus === 'retired' && Number(state.migrationReportCount) === 1 && Number(state.retirementReportCount) === 1 && String(state.retirementReportHash).length === 64) return 'post-retirement';
  return 'partial-state';
}

async function runEm10RetirementCrashDrill(workDir: string): Promise<JsonObject> {
  const baseDir = join(workDir, 'em10-retirement-crash');
  mkdirSync(baseDir, { recursive: true });
  const basePath = join(baseDir, 'prepared-pre-retirement.sqlite');
  const base = new DatabaseSync(basePath);
  buildExactMoneyPreMigrationFixture(base);
  const chain = migrateThroughEm8(base, 'em10-crash-install', 'em10crash', 9500);
  const em9ActivationReportHash = activateEm9(base, 'em10-crash-install', 'em10crash', 9503, chain.em8ReportHash).checksum;
  runExactMoneyEm10RetirementMigration(base, { actor: 'em10-crash', process: 'node-crash-drill', em9ActivationReportHash });
  const preExactRowsHash = em10ExactRowsHash(base);
  base.close();

  const checkpoints = ['after-legacy-drop','during-copy-back','before-report-insert','after-report-insert','before-commit','after-commit'] as const;
  const crashPoints: JsonObject[] = [];
  for (const checkpoint of checkpoints) {
    const caseDir = join(baseDir, checkpoint);
    mkdirSync(caseDir, { recursive: true });
    const dbPath = join(caseDir, 'crash-copy.sqlite');
    copyFileSync(basePath, dbPath, constants.COPYFILE_EXCL);
    const markerDir = join(caseDir, 'markers');
    mkdirSync(markerDir, { recursive: true });
    const child = spawn(process.execPath, ['scripts/drill/em10-retirement-crash-child.ts', dbPath, checkpoint, markerDir, em9ActivationReportHash], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    const childPid = child.pid ?? 0;
    let output = '';
    child.stdout?.on('data', (chunk) => { output += String(chunk); });
    child.stderr?.on('data', (chunk) => { output += String(chunk); });
    let markerReached = true;
    try {
      await waitForFile(join(markerDir, `checkpoint-${checkpoint}`));
    } catch (error) {
      markerReached = false;
      output += error instanceof Error ? error.message : String(error);
    }
    const method = process.platform === 'win32' ? 'taskkill /T /F' : 'SIGKILL';
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(childPid), '/T', '/F'], { stdio: 'pipe' });
    else child.kill('SIGKILL');
    await waitForExit(child);

    const recovered = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 5_000 });
    const state = captureEm10CrashState(recovered.db);
    recovered.close();
    const expectedOutcome = checkpoint === 'after-commit' ? 'post-retirement' : 'pre-retirement';
    const outcome = markerReached ? classifyEm10CrashState(state, preExactRowsHash) : 'partial-state';
    crashPoints.push({
      checkpoint,
      expectedOutcome,
      outcome,
      classification: outcome,
      state,
      forcedTermination: {
        method,
        pid: childPid,
        markerReached,
        childProcessDeath: child.exitCode !== 0 || child.signalCode !== null,
        exitCode: child.exitCode,
        signalCode: child.signalCode,
        outputTail: output.slice(-2000),
      },
      recovery: {
        processLockReacquired: true,
        journalMode: state.journalMode,
        synchronous: state.synchronous,
        integrityCheck: state.integrityCheck,
        foreignKeyViolations: state.foreignKeyViolations,
        userVersion: state.userVersion,
        exactRowsPreserved: state.exactRowsHash === preExactRowsHash,
      },
    });
  }
  const partialStateCount = crashPoints.filter((point) => point.outcome === 'partial-state').length;
  const wrongOutcomeCount = crashPoints.filter((point) => point.outcome !== point.expectedOutcome).length;
  const pass = partialStateCount === 0 && wrongOutcomeCount === 0 && crashPoints.every((point) => (point.forcedTermination as Record<string, unknown>).childProcessDeath === true && (point.forcedTermination as Record<string, unknown>).markerReached === true);
  return {
    status: pass ? 'pass' : 'fail',
    schemaVersion: EXACT_MONEY_EM10_SCHEMA_VERSION,
    crashPoints,
    partialStateCount,
    wrongOutcomeCount,
    preOrPostStateOnly: partialStateCount === 0,
    forcedTerminationAllExternal: crashPoints.every((point) => (point.forcedTermination as Record<string, unknown>).childProcessDeath === true),
    exactRowsHashBefore: preExactRowsHash,
    interpretation: 'Every external kill must recover either the fully dormant pre-retirement object/control state or the fully committed post-retirement state; mixed schema/control/report/data states are failure.',
  };
}

async function runPowerLoss(workDir: string): Promise<JsonObject> {
  mkdirSync(workDir, { recursive: true });
  const dbPath = join(workDir, 'power-loss.sqlite');
  const setup = openDurableKasirDatabase(dbPath);
  applyMigrations(setup.db);
  setup.db.exec("INSERT INTO locations(id,name,code) VALUES (1,'power-loss utama','PLU')");
  setup.db.exec("INSERT INTO items(id,sku,name,price,unit) VALUES (1,'POWER-LOSS-ITEM','power loss drill item',1000,'pcs')");
  setup.db.exec('CREATE TABLE IF NOT EXISTS drill_power_loss_anchor(id INTEGER PRIMARY KEY CHECK(id=1), created_at TEXT NOT NULL)');
  setup.db.prepare('INSERT OR REPLACE INTO drill_power_loss_anchor(id,created_at) VALUES (1,?)').run(new Date().toISOString());
  setup.close();

  const child = spawn(process.execPath, ['scripts/drill/power-loss-writer.ts', dbPath, '24'], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  const childPid = child.pid ?? 0;
  const output = await waitForOutput(child, 'in-flight-partial:25');
  const method = process.platform === 'win32' ? 'taskkill /T /F' : 'SIGKILL';
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(childPid), '/T', '/F'], { stdio: 'pipe' });
  else child.kill('SIGKILL');
  await waitForExit(child);
  const walPath = `${dbPath}-wal`;
  const walPresentAfterKill = existsSync(walPath);
  const walBytesAfterKill = walPresentAfterKill ? statSync(walPath).size : 0;

  const recovered = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 2_000 });
  const integrity = String((recovered.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
  const foreignKeyViolations = recovered.db.prepare('PRAGMA foreign_key_check').all().length;
  const groups = recovered.db.prepare('SELECT batch_id,COUNT(*) AS rows_in_batch,SUM(exact_minor) AS exact_minor_sum FROM drill_power_loss_batches GROUP BY batch_id ORDER BY batch_id').all() as Array<Record<string, unknown>>;
  const partial = recovered.db.prepare('SELECT COUNT(*) AS c FROM drill_power_loss_batches WHERE batch_id=25').get() as { c: number };
  const partialMovements = recovered.db.prepare("SELECT COUNT(*) AS c FROM movements WHERE ref_id = 'power-loss-batch-25'").get() as { c: number };
  const projectionRows = recovered.db.prepare('SELECT item_id, location_id, qty, movement_highwater_id FROM stock_balance_projection ORDER BY item_id, location_id').all() as Array<Record<string, unknown>>;
  const recomputedRows = recovered.db.prepare(`SELECT item_id, location_id, SUM(qty) AS qty, MAX(movement_id) AS movement_highwater_id FROM (
      SELECT id AS movement_id, item_id, from_loc AS location_id, qty FROM movements WHERE qty < 0
      UNION ALL
      SELECT id AS movement_id, item_id, to_loc AS location_id, qty FROM movements WHERE qty > 0
    ) GROUP BY item_id, location_id ORDER BY item_id, location_id`).all() as Array<Record<string, unknown>>;
  const stockProjectionConsistent = JSON.stringify(projectionRows) === JSON.stringify(recomputedRows)
    && projectionRows.length === 1
    && rowNumber(projectionRows[0] ?? {}, 'qty') === 360;
  const journalMode = String((recovered.db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode);
  const synchronous = Number((recovered.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous);
  recovered.close();

  const allCommittedBatchesComplete = groups.length === 24 && groups.every((row) => rowNumber(row, 'rows_in_batch') === 5 && rowNumber(row, 'batch_id') >= 1 && rowNumber(row, 'batch_id') <= 24);
  const exactMinorTotalsConsistent = groups.every((row) => {
    const batch = rowNumber(row, 'batch_id');
    return rowNumber(row, 'exact_minor_sum') === [1, 2, 3, 4, 5].reduce((sum, rowNo) => sum + batch * 1000 + rowNo, 0);
  });
  const em10RetirementCrash = await runEm10RetirementCrashDrill(workDir);
  const pass = child.exitCode !== 0 && integrity === 'ok' && foreignKeyViolations === 0 && Number(partial.c) === 0 && Number(partialMovements.c) === 0 && allCommittedBatchesComplete && exactMinorTotalsConsistent && stockProjectionConsistent && em10RetirementCrash.status === 'pass';
  return artifactBase('power-loss', pass ? 'pass' : 'fail', {
    forcedTermination: { method, pid: childPid, childProcessDeath: child.exitCode !== 0 || child.signalCode !== null, exitCode: child.exitCode, signalCode: child.signalCode, output },
    writeBurst: { committedBatchesBeforeKill: 24, rowsPerCommittedBatch: 5, inFlightBatch: 25, partialBatchVisibleAfterRecovery: Number(partial.c) > 0 },
    em10RetirementCrash,
    recovery: {
      processLockReacquired: true,
      journalMode,
      synchronous,
      walPresentAfterKill,
      walBytesAfterKill,
      integrityCheck: integrity,
      foreignKeyViolations,
      allCommittedBatchesComplete,
      exactMinorTotalsConsistent,
      stockProjectionConsistent,
      stockProjectionRows: projectionRows,
      stockRecomputedRows: recomputedRows,
      batchGroups: groups.map((row) => ({ batchId: rowNumber(row, 'batch_id'), rows: rowNumber(row, 'rows_in_batch'), exactMinorSum: rowNumber(row, 'exact_minor_sum') })),
    },
  }, [{
    id: 'ups-pull-plug',
    automationStatus: 'manual_required_not_simulated',
    reason: 'Physical UPS/power-loss behavior depends on owner hardware, mains power, battery state, and device firmware; software must not fake that evidence.',
    ownerSteps: [
      'Use the real POS machine and production-copy backup media in a maintenance window.',
      'Start a controlled write burst, physically pull mains power at the UPS input, restore power, and boot.',
      'Record time, machine, UPS model, battery age, witness, integrity_check, WAL recovery observations, and application smoke-test result.',
      'Attach signed owner evidence to the drill record before claiming physical power-loss readiness.',
    ],
  }]);
}

function makeProtectedBackupControlFixture(db: DatabaseSync, owner: ActorContext, workDir: string): {
  backup: BackupRecord;
  keys: ReturnType<typeof makeKeys>;
  catalogPath: string;
  signer: BackupSigner;
} {
  const keys = makeKeys();
  const { signingEpoch } = registerDrillKeys(db, owner, keys);
  const catalogPath = join(workDir, 'protected-catalog', 'backup-catalog.jsonl');
  configureDrillCatalog(db, owner, catalogPath);
  const signer = createEd25519Signer({ privateKeyPem: keys.signing.privateKey, keyEpochId: signingEpoch.id });
  const backup = createProtectedBackup(db, owner, { backupRoot: join(workDir, 'protected-backup'), kind: 'drill', appVersion: APP_VERSION, signer });
  return { backup, keys, catalogPath, signer };
}

function insertExportedRow(db: DatabaseSync, table: string, row: Record<string, unknown>): void {
  const columns = Object.keys(row);
  db.prepare(`INSERT INTO ${sqliteIdentifier(table)}(${columns.map(sqliteIdentifier).join(',')}) VALUES (${columns.map(() => '?').join(',')})`)
    .run(...columns.map((column) => row[column]) as never[]);
}

function copyRowsBetweenDbs(source: DatabaseSync, target: DatabaseSync, table: string, whereClause: string, params: unknown[] = []): number {
  const columns = tableColumns(source, table);
  const select = source.prepare(`SELECT * FROM ${sqliteIdentifier(table)} WHERE ${whereClause} ORDER BY rowid`);
  select.setReadBigInts(true);
  const rows = select.all(...params as never[]) as Array<Record<string, unknown>>;
  const insert = target.prepare(`INSERT INTO ${sqliteIdentifier(table)}(${columns.map(sqliteIdentifier).join(',')}) VALUES (${columns.map(() => '?').join(',')})`);
  for (const row of rows) insert.run(...columns.map((column) => row[column]) as never[]);
  return rows.length;
}

interface ContinuityJournalEntry {
  sequence: number;
  type: 'intent' | 'commit';
  payload: unknown;
  previousHash: string;
  entryHash: string;
}

function appendContinuityJournal(path: string, type: 'intent' | 'commit', payload: unknown): void {
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
  const previous = lines.length === 0 ? null : JSON.parse(lines[lines.length - 1]) as ContinuityJournalEntry;
  const sequence = lines.length + 1;
  const previousHash = previous?.entryHash ?? 'GENESIS';
  const body = canonicalJson({ sequence, type, payload, previousHash });
  const entry: ContinuityJournalEntry = { sequence, type, payload, previousHash, entryHash: sha256(body) };
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, 'a');
  try { writeSync(fd, `${canonicalJson(entry)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
}

function continuityJournalValid(path: string): boolean {
  if (!existsSync(path)) return false;
  const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
  if (lines.length === 0) return false;
  let previousHash = 'GENESIS';
  for (const [index, line] of lines.entries()) {
    const entry = JSON.parse(line) as ContinuityJournalEntry;
    const body = canonicalJson({ sequence: entry.sequence, type: entry.type, payload: entry.payload, previousHash: entry.previousHash });
    if (entry.sequence !== index + 1 || entry.previousHash !== previousHash || sha256(body) !== entry.entryHash) return false;
    previousHash = entry.entryHash;
  }
  return true;
}

function continuitySaleSnapshot(db: DatabaseSync, saleRef: string, markerPrefix: string): JsonObject {
  const big = <T extends { all(...args: never[]): unknown[] }>(statement: T): T => { (statement as unknown as { setReadBigInts(v: boolean): void }).setReadBigInts(true); return statement; };
  const sale = db.prepare(`SELECT ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,total_tendered_minor,total_financed_minor,change_minor
    FROM sale_documents WHERE ref_id=?`).get(saleRef) as Record<string, unknown> | undefined;
  const movementColumns = ['type','item_id','qty','qty_scaled','from_loc','to_loc','ref_id','idempotency_key','unit_cost','unit_price','unit_cost_minor','unit_price_minor','discount_percent','discount_percent_scaled','actor_id']
    .filter((column) => tableColumns(db, 'movements').includes(column));
  const movements = big(db.prepare(`SELECT ${movementColumns.join(',')}
    FROM movements WHERE ref_id=? AND type='sale' ORDER BY id`)).all(saleRef);
  const payments = big(db.prepare('SELECT sale_ref,channel_code,bank_id,amount,idempotency_key FROM payment_allocations WHERE sale_ref=? ORDER BY id')).all(saleRef);
  const journals = big(db.prepare(`SELECT source_type,source_id,source_event_version,payload_hash,actor_user_id,actor_device_id,actor_location_id,idempotency_key
    FROM accounting_journal_entries WHERE source_type='sale' AND source_id=? ORDER BY rowid`)).all(`sale:${saleRef}`);
  const journalLines = big(db.prepare(`SELECT l.line_no,l.account_slot_snapshot,l.account_code_snapshot,l.normal_balance_snapshot,l.debit_minor,l.credit_minor,l.location_id,l.item_id,l.payment_channel_code,l.cash_session_id,l.source_line_id
    FROM accounting_journal_lines l JOIN accounting_journal_entries e ON e.id=l.journal_id WHERE e.source_type='sale' AND e.source_id=? ORDER BY l.line_no`)).all(`sale:${saleRef}`);
  const fraudLines = big(db.prepare('SELECT sale_ref,item_id,qty_units,list_unit_price_minor,unit_price_minor,discount_percent_units,unit_cost_minor FROM fraud_sale_line_evidence WHERE sale_ref=? ORDER BY movement_id')).all(saleRef);
  const fraudPayments = big(db.prepare('SELECT sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer FROM fraud_sale_payment_evidence WHERE sale_ref=? ORDER BY allocation_id')).all(saleRef);
  const stock = big(db.prepare('SELECT item_id,location_id,qty,movement_highwater_id FROM stock_balance_projection WHERE item_id=1 AND location_id=1')).get();
  const count = (sql: string, value: string): number => Number((db.prepare(sql).get(value) as { c: number }).c);
  const counts = {
    saleRows: count('SELECT COUNT(*) AS c FROM sale_documents WHERE idempotency_key=?', `${markerPrefix}sale:000001`),
    saleMovementRows: count("SELECT COUNT(*) AS c FROM movements WHERE ref_id=? AND type='sale'", saleRef),
    paymentRows: count('SELECT COUNT(*) AS c FROM payment_allocations WHERE sale_ref=?', saleRef),
  };
  return normalizeDbValue({ sale, movements, payments, journals, journalLines, fraudLines, fraudPayments, stock, counts }) as JsonObject;
}

async function runContinuity(workDir: string): Promise<JsonObject> {
  mkdirSync(workDir, { recursive: true });
  const primaryPath = join(workDir, 'primary', 'pos.sqlite');
  const primary = openMigratedDb(primaryPath);
  primary.exec("INSERT INTO items(id,sku,name,price,barcode,unit) VALUES (1,'DRILL-A','drill continuity item',15000,'drill-a','pcs')");
  const owner = seedActor(primary, 'drill-owner', 'owner');
  const cashier = seedActor(primary, 'drill-cashier', 'cashier');
  const cashierRole = primary.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string };
  primary.prepare("INSERT OR REPLACE INTO auth_role_permissions(role_id,permission_key,effect) VALUES (?,?, 'allow')").run(cashierRole.id, 'backup.restore');
  primary.exec(`
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key)
      VALUES (902,1,'drill-cashier',100000,'drill-cashier-device','drill-open-902');
    INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,actor_id)
      VALUES ('purchase',1,10,NULL,1,NULL,'drill-owner-device','continuity-stock-purchase',5000,'drill-owner');
  `);
  const protectedFixture = makeProtectedBackupControlFixture(primary, owner, workDir);
  const backup = protectedFixture.backup;
  const backupInventoryRow = primary.prepare('SELECT * FROM backup_inventory WHERE id=?').get(backup.id) as Record<string, unknown>;
  const payloadProtectionRow = primary.prepare('SELECT * FROM backup_payload_protection WHERE backup_id=?').get(backup.id) as Record<string, unknown>;
  const catalogAnchorRows = primary.prepare('SELECT * FROM backup_catalog_anchors WHERE backup_id=? ORDER BY catalog_sequence').all(backup.id) as Array<Record<string, unknown>>;
  const ownerCatalogPath = join(workDir, 'owner-catalog', 'backup-control-export.json');
  writeJson(ownerCatalogPath, {
    backup: backupInventoryRow,
    payloadProtection: payloadProtectionRow,
    catalogAnchors: catalogAnchorRows,
    catalogPath: protectedFixture.catalogPath,
  });
  const sourceBytes = readFileSync(backup.snapshotPath);
  const backupHashVerified = sha256(sourceBytes) === backup.snapshotSha256;
  const backupBytesVerified = sourceBytes.length === backup.snapshotBytes;
  primary.close();

  destroyFile(primaryPath);
  const destroyedProbe = probeDestroyedDatabase(primaryPath);

  const ownerControl = JSON.parse(readFileSync(ownerCatalogPath, 'utf8')) as {
    backup: Record<string, unknown>;
    payloadProtection: Record<string, unknown>;
    catalogAnchors: Array<Record<string, unknown>>;
    catalogPath: string;
  };
  if (ownerControl.backup.id !== backup.id || ownerControl.backup.snapshot_sha256 !== backup.snapshotSha256) throw new Error('owner backup catalog metadata does not match the verified backup');
  const packageBytes = readFileSync(String(ownerControl.payloadProtection.payload_path));
  const decryptedPlaintext = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: protectedFixture.keys.recovery.privateKey }).plaintext;
  const continuityPath = join(workDir, 'continuity', 'continuity.sqlite');
  mkdirSync(dirname(continuityPath), { recursive: true });
  writeFileSync(continuityPath, decryptedPlaintext, { flag: 'wx' });
  const continuityBytes = readFileSync(continuityPath);
  const continuityCopyVerified = sha256(continuityBytes) === backup.snapshotSha256 && continuityBytes.length === backup.snapshotBytes;
  const continuity = new DatabaseSync(continuityPath);
  const startupIntegrity = String((continuity.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
  const startupFkViolations = continuity.prepare('PRAGMA foreign_key_check').all().length;
  const startupUserVersion = Number((continuity.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  const startupCounts = {
    users: Number((continuity.prepare('SELECT COUNT(*) AS c FROM auth_users').get() as { c: number }).c),
    items: Number((continuity.prepare('SELECT COUNT(*) AS c FROM items').get() as { c: number }).c),
    movements: Number((continuity.prepare('SELECT COUNT(*) AS c FROM movements').get() as { c: number }).c),
    locations: Number((continuity.prepare('SELECT COUNT(*) AS c FROM locations').get() as { c: number }).c),
  };
  insertExportedRow(continuity, 'backup_inventory', ownerControl.backup);
  insertExportedRow(continuity, 'backup_payload_protection', ownerControl.payloadProtection);
  for (const row of ownerControl.catalogAnchors) insertExportedRow(continuity, 'backup_catalog_anchors', row);

  const preparationBeforeVerificationError = expectThrowsMessage(() => prepareRestoreIncarnation(continuity, owner, { backupId: backup.id, incidentId: 'continuity-drill-real-file-1' }));
  const restoreFileDrill = runProtectedRestoreDrill(continuity, owner, backup.id, {
    scratchRoot: join(workDir, 'continuity-restore-scratch'),
    appVersion: APP_VERSION,
    catalogPath: ownerControl.catalogPath,
    signer: protectedFixture.signer,
    ownerRecoveryPrivateKeyPem: protectedFixture.keys.recovery.privateKey,
    runNegativeTamperCase: true,
  });
  const prepared = prepareRestoreIncarnation(continuity, owner, { backupId: backup.id, incidentId: 'continuity-drill-real-file-1' });
  const activation = activatePreparedContinuityMode(continuity, owner, { incarnationId: prepared.id, incidentId: 'continuity-drill-real-file-1' });
  const smokeEvidence = {
    integrityCheck: startupIntegrity,
    foreignKeyViolations: startupFkViolations,
    semanticSmokePassed: startupIntegrity === 'ok' && startupFkViolations === 0 && startupUserVersion === backup.schemaVersion,
    operator: owner.userId,
  };
  completeContinuitySmokeTest(continuity, owner, activation.incarnationId, smokeEvidence);
  const markerPrefix = continuityOperationPrefix(activation.incarnationId);
  const markedKey = `${markerPrefix}sale:000001`;
  const continuitySaleInput = {
    locationId: 1,
    cashSessionId: 902,
    actor: { id: cashier.userId, permissions: ['sale.create'], sessionId: cashier.sessionId, deviceId: cashier.deviceId },
    actorContext: cashier,
    deviceId: cashier.deviceId,
    idempotencyKey: markedKey,
    lines: [{ itemId: 1, qty: 1, unitPrice: 15000 }],
    payments: [{ channelCode: 'cash', amount: 15000 }],
    note: `continuity marker ${activation.incarnationId}`,
  };
  const unmarkedSaleError = expectThrowsMessage(() => postSaleDocument(continuity, { ...continuitySaleInput, idempotencyKey: 'ordinary-unmarked-sale' }, { allowNegativeStock: false }));
  const sensitiveAdminError = expectThrowsMessage(() => createBank(continuity, { name: 'continuity sensitive bank', actor: { id: owner.userId, permissions: ['payment.bank.manage'], sessionId: owner.sessionId, deviceId: owner.deviceId } }));
  const cashierReleaseError = expectThrowsMessage(() => releaseContinuityMarker(continuity, cashier, activation.incarnationId, 'restore_gate'));
  const prematureActivationError = expectThrowsMessage(() => releaseContinuityMarker(continuity, owner, activation.incarnationId, 'activation'));

  const journalPath = join(workDir, 'continuity', 'operations.journal.jsonl');
  appendContinuityJournal(journalPath, 'intent', { operationId: 'sale-000001', kind: 'sale', idempotencyKey: markedKey, input: continuitySaleInput });
  const posted = postSaleDocument(continuity, continuitySaleInput, { allowNegativeStock: false });
  appendContinuityJournal(journalPath, 'commit', { operationId: 'sale-000001', kind: 'sale', idempotencyKey: markedKey, saleRef: posted.refId, result: normalizeDbValue(posted) });
  releaseContinuityMarker(continuity, owner, activation.incarnationId, 'restore_gate');
  releaseContinuityMarker(continuity, owner, activation.incarnationId, 'security_reconciliation');
  releaseContinuityMarker(continuity, owner, activation.incarnationId, 'replay_suppression');
  const continuitySnapshot = continuitySaleSnapshot(continuity, posted.refId, markerPrefix);
  const continuityHash = sha256(canonicalJson(continuitySnapshot));

  const recoveredPath = join(workDir, 'recovered-primary', 'pos.sqlite');
  mkdirSync(dirname(recoveredPath), { recursive: true });
  writeFileSync(recoveredPath, continuityBytes, { flag: 'wx' });
  const recovered = new DatabaseSync(recoveredPath);
  insertExportedRow(recovered, 'backup_inventory', ownerControl.backup);
  const copiedControlRows = {
    restoreIncarnations: copyRowsBetweenDbs(continuity, recovered, 'restore_incarnations', 'id=?', [activation.incarnationId]),
    continuityMarkers: copyRowsBetweenDbs(continuity, recovered, 'continuity_markers', 'incarnation_id=?', [activation.incarnationId]),
    continuityStates: copyRowsBetweenDbs(continuity, recovered, 'restore_continuity_states', 'incarnation_id=?', [activation.incarnationId]),
    securityEvidence: copyRowsBetweenDbs(continuity, recovered, 'restore_security_evidence', 'incarnation_id=?', [activation.incarnationId]),
    continuityAuditEvents: copyRowsBetweenDbs(continuity, recovered, 'audit_events', "action LIKE 'backup.continuity%'"),
  };
  const journalEntries = readFileSync(journalPath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as ContinuityJournalEntry);
  const intentEntry = journalEntries.find((entry) => entry.type === 'intent');
  const commitEntry = journalEntries.find((entry) => entry.type === 'commit');
  const replayedSaleInput = (intentEntry?.payload as { input?: typeof continuitySaleInput } | undefined)?.input;
  if (!replayedSaleInput || canonicalJson(replayedSaleInput) !== canonicalJson(continuitySaleInput)) throw new Error('continuity operation journal cannot reconstruct the committed sale input');
  const committedJournalRef = (commitEntry?.payload as { saleRef?: string; idempotencyKey?: string } | undefined);
  if (committedJournalRef?.saleRef !== posted.refId || committedJournalRef.idempotencyKey !== markedKey) throw new Error('continuity operation journal commit evidence does not match the posted sale');
  const replayed = postSaleDocument(recovered, replayedSaleInput, { allowNegativeStock: false });
  const recoveredSnapshot = continuitySaleSnapshot(recovered, posted.refId, markerPrefix);
  const recoveredHash = sha256(canonicalJson(recoveredSnapshot));
  const counts = recoveredSnapshot.counts as Record<string, unknown>;
  const semanticEquality = recoveredHash === continuityHash && replayed.refId === posted.refId;
  const doubleCountingPrevented = counts.saleRows === 1 && counts.saleMovementRows === 1 && counts.paymentRows === 1;
  if (!semanticEquality || !doubleCountingPrevented) throw new Error('continuity replay/merge semantic verification failed');
  recordContinuityReplayMerge(recovered, owner, { incarnationId: activation.incarnationId, operationCount: 1, semanticEqualityHash: recoveredHash, replayedSaleRefs: [posted.refId] });
  releaseContinuityMarker(recovered, owner, activation.incarnationId, 'activation');
  const postReleaseBank = createBank(recovered, { name: 'post release bank', actor: { id: owner.userId, permissions: ['payment.bank.manage'], sessionId: owner.sessionId, deviceId: owner.deviceId } });
  const finalIntegrity = String((recovered.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
  const finalFkViolations = recovered.prepare('PRAGMA foreign_key_check').all().length;
  const activationMarker = recovered.prepare("SELECT state,released_by_user_id AS releasedBy FROM continuity_markers WHERE incarnation_id=? AND marker_type='activation'").get(activation.incarnationId) as { state: string; releasedBy: string };
  const journalValid = continuityJournalValid(journalPath);
  continuity.close();
  recovered.close();

  const pass = destroyedProbe.unusable && backupHashVerified && backupBytesVerified && continuityCopyVerified && restoreFileDrill.status === 'pass'
    && restoreFileDrill.authenticityResult === 'pass' && restoreFileDrill.encryptionProved && restoreFileDrill.plaintextSha256Match === true
    && /protected|authenticity|restore drill/i.test(preparationBeforeVerificationError) && smokeEvidence.semanticSmokePassed
    && /continuity/i.test(unmarkedSaleError) && /continuity/i.test(sensitiveAdminError)
    && /owner/i.test(cashierReleaseError) && /replay|merge|continuity/i.test(prematureActivationError)
    && journalValid && semanticEquality && doubleCountingPrevented && activationMarker.state === 'released' && activationMarker.releasedBy === owner.userId
    && postReleaseBank.id > 0 && finalIntegrity === 'ok' && finalFkViolations === 0;
  return artifactBase('continuity', pass ? 'pass' : 'fail', {
    decisionRef: 'ADR-0019-BR-G8',
    backup: { id: backup.id, snapshotSha256: backup.snapshotSha256, snapshotBytes: backup.snapshotBytes, manifestSha256: backup.manifestSha256, controlMetadataRehydratedFromOwnerCatalog: true },
    primaryLoss: { corruptionSimulated: true, primaryUnusable: destroyedProbe.unusable, probeError: destroyedProbe.errorMessage },
    activation: {
      incarnationId: activation.incarnationId,
      backupHashVerified,
      backupBytesVerified,
      continuityCopyVerified,
      verifiedBackupDrillResult: restoreFileDrill.status,
      restorePreparationControlPlane: prepared.backupId === backup.id && prepared.status === 'continuity_required',
      protectedManifestFormatVersion: restoreFileDrill.manifestVersionProved,
      protectedAuthenticityVerified: restoreFileDrill.authenticityResult === 'pass',
      encryptedPayloadDecryptionProved: restoreFileDrill.encryptionProved && restoreFileDrill.plaintextSha256Match === true,
      preparationBeforeVerificationBlocked: /protected|authenticity|restore drill/i.test(preparationBeforeVerificationError),
      preparationBeforeVerificationError,
      integrityCheck: startupIntegrity,
      foreignKeyViolations: startupFkViolations,
      startupMutationAvoided: startupUserVersion === backup.schemaVersion && startupCounts.users === 2 && startupCounts.items === 1 && startupCounts.locations === 2,
      startupUserVersion,
      startupCounts,
      modeAfterSmokeTest: 'counter_sales_with_marker',
    },
    operation: { markedSalePosted: true, saleRef: posted.refId, idempotencyKey: markedKey, markerPrefix, semanticHash: continuityHash },
    enforcement: {
      unmarkedCounterSaleBlocked: /continuity/i.test(unmarkedSaleError), unmarkedCounterSaleError: unmarkedSaleError,
      sensitiveAdminBlocked: /continuity/i.test(sensitiveAdminError), sensitiveAdminError,
      ownerOnlyReleaseProved: /owner/i.test(cashierReleaseError), cashierReleaseError,
      prematureActivationReleaseBlocked: /replay|merge|continuity/i.test(prematureActivationError), prematureActivationError,
    },
    replayMerge: {
      journalPath: 'continuity/operations.journal.jsonl', journalSha256: sha256(readFileSync(journalPath)), journalChainValid: journalValid,
      replayedOperationCount: 1, journalConsumedForReplay: true, semanticEquality, continuitySemanticHash: continuityHash, recoveredSemanticHash: recoveredHash,
      doubleCountingPrevented, copiedControlRows,
    },
    release: { activationReleased: activationMarker.state === 'released', releasedByOwner: activationMarker.releasedBy === owner.userId, sensitiveAdminAllowedAfterRelease: postReleaseBank.id > 0 },
    finalPrimary: { integrityCheck: finalIntegrity, foreignKeyViolations: finalFkViolations },
    ownerOnlyReleaseProved: /owner/i.test(cashierReleaseError),
    counterSalesWithMarkerProductionEnforcement: /continuity/i.test(unmarkedSaleError) && posted.refId.length > 0 ? 'pass' : 'fail',
    sensitiveAdminBlockedByContinuity: /continuity/i.test(sensitiveAdminError) ? 'pass' : 'fail',
    activationReleaseBlockedAsNotImplemented: false,
    gap: null,
    evidenceHonesty: 'Real file-backed SQLite drill: primary corruption, byte-verified backup activation without migration/seed replay, database-enforced marked counter sale, journal replay into recovered primary, then owner release.',
  });
}


function recursiveScriptFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const files: string[] = [];
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  visit(directory);
  return files.sort();
}

function reverseSqlDowngradeScriptCandidates(): string[] {
  return recursiveScriptFiles('scripts')
    .filter((path) => /(?:downgrade|reverse[-_.]?migration|migration[-_.]?reverse)/i.test(basename(path)))
    .map((path) => path.split(String.fromCharCode(92)).join('/'));
}

async function runRollback(workDir: string): Promise<JsonObject> {
  mkdirSync(workDir, { recursive: true });
  const sourcePath = join(workDir, 'exact-source.sqlite');
  createExactMoneyFixtureDatabaseFile(sourcePath);
  const preSnapshot = createExactMoneyRehearsalSnapshot(sourcePath, join(workDir, 'verified-pre-migration-backup.sqlite'));
  const preSemanticDb = new DatabaseSync(preSnapshot.path, { readOnly: true });
  const preSemantic = buildExactMoneySemanticSnapshot(preSemanticDb);
  preSemanticDb.close();

  const workCopy = join(workDir, 'migration-work-copy.sqlite');
  copyFileSync(preSnapshot.path, workCopy, constants.COPYFILE_EXCL);
  const work = new DatabaseSync(workCopy);
  const migrationRehearsal = runExactMoneyRehearsalMigration(work);
  work.close();
  const postSnapshot = createExactMoneyRehearsalSnapshot(workCopy, join(workDir, 'verified-post-migration-backup.sqlite'));

  destroyFile(workCopy);
  const rollbackPath = join(workDir, 'rollback-restored.sqlite');
  const preMigrationRestore = restoreExactMoneyRehearsalSnapshot(preSnapshot, rollbackPath, SCHEMA_VERSION);
  const rollbackDb = new DatabaseSync(rollbackPath, { readOnly: true });
  const rollbackSemantic = buildExactMoneySemanticSnapshot(rollbackDb);
  const artifactsAbsent = !exactMoneyRehearsalArtifactsPresent(rollbackDb);
  rollbackDb.close();

  const postPath = join(workDir, 'post-migration-restored.sqlite');
  const postMigrationRestore = restoreExactMoneyRehearsalSnapshot(postSnapshot, postPath, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);
  const postDb = new DatabaseSync(postPath, { readOnly: true });
  const priceProbe = postDb.prepare('SELECT price_minor FROM items WHERE id=1').get() as { price_minor: number | bigint };
  const cashProbe = postDb.prepare('SELECT opening_float_minor,difference_minor FROM cash_sessions WHERE id=901').get() as { opening_float_minor: number | bigint; difference_minor: number | bigint };
  postDb.close();
  const exactMinorValues = {
    item1PriceMinor: String(priceProbe.price_minor),
    cash901OpeningFloatMinor: String(cashProbe.opening_float_minor),
    cash901DifferenceMinor: String(cashProbe.difference_minor),
  };
  const exactMinorValuesRestored = exactMinorValues.item1PriceMinor === '1500000' && exactMinorValues.cash901OpeningFloatMinor === '25000000' && exactMinorValues.cash901DifferenceMinor === '-100000';
  const reverseSqlDowngradeCandidates = reverseSqlDowngradeScriptCandidates();
  const reverseSqlDowngradeScriptPresent = reverseSqlDowngradeCandidates.length > 0;
  const pass = migrationRehearsal.status === 'pass' && preMigrationRestore.result === 'pass' && postMigrationRestore.result === 'pass' && rollbackSemantic.checksum === preSemantic.checksum && exactMinorValuesRestored && artifactsAbsent && !reverseSqlDowngradeScriptPresent;
  return artifactBase('rollback', pass ? 'pass' : 'fail', {
    decisionRef: 'D8 backup-restore-only rollback acceptance',
    rollbackPolicy: {
      verifiedBackupRestoreExists: true,
      soleRollbackPath: 'restore a verified pre-slice backup, then apply continuity/replay analysis; no reverse SQL downgrade',
      reverseSqlDowngradeScriptPresent,
      reverseSqlDowngradeScriptCandidates: reverseSqlDowngradeCandidates,
      reverseSqlDowngradeAttempted: false,
      rehearsalMechanism: 'lane-local verified file restore with schema, hash, byte, integrity_check, foreign_key_check, and semantic count validation',
      scripts: ['scripts/em5-rehearse-migration.ts', 'scripts/em5-restore-drill-lib.ts'],
    },
    migrationRehearsal,
    backups: {
      preMigration: { ...preSnapshot, path: basename(preSnapshot.path) },
      postMigration: { ...postSnapshot, path: basename(postSnapshot.path) },
    },
    migrationWorkCopyDestroyedBeforeRollback: true,
    preMigrationRestore: { ...preMigrationRestore, schemaVersion: SCHEMA_VERSION },
    postMigrationRestore: { ...postMigrationRestore, schemaVersion: EXACT_MONEY_REHEARSAL_SCHEMA_VERSION },
    semanticRollback: {
      preMigrationChecksumRestored: rollbackSemantic.checksum === preSemantic.checksum,
      preMigrationChecksum: preSemantic.checksum,
      rollbackChecksum: rollbackSemantic.checksum,
      exactMinorValuesRestored,
      exactMinorValues,
      rehearsalArtifactsAbsentAfterRollback: artifactsAbsent,
    },
  });
}

const rawOptions = parseArgs();
const options: Record<string, string> = { ...rawOptions, 'work-dir': resolve(rawOptions['work-dir'] ?? ''), artifact: resolve(rawOptions.artifact ?? '') };
mkdirSync(options['work-dir'], { recursive: true });
let artifact: JsonObject;
try {
  if (options.drill === 'restore') artifact = await runRestore(options['work-dir']);
  else if (options.drill === 'power-loss') artifact = await runPowerLoss(options['work-dir']);
  else if (options.drill === 'continuity') artifact = await runContinuity(options['work-dir']);
  else if (options.drill === 'rollback') artifact = await runRollback(options['work-dir']);
  else throw new Error(`unknown drill: ${options.drill}`);
} catch (error) {
  artifact = artifactBase(options.drill ?? 'unknown', 'error', {
    errorMessage: error instanceof Error ? error.message : String(error),
    errorStack: error instanceof Error ? error.stack ?? null : null,
    evidenceHonesty: 'The drill failed before its normal evidence pass/fail artifact could be produced; this error artifact is deliberately structured rather than silent.',
  });
}
writeJson(options.artifact, artifact);
if (artifact.status === 'fail' || artifact.status === 'error') process.exitCode = 1;
