import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from '../db/exact-money-precondition-artifacts.ts';

export const EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND = 'exact_money_drill_evidence_bundle';
export const EXACT_MONEY_DRILL_EVIDENCE_MAX_BYTES = 1024 * 1024;

type Row = Record<string, unknown>;

export interface ExactMoneyDrillMigrationBinding {
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
}

export interface ExactMoneyDrillEvidenceValidationContext extends ExactMoneyDrillMigrationBinding {
  readonly drillMs: number;
}

export interface ExactMoneyDrillArtifactPaths {
  readonly restore: string;
  readonly powerLoss: string;
  readonly continuity: string;
  readonly rollback: string;
}

function fail(message: string): never {
  throw new Error(`exact-money drill evidence bundle failed: ${message}`);
}

function object(value: unknown, label: string): Row {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value as Row;
}

function stringValue(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) fail(`${label} must be a non-empty string`);
  return value;
}

function sha256File(path: string, label: string): { hash: string; bytes: Buffer } {
  if (!isAbsolute(path)) fail(`${label} path must be absolute`);
  let bytes: Buffer;
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > EXACT_MONEY_DRILL_EVIDENCE_MAX_BYTES) fail(`${label} must be a regular file within the size budget`);
    bytes = readFileSync(path);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('exact-money drill evidence bundle failed:')) throw error;
    fail(`${label} cannot be read`);
  }
  return { hash: createHash('sha256').update(bytes).digest('hex'), bytes };
}

function isoMs(value: unknown, label: string): number {
  const ms = Date.parse(stringValue(value, label));
  if (!Number.isFinite(ms)) fail(`${label} must be a valid ISO timestamp`);
  return ms;
}

function sameWindow(value: unknown, expected: ExactMoneyExecutionWindow, label: string): void {
  const row = object(value, label);
  if (row.id !== expected.id || row.startedAt !== expected.startedAt || row.endsAt !== expected.endsAt) {
    fail(`${label} does not match the approved execution window exactly`);
  }
}

export function writeExactMoneyDrillEvidenceBundle(outputPath: string, input: ExactMoneyDrillMigrationBinding & {
  readonly createdAt: string;
  readonly drills: ExactMoneyDrillArtifactPaths;
}): ExactMoneyArtifactReference {
  const drills = Object.fromEntries(Object.entries(input.drills).map(([field, path]) => {
    const artifact = sha256File(path, `drill artifact ${field}`);
    return [field, { path, sha256: artifact.hash }];
  }));
  const artifact = {
    formatVersion: 1,
    artifactKind: EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND,
    installationId: input.installationId,
    schemaVersion: input.schemaVersion,
    appVersion: input.appVersion,
    executionWindow: input.executionWindow,
    backupId: input.backupId,
    createdAt: input.createdAt,
    body: {
      complete: true,
      drills,
    },
  };
  const bytes = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, bytes, 'utf8');
  return { path: outputPath, sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') };
}

function passed(value: unknown): boolean {
  return value === true || value === 'pass' || value === 'proved' || value === 'proven';
}

function validateSemanticEvidence(drill: string, evidence: Row): void {
  if (drill === 'restore') {
    const semantic = object(evidence.semanticEquality, 'restore drill semanticEquality');
    const protectedDrill = object(evidence.protectedDrill, 'restore drill protectedDrill');
    if (evidence.workingCopyDestroyedBeforeRestore !== true || evidence.destroyedWorkingCopyUnusable !== true) fail('restore drill does not prove destruction before restore');
    if (protectedDrill.status !== 'pass') fail('restore drill protected restore evidence did not pass');
    if (semantic.rowCountsMatch !== true || semantic.tableChecksumsMatch !== true || semantic.exactMinorValuesMatch !== true || semantic.attachmentByteHashesMatch !== true || semantic.databaseWideRowCountsMatch !== true || semantic.databaseWideChecksumsMatch !== true) {
      fail('restore drill does not prove database-wide semantic equality');
    }
    return;
  }
  if (drill === 'power-loss') {
    const forced = object(evidence.forcedTermination, 'power-loss drill forcedTermination');
    const burst = object(evidence.writeBurst, 'power-loss drill writeBurst');
    const recovery = object(evidence.recovery, 'power-loss drill recovery');
    if (forced.childProcessDeath !== true) fail('power-loss drill does not prove forced child death');
    if (burst.partialBatchVisibleAfterRecovery !== false) fail('power-loss drill exposed a partial batch after recovery');
    if (recovery.processLockReacquired !== true || String(recovery.journalMode).toLowerCase() !== 'wal' || Number(recovery.synchronous) !== 2) fail('power-loss drill does not prove durable WAL/FULL recovery');
    if (recovery.integrityCheck !== 'ok' || Number(recovery.foreignKeyViolations) !== 0 || recovery.allCommittedBatchesComplete !== true || recovery.exactMinorTotalsConsistent !== true) fail('power-loss drill recovery is not transactionally consistent');
    const em10 = object(evidence.em10RetirementCrash, 'power-loss drill em10RetirementCrash');
    if (em10.status !== 'pass' || em10.preOrPostStateOnly !== true || Number(em10.partialStateCount) !== 0) fail('power-loss drill does not prove EM-10 crash atomicity');
    const crashPoints = Array.isArray(em10.crashPoints) ? em10.crashPoints.map((point) => object(point, 'EM-10 crash point')) : [];
    if (crashPoints.length !== 6 || crashPoints.some((point) => point.outcome !== point.expectedOutcome || (point.outcome !== 'pre-retirement' && point.outcome !== 'post-retirement'))) fail('power-loss drill EM-10 crash points are incomplete or inconsistent');
    for (const point of crashPoints) {
      const forcedTermination = object(point.forcedTermination, 'EM-10 crash point forcedTermination');
      const pointRecovery = object(point.recovery, 'EM-10 crash point recovery');
      if (forcedTermination.childProcessDeath !== true || forcedTermination.markerReached !== true) fail('power-loss drill EM-10 crash evidence does not prove forced child death at the intended checkpoint');
      if (pointRecovery.integrityCheck !== 'ok' || Number(pointRecovery.foreignKeyViolations) !== 0 || Number(pointRecovery.userVersion) !== 905 || pointRecovery.exactRowsPreserved !== true) fail('power-loss drill EM-10 crash recovery evidence is incomplete');
    }
    return;
  }
  if (drill === 'continuity') {
    if (evidence.ownerOnlyReleaseProved !== true) fail('continuity drill does not prove owner-only release control');
    if (!passed(evidence.counterSalesWithMarkerProductionEnforcement) || !passed(evidence.sensitiveAdminBlockedByContinuity)) {
      fail('continuity drill does not prove production continuity enforcement');
    }
    return;
  }
  if (drill === 'rollback') {
    const policy = object(evidence.rollbackPolicy, 'rollback drill rollbackPolicy');
    const semantic = object(evidence.semanticRollback, 'rollback drill semanticRollback');
    const pre = object(evidence.preMigrationRestore, 'rollback drill preMigrationRestore');
    const post = object(evidence.postMigrationRestore, 'rollback drill postMigrationRestore');
    if (policy.verifiedBackupRestoreExists !== true || policy.reverseSqlDowngradeScriptPresent !== false || policy.reverseSqlDowngradeAttempted !== false) fail('rollback drill does not prove restore-only rollback policy');
    if (pre.result !== 'pass' || post.result !== 'pass') fail('rollback drill restore rehearsals did not pass');
    if (semantic.preMigrationChecksumRestored !== true || semantic.exactMinorValuesRestored !== true || semantic.rehearsalArtifactsAbsentAfterRollback !== true) fail('rollback drill does not prove semantic rollback restoration');
  }
}

function validateMigrationBinding(artifact: Row, context: ExactMoneyDrillEvidenceValidationContext, label: string): void {
  const binding = object(artifact.migrationBinding, `${label}.migrationBinding`);
  if (binding.installationId !== context.installationId) fail(`${label} is not installation-bound`);
  if (binding.schemaVersion !== context.schemaVersion || binding.appVersion !== context.appVersion) fail(`${label} is not schema/app-bound`);
  if (binding.backupId !== context.backupId) fail(`${label} is not backup-bound`);
  sameWindow(binding.executionWindow, context.executionWindow, `${label} executionWindow`);
}

export function validateExactMoneyDrillEvidenceBundle(input: {
  readonly hash: string;
  readonly artifact: Row;
  readonly body: Row;
  readonly context: ExactMoneyDrillEvidenceValidationContext;
}): void {
  if (!/^[a-f0-9]{64}$/.test(input.hash)) fail('bundle hash is not lowercase sha256 hex');
  const drills = object(input.body.drills, 'drill evidence bundle body.drills');
  const required = [
    ['restore', 'restore'],
    ['powerLoss', 'power-loss'],
    ['continuity', 'continuity'],
    ['rollback', 'rollback'],
  ] as const;
  const start = isoMs(input.context.executionWindow.startedAt, 'executionWindow.startedAt');
  const end = isoMs(input.context.executionWindow.endsAt, 'executionWindow.endsAt');
  const now = Date.now();
  for (const [field, drillName] of required) {
    const label = `${drillName} drill artifact`;
    const reference = object(drills[field], `drill evidence bundle body.drills.${field}`);
    const path = stringValue(reference.path, `${label}.path`);
    const expectedHash = stringValue(reference.sha256, `${label}.sha256`);
    if (!/^[a-f0-9]{64}$/.test(expectedHash)) fail(`${label}.sha256 must be lowercase sha256 hex`);
    const file = sha256File(path, label);
    if (file.hash !== expectedHash) fail(`${label} byte hash does not match the bundle index`);
    let parsed: unknown;
    try { parsed = JSON.parse(file.bytes.toString('utf8')); } catch { fail(`${label} is not valid JSON`); }
    const artifact = object(parsed, label);
    if (artifact.schemaVersion !== 1 || artifact.drill !== drillName) fail(`${label} has invalid drill schema or name`);
    if (artifact.status !== 'pass') fail(`${label} status is ${String(artifact.status)} rather than pass`);
    if (artifact.productionActivationAttempted !== false || artifact.productionDataTouched !== false) fail(`${label} is not isolated rehearsal evidence`);
    const generatedAt = isoMs(artifact.generatedAt, `${label}.generatedAt`);
    if (generatedAt < start || generatedAt > end) fail(`${label} was generated outside the approved execution window`);
    if (generatedAt < input.context.drillMs) fail(`${label} was generated before the verified restore drill freshness point`);
    if (generatedAt > now) fail(`${label} was generated in the future`);
    validateMigrationBinding(artifact, input.context, label);
    validateSemanticEvidence(drillName, object(artifact.evidence, `${label}.evidence`));
  }
}
