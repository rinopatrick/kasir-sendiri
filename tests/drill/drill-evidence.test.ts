import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DrillName } from '../../scripts/drill/run-drills.ts';

interface DrillArtifact {
  schemaVersion: 1;
  drill: string;
  status: string;
  productionActivationAttempted: boolean;
  evidence: Record<string, any>;
  manualOwnerChecklist?: Array<Record<string, unknown>>;
}

function runDrill(drill: DrillName): { dir: string; artifact: DrillArtifact; cleanup(): void } {
  const dir = mkdtempSync(join(tmpdir(), `kasir-${drill}-drill-test-`));
  const artifactPath = join(dir, `${drill}.evidence.json`);
  execFileSync(process.execPath, [
    'scripts/drill/run-drills.ts',
    '--drill', drill,
    '--work-dir', join(dir, 'work'),
    '--artifact', artifactPath,
  ], { cwd: process.cwd(), stdio: 'pipe', timeout: 60_000 });
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as DrillArtifact;
  return { dir, artifact, cleanup: () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

test('restore drill evidence proves semantic equality after destruction, including exact minor values and attachment bytes', (t) => {
  const run = runDrill('restore');
  t.after(run.cleanup);
  const { artifact } = run;
  assert.equal(artifact.schemaVersion, 1);
  assert.equal(artifact.status, 'pass');
  assert.equal(artifact.productionActivationAttempted, false);
  const evidence = artifact.evidence;
  assert.equal(evidence.workingCopyDestroyedBeforeRestore, true);
  assert.equal(evidence.destroyedWorkingCopyUnusable, true);
  assert.equal(evidence.protectedDrill.status, 'pass');
  assert.equal(evidence.protectedDrill.artifactScanResult, 'pass');
  assert.equal(evidence.protectedDrill.negativeTamperResult, 'pass');
  assert.equal(evidence.protectedDrillEvidence.attachmentArtifactRestore.status, 'pass');
  assert.equal(evidence.semanticEquality.rowCountsMatch, true);
  assert.equal(evidence.semanticEquality.tableChecksumsMatch, true);
  assert.equal(evidence.semanticEquality.exactMinorValuesMatch, true);
  assert.equal(evidence.semanticEquality.attachmentByteHashesMatch, true);
  assert.equal(evidence.semanticEquality.databaseWideRowCountsMatch, true);
  assert.equal(evidence.semanticEquality.databaseWideChecksumsMatch, true);
  assert.ok(evidence.semanticEquality.databaseWideComparedTables >= 30);
  assert.ok(evidence.semanticEquality.comparedTables >= 10);
  assert.ok(evidence.semanticEquality.exactMinorProbes.length >= 2);
  assert.ok(evidence.semanticEquality.attachmentBlobs.length >= 2);
  assert.match(evidence.artifactSha256, /^[a-f0-9]{64}$/);
});

test('power-loss drill evidence proves forced child death during write burst, WAL recovery, and transactional consistency', (t) => {
  const run = runDrill('power-loss');
  t.after(run.cleanup);
  const { artifact } = run;
  assert.equal(artifact.status, 'pass');
  assert.equal(artifact.productionActivationAttempted, false);
  const evidence = artifact.evidence;
  assert.equal(evidence.forcedTermination.childProcessDeath, true);
  assert.ok(['SIGKILL', 'taskkill /T /F'].includes(evidence.forcedTermination.method));
  assert.equal(evidence.writeBurst.committedBatchesBeforeKill >= 8, true);
  assert.equal(evidence.writeBurst.rowsPerCommittedBatch, 5);
  assert.equal(evidence.writeBurst.partialBatchVisibleAfterRecovery, false);
  assert.equal(evidence.recovery.processLockReacquired, true);
  assert.equal(evidence.recovery.journalMode.toLowerCase(), 'wal');
  assert.equal(evidence.recovery.synchronous, 2);
  assert.equal(evidence.recovery.integrityCheck, 'ok');
  assert.equal(evidence.recovery.foreignKeyViolations, 0);
  assert.equal(evidence.recovery.allCommittedBatchesComplete, true);
  assert.equal(evidence.recovery.exactMinorTotalsConsistent, true);
});

test('continuity drill evidence is honest about owner-only controls and the missing production activation path', (t) => {
  const run = runDrill('continuity');
  t.after(run.cleanup);
  const { artifact } = run;
  assert.equal(artifact.status, 'blocked_gap');
  assert.equal(artifact.productionActivationAttempted, false);
  const evidence = artifact.evidence;
  assert.equal(evidence.decisionRef, 'ADR-0019-BR-G8');
  assert.equal(evidence.ownerOnlyReleaseProved, true);
  assert.match(String(evidence.cashierReleaseError), /owner/i);
  assert.equal(evidence.activationReleaseBlockedAsNotImplemented, true);
  assert.equal(evidence.protectedRestorePreparationRefused, true);
  assert.equal(evidence.counterSalesWithMarkerProductionEnforcement, 'not_proven_no_activation_path');
  assert.equal(evidence.sensitiveAdminBlockedByContinuity, 'not_proven_no_activation_path');
  assert.ok(String(evidence.gap).match(/production activation|continuity enforcement|protected manifest/i));
});

test('rollback drill evidence proves verified-backup restore is the only exact-money rollback path', (t) => {
  const run = runDrill('rollback');
  t.after(run.cleanup);
  const { artifact } = run;
  assert.equal(artifact.status, 'pass');
  assert.equal(artifact.productionActivationAttempted, false);
  const evidence = artifact.evidence;
  assert.equal(evidence.decisionRef, 'D8 backup-restore-only rollback acceptance');
  assert.equal(evidence.rollbackPolicy.verifiedBackupRestoreExists, true);
  assert.equal(evidence.rollbackPolicy.reverseSqlDowngradeScriptPresent, false);
  assert.deepEqual(evidence.rollbackPolicy.reverseSqlDowngradeScriptCandidates, []);
  assert.equal(evidence.rollbackPolicy.reverseSqlDowngradeAttempted, false);
  assert.equal(evidence.migrationRehearsal.status, 'pass');
  assert.equal(evidence.preMigrationRestore.result, 'pass');
  assert.equal(evidence.postMigrationRestore.result, 'pass');
  assert.equal(evidence.preMigrationRestore.schemaVersion, 19);
  assert.equal(evidence.postMigrationRestore.schemaVersion, 20);
  assert.equal(evidence.semanticRollback.preMigrationChecksumRestored, true);
  assert.equal(evidence.semanticRollback.exactMinorValuesRestored, true);
  assert.equal(evidence.semanticRollback.rehearsalArtifactsAbsentAfterRollback, true);
  assert.equal(evidence.backups.preMigration.path, 'verified-pre-migration-backup.sqlite');
  assert.equal(evidence.backups.postMigration.path, 'verified-post-migration-backup.sqlite');
});

test('UPS pull-plug coverage is a real manual owner checklist rather than a fake automated simulation', (t) => {
  const run = runDrill('power-loss');
  t.after(run.cleanup);
  const checklist = run.artifact.manualOwnerChecklist ?? [];
  assert.ok(checklist.some((item) => item.id === 'ups-pull-plug'));
  const ups = checklist.find((item) => item.id === 'ups-pull-plug');
  assert.equal(ups?.automationStatus, 'manual_required_not_simulated');
  assert.ok(String(ups?.reason).match(/physical|hardware|power/i));
});

test('drill runner writes a structured error artifact instead of losing evidence when startup fails', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-drill-error-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const artifactPath = join(dir, 'error.evidence.json');
  const result = spawnSync(process.execPath, [
    'scripts/drill/run-drills.ts',
    '--drill', 'not-a-drill',
    '--work-dir', join(dir, 'work'),
    '--artifact', artifactPath,
  ], { cwd: process.cwd(), encoding: 'utf8', timeout: 20_000 });
  assert.notEqual(result.status, 0);
  assert.equal(existsSync(artifactPath), true);
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as DrillArtifact;
  assert.equal(artifact.status, 'error');
  assert.equal(artifact.productionActivationAttempted, false);
  assert.match(String(artifact.evidence.errorMessage), /unknown drill/);
});
