import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { activeApprovedBackupCatalogConfigs, appendBackupCatalogAnchor, backupCatalogAnchorChainHash, configureBackupCatalog } from '../../src/backup/catalog.ts';
import { encryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { activeBackupKey } from '../../src/backup/key-management.ts';
import { backupManifestSigningPayload, validateBackupManifestV2, type BackupManifestV2 } from '../../src/backup/manifest.ts';
import { appendBackupCustodyEvent } from '../../src/backup/custody.ts';
import { createEd25519Signer, verifyEd25519Payload, type BackupSigner } from '../../src/backup/signing.ts';
import type { BackupRecord } from '../../src/backup/service.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../../src/lib/canonical-json.ts';
import { prepareContainedDirectory } from '../../src/lib/local-paths.ts';
import { openIdentityTestDb, seedIdentityActor } from './identity-actor-context.ts';
import { recoveryKeys, registerProtectedKeys, signingKeys, catalogInput } from './backup-protected-fixture.ts';

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const sha256Text = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function seedLegacyBusinessRows(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id,name) VALUES (1,'legacy utama'),(2,'legacy cabang');
    INSERT INTO items(id,sku,name,price,barcode,unit) VALUES
      (1,'LEG-A','legacy item A',25000,'legacy-a','pcs'),
      (2,'LEG-B','legacy item B',12500,'legacy-b','pcs');
    INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key) VALUES
      (1,'purchase',1,10,NULL,1,NULL,'2023-01-01T00:00:00.000Z','legacy-device','legacy-move-purchase'),
      (2,'sale',1,-3.25,1,NULL,'legacy-sale-1','2023-01-01T00:01:00.000Z','legacy-device','legacy-move-sale');
  `);
  if (tableExists(db, 'cash_sessions')) {
    db.exec(`
      INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,opened_at,device_id,open_idempotency_key)
        VALUES (1,1,'legacy-cashier',100000,'2023-01-01T00:00:00.000Z','legacy-device','legacy-open-1');
      INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at)
        VALUES ('legacy-sale-1','legacy-sale-key-1',1,1,100000.25,100001,0.75,'legacy-cashier','legacy-device','2023-01-01T00:01:00.000Z');
      INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at)
        VALUES (1,'legacy-sale-1','cash',NULL,100001,'legacy-payment-1','2023-01-01T00:01:00.000Z');
    `);
  }
  if (tableExists(db, 'audit_events')) {
    db.prepare(`INSERT INTO audit_events(occurred_at,actor_user_id,actor_session_id,actor_device_id,location_id,is_remote,action,object_type,object_id,outcome,reason,before_json,after_json,payload_hash,approval_id,correlation_id,network_context_json)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      '2023-01-01T00:01:01.000Z', 'legacy-cashier', 'legacy-session', 'legacy-device', 1, 0,
      'sale.create', 'sale_document', 'legacy-sale-1', 'success', null, null, '{"legacy":true}', 'legacy-payload-hash', null, 'legacy-correlation', null,
    );
  }
}

export function createLegacyDatabaseFile(path: string, schemaVersion: number, installationId: string): void {
  const db = new DatabaseSync(path);
  try {
    applyMigrations(db, schemaVersion);
    seedLegacyBusinessRows(db);
    if (tableExists(db, 'installation_identity')) {
      db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(installationId);
    }
  } finally {
    db.close();
  }
}

function mapBackupRow(row: Record<string, unknown>): BackupRecord {
  return {
    id: String(row.id), installationId: String(row.installation_id), backupSequence: Number(row.backup_sequence ?? 0),
    createdAt: String(row.created_at), createdByUserId: row.created_by_user_id === null ? null : String(row.created_by_user_id),
    kind: String(row.kind), status: String(row.status), appVersion: String(row.app_version), schemaVersion: Number(row.schema_version),
    snapshotPath: String(row.snapshot_path), snapshotSha256: String(row.snapshot_sha256), snapshotBytes: Number(row.snapshot_bytes),
    manifestJson: String(row.manifest_json), manifestPath: String(row.manifest_path), manifestSha256: String(row.manifest_sha256),
    authenticityStatus: String(row.authenticity_status), retentionClass: String(row.retention_class),
  };
}

export function catalogLegacySnapshotAsProtectedBackup(db: DatabaseSync, actor: ActorContext, options: {
  backupRoot: string;
  legacySnapshotPath: string;
  schemaVersion: number;
  appVersion: string;
  signer: BackupSigner;
}): BackupRecord {
  const recoveryEpoch = activeBackupKey(db, 'recovery');
  const signingEpoch = activeBackupKey(db, 'signing');
  const catalogs = activeApprovedBackupCatalogConfigs(db);
  const identity = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (catalogs.length === 0 || !identity) throw new Error('test fixture requires approved catalog and installation identity');
  const installId = identity.installation_id;
  const id = randomUUID();
  const backupSequence = Number((db.prepare('SELECT COALESCE(MAX(backup_sequence),0) AS max_sequence FROM backup_inventory WHERE installation_id=?').get(installId) as { max_sequence: number }).max_sequence) + 1;
  const createdAt = new Date().toISOString();
  const directory = prepareContainedDirectory(options.backupRoot, installId);
  const snapshotPath = join(directory, `${id}.sqlite`);
  const packagePath = join(directory, `${id}.ksbrpkg`);
  const manifestPath = join(directory, `${id}.manifest.v2.json`);
  const signaturePath = join(directory, `${id}.sig`);
  copyFileSync(options.legacySnapshotPath, snapshotPath);
  const plaintext = readFileSync(snapshotPath);
  const snapshotSha256 = sha256(plaintext);
  const encrypted = encryptSnapshotBytes({ plaintext, recipientPublicKeyPem: recoveryEpoch.publicKeyPem, recipientKeyFingerprint: recoveryEpoch.publicKeyFingerprint, keyEpochId: recoveryEpoch.id });
  const packageBytes = Buffer.from(encrypted.packageBytes);
  const unsignedManifest: BackupManifestV2 = {
    formatVersion: 2,
    backupId: id,
    backupSequence,
    installationId: installId,
    createdAt,
    kind: 'manual',
    appVersion: options.appVersion,
    schemaVersion: options.schemaVersion,
    snapshotSha256,
    snapshotBytes: plaintext.byteLength,
    payloadSha256: sha256(packageBytes),
    payloadBytes: packageBytes.length,
    encryption: { algorithm: 'RSA_OAEP_SHA256+AES_256_GCM', recipientKeyFingerprint: recoveryEpoch.publicKeyFingerprint, recoveryKeyEpochId: recoveryEpoch.id },
    authenticity: { signatureAlgorithm: 'Ed25519', signingKeyFingerprint: signingEpoch.publicKeyFingerprint, signingKeyEpochId: signingEpoch.id, signedManifestSha256: '0'.repeat(64) },
    artifactCoverage: 'database_only_no_external_bytes_claimed',
    artifactSets: [],
    copyCustody: { custodyRequired: true, catalogAnchorRequired: true },
  };
  const signingPayload = backupManifestSigningPayload(unsignedManifest);
  const signedManifestSha256 = canonicalPayloadHash(signingPayload);
  const manifest = validateBackupManifestV2({ ...unsignedManifest, authenticity: { ...unsignedManifest.authenticity, signedManifestSha256 } });
  const manifestJson = canonicalJson(manifest);
  const signature = options.signer.signPayload(signingPayload);
  if (!verifyEd25519Payload(signingPayload, signature, signingEpoch.publicKeyPem)) throw new Error('test fixture signer does not match registered key');
  writeFileSync(packagePath, packageBytes, { flag: 'wx', mode: 0o600 });
  writeFileSync(manifestPath, manifestJson, { flag: 'wx', mode: 0o600, encoding: 'utf8' });
  writeFileSync(signaturePath, signature, { flag: 'wx', mode: 0o600, encoding: 'utf8' });
  const anchors = catalogs.map((catalog) => ({
    catalogPath: catalog.catalogPath,
    anchor: appendBackupCatalogAnchor({ catalogPath: catalog.catalogPath, signer: options.signer, anchorKind: 'manifest', backupId: id, installationId: installId, anchorPayloadSha256: signedManifestSha256, backupSequence }),
  }));
  db.prepare(`INSERT INTO backup_inventory(
    id,installation_id,backup_sequence,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, installId, backupSequence, createdAt, actor.userId, 'manual', 'created', options.appVersion, options.schemaVersion,
    snapshotPath, snapshotSha256, plaintext.byteLength, manifestJson, manifestPath, sha256Text(manifestJson), 'unverified', 'interval',
  );
  db.prepare(`INSERT INTO backup_payload_protection(
    backup_id,payload_format_version,payload_path,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,encryption_algorithm,recovery_key_epoch_id,wrapped_dek_sha256,signature_algorithm,signature,signing_key_epoch_id,signed_manifest_sha256,artifact_coverage,created_at,created_by_actor_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, 1, packagePath, manifest.payloadSha256, manifest.payloadBytes, snapshotSha256, plaintext.byteLength,
    'RSA_OAEP_SHA256+AES_256_GCM', recoveryEpoch.id, sha256(Buffer.from(encrypted.envelope.wrappedDekBase64, 'base64')),
    'Ed25519', signature, signingEpoch.id, signedManifestSha256, 'database_only_no_external_bytes_claimed', createdAt, actor.userId,
  );
  for (const { catalogPath, anchor } of anchors) {
    db.prepare(`INSERT INTO backup_catalog_anchors(
      id,backup_id,anchor_kind,anchor_payload_sha256,catalog_sequence,backup_sequence,previous_anchor_sha256,anchor_sha256,signature,signing_key_fingerprint,catalog_path,status,created_at,actor_id
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      `bca_${randomUUID()}`, id, 'manifest', signedManifestSha256, anchor.catalogSequence, anchor.backupSequence,
      anchor.previousAnchorSha256, backupCatalogAnchorChainHash(anchor), anchor.signature, anchor.signingKeyFingerprint,
      catalogPath, 'written', anchor.anchoredAt, actor.userId,
    );
  }
  appendBackupCustodyEvent(db, {
    backupId: id,
    eventType: 'package_created',
    actorKind: 'human',
    actorId: actor.userId,
    occurredAt: createdAt,
    evidence: { formatVersion: 1, backupId: id, backupSequence, kind: 'manual', artifactCoverage: 'database_only_no_external_bytes_claimed', artifactSetCount: 0, artifactBlobCount: 0, artifactBlobBytes: 0, snapshotBytes: plaintext.byteLength, snapshotSha256, payloadBytes: manifest.payloadBytes, payloadSha256: manifest.payloadSha256 },
  });
  return mapBackupRow(db.prepare('SELECT * FROM backup_inventory WHERE id=?').get(id) as Record<string, unknown>);
}

export interface LegacyProtectedFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  backup: BackupRecord;
  installationId: string;
  legacySnapshotPath: string;
  packagePath: string;
}

export function createLegacyProtectedFixture(schemaVersion: number, options: { mutateLegacySnapshot?: (db: DatabaseSync) => void } = {}): LegacyProtectedFixture {
  const db = openIdentityTestDb();
  const installationId = `legacy-install-v${schemaVersion}-${randomUUID()}`;
  db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(installationId);
  const owner = seedIdentityActor(db, { userId: `legacy-owner-v${schemaVersion}-${randomUUID()}`, roleKey: 'owner' });
  const dir = mkdtempSync(join(tmpdir(), `kasir-legacy-v${schemaVersion}-`));
  const backupRoot = join(dir, 'backup');
  const catalogDir = join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
  const { signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const legacySnapshotPath = join(dir, `legacy-v${schemaVersion}.sqlite`);
  createLegacyDatabaseFile(legacySnapshotPath, schemaVersion, installationId);
  if (options.mutateLegacySnapshot) {
    const legacyDb = new DatabaseSync(legacySnapshotPath);
    try {
      options.mutateLegacySnapshot(legacyDb);
    } finally {
      legacyDb.close();
    }
  }
  const backup = catalogLegacySnapshotAsProtectedBackup(db, owner, { backupRoot, legacySnapshotPath, schemaVersion, appVersion: `0.0.${schemaVersion}-legacy`, signer });
  return { db, owner, dir, backupRoot, catalogPath, signer, backup, installationId, legacySnapshotPath, packagePath: join(backupRoot, installationId, `${backup.id}.ksbrpkg`) };
}

export function closeLegacyProtectedFixture(fixture: Pick<LegacyProtectedFixture, 'db' | 'dir'>): void {
  fixture.db.close();
  rmSync(fixture.dir, { recursive: true, force: true });
}

export { recoveryKeys };
