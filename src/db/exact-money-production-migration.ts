import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDurableKasirDatabase } from './durability.ts';
import { assertExactMoneyProductionEvidenceProvenance, EXACT_MONEY_OPERATOR_CLI_PROCESS } from './exact-money-operator-entrypoint.ts';
import { sha256Canonical } from './exact-money-conversion.ts';
import { applicationVersion } from '../lib/app-meta.ts';
export { EXACT_MONEY_PROVENANCE_THREAT_MODEL } from './exact-money-operator-entrypoint.ts';
import { runExactMoneyEm6Migration } from './exact-money-em6-migration.ts';
import { EXACT_MONEY_EM7_SCHEMA_VERSION, runExactMoneyEm7Migration } from './exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration, type ExactMoneyEm8ApprovalTransition, type ExactMoneyEm8PolicyMapping } from './exact-money-credit-policy-migration.ts';
import { EXACT_MONEY_EM9_SCHEMA_VERSION, activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from './exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from './exact-money-em10-retirement.ts';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from './exact-money-precondition-artifacts.ts';
import type { ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import { assertExactMoneyEvidenceTrustAnchor } from './exact-money-trust-anchor.ts';
import { exactMoneyDatabaseFileInstance } from './exact-money-database-file-instance.ts';

type Row = Record<string, unknown>;
type ArtifactMap = ExactMoneyCoreExecutionArtifacts & Record<string, ExactMoneyArtifactReference | undefined>;

type EvidenceStep = 'em6-migrate' | 'em7-migrate' | 'em8-migrate' | 'em9-activate' | 'em10-retire';
type ControlStep = 'em9-control-ddl' | 'em10-control-ddl';
type Step = EvidenceStep | ControlStep;

function fail(message: string): never {
  throw new Error(`exact-money production migration failed: ${message}`);
}

function argValue(args: readonly string[], key: string): string | undefined {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
}

function need(args: readonly string[], key: string): string {
  const value = argValue(args, key);
  if (!value || value.startsWith('--')) fail(`${key} is required`);
  return value;
}

function needHash(args: readonly string[], key: string): string {
  const value = need(args, key);
  if (!/^[a-f0-9]{64}$/.test(value)) fail(`${key} must be lowercase sha256 hex`);
  return value;
}

function readJsonArray(path: string, label: string): unknown[] {
  const parsed = JSON.parse(readFileSync(resolve(path), 'utf8')) as unknown;
  if (!Array.isArray(parsed)) fail(`${label} must be a JSON array`);
  return parsed;
}

function readJsonObject(path: string, label: string): Row {
  const parsed = JSON.parse(readFileSync(resolve(path), 'utf8')) as unknown;
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) fail(`${label} must be a JSON object`);
  return parsed as Row;
}

function artifactKey(file: string): string {
  const base = file.replace(/\.json$/, '');
  if (base === 'exact_money_drill_evidence_bundle') return 'drillEvidenceBundle';
  return base.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function loadArtifacts(root: string): ArtifactMap {
  const artifacts: Record<string, ExactMoneyArtifactReference> = {};
  for (const file of readdirSync(root).filter((name) => name.endsWith('.json')).sort()) {
    const path = resolve(root, file);
    artifacts[artifactKey(file)] = { path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') };
  }
  assertExactMoneyProductionEvidenceProvenance(artifacts);
  if (artifacts.semanticSnapshot === undefined || artifacts.serialIntegrationLock === undefined) fail('canonical artifact set is incomplete');
  return artifacts as ArtifactMap;
}

function executionWindow(value: unknown): ExactMoneyExecutionWindow {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('semantic snapshot does not bind an execution window');
  const row = value as Row;
  if (typeof row.id !== 'string' || typeof row.startedAt !== 'string' || typeof row.endsAt !== 'string') fail('semantic snapshot execution window is malformed');
  return { id: row.id, startedAt: row.startedAt, endsAt: row.endsAt };
}

function schemaVersion(db: { prepare(sql: string): { get(): unknown } }): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

type ProductionDatabase = ReturnType<typeof openDurableKasirDatabase>['db'];

interface ProductionEvidenceBoundary {
  readonly artifacts: ArtifactMap;
  readonly actor: string;
  readonly installationId: string;
  readonly artifactSchemaVersion: number;
  readonly appVersion: string;
  readonly verifiedBackupId: string;
  readonly backupCreatedAt: string;
  readonly restoreDrillVerificationId: number;
  readonly drillVerifiedAt: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
}

function assertCurrentExecutionWindow(window: ExactMoneyExecutionWindow): { readonly startedAt: number; readonly endsAt: number } {
  const startedAt = Date.parse(window.startedAt);
  const endsAt = Date.parse(window.endsAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || endsAt <= startedAt) fail('artifact execution window is malformed');
  const now = Date.now();
  if (now < startedAt || now > endsAt) fail('artifact execution window is not active for this migration invocation');
  return { startedAt, endsAt };
}

function assertActiveOwnerWithSession(db: ProductionDatabase, actor: string): void {
  const owner = db.prepare(`SELECT 1 AS found FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id
    WHERE u.id=? AND u.status='active' AND r.key='owner' AND r.active=1`).get(actor);
  if (!owner) fail('migration actor is not an active owner in this installation');
  const nowIso = new Date().toISOString();
  const session = db.prepare(`SELECT 1 AS found FROM auth_sessions s JOIN auth_devices d ON d.id=s.device_id
    WHERE s.user_id=? AND s.revoked_at IS NULL AND d.status='active' AND s.expires_at > ? AND s.idle_expires_at > ? LIMIT 1`).get(actor, nowIso, nowIso);
  if (!session) fail('migration actor does not have an active unexpired session on an active device');
}

function loadProductionEvidenceBoundary(db: ProductionDatabase, dbPath: string, args: readonly string[], requestedActor: string | undefined): ProductionEvidenceBoundary {
  const artifacts = loadArtifacts(resolve(need(args, '--artifact-root')));
  const requiredCore = ['maintenanceWindowAttestation', 'stoppedProcessList', 'twoProcessWriterRehearsal', 'continuityProcedure', 'ownerDowntimeAcceptance', 'serialIntegrationLock'] as const;
  for (const key of requiredCore) if (artifacts[key] === undefined) fail(`canonical artifact ${key} is incomplete`);
  const semanticArtifact = readJsonObject(artifacts.semanticSnapshot.path, 'semantic snapshot artifact');
  const serialLockArtifact = readJsonObject(artifacts.serialIntegrationLock.path, 'serial integration lock artifact');
  const serialBody = serialLockArtifact.body as Row | undefined;
  const actor = serialBody?.migrationActor;
  if (typeof actor !== 'string' || actor.length === 0) fail('serial integration lock artifact does not bind a migration actor');
  if (requestedActor !== undefined && requestedActor !== actor) fail('--actor-user-id does not match the artifact-bound migration actor');
  if (serialBody?.lockOwnerProcess !== EXACT_MONEY_OPERATOR_CLI_PROCESS) {
    fail('serial integration lock was not acquired through the operator evidence CLI');
  }
  assertActiveOwnerWithSession(db, actor);

  const installation = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (!installation?.installation_id) fail('installation identity is missing');
  if (semanticArtifact.installationId !== installation.installation_id) fail('semantic snapshot artifact is not installation-bound');
  if (typeof semanticArtifact.schemaVersion !== 'number') fail('semantic snapshot artifact does not bind a schema version');
  const artifactSchemaVersion = semanticArtifact.schemaVersion;
  if (typeof semanticArtifact.appVersion !== 'string' || semanticArtifact.appVersion !== applicationVersion()) fail('semantic snapshot artifact is not schema/app-bound to this application version');
  const window = executionWindow(semanticArtifact.executionWindow);
  const windowMs = assertCurrentExecutionWindow(window);
  if (serialBody?.windowId !== window.id) fail('serial integration lock is not bound to the semantic snapshot execution window');

  const verifiedBackupId = semanticArtifact.backupId;
  if (typeof verifiedBackupId !== 'string' || verifiedBackupId.length === 0) fail('semantic snapshot artifact does not bind a verified backup');
  const backup = db.prepare('SELECT installation_id, created_at, status, authenticity_status, schema_version, app_version FROM backup_inventory WHERE id=?').get(verifiedBackupId) as
    { installation_id: string; created_at: string; status: string; authenticity_status: string; schema_version: number; app_version: string } | undefined;
  if (!backup || backup.status !== 'verified' || backup.authenticity_status !== 'verified') fail('verified authentic backup evidence is missing for the artifact-bound backup');
  if (backup.installation_id !== installation.installation_id) fail('backup evidence is not installation-bound');
  if (backup.schema_version !== artifactSchemaVersion || backup.app_version !== applicationVersion()) fail('backup evidence is not schema/app-bound to the artifact package');
  const drillRow = db.prepare(`SELECT id, verified_at, integrity_ok, foreign_key_ok, installation_match, schema_version, app_version FROM backup_verifications
    WHERE backup_id=? AND verification_kind='restore_file_drill' AND result='pass' ORDER BY id DESC LIMIT 1`).get(verifiedBackupId) as
    { id: number; verified_at: string; integrity_ok: number; foreign_key_ok: number; installation_match: number; schema_version: number; app_version: string } | undefined;
  if (drillRow === undefined || !Number.isSafeInteger(Number(drillRow.id)) || Number(drillRow.id) < 1) fail('no valid passing restore-file drill verification is durable for the artifact-bound backup');
  if (drillRow.integrity_ok !== 1 || drillRow.foreign_key_ok !== 1 || drillRow.installation_match !== 1) fail('restore-file drill verification is not a valid passing installation-bound drill');
  if (drillRow.schema_version !== artifactSchemaVersion || drillRow.app_version !== backup.app_version) fail('restore-file drill is not schema/app-bound to the artifact package');
  const backupCreatedAt = Date.parse(backup.created_at);
  const drillVerifiedAt = Date.parse(drillRow.verified_at);
  if (!Number.isFinite(backupCreatedAt) || backupCreatedAt < windowMs.startedAt || backupCreatedAt > windowMs.endsAt) fail('artifact-bound backup was not created inside the execution window');
  if (!Number.isFinite(drillVerifiedAt) || drillVerifiedAt < windowMs.startedAt || drillVerifiedAt > windowMs.endsAt) fail('artifact-bound restore drill was not verified inside the execution window');
  if (drillVerifiedAt < backupCreatedAt) fail('artifact-bound restore drill is not fresh for the verified backup');

  assertExactMoneyEvidenceTrustAnchor(db, {
    backupId: verifiedBackupId,
    installationId: installation.installation_id,
    schemaVersion: artifactSchemaVersion,
    restoreDrillVerificationId: Number(drillRow.id),
    executionWindow: window,
    actor,
    databaseFileInstance: exactMoneyDatabaseFileInstance(dbPath),
    artifacts,
    trustedEvidenceSigningKeyFingerprint: need(args, '--trusted-evidence-signing-key-fingerprint'),
  });

  return {
    artifacts,
    actor,
    installationId: installation.installation_id,
    artifactSchemaVersion,
    appVersion: backup.app_version,
    verifiedBackupId,
    backupCreatedAt: backup.created_at,
    restoreDrillVerificationId: Number(drillRow.id),
    drillVerifiedAt: drillRow.verified_at,
    executionWindow: window,
  };
}

const CORE_ARTIFACT_HASH_FIELDS = [
  ['semanticSnapshot', 'semantic_snapshot'],
  ['maintenanceWindowAttestation', 'maintenance_window_attestation'],
  ['stoppedProcessList', 'stopped_process_list'],
  ['twoProcessWriterRehearsal', 'two_process_writer_rehearsal'],
  ['continuityProcedure', 'continuity_procedure'],
  ['ownerDowntimeAcceptance', 'owner_downtime_acceptance'],
  ['serialIntegrationLock', 'serial_integration_lock'],
] as const;

function requiredArtifactHash(artifacts: ArtifactMap, field: string, label: string): string {
  const reference = artifacts[field];
  if (reference === undefined) fail(`${label} artifact package is incomplete; missing ${field}`);
  return reference.sha256;
}

function recomputeControlPreconditionEvidenceHash(step: ControlStep, evidence: ProductionEvidenceBoundary, evidencePredecessorReportHash: string, extraArtifactFields: readonly string[]): string {
  const artifactHashes: Record<string, string> = {};
  for (const [field, hashKey] of CORE_ARTIFACT_HASH_FIELDS) {
    artifactHashes[hashKey] = requiredArtifactHash(evidence.artifacts, field, step);
  }
  const saleSplitOwnerCorrections = evidence.artifacts.saleSplitOwnerCorrections;
  if (saleSplitOwnerCorrections !== undefined) artifactHashes.sale_split_owner_corrections = saleSplitOwnerCorrections.sha256;
  const corePreconditionEvidenceHash = sha256Canonical({
    formatVersion: 1,
    installationId: evidence.installationId,
    schemaVersion: evidence.artifactSchemaVersion,
    appVersion: evidence.appVersion,
    executionWindow: evidence.executionWindow,
    verifiedBackupId: evidence.verifiedBackupId,
    backupCreatedAt: evidence.backupCreatedAt,
    restoreDrillVerificationId: evidence.restoreDrillVerificationId,
    drillVerifiedAt: evidence.drillVerifiedAt,
    artifactHashes,
    em6ReportHash: evidencePredecessorReportHash,
  });
  const extraArtifactHashes: Record<string, string> = {};
  for (const field of extraArtifactFields) {
    extraArtifactHashes[field] = requiredArtifactHash(evidence.artifacts, field, step);
  }
  return sha256Canonical({
    formatVersion: 2,
    corePreconditionEvidenceHash,
    extraArtifactHashes,
    predecessorReportHash: evidencePredecessorReportHash,
  });
}

function assertControlArtifactPackage(step: ControlStep, evidence: ProductionEvidenceBoundary, db: ProductionDatabase, controlPredecessorHash: string): void {
  const expected = step === 'em9-control-ddl'
    ? {
      schemaVersion: EXACT_MONEY_EM7_SCHEMA_VERSION,
      label: 'EM-8 artifact',
      artifacts: ['activePolicyRulesExport', 'pendingApprovalsExport', 'customerCreditExportReview', 'customerCreditDigitPreservationCertification'],
    }
    : {
      schemaVersion: EXACT_MONEY_EM9_SCHEMA_VERSION,
      label: 'EM-9 activation evidence artifact',
      artifacts: ['drillEvidenceBundle'],
    };
  if (evidence.artifactSchemaVersion !== expected.schemaVersion) {
    fail(`${step} requires the ${expected.label} package bound to lane-local schema ${expected.schemaVersion}`);
  }
  for (const key of expected.artifacts) {
    if (evidence.artifacts[key] === undefined) fail(`${step} requires a complete ${expected.label} package; missing ${key}`);
  }

  let committedEvidenceHash: string | undefined;
  let evidencePredecessorReportHash: string | undefined;
  if (step === 'em9-control-ddl') {
    const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string } | undefined;
    const em8 = db.prepare("SELECT report_hash, precondition_evidence_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as
      { report_hash: string; precondition_evidence_hash: string } | undefined;
    if (em8?.report_hash !== controlPredecessorHash) fail('supplied EM-8 report hash does not match durable evidence');
    if (em7?.report_hash === undefined) fail('EM-7 predecessor report is missing for EM-8 evidence binding');
    committedEvidenceHash = em8.precondition_evidence_hash;
    evidencePredecessorReportHash = em7.report_hash;
  } else {
    const em8 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as { report_hash: string } | undefined;
    const activation = db.prepare('SELECT precondition_evidence_hash FROM exact_money_em9_activation_reports WHERE report_hash=?').get(controlPredecessorHash) as
      { precondition_evidence_hash: string } | undefined;
    if (activation === undefined) fail('supplied EM-9 activation report hash does not match durable evidence');
    if (em8?.report_hash === undefined) fail('EM-8 predecessor report is missing for EM-9 activation evidence binding');
    committedEvidenceHash = activation.precondition_evidence_hash;
    evidencePredecessorReportHash = em8.report_hash;
  }
  const actualEvidenceHash = recomputeControlPreconditionEvidenceHash(step, evidence, evidencePredecessorReportHash, expected.artifacts);
  if (actualEvidenceHash !== committedEvidenceHash) {
    fail(`${step} artifact root is not the predecessor evidence package committed by the predecessor report`);
  }
}

function usage(): never {
  fail(`usage: --step em6-migrate|em7-migrate|em8-migrate|em9-control-ddl|em9-activate|em10-control-ddl|em10-retire --db PATH [--artifact-root PATH] [--predecessor-hash HEX] [--mapping-file PATH] [--transition-file PATH] [--actor-user-id ID] --trusted-evidence-signing-key-fingerprint HEX

Production migration uses two CLIs with separate roles:
  1. node src/db/exact-money-operator-entrypoint.ts generates the owner-bound artifact root, fresh backup, and restore-drill evidence only; it does not run migration DDL.
  2. node src/db/exact-money-production-migration.ts consumes that artifact root and is the only packaged migration executor.

Use a distinct --artifact-root for each evidence slice (for example artifacts-em6, artifacts-em7, artifacts-em8, and artifacts-em9). Artifact files are immutable evidence and must not be overwritten. --trusted-evidence-signing-key-fingerprint must be the SHA-256 fingerprint read from the owner-controlled backup signing-key custody record, not copied from the artifact root or database being verified.

Control-DDL artifact roots are predecessor evidence packages, not fresh same-schema evidence:
  em9-control-ddl: after em8-migrate and before em9-activate, use the same EM-8 artifact package generated on schema 902 whose evidence hash is committed in the EM-8 migration report.
  em10-control-ddl: after em9-activate and before em10-retire, use the same EM-9 activation artifact package generated on schema 904 whose evidence hash is committed in the EM-9 activation report.

For control DDL, --actor-user-id is required and must match the artifact-bound migration actor. That actor must be an active owner with an active unexpired session on an active device. Serial-lock ownership is the owner actor plus installation plus execution window, not the literal migration process name; the artifact must still show acquisition through the operator evidence CLI. If canonical validation rejects owner/installation/window/evidence-acquisition binding, stop and escalate; do not edit artifact JSON or hashes, create an ad-hoc wrapper, or otherwise bypass the gate.`);
}

export function runExactMoneyProductionMigrationCli(args: readonly string[]): void {
  const step = argValue(args, '--step') as Step | undefined;
  const evidenceSteps: readonly Step[] = ['em6-migrate', 'em7-migrate', 'em8-migrate', 'em9-activate', 'em10-retire'];
  const controlSteps: readonly Step[] = ['em9-control-ddl', 'em10-control-ddl'];
  if (step === undefined || ![...evidenceSteps, ...controlSteps].includes(step)) usage();
  const dbPath = resolve(need(args, '--db'));
  const requestedActor = argValue(args, '--actor-user-id');
  const processName = 'exact-money-production-migration-cli';
  const handle = openDurableKasirDatabase(dbPath);
  const printAndClose = (output: Row): void => {
    try {
      console.log(JSON.stringify({ status: 'pass', schemaVersion: schemaVersion(handle.db), ...output }, null, 2));
    } finally {
      handle.close();
    }
  };
  try {
    const boundary = loadProductionEvidenceBoundary(handle.db, dbPath, args, requestedActor);
    const { artifacts, actor } = boundary;
    const evidence = {
      verifiedBackupId: boundary.verifiedBackupId,
      restoreDrillVerificationId: boundary.restoreDrillVerificationId,
      executionWindow: boundary.executionWindow,
      artifacts,
    };

    if (controlSteps.includes(step)) {
      need(args, '--actor-user-id');
      const predecessorHash = needHash(args, '--predecessor-hash');
      assertControlArtifactPackage(step as ControlStep, boundary, handle.db, predecessorHash);
      if (step === 'em9-control-ddl') {
        runExactMoneyEm9CutoverMigration(handle.db, { actor, process: processName, em8ReportHash: predecessorHash });
        printAndClose({ step, actor, controlState: 'em9-dormant-created' });
      } else {
        runExactMoneyEm10RetirementMigration(handle.db, { actor, process: processName, em9ActivationReportHash: predecessorHash });
        printAndClose({ step, actor, controlState: 'em10-dormant-created' });
      }
      return;
    }

    if (step === 'em6-migrate') {
      const report = runExactMoneyEm6Migration(handle.db, {
        actor,
        process: processName,
        preconditions: evidence,
      });
      printAndClose({ step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === 'em7-migrate') {
      const report = runExactMoneyEm7Migration(handle.db, { actor, process: processName, preconditions: { ...evidence, em6ReportHash: needHash(args, '--predecessor-hash') } });
      printAndClose({ step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === 'em8-migrate') {
      const report = runExactMoneyEm8Migration(handle.db, {
        actor,
        process: processName,
        preconditions: { ...evidence, em7ReportHash: needHash(args, '--predecessor-hash') },
        policyMappings: readJsonArray(need(args, '--mapping-file'), 'policy mapping file') as ExactMoneyEm8PolicyMapping[],
        approvalTransitions: readJsonArray(need(args, '--transition-file'), 'approval transition file') as ExactMoneyEm8ApprovalTransition[],
      });
      printAndClose({ step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === 'em9-activate') {
      const report = activateExactMoneyAuthority(handle.db, { actor, process: processName, preconditions: { ...evidence, em8ReportHash: needHash(args, '--predecessor-hash') } });
      printAndClose({ step, activationReportHash: report.checksum, reportStatus: report.status });
    } else {
      const report = executeExactMoneyEm10Retirement(handle.db, { actor, process: processName, preconditions: { ...evidence, em9ActivationReportHash: needHash(args, '--predecessor-hash') } });
      printAndClose({ step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    }
  } catch (error) {
    try {
      handle.close();
    } catch {
    }
    throw error;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]).endsWith('exact-money-production-migration.ts')) {
  try {
    runExactMoneyProductionMigrationCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
