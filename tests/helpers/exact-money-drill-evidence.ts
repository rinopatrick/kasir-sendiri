import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from '../../src/db/exact-money-precondition-artifacts.ts';
import { writeExactMoneyDrillEvidenceBundle, type ExactMoneyDrillArtifactPaths } from '../../src/drill/exact-money-evidence.ts';

export interface ExactMoneyDrillFixtureBinding {
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
}

export interface ExactMoneyDrillEvidenceFixture {
  readonly reference: ExactMoneyArtifactReference;
  readonly drillPaths: ExactMoneyDrillArtifactPaths;
  readonly reseal: (label: string) => ExactMoneyArtifactReference;
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

export function writePassingExactMoneyDrillEvidence(root: string, binding: ExactMoneyDrillFixtureBinding, createdAt: string): ExactMoneyDrillEvidenceFixture {
  const migrationBinding = {
    installationId: binding.installationId,
    schemaVersion: binding.schemaVersion,
    appVersion: binding.appVersion,
    backupId: binding.backupId,
    executionWindow: binding.executionWindow,
  };
  const base = {
    schemaVersion: 1,
    generatedAt: createdAt,
    environment: { platform: process.platform, node: process.version, appVersion: binding.appVersion, reproducibleCommand: 'drill evidence fixture' },
    productionActivationAttempted: false,
    productionDataTouched: false,
    migrationBinding,
    manualOwnerChecklist: [],
  };
  const writeDrill = (drill: string, evidence: Record<string, unknown>): string => {
    const path = join(root, `${drill}.evidence.json`);
    writeJson(path, { ...base, drill, status: 'pass', evidence });
    return path;
  };
  const drillPaths: ExactMoneyDrillArtifactPaths = {
    restore: writeDrill('restore', {
      workingCopyDestroyedBeforeRestore: true,
      destroyedWorkingCopyUnusable: true,
      protectedDrill: { status: 'pass' },
      semanticEquality: {
        rowCountsMatch: true,
        tableChecksumsMatch: true,
        exactMinorValuesMatch: true,
        attachmentByteHashesMatch: true,
        databaseWideRowCountsMatch: true,
        databaseWideChecksumsMatch: true,
      },
    }),
    powerLoss: writeDrill('power-loss', {
      forcedTermination: { childProcessDeath: true },
      writeBurst: { partialBatchVisibleAfterRecovery: false },
      em10RetirementCrash: {
        status: 'pass',
        preOrPostStateOnly: true,
        partialStateCount: 0,
        crashPoints: [
          ['after-legacy-drop', 'pre-retirement'],
          ['during-copy-back', 'pre-retirement'],
          ['before-report-insert', 'pre-retirement'],
          ['after-report-insert', 'pre-retirement'],
          ['before-commit', 'pre-retirement'],
          ['after-commit', 'post-retirement'],
        ].map(([checkpoint, outcome]) => ({
          checkpoint,
          expectedOutcome: outcome,
          outcome,
          forcedTermination: { childProcessDeath: true, markerReached: true },
          recovery: { integrityCheck: 'ok', foreignKeyViolations: 0, userVersion: 905, exactRowsPreserved: true },
        })),
      },
      recovery: {
        processLockReacquired: true,
        journalMode: 'wal',
        synchronous: 2,
        integrityCheck: 'ok',
        foreignKeyViolations: 0,
        allCommittedBatchesComplete: true,
        exactMinorTotalsConsistent: true,
      },
    }),
    continuity: writeDrill('continuity', {
      ownerOnlyReleaseProved: true,
      counterSalesWithMarkerProductionEnforcement: 'pass',
      sensitiveAdminBlockedByContinuity: 'pass',
    }),
    rollback: writeDrill('rollback', {
      rollbackPolicy: {
        verifiedBackupRestoreExists: true,
        reverseSqlDowngradeScriptPresent: false,
        reverseSqlDowngradeAttempted: false,
      },
      preMigrationRestore: { result: 'pass' },
      postMigrationRestore: { result: 'pass' },
      semanticRollback: {
        preMigrationChecksumRestored: true,
        exactMinorValuesRestored: true,
        rehearsalArtifactsAbsentAfterRollback: true,
      },
    }),
  };
  const seal = (label: string) => writeExactMoneyDrillEvidenceBundle(join(root, `exact-money-drill-evidence-bundle${label === 'initial' ? '' : `-${label}`}.json`), {
    ...migrationBinding,
    createdAt,
    drills: drillPaths,
  });
  return { reference: seal('initial'), drillPaths, reseal: seal };
}

export function withMutatedExactMoneyDrillArtifact<TEvidence extends { artifacts: Record<string, ExactMoneyArtifactReference | undefined> }>(
  evidence: TEvidence,
  field: keyof ExactMoneyDrillArtifactPaths,
  label: string,
  mutate: (artifact: Record<string, unknown>) => void,
): TEvidence {
  const bundleReference = evidence.artifacts.drillEvidenceBundle;
  if (bundleReference === undefined) throw new Error('drill evidence bundle missing from test evidence');
  const bundle = JSON.parse(readFileSync(bundleReference.path, 'utf8')) as Record<string, unknown> & {
    installationId: string;
    schemaVersion: number;
    appVersion: string;
    backupId: string;
    executionWindow: ExactMoneyExecutionWindow;
    createdAt: string;
    body: { drills: Record<string, { path: string; sha256: string }> };
  };
  const drillReference = bundle.body.drills[field];
  const artifact = JSON.parse(readFileSync(drillReference.path, 'utf8')) as Record<string, unknown>;
  mutate(artifact);
  const mutatedPath = `${drillReference.path}.${label}`;
  writeFileSync(mutatedPath, `${JSON.stringify(artifact, null, 2)}
`, 'utf8');
  const resealed = writeExactMoneyDrillEvidenceBundle(`${bundleReference.path}.${label}`, {
    installationId: bundle.installationId,
    schemaVersion: bundle.schemaVersion,
    appVersion: bundle.appVersion,
    backupId: bundle.backupId,
    executionWindow: bundle.executionWindow,
    createdAt: bundle.createdAt,
    drills: {
      restore: field === 'restore' ? mutatedPath : bundle.body.drills.restore.path,
      powerLoss: field === 'powerLoss' ? mutatedPath : bundle.body.drills.powerLoss.path,
      continuity: field === 'continuity' ? mutatedPath : bundle.body.drills.continuity.path,
      rollback: field === 'rollback' ? mutatedPath : bundle.body.drills.rollback.path,
    },
  });
  return {
    ...evidence,
    artifacts: { ...evidence.artifacts, drillEvidenceBundle: resealed },
  } as TEvidence;
}
