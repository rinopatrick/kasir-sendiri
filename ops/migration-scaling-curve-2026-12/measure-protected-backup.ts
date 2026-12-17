import { generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');
const scale = Number(process.argv[2]);
if (!Number.isSafeInteger(scale) || scale <= 0) throw new Error('usage: node measure-protected-backup.ts <sales>');
const fixturePath = join(repoRoot, 'ops', 'scale-capacity-2026-12', 'fixtures', `scale-${scale}.sqlite`);
if (!existsSync(fixturePath)) throw new Error(`fixture missing for scale ${scale}`);
const runtimeRoot = process.platform === 'win32' ? 'C:/tmp/kasir-msc-backup' : join(tmpdir(), 'kasir-msc-backup');
const workRoot = join(runtimeRoot, `scale-${scale}`);
const dbPath = join(workRoot, 'input.sqlite');
const backupRoot = join(workRoot, 'backup');
const catalogDir = join(workRoot, 'catalog');
const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
const outPath = join(scriptDir, `scale-${scale}-protected-backup.json`);
const now = () => performance.now();
const round = (n: number) => Math.round(n * 1000) / 1000;
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)}\n`, 'utf8');
const result: Record<string, unknown> = { measurementFormatVersion: 1, lane: 'migration-scaling-curve-2026-12-protected-backup', scaleSales: scale, status: 'running', startedAt: new Date().toISOString(), boundary: 'Disposable fixture copy; measures real production protected-backup create/authenticity-verify code without artifact providers. No production data touched.', steps: [] as unknown[] };
const steps = result.steps as Array<Record<string, unknown>>;
function checkpoint(): void { writeJson(outPath, result); }
function step<T>(name: string, fn: () => T, detail?: (value: T) => Record<string, unknown>): T {
  const started = now();
  try {
    const value = fn();
    steps.push({ name, durationMs: round(now() - started), status: 'pass', ...(detail ? { detail: detail(value) } : {}) });
    checkpoint();
    return value;
  } catch (error) {
    steps.push({ name, durationMs: round(now() - started), status: 'fail', error: error instanceof Error ? error.message : String(error) });
    result.status = 'failed';
    checkpoint();
    throw error;
  }
}
function actor(): ActorContext {
  return { userId: `usr_capacity_${scale}`, username: `capacity-${scale}`, displayName: `Capacity Audit ${scale}`, sessionId: `ses_capacity_${scale}`, deviceId: `dev_capacity_${scale}`, deviceType: 'backoffice', locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' };
}
try {
  step('copy-fixture', () => {
    rmSync(workRoot, { recursive: true, force: true });
    mkdirSync(backupRoot, { recursive: true });
    mkdirSync(catalogDir, { recursive: true });
    copyFileSync(fixturePath, dbPath);
    return statSync(dbPath).size;
  }, (bytes) => ({ databaseBytes: bytes }));
  const db = new DatabaseSync(dbPath);
  try {
    const owner = actor();
    const recoveryKeys = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const signingKeys = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    if (!db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get()) db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(`scaling-fixture-${scale}`);
    const setup = step('register-keys-and-catalog-not-chain-additive', () => {
      registerBackupPublicKey(db, owner, { keyKind: 'recovery', publicKeyPem: recoveryKeys.publicKey, ownerDecisionRef: `measurement-recovery-${scale}`, custodyCopies: [
        { copyLabel: 'measurement-copy-a', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.' },
        { copyLabel: 'measurement-copy-b', storageClass: 'offline_usb', custodianLabel: 'shop-lockbox', separationAssertion: 'Stored in shop lockbox, physically separated from owner home recovery copy.' },
      ] });
      const signingEpoch = registerBackupPublicKey(db, owner, { keyKind: 'signing', publicKeyPem: signingKeys.publicKey, ownerDecisionRef: `measurement-signing-${scale}` });
      configureBackupCatalog(db, owner, { catalogPath, ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, ownerDecisionRef: `measurement-catalog-${scale}`, ownerApproval: true });
      return signingEpoch;
    }, (epoch) => ({ signingEpochId: epoch.id }));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: setup.id });
    const backup = step('protected-backup-create', () => createProtectedBackup(db, owner, { backupRoot, kind: 'manual', appVersion: applicationVersion(), signer }), (row) => ({ backupId: row.id, snapshotBytes: row.snapshotBytes, schemaVersion: row.schemaVersion }));
    step('protected-backup-verify-authenticity', () => verifyProtectedBackupAuthenticity(db, owner, backup.id, { catalogPath, signer }), (row) => ({ result: row.result, backupId: backup.id }));
  } finally { db.close(); }
  result.status = 'pass';
  result.finishedAt = new Date().toISOString();
  checkpoint();
  console.log(JSON.stringify({ status: 'pass', scale, outPath, steps }));
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}
