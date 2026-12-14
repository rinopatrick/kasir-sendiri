import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DrillName } from '../../scripts/drill/run-drills.ts';
import { EXACT_MONEY_REHEARSAL_SCHEMA_VERSION } from '../../src/db/exact-money-rehearsal.ts';
import { validateExactMoneyDrillEvidenceBundle, writeExactMoneyDrillEvidenceBundle } from '../../src/drill/exact-money-evidence.ts';
import { writePassingExactMoneyDrillEvidence } from '../helpers/exact-money-drill-evidence.ts';
import { SCHEMA_VERSION } from '../../src/db/schema.ts';

interface DrillArtifact {
  schemaVersion: 1;
  drill: string;
  status: string;
  productionActivationAttempted: boolean;
  productionDataTouched: boolean;
  evidence: Record<string, any>;
  manualOwnerChecklist?: Array<Record<string, unknown>>;
}

function runDrill(drill: DrillName, extraArgs: string[] = []): { dir: string; artifact: DrillArtifact; cleanup(): void } {
  const dir = mkdtempSync(join(tmpdir(), `kasir-${drill}-drill-test-`));
  const artifactPath = join(dir, `${drill}.evidence.json`);
  execFileSync(process.execPath, [
    'scripts/drill/run-drills.ts',
    '--drill', drill,
    '--work-dir', join(dir, 'work'),
    '--artifact', artifactPath,
    ...extraArgs,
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
  const legacyMatrix = evidence.legacyForwardRestoreMatrix as Array<Record<string, any>>;
  assert.deepEqual(legacyMatrix.map((entry) => entry.sourceSchemaVersion), [7, 11, 19, 23]);
  for (const entry of legacyMatrix) {
    assert.equal(entry.status, 'pass', `legacy v${entry.sourceSchemaVersion} forward restore`);
    assert.equal(entry.drill.status, 'pass', `legacy v${entry.sourceSchemaVersion} protected drill`);
    assert.equal(entry.drillEvidence.forwardMigration.status, 'pass', `legacy v${entry.sourceSchemaVersion} migration evidence`);
    assert.equal(entry.drillEvidence.forwardMigration.targetSchemaVersion, SCHEMA_VERSION);
    assert.equal(entry.drillEvidence.forwardMigration.invariants.moneyConservationMatch, true);
    assert.equal(entry.drillEvidence.forwardMigration.invariants.auditEventsFingerprintMatch, true);
    assert.equal(entry.drillEvidence.forwardMigration.custodyChainVerified, true);
  }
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
  const em10 = evidence.em10RetirementCrash as { status: string; partialStateCount: number; preOrPostStateOnly: boolean; crashPoints: Array<Record<string, any>> };
  assert.equal(em10.status, 'pass');
  assert.equal(em10.partialStateCount, 0);
  assert.equal(em10.preOrPostStateOnly, true);
  assert.deepEqual(em10.crashPoints.map((point) => point.checkpoint), [
    'after-legacy-drop',
    'during-copy-back',
    'before-report-insert',
    'after-report-insert',
    'before-commit',
    'after-commit',
  ]);
  for (const point of em10.crashPoints) {
    assert.equal(point.forcedTermination.childProcessDeath, true, point.checkpoint);
    assert.equal(point.recovery.integrityCheck, 'ok', point.checkpoint);
    assert.equal(point.recovery.foreignKeyViolations, 0, point.checkpoint);
    assert.equal(point.recovery.userVersion, 905, point.checkpoint);
    assert.equal(point.outcome, point.expectedOutcome, point.checkpoint);
  }
  assert.equal(em10.crashPoints.find((point) => point.checkpoint === 'before-commit')?.outcome, 'pre-retirement');
  assert.equal(em10.crashPoints.find((point) => point.checkpoint === 'after-commit')?.outcome, 'post-retirement');
});

test('continuity drill evidence proves real activation, marked operation, release, and replay on file-backed databases', (t) => {
  const run = runDrill('continuity');
  t.after(run.cleanup);
  const { artifact } = run;
  assert.equal(artifact.status, 'pass');
  assert.equal(artifact.productionActivationAttempted, false);
  assert.equal(artifact.productionDataTouched, false);
  const evidence = artifact.evidence;
  assert.equal(evidence.decisionRef, 'ADR-0019-BR-G8');
  assert.equal(evidence.primaryLoss.corruptionSimulated, true);
  assert.equal(evidence.primaryLoss.primaryUnusable, true);
  assert.equal(evidence.activation.backupHashVerified, true);
  assert.equal(evidence.activation.backupBytesVerified, true);
  assert.equal(evidence.activation.integrityCheck, 'ok');
  assert.equal(evidence.activation.foreignKeyViolations, 0);
  assert.equal(evidence.activation.startupMutationAvoided, true);
  assert.equal(evidence.activation.verifiedBackupDrillResult, 'pass');
  assert.equal(evidence.activation.restorePreparationControlPlane, true);
  assert.equal(evidence.activation.protectedManifestFormatVersion, 2);
  assert.equal(evidence.activation.protectedAuthenticityVerified, true);
  assert.equal(evidence.activation.encryptedPayloadDecryptionProved, true);
  assert.equal(evidence.activation.preparationBeforeVerificationBlocked, true);
  assert.equal(evidence.activation.modeAfterSmokeTest, 'counter_sales_with_marker');
  assert.equal(evidence.operation.markedSalePosted, true);
  assert.match(String(evidence.operation.saleRef), /\/JL\//);
  assert.match(String(evidence.operation.idempotencyKey), /^continuity:/);
  assert.equal(evidence.enforcement.unmarkedCounterSaleBlocked, true);
  assert.equal(evidence.enforcement.sensitiveAdminBlocked, true);
  assert.equal(evidence.enforcement.ownerOnlyReleaseProved, true);
  assert.equal(evidence.enforcement.prematureActivationReleaseBlocked, true);
  assert.equal(evidence.replayMerge.journalChainValid, true);
  assert.equal(evidence.replayMerge.replayedOperationCount, 1);
  assert.equal(evidence.replayMerge.journalConsumedForReplay, true);
  assert.equal(evidence.replayMerge.semanticEquality, true);
  assert.equal(evidence.replayMerge.doubleCountingPrevented, true);
  assert.equal(evidence.release.activationReleased, true);
  assert.equal(evidence.release.releasedByOwner, true);
  assert.equal(evidence.release.sensitiveAdminAllowedAfterRelease, true);
  assert.equal(evidence.finalPrimary.integrityCheck, 'ok');
  assert.equal(evidence.finalPrimary.foreignKeyViolations, 0);
  assert.equal(evidence.ownerOnlyReleaseProved, true);
  assert.equal(evidence.counterSalesWithMarkerProductionEnforcement, 'pass');
  assert.equal(evidence.sensitiveAdminBlockedByContinuity, 'pass');
  assert.equal(evidence.activationReleaseBlockedAsNotImplemented, false);
  assert.equal(evidence.gap, null);
});


test('a real passing continuity drill artifact satisfies the exact-money drill evidence gate interface', (t) => {
  const startedAt = new Date(Date.now() - 5_000).toISOString();
  const endsAt = new Date(Date.now() + 120_000).toISOString();
  const binding = {
    installationId: 'real-continuity-installation',
    schemaVersion: 905,
    appVersion: 'test-app',
    backupId: 'real-continuity-backup',
    executionWindow: { id: 'real-continuity-window', startedAt, endsAt },
  };
  const run = runDrill('continuity', [
    '--migration-installation-id', binding.installationId,
    '--migration-schema-version', String(binding.schemaVersion),
    '--migration-app-version', binding.appVersion,
    '--migration-backup-id', binding.backupId,
    '--execution-window-id', binding.executionWindow.id,
    '--execution-window-started-at', startedAt,
    '--execution-window-ended-at', endsAt,
  ]);
  t.after(run.cleanup);
  assert.equal(run.artifact.status, 'pass');
  const fixtureRoot = join(run.dir, 'bundle-fixture');
  mkdirSync(fixtureRoot, { recursive: true });
  const createdAt = new Date().toISOString();
  const fixture = writePassingExactMoneyDrillEvidence(fixtureRoot, binding, createdAt);
  const bundlePath = join(fixtureRoot, 'real-continuity-bundle.json');
  const reference = writeExactMoneyDrillEvidenceBundle(bundlePath, {
    ...binding,
    createdAt,
    drills: { ...fixture.drillPaths, continuity: join(run.dir, 'continuity.evidence.json') },
  });
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as Record<string, unknown>;
  validateExactMoneyDrillEvidenceBundle({
    hash: reference.sha256,
    artifact: bundle,
    body: bundle.body as Record<string, unknown>,
    context: { ...binding, drillMs: Date.parse(startedAt) - 1 },
  });
});


test('exact-money continuity precondition rejects artifacts missing any required lifecycle proof field', (t) => {
  const requiredFields = ['activation', 'operation', 'enforcement', 'replayMerge', 'release', 'finalPrimary'] as const;
  for (const field of requiredFields) {
    const dir = mkdtempSync(join(tmpdir(), `kasir-continuity-missing-${field}-`));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const startedAt = new Date(Date.now() - 1_000).toISOString();
    const endsAt = new Date(Date.now() + 120_000).toISOString();
    const binding = {
      installationId: `missing-${field}-installation`,
      schemaVersion: 905,
      appVersion: 'test-app',
      backupId: `missing-${field}-backup`,
      executionWindow: { id: `missing-${field}-window`, startedAt, endsAt },
    };
    const fixture = writePassingExactMoneyDrillEvidence(dir, binding, new Date().toISOString());
    const continuityPath = `${fixture.drillPaths.continuity}.missing-${field}`;
    const artifact = JSON.parse(readFileSync(fixture.drillPaths.continuity, 'utf8')) as Record<string, any>;
    delete artifact.evidence[field];
    writeFileSync(continuityPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
    const bundlePath = join(dir, `missing-${field}-bundle.json`);
    const reference = writeExactMoneyDrillEvidenceBundle(bundlePath, {
      ...binding,
      createdAt: new Date().toISOString(),
      drills: { ...fixture.drillPaths, continuity: continuityPath },
    });
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as Record<string, unknown>;
    assert.throws(
      () => validateExactMoneyDrillEvidenceBundle({
        hash: reference.sha256,
        artifact: bundle,
        body: bundle.body as Record<string, unknown>,
        context: { ...binding, drillMs: Date.parse(startedAt) - 1 },
      }),
      new RegExp(`continuity drill.*${field}`, 'i'),
      `artifact without ${field} must fail closed`,
    );
  }
});

test('probe C continuity artifact with only shallow enforcement flags is rejected', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-continuity-probe-c-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const startedAt = new Date(Date.now() - 1_000).toISOString();
  const endsAt = new Date(Date.now() + 120_000).toISOString();
  const binding = {
    installationId: 'probe-c-installation',
    schemaVersion: 905,
    appVersion: 'test-app',
    backupId: 'probe-c-backup',
    executionWindow: { id: 'probe-c-window', startedAt, endsAt },
  };
  const fixture = writePassingExactMoneyDrillEvidence(dir, binding, new Date().toISOString());
  const artifact = JSON.parse(readFileSync(fixture.drillPaths.continuity, 'utf8')) as Record<string, any>;
  artifact.evidence = {
    ownerOnlyReleaseProved: true,
    counterSalesWithMarkerProductionEnforcement: 'pass',
    sensitiveAdminBlockedByContinuity: 'pass',
  };
  const probePath = `${fixture.drillPaths.continuity}.probe-c`;
  writeFileSync(probePath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  const bundlePath = join(dir, 'probe-c-bundle.json');
  const reference = writeExactMoneyDrillEvidenceBundle(bundlePath, {
    ...binding,
    createdAt: new Date().toISOString(),
    drills: { ...fixture.drillPaths, continuity: probePath },
  });
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as Record<string, unknown>;
  assert.throws(
    () => validateExactMoneyDrillEvidenceBundle({
      hash: reference.sha256,
      artifact: bundle,
      body: bundle.body as Record<string, unknown>,
      context: { ...binding, drillMs: Date.parse(startedAt) - 1 },
    }),
    /continuity drill.*(activation|replay|release|proof)/i,
    'the round-8 Probe C artifact must no longer pass',
  );

  const withoutProof = JSON.parse(readFileSync(fixture.drillPaths.continuity, 'utf8')) as Record<string, any>;
  delete withoutProof.evidence.replayMerge.proof;
  const withoutProofPath = `${fixture.drillPaths.continuity}.without-proof`;
  writeFileSync(withoutProofPath, `${JSON.stringify(withoutProof, null, 2)}
`, 'utf8');
  const withoutProofBundlePath = join(dir, 'without-proof-bundle.json');
  const withoutProofReference = writeExactMoneyDrillEvidenceBundle(withoutProofBundlePath, {
    ...binding,
    createdAt: new Date().toISOString(),
    drills: { ...fixture.drillPaths, continuity: withoutProofPath },
  });
  const withoutProofBundle = JSON.parse(readFileSync(withoutProofBundlePath, 'utf8')) as Record<string, unknown>;
  assert.throws(
    () => validateExactMoneyDrillEvidenceBundle({
      hash: withoutProofReference.sha256,
      artifact: withoutProofBundle,
      body: withoutProofBundle.body as Record<string, unknown>,
      context: { ...binding, drillMs: Date.parse(startedAt) - 1 },
    }),
    /continuity drill.*proof/i,
    'boolean replay claims without the structured replay proof must fail closed',
  );
});

test('drill artifacts can carry the exact installation schema backup and execution-window binding consumed by migration preconditions', (t) => {
  const now = Date.now();
  const run = runDrill('continuity', [
    '--migration-installation-id', 'bound-installation',
    '--migration-schema-version', '905',
    '--migration-app-version', 'test-app',
    '--migration-backup-id', 'bound-backup',
    '--execution-window-id', 'bound-window',
    '--execution-window-started-at', new Date(now - 60_000).toISOString(),
    '--execution-window-ended-at', new Date(now + 60_000).toISOString(),
  ]);
  t.after(run.cleanup);
  assert.deepEqual((run.artifact as Record<string, any>).migrationBinding, {
    installationId: 'bound-installation',
    schemaVersion: 905,
    appVersion: 'test-app',
    backupId: 'bound-backup',
    executionWindow: {
      id: 'bound-window',
      startedAt: new Date(now - 60_000).toISOString(),
      endsAt: new Date(now + 60_000).toISOString(),
    },
  });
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
  assert.equal(evidence.preMigrationRestore.schemaVersion, SCHEMA_VERSION);
  assert.equal(evidence.postMigrationRestore.schemaVersion, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);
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
