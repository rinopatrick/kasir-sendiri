import { createHash, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { decryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { createEd25519Signer, ed25519PublicKeyFingerprint } from '../../src/backup/signing.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import { prepareApplicationRuntime } from '../../src/runtime/environment.ts';
import { operationalSaleSmoke, ownerActorContext, type RestoreRtoOwnerIdentity } from './probe-restore-rto.ts';

function ms(started: number): number {
  return Math.round((performance.now() - started) * 1000) / 1000;
}

export interface ProtectedRestoreRtoResult {
  sourceDbPath: string;
  backupId: string;
  backupBytes: number;
  packageBytes: number;
  createProtectedBackupMs: number;
  preWindowVerifyMs: number;
  incidentVerifyMs: number;
  decryptAndWriteMs: number;
  runtimeStartupMs: number;
  operationalSmokeMs: number;
  saleWriteMs: number;
  restoreRtoMs: number;
  plaintextSha256Matched: boolean;
  runtimeSchemaVersion: number;
  integrityCheck: string;
  foreignKeyViolations: number;
  operationalSaleRef: string;
  operationalSaleTotalMinor: string;
  status: 'pass';
}

export function probeProtectedRestoreRto(input: {
  sourceDbPath: string;
  workRoot: string;
  owner: RestoreRtoOwnerIdentity;
}): ProtectedRestoreRtoResult {
  const root = resolve(input.workRoot);
  mkdirSync(root, { recursive: true });
  const workingSourcePath = join(root, 'protected-source-working.sqlite');
  copyFileSync(resolve(input.sourceDbPath), workingSourcePath);
  const source = new DatabaseSync(workingSourcePath);
  let backupId = '';
  let backupSnapshotBytes = 0;
  let createProtectedBackupMs = 0;
  let preWindowVerifyMs = 0;
  let packagePath = '';
  let plaintextSha256 = '';
  let recoveryPrivateKeyPem = '';
  let catalogPath = '';
  let signer: ReturnType<typeof createEd25519Signer>;
  try {
    const actor = ownerActorContext(source, input.owner);
    const signing = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const fingerprint = ed25519PublicKeyFingerprint(signing.publicKey);
    source.prepare(`INSERT INTO backup_key_epochs(id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id)
      VALUES (?,?,?,?,?,?,?,?)`).run('em10-r2-rto-signing-epoch', 'signing', signing.publicKey, fingerprint, 'active', 'em10-r2-rto-signing-key', new Date().toISOString(), input.owner.userId);
    signer = createEd25519Signer({ privateKeyPem: signing.privateKey, keyEpochId: 'em10-r2-rto-signing-epoch' });
    const recovery = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    recoveryPrivateKeyPem = recovery.privateKey;
    registerBackupPublicKey(source, actor, {
      keyKind: 'recovery',
      publicKeyPem: recovery.publicKey,
      ownerDecisionRef: 'em10-r2-rto-recovery-key',
      custodyCopies: [
        { copyLabel: 'rto-owner-copy', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Physically separate, independent offline custody copy for RTO rehearsal measurement.' },
        { copyLabel: 'rto-lockbox-copy', storageClass: 'offline_usb', custodianLabel: 'lockbox', separationAssertion: 'Physically separate, independent lockbox custody copy for RTO rehearsal measurement.' },
      ],
    });
    catalogPath = join(root, 'catalog', 'backup-catalog.json');
    mkdirSync(join(root, 'catalog'), { recursive: true });
    configureBackupCatalog(source, actor, {
      catalogPath,
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'em10-r2-rto-catalog',
      ownerApproval: true,
    });
    let started = performance.now();
    const backup = createProtectedBackup(source, actor, {
      backupRoot: join(root, 'protected-backup'),
      kind: 'manual',
      appVersion: applicationVersion(),
      signer,
    });
    createProtectedBackupMs = ms(started);
    backupId = backup.id;
    backupSnapshotBytes = backup.snapshotBytes;
    started = performance.now();
    const preVerify = verifyProtectedBackupAuthenticity(source, actor, backupId, { catalogPath, signer });
    preWindowVerifyMs = ms(started);
    if (preVerify.result !== 'pass') throw new Error(`pre-window protected backup verification failed: ${preVerify.reason ?? preVerify.result}`);
    const protection = source.prepare('SELECT payload_path,plaintext_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backupId) as { payload_path: string; plaintext_sha256: string } | undefined;
    if (!protection) throw new Error('protected backup payload metadata missing');
    packagePath = protection.payload_path;
    plaintextSha256 = protection.plaintext_sha256;
  } finally {
    source.close();
  }

  const rtoStarted = performance.now();
  const incidentSource = new DatabaseSync(workingSourcePath);
  try {
    const actor = ownerActorContext(incidentSource, input.owner);
    const verifyStarted = performance.now();
    const incidentVerify = verifyProtectedBackupAuthenticity(incidentSource, actor, backupId, { catalogPath, signer: signer! });
    const incidentVerifyMs = ms(verifyStarted);
    if (incidentVerify.result !== 'pass') throw new Error(`incident protected backup verification failed: ${incidentVerify.reason ?? incidentVerify.result}`);

    const decryptStarted = performance.now();
    const packageBytes = readFileSync(packagePath);
    const plaintext = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: recoveryPrivateKeyPem }).plaintext;
    const runtimeRoot = join(root, 'restored-runtime');
    mkdirSync(runtimeRoot, { recursive: true });
    const restoredPath = join(runtimeRoot, 'kasir-sendiri.sqlite');
    writeFileSync(restoredPath, plaintext, { mode: 0o600 });
    const decryptAndWriteMs = ms(decryptStarted);

    const startupStarted = performance.now();
    const env: Record<string, string | undefined> = { ...process.env, KASIR_DATA_ROOT: runtimeRoot };
    delete env.KASIR_DB;
    const runtime = prepareApplicationRuntime({ env });
    const runtimeStartupMs = ms(startupStarted);
    const smokeStarted = performance.now();
    const integrityCheck = String((runtime.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const foreignKeyViolations = runtime.db.prepare('PRAGMA foreign_key_check').all().length;
    const runtimeSchemaVersion = Number((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    if (integrityCheck !== 'ok' || foreignKeyViolations !== 0) throw new Error('restored protected backup failed integrity/FK smoke');
    const operationalSmokeMs = ms(smokeStarted);
    const saleStarted = performance.now();
    const sale = operationalSaleSmoke(runtime.db, input.owner, `em10-r2-protected-rto-${Date.now()}`) as { saleRef: string; totalMinor: string };
    const saleWriteMs = ms(saleStarted);
    runtime.close();
    const result: ProtectedRestoreRtoResult = {
      sourceDbPath: resolve(input.sourceDbPath),
      backupId,
      backupBytes: backupSnapshotBytes,
      packageBytes: packageBytes.length,
      createProtectedBackupMs,
      preWindowVerifyMs,
      incidentVerifyMs,
      decryptAndWriteMs,
      runtimeStartupMs,
      operationalSmokeMs,
      saleWriteMs,
      restoreRtoMs: ms(rtoStarted),
      plaintextSha256Matched: createHash('sha256').update(plaintext).digest('hex') === plaintextSha256,
      runtimeSchemaVersion,
      integrityCheck,
      foreignKeyViolations,
      operationalSaleRef: sale.saleRef,
      operationalSaleTotalMinor: sale.totalMinor,
      status: 'pass',
    };
    writeFileSync(join(root, 'protected-restore-rto.json'), `${JSON.stringify(result, null, 2)}
`, 'utf8');
    return result;
  } finally {
    incidentSource.close();
  }
}
