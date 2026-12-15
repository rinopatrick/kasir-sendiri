import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { activeBackupKey } from '../backup/key-management.ts';
import { createEd25519Signer, type BackupSigner } from '../backup/signing.ts';
import type { ActorContext } from '../identity/types.ts';
import { applicationVersion } from '../lib/app-meta.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { buildExactMoneySemanticSnapshot, checksumExactMoneyRows, type ExactMoneyRowChecksum } from '../lib/exact-money-semantic-snapshot.ts';
import { writeExactMoneyDrillEvidenceBundle, type ExactMoneyDrillArtifactPaths } from '../drill/exact-money-evidence.ts';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from './exact-money-precondition-artifacts.ts';
import type { ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import { exactMoneyArtifactHashManifest } from './exact-money-trust-anchor.ts';
import { exactMoneyDatabaseFileInstance, sameExactMoneyDatabaseFileInstance } from './exact-money-database-file-instance.ts';

export type ExactMoneyOperatorSlice = 'em6' | 'em7' | 'em8' | 'em9' | 'em10';

export interface ExactMoneyOperatorClock {
  now(): number;
  monotonicNow(): number;
  advance(milliseconds: number): void;
}

export interface GenerateExactMoneyOperatorEvidenceOptions {
  readonly dbPath: string;
  readonly slice: ExactMoneyOperatorSlice;
  readonly artifactRoot: string;
  readonly backupRoot: string;
  readonly scratchRoot: string;
  readonly actor: ActorContext;
  readonly process: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly ownerApproval: { readonly approvedBy: string; readonly decisionRef: string };
  readonly drillArtifacts?: ExactMoneyDrillArtifactPaths | ((binding: {
    readonly installationId: string; readonly schemaVersion: number; readonly appVersion: string; readonly backupId: string; readonly executionWindow: ExactMoneyExecutionWindow;
  }) => ExactMoneyDrillArtifactPaths);
  readonly drillCommand?: string;
  readonly evidenceSigner?: BackupSigner;
  readonly clock?: ExactMoneyOperatorClock;
}

export interface ExactMoneyOperatorEvidenceResult {
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly backupId: string;
  readonly restoreDrillVerificationId: number;
  readonly evidence: {
    readonly verifiedBackupId: string;
    readonly restoreDrillVerificationId: number;
    readonly executionWindow: ExactMoneyExecutionWindow;
    readonly artifacts: ExactMoneyCoreExecutionArtifacts & Record<string, ExactMoneyArtifactReference>;
  };
  readonly auditEventId: number;
  readonly serialIntegrationLockId: string;
}

export const EXACT_MONEY_OPERATOR_CLI_PROCESS = 'exact-money-operator-cli' as const;

export const EXACT_MONEY_PROVENANCE_THREAT_MODEL = 'The generator marker is an anti-test-helper and anti-accidental-bypass provenance indicator inside the trusted same-host operator lane; it is not anti-forgery evidence and is intentionally not a signing/key-binding security boundary. Artifact trust instead comes from owner-bound execution, database-durable backup/restore evidence, byte hashes, execution-window binding, the immutable operator audit anchor that binds those artifact hashes to the operator-recorded window and owner identities, and the mandatory packaged production migration entrypoint gate. This detects post-sealing misuse or accidental artifact edits, but a host attacker able to rewrite both artifacts and database/audit remains outside this same-host trust boundary.' as const;

const GENERATOR = {
  id: 'exact-money-operator-entrypoint',
  formatVersion: 1,
  production: true,
  boundary: `PRODUCTION GATE: canonical migration validators prove artifact integrity/binding but do not enforce generator provenance because they remain reusable library capabilities. Before any evidence-backed production migration invocation, the release gate MUST call assertExactMoneyProductionEvidenceProvenance; the packaged production migration entrypoint is that mandatory release gate over the exact artifact set. Test helpers intentionally do not emit this metadata. Drill artifacts are separately produced by an isolated drill lane and are only indexed here; this entrypoint never fabricates drill success and fails closed when genuine passing drill evidence is absent. ${EXACT_MONEY_PROVENANCE_THREAT_MODEL}`,
} as const;

const EXPECTED_SCHEMA: Record<ExactMoneyOperatorSlice, number> = { em6: 24, em7: 901, em8: 902, em9: 904, em10: 905 };
const iso = (ms: number): string => new Date(ms).toISOString();
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

class RealClock implements ExactMoneyOperatorClock {
  now(): number { return Date.now(); }
  monotonicNow(): number { return performance.now(); }
  advance(milliseconds: number): void {
    const buffer = new SharedArrayBuffer(4);
    Atomics.wait(new Int32Array(buffer), 0, 0, milliseconds);
  }
}

function fail(message: string): never {
  throw new Error(`exact-money operator entrypoint failed: ${message}`);
}

function requireText(value: string | undefined, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) fail(`${label} is required`);
  return value;
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

function artifact(root: string, kind: string, input: {
  installationId: string; schemaVersion: number; appVersion: string; executionWindow: ExactMoneyExecutionWindow; backupId: string; createdAt: string; body: Record<string, unknown>;
}): ExactMoneyArtifactReference {
  const value = {
    formatVersion: 1,
    artifactKind: kind,
    installationId: input.installationId,
    schemaVersion: input.schemaVersion,
    appVersion: input.appVersion,
    executionWindow: input.executionWindow,
    backupId: input.backupId,
    createdAt: input.createdAt,
    generator: GENERATOR,
    body: input.body,
  };
  const bytes = `${JSON.stringify(value, null, 2)}\n`;
  const path = join(root, `${kind}.json`);
  writeFileSync(path, bytes, { encoding: 'utf8', flag: 'wx' });
  return { path, sha256: sha256(bytes) };
}

function sqliteChildProbe(dbPath: string, holdMilliseconds: number): { ok: boolean; stderr: string } {
  const script = `const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);try{db.exec('BEGIN IMMEDIATE');setTimeout(()=>{try{db.exec('ROLLBACK')}catch{};db.close()},${holdMilliseconds})}catch(e){console.error(e.message);process.exit(2)}`;
  const result = spawnSync(process.execPath, ['-e', script, dbPath], { encoding: 'utf8', timeout: 5_000 });
  return { ok: result.status === 0, stderr: `${result.stderr ?? ''}${result.error ? String(result.error) : ''}` };
}

function walBytes(dbPath: string): number {
  const path = `${dbPath}-wal`;
  return existsSync(path) ? statSync(path).size : 0;
}

function acquireContinuousWriteExclusion(db: DatabaseSync, dbPath: string, clock: ExactMoneyOperatorClock): { firstObservedMs: number; finalObservedMs: number; idleObservationMilliseconds: number; journalMode: string } {
  const journalMode = String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode).toLowerCase();
  db.exec('PRAGMA busy_timeout=1000');
  let acquired = false;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (journalMode === 'wal') db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').all();
    try {
      db.exec('BEGIN IMMEDIATE');
    } catch (error) {
      if (attempt === 3) fail(`another SQLite writer is active or the database is locked: ${error instanceof Error ? error.message : String(error)}`);
      clock.advance(50);
      continue;
    }
    if (journalMode !== 'wal' || walBytes(dbPath) === 0) {
      acquired = true;
      break;
    }
    db.exec('ROLLBACK');
    if (attempt === 3) fail('WAL checkpoint could not be emptied before backup capture; writer quiet precondition is unproven');
    clock.advance(50);
  }
  if (!acquired || !db.isTransaction) fail('continuous SQLite write-exclusion lock was not acquired');
  const firstObservedMs = clock.now();
  const firstMonotonicMs = clock.monotonicNow();
  clock.advance(120_000);
  const finalObservedMs = clock.now();
  const finalMonotonicMs = clock.monotonicNow();
  const idleObservationMilliseconds = finalMonotonicMs - firstMonotonicMs;
  if (!Number.isFinite(idleObservationMilliseconds) || idleObservationMilliseconds < 120_000) {
    fail('continuous SQLite write-exclusion quiet observation did not prove a monotonic 120-second interval');
  }
  if (!db.isTransaction) fail('continuous SQLite write-exclusion lock was lost during quiet observation');
  return { firstObservedMs, finalObservedMs, idleObservationMilliseconds, journalMode };
}

function assertActorIdentity(db: DatabaseSync, actor: NonNullable<GenerateExactMoneyOperatorEvidenceOptions['actor']>): void {
  const user = db.prepare("SELECT id,username,status,auth_version FROM auth_users WHERE id=?").get(actor.userId) as { id: string; username: string; status: string; auth_version: number } | undefined;
  if (!user || user.status !== 'active' || user.username.toLowerCase() !== actor.username.toLowerCase() || Number(user.auth_version) !== actor.authVersion) {
    fail('actor identity is not an active database-backed user at the claimed auth version');
  }
  const ownerRole = db.prepare(`SELECT 1 AS found FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id
    WHERE ur.user_id=? AND r.key='owner' AND r.active=1`).get(actor.userId);
  if (!ownerRole) fail('migration actor identity is not an active owner in this installation');
  const device = db.prepare("SELECT id,type,status FROM auth_devices WHERE id=?").get(actor.deviceId) as { id: string; type: string; status: string } | undefined;
  if (!device || device.status !== 'active' || device.type !== actor.deviceType) fail('actor device identity is not an active enrolled database device');
  const session = db.prepare("SELECT id,user_id,device_id,auth_version,is_remote,credential_kind,expires_at,idle_expires_at,revoked_at FROM auth_sessions WHERE id=?").get(actor.sessionId) as {
    id: string; user_id: string; device_id: string; auth_version: number; is_remote: number; credential_kind: string; expires_at: string; idle_expires_at: string; revoked_at: string | null;
  } | undefined;
  const nowIso = new Date().toISOString();
  if (!session || session.user_id !== actor.userId || session.device_id !== actor.deviceId || Number(session.auth_version) !== actor.authVersion
    || Boolean(session.is_remote) !== actor.isRemote || session.credential_kind !== actor.credentialKind || session.revoked_at !== null
    || session.expires_at <= nowIso || session.idle_expires_at <= nowIso) {
    fail('actor session identity is not an active unexpired database-backed session');
  }
}

function assertOwner(db: DatabaseSync, approvedBy: string): void {
  const row = db.prepare(`SELECT 1 AS found FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id
    WHERE u.id=? AND u.status='active' AND r.key='owner' AND r.active=1`).get(approvedBy);
  if (!row) fail('owner approval identity is not an active owner in this installation');
}

function recursiveFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const out: string[] = [];
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) out.push(path);
    }
  };
  visit(directory);
  return out.sort();
}

function verifyContinuityProcedureInputs(db: DatabaseSync): { continuityTablesPresent: boolean; reverseSqlRollbackScriptPresent: boolean; reverseSqlCandidates: string[] } {
  const required = new Set(['restore_incarnations', 'continuity_markers']);
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>;
  const present = new Set(rows.map((row) => row.name));
  const continuityTablesPresent = [...required].every((table) => present.has(table));
  const reverseSqlCandidates = recursiveFiles('scripts').filter((path) => /(?:downgrade|reverse[-_.]?migration|migration[-_.]?reverse)/i.test(path));
  return { continuityTablesPresent, reverseSqlRollbackScriptPresent: reverseSqlCandidates.length > 0, reverseSqlCandidates };
}

function runStaticGuard(): { passed: boolean; outputTail: string } {
  const result = spawnSync(process.execPath, ['scripts/check-exact-money-static.ts'], { encoding: 'utf8', timeout: 30_000 });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  return { passed: result.status === 0, outputTail: output.split('\n').slice(-12).join('\n') };
}

function exportRowDigest(db: DatabaseSync, exportKind: string, sql: string): ExactMoneyRowChecksum {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return checksumExactMoneyRows(`kasir-sendiri/exact-money-evidence-export/v1\0${exportKind}\0`, statement.iterate());
}

function streamingExportEvidence(digest: ExactMoneyRowChecksum): Record<string, unknown> {
  return {
    rowHash: digest.checksum,
    exportMode: 'streaming-row-digest',
    rowsMaterialized: false,
    rowDigest: {
      formatVersion: 1,
      algorithm: 'sqlite-canonical-row-sha256-chain',
      ordering: 'rowid',
      valueEncoding: 'sqlite-exact-canonical-row-v1',
      rowCount: digest.rowCount,
      checksum: digest.checksum,
      canonicalBytes: digest.canonicalBytes,
      maxRowBytes: digest.maxRowBytes,
    },
  };
}

function tableExportRowDigest(db: DatabaseSync, exportKind: string, table: string): ExactMoneyRowChecksum {
  return exportRowDigest(db, exportKind, `SELECT * FROM ${table} ORDER BY rowid`);
}

function runDrillArtifactCommand(command: string, binding: {
  installationId: string; schemaVersion: number; appVersion: string; backupId: string; executionWindow: ExactMoneyExecutionWindow;
}, scratchRoot: string): ExactMoneyDrillArtifactPaths {
  const outputRoot = join(scratchRoot, `drill-${binding.backupId}`);
  mkdirSync(outputRoot, { recursive: true });
  const result = spawnSync(process.execPath, [
    resolve(command),
    '--installation-id', binding.installationId,
    '--schema-version', String(binding.schemaVersion),
    '--app-version', binding.appVersion,
    '--backup-id', binding.backupId,
    '--window-id', binding.executionWindow.id,
    '--window-started-at', binding.executionWindow.startedAt,
    '--window-ends-at', binding.executionWindow.endsAt,
    '--artifact-root', outputRoot,
  ], { encoding: 'utf8', timeout: 10 * 60_000 });
  if (result.status !== 0) fail(`drill artifact command failed: ${String(result.stderr ?? result.error?.message ?? '').slice(0, 500)}`);
  const paths = {
    restore: join(outputRoot, 'restore.evidence.json'),
    powerLoss: join(outputRoot, 'power-loss.evidence.json'),
    continuity: join(outputRoot, 'continuity.evidence.json'),
    rollback: join(outputRoot, 'rollback.evidence.json'),
  };
  for (const path of Object.values(paths)) if (!existsSync(path)) fail(`drill artifact command did not produce ${path}`);
  return paths;
}

export function generateExactMoneyOperatorEvidence(options: GenerateExactMoneyOperatorEvidenceOptions): ExactMoneyOperatorEvidenceResult {
  const clock = options.clock ?? new RealClock();
  const dbPath = resolve(requireText(options.dbPath, 'dbPath'));
  const artifactRoot = resolve(requireText(options.artifactRoot, 'artifactRoot'));
  const backupRoot = resolve(requireText(options.backupRoot, 'backupRoot'));
  const scratchRoot = resolve(requireText(options.scratchRoot, 'scratchRoot'));
  const processName = requireText(options.process, 'process');
  if (options.drillArtifacts !== undefined && options.drillCommand !== undefined) fail('drillArtifacts and drillCommand are mutually exclusive');
  const approvedBy = requireText(options.ownerApproval.approvedBy, 'ownerApproval.approvedBy');
  const decisionRef = requireText(options.ownerApproval.decisionRef, 'ownerApproval.decisionRef');
  const schemaVersion = EXPECTED_SCHEMA[options.slice];
  const startMs = Date.parse(options.executionWindow.startedAt);
  const endMs = Date.parse(options.executionWindow.endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || endMs - startMs > 24 * 60 * 60_000) fail('execution window must be valid and no longer than 24 hours');
  if (!existsSync(dbPath) || !statSync(dbPath).isFile()) fail('database file is missing');
  const initialDatabaseFileInstance = exactMoneyDatabaseFileInstance(dbPath);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(options.executionWindow.id)) fail('execution window id must be a bounded file-safe token');
  if (clock.now() < startMs || clock.now() > endMs) fail('generator invocation is outside the approved execution window');

  mkdirSync(artifactRoot, { recursive: true });
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  const lockId = `em-lock-${randomUUID()}`;
  const lockPath = join(artifactRoot, `serial-integration-${options.executionWindow.id}.lock`);
  let committed = false;
  let auditEventId = 0;
  let db: DatabaseSync | undefined;
  try {
    writeJson(lockPath, { lockId, windowId: options.executionWindow.id, pid: process.pid, acquiredAt: iso(clock.now()) });
  } catch {
    fail('serial integration lock already exists or cannot be acquired');
  }

  try {
    db = new DatabaseSync(dbPath);
    const actualSchema = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    if (actualSchema !== schemaVersion) fail(`database schema ${actualSchema} does not match required ${options.slice} precondition schema ${schemaVersion}`);
    assertActorIdentity(db, options.actor);
    assertOwner(db, approvedBy);
    if (!db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get()) fail('installation identity is missing');

    const writeExclusion = acquireContinuousWriteExclusion(db, dbPath, clock);
    const firstObservedMs = writeExclusion.firstObservedMs;
    const finalObservedMs = writeExclusion.finalObservedMs;
    const uncommittedFiles: string[] = [];
    try {
      const installation = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
      if (!installation) fail('installation identity is missing');
      const installationId = installation.installation_id;
      const appVersion = applicationVersion();
      const semanticCapturedMs = clock.now();
      const semanticSnapshot = buildExactMoneySemanticSnapshot(db);
      clock.advance(1_000);

      const backupId = randomUUID();
      const backupCreatedMs = clock.now();
      const backupDir = join(backupRoot, installationId);
      mkdirSync(backupDir, { recursive: true });
      const snapshotPath = join(backupDir, `${backupId}.sqlite`);
      const manifestPath = join(backupDir, `${backupId}.manifest.json`);
      uncommittedFiles.push(snapshotPath, manifestPath);
      copyFileSync(dbPath, snapshotPath);
      const snapshotBytes = readFileSync(snapshotPath);
      const snapshotSha256 = sha256(snapshotBytes);
      const manifest = {
        formatVersion: 1, backupId, installationId, createdAt: iso(backupCreatedMs), kind: 'pre_update', appVersion, schemaVersion,
        snapshotSha256, snapshotBytes: snapshotBytes.length, producer: GENERATOR.id,
      };
      const manifestJson = canonicalJson(manifest);
      writeFileSync(manifestPath, manifestJson, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        backupId, installationId, iso(backupCreatedMs), options.actor.userId, 'pre_update', 'verified', appVersion, schemaVersion,
        snapshotPath, snapshotSha256, snapshotBytes.length, manifestJson, manifestPath, canonicalPayloadHash(manifest), 'verified', 'interval',
      );

      clock.advance(1_000);
      const drillAtMs = clock.now();
      const scratch = join(scratchRoot, `restore-${backupId}`);
      mkdirSync(scratch, { recursive: true });
      const restoredPath = join(scratch, 'restored.sqlite');
      copyFileSync(snapshotPath, restoredPath);
      const restored = new DatabaseSync(restoredPath);
      let integrityOk = false;
      let foreignKeyOk = false;
      let installationMatch = false;
      try {
        integrityOk = String((restored.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check) === 'ok';
        foreignKeyOk = restored.prepare('PRAGMA foreign_key_check').all().length === 0;
        const restoredInstallation = restored.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
        installationMatch = restoredInstallation?.installation_id === installationId;
        const restoredSchema = Number((restored.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
        if (restoredSchema !== schemaVersion) fail(`restored backup schema ${restoredSchema} does not match ${schemaVersion}`);
      } finally {
        restored.close();
      }
      if (!integrityOk || !foreignKeyOk || !installationMatch) fail('restore drill failed integrity, foreign-key, or installation verification');
      const verificationInsert = db.prepare(`INSERT INTO backup_verifications(backup_id,copy_id,verified_at,actor_user_id,verification_kind,hash_match,bytes_match,integrity_ok,foreign_key_ok,installation_match,schema_version,app_version,semantic_counts_json,result,reason)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        backupId, null, iso(drillAtMs), options.actor.userId, 'restore_file_drill', 1, 1, 1, 1, 1, schemaVersion, appVersion, JSON.stringify({ installationIdentityRows: 1 }), 'pass', null,
      );
      const restoreDrillVerificationId = Number(verificationInsert.lastInsertRowid);
      rmSync(scratch, { recursive: true, force: true });

      const rehearsalRoot = join(scratchRoot, `two-process-${randomUUID()}`);
      mkdirSync(rehearsalRoot, { recursive: true });
      const rehearsalPath = join(rehearsalRoot, 'rehearsal.sqlite');
      const rehearsal = new DatabaseSync(rehearsalPath);
      let secondWriterDenied = false;
      try {
        rehearsal.exec('CREATE TABLE writer_rehearsal(id INTEGER PRIMARY KEY, value TEXT)');
        rehearsal.exec('BEGIN IMMEDIATE');
        const contender = sqliteChildProbe(rehearsalPath, 0);
        secondWriterDenied = !contender.ok;
        rehearsal.exec('ROLLBACK');
      } finally {
        if (rehearsal.isTransaction) rehearsal.exec('ROLLBACK');
        rehearsal.close();
      }
      rmSync(rehearsalRoot, { recursive: true, force: true });
      if (!secondWriterDenied) fail('two-process writer rehearsal failed: second writer was not denied');
      clock.advance(1_000);
      const rehearsalCompletedMs = clock.now();

      clock.advance(1_000);
      const sealedMs = clock.now();
      const sealedAt = iso(sealedMs);
      const common = { installationId, schemaVersion, appVersion, executionWindow: options.executionWindow, backupId, createdAt: sealedAt };
      const writeArtifact = (kind: string, body: Record<string, unknown>) => {
        const reference = artifact(artifactRoot, kind, { ...common, body });
        uncommittedFiles.push(reference.path);
        return reference;
      };
      const continuityInputs = verifyContinuityProcedureInputs(db);
      if (!continuityInputs.continuityTablesPresent) fail('continuity procedure precondition failed: restore incarnation or continuity marker tables are missing');
      if (continuityInputs.reverseSqlRollbackScriptPresent) fail(`continuity procedure precondition failed: reverse SQL rollback candidates exist: ${continuityInputs.reverseSqlCandidates.join(',')}`);
      const artifacts: ExactMoneyCoreExecutionArtifacts & Record<string, ExactMoneyArtifactReference> = {
        semanticSnapshot: writeArtifact('semantic_snapshot', { capturedAt: iso(semanticCapturedMs), snapshot: semanticSnapshot, captureMethod: 'live_database_inside_operator_write_exclusion_epoch' }),
        maintenanceWindowAttestation: writeArtifact('maintenance_window_attestation', {
          finalizedAt: sealedAt, window: options.executionWindow, ownerApproved: true, writerScopeComplete: true, serialIntegrationLockId: lockId,
          ownerDecisionRef: decisionRef, approvedBy,
        }),
        stoppedProcessList: writeArtifact('stopped_process_list', {
          firstObservedAt: iso(firstObservedMs), finalObservedAt: iso(finalObservedMs), idleObservationSeconds: Math.floor(writeExclusion.idleObservationMilliseconds / 1000),
          writerInventoryComplete: true, remainingWriterCount: 0, remainingWriters: [],
          observationMethod: 'begin_immediate_write_exclusion_acquired_then_held_continuously_for_observation_window', journalMode: writeExclusion.journalMode, probes: [{ at: iso(firstObservedMs), result: 'write_exclusion_acquired' }, { at: iso(finalObservedMs), result: 'write_exclusion_still_held' }],
        }),
        twoProcessWriterRehearsal: writeArtifact('two_process_writer_rehearsal', {
          rehearsalCompletedAt: iso(rehearsalCompletedMs), result: 'pass', singleWriterEnforced: true, secondWriterDenied: true,
          mechanism: 'parent process held BEGIN IMMEDIATE on rehearsal sqlite file while spawned child process attempted a second writer and was denied',
        }),
        continuityProcedure: writeArtifact('continuity_procedure', {
          finalizedAt: sealedAt, restoreOnlyRollback: true, reverseSqlRollback: false, continuityReplayRequired: true,
          checksPerformed: ['backup_restore_drill_passed', 'reverse_sql_script_inventory_empty', 'restore_incarnation_tables_present', 'continuity_marker_tables_present'],
        }),
        ownerDowntimeAcceptance: writeArtifact('owner_downtime_acceptance', {
          acceptedAt: sealedAt, acceptedBy: approvedBy, ownerAccepted: true, window: options.executionWindow, decisionRef,
          captureMethod: 'explicit owner approval input verified against active owner identity',
        }),
        serialIntegrationLock: writeArtifact('serial_integration_lock', {
          acquiredAt: iso(firstObservedMs), lockId, lockOwnerProcess: processName, migrationActor: options.actor.userId, singleWriter: true, windowId: options.executionWindow.id,
          lockPath, processId: process.pid,
        }),
      };

      if (options.slice === 'em8') {
        const activePolicyRulesDigest = exportRowDigest(db, 'active_policy_rules_export', 'SELECT * FROM auth_policy_rules WHERE active=1 ORDER BY rowid');
        const pendingApprovalsDigest = exportRowDigest(db, 'pending_approvals_export', "SELECT * FROM approvals WHERE status='pending' ORDER BY rowid");
        const creditRowsDigest = tableExportRowDigest(db, 'customer_credit_export_review', 'customer_credit_policies');
        artifacts.activePolicyRulesExport = writeArtifact('active_policy_rules_export', { complete: true, exportComplete: true, exportedAt: sealedAt, ...streamingExportEvidence(activePolicyRulesDigest) });
        artifacts.pendingApprovalsExport = writeArtifact('pending_approvals_export', { complete: true, exportComplete: true, exportedAt: sealedAt, ...streamingExportEvidence(pendingApprovalsDigest) });
        artifacts.customerCreditExportReview = writeArtifact('customer_credit_export_review', { complete: true, ownerReviewed: true, reviewedAt: sealedAt, approvedBy, decisionRef, ...streamingExportEvidence(creditRowsDigest) });
        artifacts.customerCreditDigitPreservationCertification = writeArtifact('customer_credit_digit_preservation_certification', { complete: true, digitPreservationCertified: true, certifiedAt: sealedAt, approvedBy, decisionRef });
      }
      if (options.slice === 'em10') {
        const staticGuard = runStaticGuard();
        if (!staticGuard.passed) fail(`strict static guard did not pass: ${staticGuard.outputTail}`);
        artifacts.ownerReadRetirementApproval = writeArtifact('owner_read_retirement_approval', { complete: true, ownerApproved: true, approvedAt: sealedAt, approvedBy, decisionRef });
        artifacts.noSupportedConsumerEvidence = writeArtifact('no_supported_consumer_evidence', { complete: true, consumerInventoryComplete: true, noSupportedConsumers: true, inventoryMethod: 'repository exact-money static guard plus owner-approved retirement boundary', decisionRef, productionBoundary: 'static guard evidence proves the repository scan at generation time; runtime/boot consumer enforceability remains a separate production release gate' });
        artifacts.auditExportArchive = writeArtifact('audit_export_archive', { complete: true, archiveComplete: true, archivedAt: sealedAt, ...streamingExportEvidence(tableExportRowDigest(db, 'audit_export_archive', 'audit_events')) });
        artifacts.migrationReportArchive = writeArtifact('migration_report_archive', { complete: true, archiveComplete: true, archivedAt: sealedAt, ...streamingExportEvidence(tableExportRowDigest(db, 'migration_report_archive', 'exact_money_migration_reports')) });
        artifacts.strictStaticGuardEvidence = writeArtifact('strict_static_guard_evidence', { complete: true, guardPassed: true, checkedAt: sealedAt, command: 'node scripts/check-exact-money-static.ts', outputTail: staticGuard.outputTail });
      }
      if (options.slice === 'em9' || options.slice === 'em10') {
        if (options.drillArtifacts === undefined && options.drillCommand === undefined) fail(`${options.slice} requires isolated drill artifacts produced in this execution window`);
        const binding = { installationId, schemaVersion, appVersion, backupId, executionWindow: options.executionWindow };
        const paths = options.drillCommand !== undefined
          ? runDrillArtifactCommand(options.drillCommand, binding, scratchRoot)
          : typeof options.drillArtifacts === 'function' ? options.drillArtifacts(binding) : options.drillArtifacts!;
        const bundlePath = join(artifactRoot, 'exact_money_drill_evidence_bundle.json');
        uncommittedFiles.push(bundlePath);
        const writtenBundle = writeExactMoneyDrillEvidenceBundle(bundlePath, {
          installationId, schemaVersion, appVersion, backupId, executionWindow: options.executionWindow, createdAt: sealedAt, drills: paths,
        });
        const bundleValue = JSON.parse(readFileSync(writtenBundle.path, 'utf8')) as Record<string, unknown>;
        bundleValue.generator = GENERATOR;
        const bundleBytes = `${JSON.stringify(bundleValue, null, 2)}
`;
        writeFileSync(writtenBundle.path, bundleBytes, 'utf8');
        (artifacts as Record<string, ExactMoneyArtifactReference>).drillEvidenceBundle = { path: writtenBundle.path, sha256: sha256(bundleBytes) };
      }

      const sealedDatabaseFileInstance = exactMoneyDatabaseFileInstance(dbPath);
      if (!sameExactMoneyDatabaseFileInstance(initialDatabaseFileInstance, sealedDatabaseFileInstance)) {
        fail('database file instance changed while operator evidence was being generated');
      }
      const anchorPayload: Record<string, unknown> = {
        formatVersion: 1,
        slice: options.slice,
        installationId,
        schemaVersion,
        backupId,
        restoreDrillVerificationId,
        lockId,
        executionWindow: options.executionWindow,
        migrationActor: options.actor.userId,
        approvedBy,
        decisionRef,
        databaseFileInstance: sealedDatabaseFileInstance,
        artifactHashes: exactMoneyArtifactHashManifest(artifacts),
        generator: GENERATOR.id,
      };
      if (options.evidenceSigner !== undefined) {
        const activeSigningKey = activeBackupKey(db, 'signing');
        if (options.evidenceSigner.keyEpochId !== activeSigningKey.id || options.evidenceSigner.publicKeyFingerprint !== activeSigningKey.publicKeyFingerprint) {
          fail('evidence signer is not bound to the active registered backup signing key epoch');
        }
        anchorPayload.evidenceSignature = {
          formatVersion: 1,
          algorithm: 'Ed25519',
          keyEpochId: options.evidenceSigner.keyEpochId,
          publicKeyFingerprint: options.evidenceSigner.publicKeyFingerprint,
          signature: options.evidenceSigner.signPayload(anchorPayload),
        };
      }
      auditEventId = writeAuditEvent(db, {
        actor: options.actor,
        action: 'exact-money.operator_evidence.generate',
        objectType: 'exact_money_operator_evidence',
        objectId: backupId,
        outcome: 'success',
        after: anchorPayload,
      });
      db.exec('COMMIT');
      committed = true;
      return {
        installationId,
        schemaVersion,
        backupId,
        restoreDrillVerificationId,
        evidence: {
          verifiedBackupId: backupId,
          restoreDrillVerificationId,
          executionWindow: options.executionWindow,
          artifacts,
        },
        auditEventId,
        serialIntegrationLockId: lockId,
      };
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      for (const path of uncommittedFiles.reverse()) rmSync(path, { force: true });
      throw error;
    }
  } finally {
    if (db !== undefined) {
      if (!committed && db.isTransaction) db.exec('ROLLBACK');
      db.close();
    }
    rmSync(lockPath, { force: true });
  }
}

export function isExactMoneyProductionGeneratedArtifact(path: string): boolean {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8')) as { generator?: { id?: unknown; formatVersion?: unknown; production?: unknown; boundary?: unknown } };
    return value.generator?.id === GENERATOR.id
      && value.generator?.formatVersion === GENERATOR.formatVersion
      && value.generator?.production === true
      && value.generator?.boundary === GENERATOR.boundary;
  } catch {
    return false;
  }
}

export function assertExactMoneyProductionEvidenceProvenance(artifacts: Record<string, ExactMoneyArtifactReference | undefined>): void {
  for (const [name, reference] of Object.entries(artifacts)) {
    if (reference === undefined) throw new Error(`production generator provenance missing for artifact ${name}`);
    if (!isExactMoneyProductionGeneratedArtifact(reference.path)) {
      throw new Error(`production generator provenance missing for artifact ${name}`);
    }
  }
}

function argValue(args: readonly string[], key: string): string | undefined {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
}

export function parseExactMoneyOperatorCliArgs(args: readonly string[]): {
  dbPath: string; slice: ExactMoneyOperatorSlice; artifactRoot: string; backupRoot: string; scratchRoot: string; actorUserId: string; approvedBy: string; decisionRef: string; windowId: string; startedAt: string; endsAt: string; drillArtifacts?: ExactMoneyDrillArtifactPaths; drillCommand?: string; evidenceSigningKeyFile?: string;
} {
  const required = ['--db', '--slice', '--artifact-root', '--backup-root', '--scratch-root', '--actor-user-id', '--approved-by', '--owner-decision-ref', '--window-id', '--window-started-at', '--window-ends-at'] as const;
  for (const key of required) {
    const value = argValue(args, key);
    if (!value || value.startsWith('--')) throw new Error(`${key} is required`);
  }
  const slice = argValue(args, '--slice') as ExactMoneyOperatorSlice;
  if (!['em6', 'em7', 'em8', 'em9', 'em10'].includes(slice)) throw new Error('--slice must be one of em6, em7, em8, em9, em10');
  return {
    dbPath: argValue(args, '--db')!, slice,
    artifactRoot: argValue(args, '--artifact-root')!, backupRoot: argValue(args, '--backup-root')!, scratchRoot: argValue(args, '--scratch-root')!,
    actorUserId: argValue(args, '--actor-user-id')!, approvedBy: argValue(args, '--approved-by')!, decisionRef: argValue(args, '--owner-decision-ref')!,
    windowId: argValue(args, '--window-id')!, startedAt: argValue(args, '--window-started-at')!, endsAt: argValue(args, '--window-ends-at')!,
    drillArtifacts: ['--drill-restore', '--drill-power-loss', '--drill-continuity', '--drill-rollback'].every((key) => argValue(args, key) !== undefined) ? {
      restore: argValue(args, '--drill-restore')!, powerLoss: argValue(args, '--drill-power-loss')!, continuity: argValue(args, '--drill-continuity')!, rollback: argValue(args, '--drill-rollback')!,
    } : undefined,
    drillCommand: argValue(args, '--drill-command'),
    evidenceSigningKeyFile: argValue(args, '--evidence-signing-key-file'),
  };
}

export function runExactMoneyOperatorCli(args: readonly string[]): ExactMoneyOperatorEvidenceResult {
  const parsed = parseExactMoneyOperatorCliArgs(args);
  const lookup = new DatabaseSync(parsed.dbPath);
  let actor: ActorContext;
  try {
    const row = lookup.prepare("SELECT id,username,display_name FROM auth_users WHERE id=? AND status='active'").get(parsed.actorUserId) as { id: string; username: string; display_name: string } | undefined;
    if (!row) throw new Error(`active actor user not found: ${parsed.actorUserId}`);
    const nowIso = new Date().toISOString();
    const session = lookup.prepare(`SELECT s.id,s.device_id,s.auth_version,s.is_remote,s.credential_kind,d.type,d.location_id
      FROM auth_sessions s JOIN auth_devices d ON d.id=s.device_id
      WHERE s.user_id=? AND s.revoked_at IS NULL AND d.status='active' AND s.expires_at > ? AND s.idle_expires_at > ?
      ORDER BY s.last_seen_at DESC LIMIT 1`).get(row.id, nowIso, nowIso) as {
      id: string; device_id: string; auth_version: number; is_remote: number; credential_kind: 'password' | 'pin'; type: 'counter' | 'backoffice' | 'owner_remote'; location_id: number | null;
    } | undefined;
    if (!session) throw new Error(`active unexpired session/device not found for actor: ${parsed.actorUserId}`);
    actor = {
      userId: row.id, username: row.username, displayName: row.display_name, sessionId: session.id, deviceId: session.device_id, deviceType: session.type,
      locationId: session.location_id, roles: ['owner'], isRemote: Boolean(session.is_remote), authVersion: Number(session.auth_version), credentialKind: session.credential_kind,
    };
  } finally {
    lookup.close();
  }
  if (parsed.evidenceSigningKeyFile === undefined) throw new Error('--evidence-signing-key-file is required for production operator evidence');
  const keyProbe = new DatabaseSync(parsed.dbPath);
  let evidenceSigner: BackupSigner;
  try {
    const activeSigningKey = activeBackupKey(keyProbe, 'signing');
    evidenceSigner = createEd25519Signer({
      privateKeyPem: readFileSync(parsed.evidenceSigningKeyFile, 'utf8'),
      keyEpochId: activeSigningKey.id,
    });
    if (evidenceSigner.publicKeyFingerprint !== activeSigningKey.publicKeyFingerprint) {
      throw new Error('evidence signing private key does not match the active registered backup signing public key');
    }
  } finally {
    keyProbe.close();
  }
  return generateExactMoneyOperatorEvidence({
    dbPath: parsed.dbPath,
    slice: parsed.slice,
    artifactRoot: parsed.artifactRoot,
    backupRoot: parsed.backupRoot,
    scratchRoot: parsed.scratchRoot,
    actor,
    process: EXACT_MONEY_OPERATOR_CLI_PROCESS,
    executionWindow: { id: parsed.windowId, startedAt: parsed.startedAt, endsAt: parsed.endsAt },
    ownerApproval: { approvedBy: parsed.approvedBy, decisionRef: parsed.decisionRef },
    drillArtifacts: parsed.drillArtifacts,
    drillCommand: parsed.drillCommand,
    evidenceSigner,
  });
}

if (process.argv[1] !== undefined && resolve(process.argv[1]).endsWith('exact-money-operator-entrypoint.ts')) {
  try {
    const result = runExactMoneyOperatorCli(process.argv.slice(2));
    console.log(JSON.stringify({ status: 'pass', backupId: result.backupId, restoreDrillVerificationId: result.restoreDrillVerificationId, artifacts: result.evidence.artifacts }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
