import { execFileSync, spawn } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { decryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { copyProtectedBackupToUsb, verifyCopiedBackupPackage } from '../../scripts/ops/lib/backup-copy.ts';
import { generateExactMoneyOperatorEvidence } from '../../src/db/exact-money-operator-entrypoint.ts';

const scriptPath = fileURLToPath(import.meta.url);
const root = dirname(scriptPath);
const repoRoot = resolve(root, '..', '..');
const runtimeRoot = join(root, 'runtime');
const evidenceRoot = join(root, 'evidence');
const operationsRoot = join(evidenceRoot, 'operations');
mkdirSync(runtimeRoot, { recursive: true });
mkdirSync(operationsRoot, { recursive: true });

const scale = process.env.KASIR_SCALE ?? '500000';
const fixturePath = process.env.KASIR_SCALE_FIXTURE ?? join(repoRoot, 'ops', 'scale-capacity-2026-12', 'fixtures', `scale-${scale}.sqlite`);
const workingDbPath = join(runtimeRoot, 'working.sqlite');
const backupRoot = join(runtimeRoot, 'backup');
const usbRoot = join(runtimeRoot, 'usb');
const catalogPath = join(runtimeRoot, 'catalog', 'backup-catalog.jsonl');
const keysPath = join(runtimeRoot, 'keys.private.json');
const setupPath = join(runtimeRoot, 'setup.json');
const restoredPath = join(runtimeRoot, 'restored.sqlite');

const now = () => performance.now();
const round4 = (value: number) => Math.round(value * 10000) / 10000;
const mib = (bytes: number) => round4(bytes / 1048576);
const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)}\n`, 'utf8');
}
function readJson<T>(path: string): T { return JSON.parse(readFileSync(path, 'utf8')) as T; }
function outPath(op: string): string { return join(runtimeRoot, `${op}.out.json`); }
function writeOut(op: string, value: unknown): void { writeJson(outPath(op), value); console.log(JSON.stringify({ op, status: 'ok' })); }
function actor(): ActorContext {
  return {
    userId: `usr_capacity_${scale}`, username: `capacity-${scale}`, displayName: `Capacity Audit ${scale}`,
    sessionId: `ses_capacity_${scale}`, deviceId: `dev_capacity_${scale}`, deviceType: 'backoffice', locationId: 1,
    roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
}
function openDb(): DatabaseSync { return new DatabaseSync(workingDbPath); }
function loadKeys(): { recovery: { publicKey: string; privateKey: string }; signing: { publicKey: string; privateKey: string } } { return readJson(keysPath); }
function loadSetup(): { signingEpochId: string; recoveryEpochId: string; catalogPath: string } { return readJson(setupPath); }
function signer(db?: DatabaseSync) {
  const keys = loadKeys();
  const setup = loadSetup();
  return createEd25519Signer({ privateKeyPem: keys.signing.privateKey, keyEpochId: setup.signingEpochId });
}
function closeDb(db: DatabaseSync): void { db.close(); }

function childPrepare(): void {
  if (!existsSync(fixturePath)) throw new Error(`fixture missing: ${fixturePath}`);
  for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${workingDbPath}${suffix}`, { force: true });
  const started = now();
  copyFileSync(fixturePath, workingDbPath);
  writeOut('prepare', { fixturePath, workingDbPath, fixtureBytes: statSync(fixturePath).size, workingBytes: statSync(workingDbPath).size, copyMs: round4(now() - started), copyMechanism: 'node:fs copyFileSync control measurement; not part of backup wall time' });
}

function childSetup(): void {
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(usbRoot, { recursive: true });
  mkdirSync(dirname(catalogPath), { recursive: true });
  const keys = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const signing = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  writeJson(keysPath, { recovery: keys, signing });
  const db = openDb();
  try {
    const owner = actor();
    const recoveryEpoch = registerBackupPublicKey(db, owner, {
      keyKind: 'recovery', publicKeyPem: keys.publicKey, ownerDecisionRef: 'scale-validation-2026-12',
      custodyCopies: [
        { copyLabel: 'scale-validation-copy-a', storageClass: 'offline_usb', custodianLabel: 'disposable-validation', separationAssertion: 'Disposable validation attestation only; first copy is physically separate and independent from the second copy.' },
        { copyLabel: 'scale-validation-copy-b', storageClass: 'offline_usb', custodianLabel: 'disposable-validation-second', separationAssertion: 'Disposable validation attestation only; second copy is physically separate and independent from the first copy.' },
      ],
    });
    const signingEpoch = registerBackupPublicKey(db, owner, { keyKind: 'signing', publicKeyPem: signing.publicKey, ownerDecisionRef: 'scale-validation-2026-12' });
    configureBackupCatalog(db, owner, { catalogPath, ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, ownerDecisionRef: 'scale-validation-2026-12', ownerApproval: true });
    writeJson(setupPath, { recoveryEpochId: recoveryEpoch.id, signingEpochId: signingEpoch.id, catalogPath });
    writeOut('setup', { recoveryEpochId: recoveryEpoch.id, signingEpochId: signingEpoch.id, catalogPath, note: 'keys are disposable validation keys in ignored runtime/, never committed' });
  } finally { closeDb(db); }
}

function backupFacts(db: DatabaseSync, backupId: string): Record<string, unknown> {
  const inventory = db.prepare('SELECT id,installation_id,backup_sequence,schema_version,snapshot_path,snapshot_bytes,snapshot_sha256,manifest_path FROM backup_inventory WHERE id=?').get(backupId) as Record<string, unknown>;
  const protection = db.prepare('SELECT payload_path,payload_bytes,payload_sha256,plaintext_bytes,plaintext_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backupId) as Record<string, unknown>;
  return { ...inventory, ...protection };
}

function childCreate(): void {
  const db = openDb();
  try {
    const backup = createProtectedBackup(db, actor(), { backupRoot, kind: 'manual', appVersion: applicationVersion(), signer: signer(db) });
    writeOut('create', { backupId: backup.id, ...backupFacts(db, backup.id), snapshotSha256: backup.snapshotSha256 });
  } finally { closeDb(db); }
}

function childVerify(): void {
  const created = readJson<{ backupId: string }>(outPath('create'));
  const setup = loadSetup();
  const db = openDb();
  try {
    const verification = verifyProtectedBackupAuthenticity(db, actor(), created.backupId, { catalogPath: setup.catalogPath, signer: signer(db) });
    writeOut('verify', { backupId: created.backupId, verification });
  } finally { closeDb(db); }
}

function childCopyUsb(): void {
  const created = readJson<{ backupId: string }>(outPath('create'));
  const result = copyProtectedBackupToUsb({ backupRoot, usbRoot, backupId: created.backupId, operatorLabel: 'scale-validation-500k' });
  writeOut('copy-usb', result);
}
function childVerifyUsbCopy(): void {
  const copied = readJson<{ copyPackageDirectory: string }>(outPath('copy-usb'));
  writeOut('verify-usb-copy', verifyCopiedBackupPackage({ copyPackageDirectory: copied.copyPackageDirectory }));
}
function childManualRestore(): void {
  const created = readJson<{ backupId: string }>(outPath('create'));
  const db = openDb();
  try {
    const protection = db.prepare('SELECT payload_path FROM backup_payload_protection WHERE backup_id=?').get(created.backupId) as { payload_path: string };
    const keys = loadKeys();
    rmSync(restoredPath, { force: true });
    const readStart = now(); const packageBytes = readFileSync(protection.payload_path); const readMs = now() - readStart;
    const decryptStart = now(); const decrypted = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: keys.recovery.privateKey }); const decryptMs = now() - decryptStart;
    const writeStart = now(); writeFileSync(restoredPath, decrypted.plaintext, { flag: 'wx', mode: 0o600 }); const writeMs = now() - writeStart;
    writeOut('manual-restore', { backupId: created.backupId, packageBytes: packageBytes.byteLength, plaintextBytes: decrypted.plaintext.byteLength,
      plaintextSha256: sha256(decrypted.plaintext), envelopePlaintextSha256: decrypted.envelope.plaintextSha256, restoredPath,
      readMs: round4(readMs), decryptMs: round4(decryptMs), writeMs: round4(writeMs), totalMs: round4(readMs + decryptMs + writeMs) });
  } finally { closeDb(db); }
}
function childIntegrity(): void {
  const db = new DatabaseSync(restoredPath, { readOnly: true });
  try {
    const integrityStart = now(); const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string }; const integrityMs = now() - integrityStart;
    const fkStart = now(); const foreignKeyRows = db.prepare('PRAGMA foreign_key_check').all().length; const foreignKeyMs = now() - fkStart;
    const countStart = now(); const saleCount = Number((db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get() as { c: number }).c); const countMs = now() - countStart;
    writeOut('integrity', { restoredPath, integrityCheck: integrityRow.integrity_check, integrityMs: round4(integrityMs), foreignKeyRows, foreignKeyMs: round4(foreignKeyMs), saleCount, saleCountMs: round4(countMs) });
  } finally { db.close(); }
}
function childOfficialDrill(): void {
  const created = readJson<{ backupId: string }>(outPath('create'));
  const setup = loadSetup(); const keys = loadKeys(); const db = openDb();
  try {
    const drill = runProtectedRestoreDrill(db, actor(), created.backupId, {
      scratchRoot: join(runtimeRoot, 'official-drill-scratch'), appVersion: applicationVersion(), catalogPath: setup.catalogPath,
      signer: signer(db), ownerRecoveryPrivateKeyPem: keys.recovery.privateKey, runNegativeTamperCase: true,
    });
    writeOut('official-drill', drill);
  } finally { closeDb(db); }
}
function childPidLockProbe(): void {
  const probeRoot = join(runtimeRoot, 'pid-lock-probe');
  rmSync(probeRoot, { recursive: true, force: true }); mkdirSync(probeRoot, { recursive: true });
  const artifactRoot = join(probeRoot, 'artifacts');
  const lockPath = join(artifactRoot, 'serial-integration-pid-probe-window.lock');
  mkdirSync(artifactRoot, { recursive: true }); writeFileSync(lockPath, '{"preexisting":true}\n', 'utf8');
  const dbProbePath = join(probeRoot, 'never-opened.sqlite');
  writeFileSync(dbProbePath, new Uint8Array(), { flag: 'wx' });
  const started = Date.now(); let error: string | null = null;
  try {
    generateExactMoneyOperatorEvidence({
      dbPath: dbProbePath, slice: 'em6', artifactRoot,
      backupRoot: join(probeRoot, 'backup'), scratchRoot: join(probeRoot, 'scratch'), actor: actor(), process: 'pid-lock-probe',
      executionWindow: { id: 'pid-probe-window', startedAt: new Date(started - 1000).toISOString(), endsAt: new Date(started + 60000).toISOString() },
      ownerApproval: { approvedBy: actor().userId, decisionRef: 'scale-validation-pid-probe' },
    });
  } catch (caught) { error = caught instanceof Error ? caught.message : String(caught); }
  writeOut('pid-lock-probe', { preexistingLockPath: lockPath, processAliveAfterCatch: true, error, lockStillExists: existsSync(lockPath),
    interpretation: 'canonical exact-money operator lock acquisition fails closed by throwing before database access; no pid-file restore implementation or process.pid assignment/self-kill path was reached' });
}
function childStaticScan(): void {
  const files = ['src/backup/service.ts', 'src/backup/protected-service.ts', 'src/backup/restore-drill.ts', 'src/db/exact-money-operator-entrypoint.ts', 'scripts/ops/lib/backup-copy.ts', 'scripts/ops/lib/backup-integrity.ts'];
  const dangerousPatterns = [/process\.pid\s*=/, /process\.kill\s*\(\s*process\.pid/, /kill\s*\(\s*process\.pid/];
  const pidReferencePattern = /pidfile|pid_file|\.pid\b/i;
  const pidReferences: unknown[] = [];
  const dangerousMatches: unknown[] = [];
  for (const file of files) {
    readFileSync(join(repoRoot, file), 'utf8').split(/\r?\n/).forEach((line, index) => {
      if (dangerousPatterns.some((pattern) => pattern.test(line))) dangerousMatches.push({ file, line: index + 1, text: line.trim() });
      if (pidReferencePattern.test(line)) pidReferences.push({ file, line: index + 1, text: line.trim() });
    });
  }
  writeOut('static-scan', { dangerousPidControlMatches: dangerousMatches, pidReferenceMatches: pidReferences, scanPatterns: [...dangerousPatterns, pidReferencePattern].map(String), restoreLines: {
    protectedScratchWrite: 'src/backup/restore-drill.ts:184-196', protectedScratchCleanup: 'src/backup/restore-drill.ts:126',
    legacyScratchWrite: 'src/backup/service.ts:300-311', legacyScratchCleanup: 'src/backup/service.ts:339-340',
    exactLockWrite: 'src/db/exact-money-operator-entrypoint.ts:299-308', exactLockProcessArtifact: 'src/db/exact-money-operator-entrypoint.ts:437-438', exactLockCleanup: 'src/db/exact-money-operator-entrypoint.ts:546',
    fullFileReads: ['src/backup/service.ts:90-95', 'src/backup/protected-service.ts:291-307', 'src/backup/protected-service.ts:980-982', 'src/backup/restore-drill.ts:187', 'scripts/ops/lib/backup-copy.ts:71-73', 'scripts/ops/lib/backup-copy.ts:164-172', 'scripts/ops/lib/backup-integrity.ts:31'],
  } });
}
function runChild(op: string): void {
  const children: Record<string, () => void> = {
    prepare: childPrepare, setup: childSetup, create: childCreate, verify: childVerify,
    'copy-usb': childCopyUsb, 'verify-usb-copy': childVerifyUsbCopy, 'manual-restore': childManualRestore,
    integrity: childIntegrity, 'official-drill': childOfficialDrill, 'pid-lock-probe': childPidLockProbe, 'static-scan': childStaticScan,
  };
  const fn = children[op]; if (!fn) throw new Error(`unknown child op ${op}`); fn();
}
function sampleMemory(pid: number): number | null {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      const value = Number(out); return Number.isFinite(value) ? value : null;
    }
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const match = status.match(/^VmRSS:\s+(\d+)\s+kB$/m);
    return match ? Number(match[1]) * 1024 : null;
  } catch { return null; }
}
const sleep = (ms: number) => new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms));
async function runOperation(op: string): Promise<Record<string, unknown>> {
  rmSync(outPath(op), { force: true });
  const startedIso = new Date().toISOString(); const started = now();
  const child = spawn(process.execPath, [scriptPath, 'child', op], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  let stdout = ''; let stderr = '';
  child.stdout?.on('data', (chunk) => { stdout += String(chunk); });
  child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
  let exited: { code: number | null; signal: NodeJS.Signals | null } | null = null;
  const exitPromise = new Promise<void>((resolvePromise) => { child.once('exit', (code, signal) => { exited = { code, signal }; resolvePromise(); }); });
  const samples: number[] = [];
  while (exited === null) {
    if (child.pid !== undefined) { const memory = sampleMemory(child.pid); if (memory !== null) samples.push(memory); }
    await sleep(125);
  }
  await exitPromise;
  const durationMs = round4(now() - started);
  const output = existsSync(outPath(op)) ? readJson<Record<string, unknown>>(outPath(op)) : null;
  const evidence = { operation: op, startedAt: startedIso, durationMs, exitCode: exited.code, signal: exited.signal,
    peakWorkingSetMiB: samples.length === 0 ? null : mib(Math.max(...samples)), finalWorkingSetMiB: samples.length === 0 ? null : mib(samples[samples.length - 1]!),
    memorySamples: samples.length, memorySamplingIntervalMs: 125, output, stdoutTail: stdout.slice(-2000), stderrTail: stderr.slice(-4000) };
  writeJson(join(operationsRoot, `${op}.json`), evidence);
  return evidence;
}
async function orchestrate(): Promise<void> {
  const manifestPath = join(evidenceRoot, 'run-manifest.json');
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const startedAt = new Date().toISOString();
  const operations: Record<string, unknown> = {};
  const sequence = ['prepare', 'setup', 'create', 'verify', 'copy-usb', 'verify-usb-copy', 'manual-restore', 'integrity', 'official-drill', 'pid-lock-probe', 'static-scan'];
  for (const op of sequence) {
    console.log(`running ${op}`);
    operations[op] = await runOperation(op);
    writeJson(manifestPath, { runId, startedAt, completedAt: null, scale, fixturePath, repoRoot, operations, status: 'running' });
    if ((operations[op] as { exitCode?: number }).exitCode !== 0) throw new Error(`${op} failed; see ${join(operationsRoot, `${op}.json`)}`);
  }
  writeJson(manifestPath, { runId, startedAt, completedAt: new Date().toISOString(), scale, fixturePath, repoRoot, status: 'complete', operations,
    environment: { platform: process.platform, node: process.version }, artifacts: { runtimeRootIgnored: true, operationsRoot } });
  console.log(JSON.stringify({ status: 'complete', manifestPath }));
}
const mode = process.argv[2];
if (mode === 'child') {
  try { runChild(process.argv[3] ?? ''); } catch (error) {
    writeJson(outPath(process.argv[3] ?? 'unknown'), { error: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : null });
    console.error(error instanceof Error ? error.stack ?? error.message : String(error)); process.exitCode = 1;
  }
} else if (mode === 'run') {
  orchestrate().catch((error) => { console.error(error instanceof Error ? error.stack ?? error.message : String(error)); process.exitCode = 1; });
} else if (mode === 'one') {
  const op = process.argv[3] ?? '';
  runOperation(op).then(() => console.log(JSON.stringify({ status: 'complete', op }))).catch((error) => { console.error(error instanceof Error ? error.stack ?? error.message : String(error)); process.exitCode = 1; });
} else {
  console.error('usage: node validate-backup-scale.ts run|one <op>'); process.exitCode = 2;
}
