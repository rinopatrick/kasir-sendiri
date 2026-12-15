import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ed25519PublicKeyFingerprint } from '../../src/backup/signing.ts';

export interface Em6EvidenceProbeResult {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  errorClass: 'none' | 'canonical-budget' | 'other';
  errorMessage: string;
  artifactRoot: string;
  backupRoot: string;
  evidenceKeyFingerprint: string;
}

function errorClass(output: string): Em6EvidenceProbeResult['errorClass'] {
  if (/canonical json (array exceeds maximum breadth|object key bytes exceed maximum total|payload exceeds maximum serialized byte size|payload exceeds maximum node count)/.test(output)) return 'canonical-budget';
  if (output.trim().length === 0) return 'none';
  return 'other';
}

export function probeFirstEvidenceSlice(input: {
  dbPath: string;
  workRoot: string;
  actorUserId: string;
  ownerDecisionRef?: string;
  timeoutMs?: number;
}): Em6EvidenceProbeResult {
  const dbPath = resolve(input.dbPath);
  const workRoot = resolve(input.workRoot);
  mkdirSync(workRoot, { recursive: true });
  const artifactRoot = join(workRoot, 'artifacts-em6');
  const backupRoot = join(workRoot, 'backups');
  const scratchRoot = join(workRoot, 'scratch');
  const keys = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const fingerprint = ed25519PublicKeyFingerprint(keys.publicKey);
  const keyFile = join(workRoot, 'evidence-signing-key.pem');
  writeFileSync(keyFile, keys.privateKey, { mode: 0o600 });
  const registrationDb = new DatabaseSync(dbPath);
  try {
    registrationDb.prepare(`INSERT INTO backup_key_epochs(
      id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id
    ) VALUES (?,?,?,?,?,?,?,?)`).run(
      'em10-rehearsal-signing-key', 'signing', keys.publicKey, fingerprint, 'active',
      input.ownerDecisionRef ?? 'em10-rehearsal-key-registration', new Date().toISOString(), input.actorUserId,
    );
  } finally {
    registrationDb.close();
  }
  const now = Date.now();
  const args = [
    resolve('src/db/exact-money-operator-entrypoint.ts'),
    '--db', dbPath,
    '--slice', 'em6',
    '--artifact-root', artifactRoot,
    '--backup-root', backupRoot,
    '--scratch-root', scratchRoot,
    '--actor-user-id', input.actorUserId,
    '--approved-by', input.actorUserId,
    '--owner-decision-ref', input.ownerDecisionRef ?? 'em10-rehearsal-em6-evidence',
    '--window-id', `EM10-REHEARSAL-${now.toString(36).toUpperCase()}`,
    '--window-started-at', new Date(now - 5 * 60_000).toISOString(),
    '--window-ends-at', new Date(now + 6 * 3_600_000).toISOString(),
    '--evidence-signing-key-file', keyFile,
  ];
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: input.timeoutMs ?? 20 * 60_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const durationMs = Math.round((performance.now() - started) * 1000) / 1000;
  const finishedAt = new Date().toISOString();
  const combined = `${result.stdout ?? ''}\n${result.stderr ?? ''}\n${result.error?.message ?? ''}`;
  return {
    startedAt,
    finishedAt,
    durationMs,
    exitCode: result.status,
    signal: result.signal,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error ? `\nspawn error: ${result.error.message}` : ''}`,
    errorClass: result.status === 0 ? 'none' : errorClass(combined),
    errorMessage: combined.trim().split('\n').map((line) => line.trim()).filter(Boolean)[0] ?? '',
    artifactRoot,
    backupRoot,
    evidenceKeyFingerprint: fingerprint,
  };
}

export function copyDatasetForProbe(sourceDbPath: string, workRoot: string): string {
  mkdirSync(workRoot, { recursive: true });
  const target = join(workRoot, 'probe-production-copy.sqlite');
  copyFileSync(sourceDbPath, target);
  return target;
}
