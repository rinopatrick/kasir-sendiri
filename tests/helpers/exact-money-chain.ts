import type { DatabaseSync } from 'node:sqlite';
import { runExactMoneyEm6Migration } from '../../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../../src/db/exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration } from '../../src/db/exact-money-credit-policy-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, executeExactMoneyEm10RetirementInMemoryForNodeTest, runExactMoneyEm10RetirementMigration } from '../../src/db/exact-money-em10-retirement.ts';
import { seedEm7CanonicalExecutionEvidence } from './exact-money-em7-execution-evidence.ts';
import { EM10_EXTRA_ARTIFACTS, EM8_EXTRA_ARTIFACTS, seedCanonicalExecutionEvidence } from './exact-money-em8-em10-execution-evidence.ts';

const H = (hex: string) => hex.repeat(64 / hex.length);
const COMMON = {
  semanticSnapshotHash: H('a'), maintenanceWindowAttestationHash: H('b'), stoppedProcessListHash: H('c'),
  twoProcessWriterRehearsalHash: H('d'), continuityProcedureHash: H('e'), ownerDowntimeAcceptanceHash: H('f'),
  serialIntegrationLockHash: H('0'),
} as const;

function seedLegacyEm6Evidence(db: DatabaseSync, installationId: string, backupId: string, verificationId: number) {
  db.prepare('INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,?)').run(installationId);
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    backupId, installationId, '2026-01-05T00:00:00.000Z', 'em0-owner', 'pre_update', 'verified', 'test', '19', 'pre.sqlite', H('1'), 1, '{}', 'manifest.json', H('2'), 'verified',
  );
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(verificationId, backupId, '2026-01-05T00:00:00.000Z', 'em0-owner', 'restore_file_drill', 1, 1, 1, 19, '{}', 'pass');
  return { verifiedBackupId: backupId, restoreDrillVerificationId: verificationId, ...COMMON };
}

export function migrateThroughEm6(db: DatabaseSync, installationId: string, prefix: string, verificationId: number): { em6ReportHash: string } {
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: seedLegacyEm6Evidence(db, installationId, `${prefix}-em6-backup`, verificationId) });
  const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
  return { em6ReportHash: em6.report_hash };
}

export function migrateThroughEm7(db: DatabaseSync, installationId: string, prefix: string, verificationId: number, em6ReportHash: string): { em7ReportHash: string } {
  const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], installationId, 'em7-test', 'node-test', `${prefix}-em7-backup`, verificationId);
  try {
    runExactMoneyEm7Migration(db, { actor: 'em7-test', process: 'node-test', preconditions: { ...em7Evidence.evidence, em6ReportHash } });
  } finally {
    em7Evidence.cleanup();
  }
  const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string };
  return { em7ReportHash: em7.report_hash };
}

export function migrateEm8AfterEm7(db: DatabaseSync, installationId: string, prefix: string, verificationId: number, em7ReportHash: string): { em8ReportHash: string } {
  const em8Evidence = seedCanonicalExecutionEvidence(db, {
    installationId, schemaVersion: 902, backupId: `${prefix}-em8-backup`, verificationId,
    actor: 'em8-test', process: 'node-test', extraArtifacts: EM8_EXTRA_ARTIFACTS,
  });
  try {
    runExactMoneyEm8Migration(db, {
      actor: 'em8-test', process: 'node-test',
      preconditions: { ...em8Evidence.evidence, em7ReportHash },
      policyMappings: [
        { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: H('8'), approvalReference: 'owner-d4-1' },
        { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: H('9'), approvalReference: 'owner-d4-2' },
      ],
      approvalTransitions: [{ approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: H('aa') }],
    });
  } finally {
    em8Evidence.cleanup();
  }
  const em8 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as { report_hash: string };
  return { em8ReportHash: em8.report_hash };
}

export function migrateThroughEm8(db: DatabaseSync, installationId: string, prefix: string, verificationBase: number): { em8ReportHash: string } {
  const em6 = migrateThroughEm6(db, installationId, prefix, verificationBase);
  const em7 = migrateThroughEm7(db, installationId, prefix, verificationBase + 1, em6.em6ReportHash);
  return migrateEm8AfterEm7(db, installationId, prefix, verificationBase + 2, em7.em7ReportHash);
}

export function activateEm9(db: DatabaseSync, installationId: string, prefix: string, verificationId: number, em8ReportHash: string) {
  const version = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (version === 903) runExactMoneyEm9CutoverMigration(db, { actor: 'em9-test', process: 'node-test', em8ReportHash });
  const evidence = seedCanonicalExecutionEvidence(db, {
    installationId, schemaVersion: 904, backupId: `${prefix}-em9-backup`, verificationId,
    actor: 'em9-test', process: 'node-test',
  });
  try {
    return activateExactMoneyAuthority(db, { actor: 'em9-test', process: 'node-test', preconditions: { ...evidence.evidence, em8ReportHash } });
  } finally {
    evidence.cleanup();
  }
}

export function retireEm10(db: DatabaseSync, installationId: string, prefix: string, verificationId: number, em9ActivationReportHash: string) {
  const version = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (version === 904) runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = seedCanonicalExecutionEvidence(db, {
    installationId, schemaVersion: 905, backupId: `${prefix}-em10-backup`, verificationId,
    actor: 'em10-test', process: 'node-test', extraArtifacts: EM10_EXTRA_ARTIFACTS,
  });
  const options = { actor: 'em10-test', process: 'node-test', preconditions: { ...evidence.evidence, em9ActivationReportHash } };
  try {
    const file = String((db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as { file?: string } | undefined)?.file ?? '');
    return file.length === 0
      ? executeExactMoneyEm10RetirementInMemoryForNodeTest(db, options)
      : executeExactMoneyEm10Retirement(db, options);
  } finally {
    evidence.cleanup();
  }
}
