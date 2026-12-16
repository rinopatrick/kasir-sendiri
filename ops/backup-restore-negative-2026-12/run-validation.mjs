import { spawn, spawnSync } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decryptSnapshotBytes, encryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import { setupProtectedFixture } from './fixture.mjs';

const repo = process.cwd();
const laneDir = join(repo, 'ops', 'backup-restore-negative-2026-12');
const evidencePath = join(laneDir, 'backup-restore-negative-evidence.json');
const temp = mkdtempSync(join(tmpdir(), 'kasir-backup-negative-'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const message = (error) => error instanceof Error ? error.message : String(error);
const scan = (root) => {
  if (!existsSync(root)) return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const rel = relative(root, path);
      if (entry.isDirectory()) walk(path);
      else out.push({ path: rel, bytes: statSync(path).size });
    }
  };
  walk(root);
  return out;
};
const captureDecrypt = (packageBytes, privateKey) => {
  try {
    const decrypted = decryptSnapshotBytes({ packageBytes, ownerRecoveryPrivateKeyPem: privateKey });
    return { accepted: true, plaintextBytes: decrypted.plaintext.byteLength, plaintextSha256: sha256(decrypted.plaintext) };
  } catch (error) {
    return { accepted: false, error: message(error), leaksPrivateKey: message(error).includes('PRIVATE KEY') };
  }
};
const drillSummary = (drill) => ({
  status: drill.status,
  authenticityResult: drill.authenticityResult,
  scratchRestoreResult: drill.scratchRestoreResult,
  encryptionProved: drill.encryptionProved,
  failureReason: drill.failureReason,
  productionActivationAttempted: drill.productionActivationAttempted,
  productionDataTouched: drill.productionDataTouched,
});
const appVersion = '0.1.0-negative-audit';
const drillOptions = (fixture, root, key) => ({
  scratchRoot: join(root, 'scratch'),
  appVersion,
  catalogPath: fixture.catalogPath,
  signer: fixture.signer,
  ownerRecoveryPrivateKeyPem: key,
  runNegativeTamperCase: false,
});

const evidence = {
  schemaVersion: 1,
  lane: 'audit-backup-restore-negative',
  generatedAt: new Date().toISOString(),
  repo: {
    branch: spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout.trim(),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(),
  },
  environment: { platform: process.platform, node: process.version },
  methodLimits: [
    'All fixtures are ephemeral validation instances; production implementation files are not modified.',
    'Interrupted restore is a process-kill drill around the real protected scratch restore, not a hardware power-loss test.',
    'Full-volume is a fault-injected ENOSPC at the restored.sqlite write boundary using a module loader in ops/, not a physical full disk.',
  ],
  scenarios: {},
};
function finish(status, error) {
  evidence.status = status;
  if (error) evidence.error = message(error);
  rmSync(temp, { recursive: true, force: true });
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
}

try {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const wrongRsa = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const plaintext = new TextEncoder().encode('negative-path-canary-plaintext');
  const fingerprint = createHash('sha256').update(createPublicKey(rsa.publicKey).export({ type: 'spki', format: 'der' })).digest('hex');
  const encrypted = encryptSnapshotBytes({ plaintext, recipientPublicKeyPem: rsa.publicKey, recipientKeyFingerprint: fingerprint, keyEpochId: 'negative-validation-epoch' });
  const truncated = Buffer.from(encrypted.packageBytes).subarray(0, Buffer.from(encrypted.packageBytes).length - 9);
  const bitflip = Buffer.from(encrypted.packageBytes);
  bitflip[bitflip.length - 20] ^= 1;
  evidence.scenarios.cryptoEnvelopeNegativeControls = {
    truncatedPackage: captureDecrypt(truncated, rsa.privateKey),
    bitflippedPackage: captureDecrypt(bitflip, rsa.privateKey),
    wrongRecoveryKey: captureDecrypt(encrypted.packageBytes, wrongRsa.privateKey),
    correctKeyControl: captureDecrypt(encrypted.packageBytes, rsa.privateKey),
  };

  {
    const root = join(temp, 'corrupt-backup'); mkdirSync(root, { recursive: true });
    const fixture = setupProtectedFixture(root);
    const bytes = readFileSync(fixture.protection.payload_path);
    bytes[bytes.length - 20] ^= 1;
    writeFileSync(fixture.protection.payload_path, bytes);
    const verification = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, drillOptions(fixture, root, fixture.keys.recovery.privateKey));
    evidence.scenarios.corruptProtectedBackupFile = {
      mutation: 'one byte flipped in the original encrypted .ksbrpkg payload',
      verification,
      drill: drillSummary(drill),
    };
    fixture.cleanup();
  }

  {
    const root = join(temp, 'wrong-key'); mkdirSync(root, { recursive: true });
    const fixture = setupProtectedFixture(root);
    const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, drillOptions(fixture, root, fixture.keys.otherRecovery.privateKey));
    const latest = fixture.db.prepare('SELECT status,error,evidence_json FROM backup_restore_drill_runs WHERE backup_id=? ORDER BY started_at DESC LIMIT 1').get(fixture.backup.id);
    evidence.scenarios.wrongRecoveryKeyDrill = {
      drill: drillSummary(drill),
      persistedEvidence: latest ? { status: latest.status, error: latest.error, evidence: JSON.parse(latest.evidence_json) } : null,
      operatorMessageLeaksKeyMaterial: String(drill.failureReason).includes('PRIVATE KEY'),
    };
    fixture.cleanup();
  }

  {
    const root = join(temp, 'manifest-mismatch'); mkdirSync(root, { recursive: true });
    const fixture = setupProtectedFixture(root);
    const manifest = readFileSync(fixture.backup.manifestPath, 'utf8');
    const originalHash = JSON.parse(manifest).snapshotSha256;
    const mutatedHash = (originalHash[0] === '0' ? '1' : '0') + originalHash.slice(1);
    writeFileSync(fixture.backup.manifestPath, manifest.replace(originalHash, mutatedHash));
    const verification = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, drillOptions(fixture, root, fixture.keys.recovery.privateKey));
    evidence.scenarios.manifestMismatch = {
      mutation: 'one hex digit in signed manifest snapshotSha256; manifest remains well-formed but no longer matches inventory/signature',
      verification,
      drill: drillSummary(drill),
    };
    fixture.cleanup();
  }

  {
    const root = join(temp, 'interrupted'); mkdirSync(root, { recursive: true });
    const childPath = join(laneDir, 'interrupted-restore-child.mjs');
    const child = spawn(process.execPath, [childPath], { cwd: repo, env: { ...process.env, NEGATIVE_INTERRUPT_ROOT: root, NEGATIVE_PADDING_BYTES: String(96 * 1024 * 1024) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = ''; child.stderr.on('data', (chunk) => { stderr += chunk; });
    const deadline = Date.now() + 60000;
    const readyPath = join(root, 'ready.json');
    while (!existsSync(readyPath) && Date.now() < deadline && child.exitCode === null) await new Promise((resolve) => setTimeout(resolve, 20));
    if (!existsSync(readyPath)) throw new Error(`interrupted fixture did not become ready: ${stderr}`);
    const ready = JSON.parse(readFileSync(readyPath, 'utf8'));
    let killedAfterRestoreFileVisible = false;
    while (Date.now() < deadline && child.exitCode === null) {
      if (scan(ready.scratchRoot).some((file) => file.path.endsWith('restored.sqlite'))) {
        child.kill('SIGKILL');
        killedAfterRestoreFileVisible = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    const exit = await new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const leftoverFiles = scan(ready.scratchRoot);
    const restored = leftoverFiles.find((file) => file.path.endsWith('restored.sqlite'));
    let restoredIntegrity = null;
    if (restored) {
      try {
        const db = new DatabaseSync(join(ready.scratchRoot, restored.path), { readOnly: true });
        restoredIntegrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
        db.close();
      } catch (error) { restoredIntegrity = `open/integrity failed: ${message(error)}`; }
    }
    const sourceDb = new DatabaseSync(ready.sourceDbPath, { readOnly: true });
    const drillEvidenceRows = sourceDb.prepare('SELECT COUNT(*) AS count FROM backup_restore_drill_runs').get().count;
    sourceDb.close();
    evidence.scenarios.interruptedRestoreProcessKill = {
      paddingBytes: 96 * 1024 * 1024,
      killedAfterRestoreFileVisible,
      childExit: exit,
      completedJsonExists: existsSync(join(root, 'completed.json')),
      plaintextBytesExpected: ready.plaintextBytes,
      leftoverFiles,
      restoredSqliteBytes: restored?.bytes ?? null,
      restoredSqliteFraction: restored ? restored.bytes / ready.plaintextBytes : null,
      restoredSqliteIntegrity: restoredIntegrity,
      drillEvidenceRowsAfterKill: drillEvidenceRows,
      operatorMeaning: drillEvidenceRows === 0 ? 'no passing drill evidence was committed' : 'unexpected drill evidence exists',
      childStderrBytes: stderr.length,
    };
  }

  {
    const root = join(temp, 'enospc'); mkdirSync(root, { recursive: true });
    const childPath = join(laneDir, 'enospc-restore-child.mjs');
    const run = spawnSync(process.execPath, ['--experimental-loader', './ops/backup-restore-negative-2026-12/enospc-loader.mjs', childPath], { cwd: repo, env: { ...process.env, NEGATIVE_ENOSPC_ROOT: root, KASIR_ENOSPC_TARGET: 'restored.sqlite', KASIR_ENOSPC_PREFIX_BYTES: '4096' }, encoding: 'utf8', timeout: 30000 });
    const resultPath = join(root, 'enospc-result.json');
    evidence.scenarios.simulatedFullVolumeRestoreWrite = {
      injection: 'ENOSPC thrown when writeFileSync targets restored.sqlite inside scratch',
      exitCode: run.status,
      stderrBytes: run.stderr.length,
      result: existsSync(resultPath) ? JSON.parse(readFileSync(resultPath, 'utf8')) : null,
    };
    if (!existsSync(resultPath)) throw new Error(`ENOSPC child did not produce evidence: ${run.stderr}`);
  }

  finish('pass');
  console.log(JSON.stringify({ status: 'pass', evidencePath, scenarios: Object.keys(evidence.scenarios) }, null, 2));
} catch (error) {
  finish('fail', error);
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
}
