import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDurableKasirDatabase } from './durability.ts';
import { assertExactMoneyProductionEvidenceProvenance } from './exact-money-operator-entrypoint.ts';
export { EXACT_MONEY_PROVENANCE_THREAT_MODEL } from './exact-money-operator-entrypoint.ts';
import { runExactMoneyEm6Migration } from './exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from './exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration, type ExactMoneyEm8ApprovalTransition, type ExactMoneyEm8PolicyMapping } from './exact-money-credit-policy-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from './exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from './exact-money-em10-retirement.ts';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from './exact-money-precondition-artifacts.ts';
import type { ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';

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

function usage(): never {
  fail('usage: --step em6-migrate|em7-migrate|em8-migrate|em9-control-ddl|em9-activate|em10-control-ddl|em10-retire --db PATH [--artifact-root PATH] [--predecessor-hash HEX] [--mapping-file PATH] [--transition-file PATH] [--actor-user-id ID]');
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
    if (controlSteps.includes(step)) {
      const actor = need(args, '--actor-user-id');
      const predecessorHash = needHash(args, '--predecessor-hash');
      if (step === 'em9-control-ddl') {
        runExactMoneyEm9CutoverMigration(handle.db, { actor, process: processName, em8ReportHash: predecessorHash });
        printAndClose({ step, actor, controlState: 'em9-dormant-created' });
      } else {
        runExactMoneyEm10RetirementMigration(handle.db, { actor, process: processName, em9ActivationReportHash: predecessorHash });
        printAndClose({ step, actor, controlState: 'em10-dormant-created' });
      }
      return;
    }

    const artifacts = loadArtifacts(resolve(need(args, '--artifact-root')));
    const semanticArtifact = readJsonObject(artifacts.semanticSnapshot.path, 'semantic snapshot artifact');
    const serialLockArtifact = readJsonObject(artifacts.serialIntegrationLock.path, 'serial integration lock artifact');
    const serialBody = serialLockArtifact.body as Row | undefined;
    const actor = serialBody?.migrationActor;
    if (typeof actor !== 'string' || actor.length === 0) fail('serial integration lock artifact does not bind a migration actor');
    if (requestedActor !== undefined && requestedActor !== actor) fail('--actor-user-id does not match the artifact-bound migration actor');
    const verifiedBackupId = semanticArtifact.backupId;
    if (typeof verifiedBackupId !== 'string' || verifiedBackupId.length === 0) fail('semantic snapshot artifact does not bind a verified backup');
    const drillRow = handle.db.prepare("SELECT id FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' AND result='pass' ORDER BY id DESC LIMIT 1").get(verifiedBackupId) as { id: number } | undefined;
    if (drillRow === undefined || !Number.isSafeInteger(Number(drillRow.id)) || Number(drillRow.id) < 1) fail('no valid passing restore-file drill verification is durable for the artifact-bound backup');
    const evidence = {
      verifiedBackupId,
      restoreDrillVerificationId: Number(drillRow.id),
      executionWindow: executionWindow(semanticArtifact.executionWindow),
      artifacts,
    };

    if (step === 'em6-migrate') {
      const required = ['maintenanceWindowAttestation', 'stoppedProcessList', 'twoProcessWriterRehearsal', 'continuityProcedure', 'ownerDowntimeAcceptance', 'serialIntegrationLock'] as const;
      for (const key of required) if (artifacts[key] === undefined) fail(`canonical artifact ${key} is incomplete`);
      const report = runExactMoneyEm6Migration(handle.db, {
        actor,
        process: processName,
        preconditions: {
          verifiedBackupId: evidence.verifiedBackupId,
          restoreDrillVerificationId: evidence.restoreDrillVerificationId,
          semanticSnapshotHash: artifacts.semanticSnapshot.sha256,
          maintenanceWindowAttestationHash: artifacts.maintenanceWindowAttestation.sha256,
          stoppedProcessListHash: artifacts.stoppedProcessList.sha256,
          twoProcessWriterRehearsalHash: artifacts.twoProcessWriterRehearsal.sha256,
          continuityProcedureHash: artifacts.continuityProcedure.sha256,
          ownerDowntimeAcceptanceHash: artifacts.ownerDowntimeAcceptance.sha256,
          serialIntegrationLockHash: artifacts.serialIntegrationLock.sha256,
        },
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
