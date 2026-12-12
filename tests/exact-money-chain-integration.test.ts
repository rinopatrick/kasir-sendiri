import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { EM10_EXTRA_ARTIFACTS, EM8_EXTRA_ARTIFACTS, seedCanonicalExecutionEvidence } from './helpers/exact-money-em8-em10-execution-evidence.ts';
import type { ExactMoneyArtifactReference } from '../src/db/exact-money-precondition-artifacts.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration } from '../src/db/exact-money-credit-policy-migration.ts';
import {
  activateExactMoneyAuthority,
  EXACT_MONEY_EM9_SCHEMA_VERSION,
  runExactMoneyEm9CutoverMigration,
} from '../src/db/exact-money-em9-cutover.ts';
import {
  EXACT_MONEY_EM10_SCHEMA_VERSION,
  executeExactMoneyEm10Retirement,
  isExactMoneyEm10RetirementComplete,
  runExactMoneyEm10RetirementMigration,
} from '../src/db/exact-money-em10-retirement.ts';

const H = (hex: string) => hex.repeat(64 / hex.length);
const COMMON = {
  semanticSnapshotHash: H('a'), maintenanceWindowAttestationHash: H('b'), stoppedProcessListHash: H('c'),
  twoProcessWriterRehearsalHash: H('d'), continuityProcedureHash: H('e'), ownerDowntimeAcceptanceHash: H('f'),
  serialIntegrationLockHash: H('0'),
} as const;

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function seedBackupEvidence(db: DatabaseSync, prefix: string, verificationId: number) {
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'chain-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    `${prefix}-backup`, 'chain-install', '2026-01-08T00:00:00.000Z', 'em0-owner', 'pre_update', 'verified', 'test', '19',
    'pre.sqlite', H('1'), 1, '{}', 'manifest.json', H('2'), 'verified',
  );
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    verificationId, `${prefix}-backup`, '2026-01-08T00:00:00.000Z', 'em0-owner', 'restore_file_drill', 1, 1, 1, 19, '{}', 'pass',
  );
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: verificationId, ...COMMON };
}

function mutatedArtifact(reference: ExactMoneyArtifactReference, label: string, mutate: (artifact: Record<string, unknown>) => void): ExactMoneyArtifactReference {
  const artifact = JSON.parse(readFileSync(reference.path, 'utf8')) as Record<string, unknown>;
  mutate(artifact);
  const bytes = `${JSON.stringify(artifact, null, 2)}
`;
  const path = `${reference.path}.${label}`;
  writeFileSync(path, bytes, { encoding: 'utf8', flag: 'wx' });
  return { path, sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') };
}

function withMutatedArtifact<TEvidence extends { artifacts: Record<string, ExactMoneyArtifactReference> }>(
  evidence: TEvidence,
  field: string,
  label: string,
  mutate: (artifact: Record<string, unknown>) => void,
): TEvidence {
  return {
    ...evidence,
    artifacts: { ...evidence.artifacts, [field]: mutatedArtifact(evidence.artifacts[field], label, mutate) },
  } as TEvidence;
}

function em8Options(em7ReportHash: string, evidence: ReturnType<typeof seedCanonicalExecutionEvidence>["evidence"]) {
  return {
    actor: 'em8-chain', process: 'node-test',
    preconditions: {
      ...evidence,
      em7ReportHash,
    },
    policyMappings: [
      { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: H('8'), approvalReference: 'owner-d4-1' },
      { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: H('9'), approvalReference: 'owner-d4-2' },
    ],
    approvalTransitions: [
      { approvalId: 'em0-approval-pending', disposition: 'expire' as const, certificationHash: H('aa') },
    ],
  };
}

test('EM-6 through EM-10 execute sequentially on one file-backed database with coherent final state', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em-chain-'));
  const path = join(dir, 'chain.sqlite');
  const handle = openDurableKasirDatabase(path);
  const db = handle.db;
  try {
    buildExactMoneyPreMigrationFixture(db);
    runExactMoneyEm6Migration(db, { actor: 'em6-chain', process: 'node-test', preconditions: seedBackupEvidence(db, 'em6-chain', 861) });
    const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
    const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], 'chain-install', 'em7-chain', 'node-test');
    try {
      runExactMoneyEm7Migration(db, { actor: 'em7-chain', process: 'node-test', preconditions: { ...em7Evidence.evidence, em6ReportHash: em6.report_hash } });
    } finally {
      em7Evidence.cleanup();
    }
    const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string };
    const em8Evidence = seedCanonicalExecutionEvidence(db, {
      installationId: 'chain-install', schemaVersion: 902, backupId: 'em8-chain-backup', verificationId: 843,
      actor: 'em8-chain', process: 'node-test', extraArtifacts: EM8_EXTRA_ARTIFACTS,
    });
    try {
      assert.throws(() => runExactMoneyEm8Migration(db, { ...em8Options(em7.report_hash, em8Evidence.evidence), preconditions: { verifiedBackupId: 'em8-chain-backup', restoreDrillVerificationId: 843, ...COMMON, activePolicyRulesExportHash: H('1'), pendingApprovalsExportHash: H('2'), customerCreditExportReviewHash: H('3'), customerCreditDigitPreservationCertificationHash: H('4'), em7ReportHash: em7.report_hash } as never }), /executionWindow|artifact|canonical|byte/i);
      const bindingCases: ReadonlyArray<readonly [string, (artifact: Record<string, unknown>) => void, RegExp]> = [
        ['wrong-installation', (artifact) => { artifact.installationId = 'other-installation'; }, /installation-bound/i],
        ['wrong-schema', (artifact) => { artifact.schemaVersion = 901; }, /schema\/app-bound/i],
        ['wrong-backup', (artifact) => { artifact.backupId = 'other-backup'; }, /backup-bound/i],
        ['wrong-window', (artifact) => { artifact.executionWindow = { ...(artifact.executionWindow as Record<string, unknown>), id: 'other-window' }; }, /executionWindow|execution window/i],
        ['stale-seal', (artifact) => { artifact.createdAt = em8Evidence.evidence.executionWindow.startedAt; }, /restore drill/i],
      ];
      for (const [label, mutate, expected] of bindingCases) {
        const invalid = withMutatedArtifact(em8Evidence.evidence, 'maintenanceWindowAttestation', label, mutate);
        assert.throws(
          () => runExactMoneyEm8Migration(db, em8Options(em7.report_hash, invalid)),
          expected,
          `EM-8 must reject ${label} canonical evidence`,
        );
      }
      runExactMoneyEm8Migration(db, em8Options(em7.report_hash, em8Evidence.evidence));
    } finally {
      em8Evidence.cleanup();
    }
    assert.equal(userVersion(db), 903);
    const em8 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as { report_hash: string };

    runExactMoneyEm9CutoverMigration(db, { actor: 'em9-chain', process: 'node-test', em8ReportHash: em8.report_hash });
    assert.equal(userVersion(db), EXACT_MONEY_EM9_SCHEMA_VERSION);
    assert.equal(EXACT_MONEY_EM9_SCHEMA_VERSION, 904);
    const em9Evidence = seedCanonicalExecutionEvidence(db, {
      installationId: 'chain-install', schemaVersion: 904, backupId: 'em9-chain-backup', verificationId: 894,
      actor: 'em9-chain', process: 'node-test',
    });
    let activation: { checksum: string };
    try {
      assert.throws(() => activateExactMoneyAuthority(db, { actor: 'em9-chain', process: 'node-test', preconditions: { verifiedBackupId: 'em9-chain-backup', restoreDrillVerificationId: 894, ...COMMON, em8ReportHash: em8.report_hash } as never }), /executionWindow|artifact|canonical|byte/i);
      activation = activateExactMoneyAuthority(db, {
        actor: 'em9-chain', process: 'node-test',
        preconditions: { ...em9Evidence.evidence, em8ReportHash: em8.report_hash },
      });
    } finally {
      em9Evidence.cleanup();
    }

    runExactMoneyEm10RetirementMigration(db, { actor: 'em10-chain', process: 'node-test', em9ActivationReportHash: activation.checksum });
    assert.equal(userVersion(db), EXACT_MONEY_EM10_SCHEMA_VERSION);
    assert.equal(EXACT_MONEY_EM10_SCHEMA_VERSION, 905);
    const em10Evidence = seedCanonicalExecutionEvidence(db, {
      installationId: 'chain-install', schemaVersion: 905, backupId: 'em10-chain-backup', verificationId: 8105,
      actor: 'em10-chain', process: 'node-test', extraArtifacts: EM10_EXTRA_ARTIFACTS,
    });
    try {
      assert.throws(() => executeExactMoneyEm10Retirement(db, { actor: 'em10-chain', process: 'node-test', preconditions: { verifiedBackupId: 'em10-chain-backup', restoreDrillVerificationId: 8105, ...COMMON, ownerReadRetirementApprovalHash: H('1'), noSupportedConsumerEvidenceHash: H('2'), auditExportArchiveHash: H('3'), migrationReportArchiveHash: H('4'), strictStaticGuardEvidenceHash: H('5'), em9ActivationReportHash: activation.checksum } as never }), /executionWindow|artifact|canonical|byte/i);
      const consumerNotProven = withMutatedArtifact(em10Evidence.evidence, 'noSupportedConsumerEvidence', 'consumer-not-proven', (artifact) => {
        (artifact.body as Record<string, unknown>).noSupportedConsumers = false;
      });
      assert.throws(
        () => executeExactMoneyEm10Retirement(db, { actor: 'em10-chain', process: 'node-test', preconditions: { ...consumerNotProven, em9ActivationReportHash: activation.checksum } }),
        /no.*supported.*consumer/i,
      );
      executeExactMoneyEm10Retirement(db, {
        actor: 'em10-chain', process: 'node-test',
        preconditions: {
          ...em10Evidence.evidence,
          em9ActivationReportHash: activation.checksum,
        },
      });
    } finally {
      em10Evidence.cleanup();
    }

    assert.equal(isExactMoneyEm10RetirementComplete(db), true);
    const saleColumns = (db.prepare('PRAGMA table_info(sale_documents)').all() as Array<{ name: string }>).map((row) => row.name);
    assert.ok(saleColumns.includes('split_provenance'));
    assert.ok(saleColumns.includes('split_provenance_evidence_hash'));
    assert.equal(Number((db.prepare("SELECT count(*) c FROM exact_money_migration_reports WHERE slice_id IN ('em6','em7','em8')").get() as { c: number }).c), 3);
    assert.equal(Number((db.prepare('SELECT count(*) c FROM exact_money_em9_activation_reports').get() as { c: number }).c), 1);
    assert.equal(Number((db.prepare('SELECT count(*) c FROM exact_money_em10_retirement_reports').get() as { c: number }).c), 1);
  } finally {
    handle.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});
