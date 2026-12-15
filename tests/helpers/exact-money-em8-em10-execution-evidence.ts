import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedEm7CanonicalExecutionEvidence } from './exact-money-em7-execution-evidence.ts';
import type { ExactMoneyArtifactReference } from '../../src/db/exact-money-precondition-artifacts.ts';
import type { ExactMoneyCoreExecutionArtifacts } from '../../src/db/exact-money-em8-precondition-artifacts.ts';
import { writePassingExactMoneyDrillEvidence } from './exact-money-drill-evidence.ts';
import { checksumExactMoneyRows } from '../../src/lib/exact-money-semantic-snapshot.ts';

export interface CanonicalSeedOptions {
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly backupId: string;
  readonly verificationId: number;
  readonly actor: string;
  readonly process: string;
  readonly extraArtifacts?: Record<string, string>;
}

function streamingDigestFixture(db: DatabaseSync, kind: string) {
  const sqlByKind: Record<string, string> = {
    active_policy_rules_export: 'SELECT * FROM auth_policy_rules WHERE active=1 ORDER BY rowid',
    pending_approvals_export: "SELECT * FROM approvals WHERE status='pending' ORDER BY rowid",
    customer_credit_export_review: 'SELECT * FROM customer_credit_policies ORDER BY rowid',
    audit_export_archive: 'SELECT * FROM audit_events ORDER BY rowid',
    migration_report_archive: 'SELECT * FROM exact_money_migration_reports ORDER BY rowid',
  };
  const sql = sqlByKind[kind];
  if (sql === undefined) return {};
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const digest = checksumExactMoneyRows(`kasir-sendiri/exact-money-evidence-export/v1\0${kind}\0`, statement.iterate());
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

function rewrite(reference: ExactMoneyArtifactReference, schemaVersion: number, backupId: string): ExactMoneyArtifactReference {
  const artifact = JSON.parse(readFileSync(reference.path, 'utf8')) as Record<string, unknown>;
  artifact.schemaVersion = schemaVersion;
  artifact.backupId = backupId;
  const bytes = `${JSON.stringify(artifact, null, 2)}\n`;
  writeFileSync(reference.path, bytes, 'utf8');
  return { path: reference.path, sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') };
}

export function seedCanonicalExecutionEvidence(db: DatabaseSync, options: CanonicalSeedOptions) {
  const seed = seedEm7CanonicalExecutionEvidence(db, [], options.installationId, options.actor, options.process, options.backupId, options.verificationId, options.schemaVersion);
  try {
    const artifacts = {} as ExactMoneyCoreExecutionArtifacts & Record<string, ExactMoneyArtifactReference>;
    for (const [field, reference] of Object.entries(seed.evidence.artifacts)) {
      artifacts[field] = rewrite(reference, options.schemaVersion, options.backupId);
    }
    const template = JSON.parse(readFileSync(seed.evidence.artifacts.serialIntegrationLock.path, 'utf8')) as Record<string, unknown>;
    for (const [field, kind] of Object.entries(options.extraArtifacts ?? {})) {
      const artifact = {
        formatVersion: 1,
        artifactKind: kind,
        installationId: options.installationId,
        schemaVersion: options.schemaVersion,
        appVersion: template.appVersion,
        executionWindow: seed.executionWindow,
        backupId: options.backupId,
        createdAt: template.createdAt,
        body: {
          complete: true,
          exportComplete: true,
          ownerReviewed: true,
          digitPreservationCertified: true,
          ownerApproved: true,
          consumerInventoryComplete: true,
          noSupportedConsumers: true,
          archiveComplete: true,
          guardPassed: true,
          finalizedAt: template.createdAt,
          ...streamingDigestFixture(db, kind),
        },
      };
      const bytes = `${JSON.stringify(artifact, null, 2)}\n`;
      const path = join(seed.root, `${kind}.json`);
      writeFileSync(path, bytes, { encoding: 'utf8', flag: 'wx' });
      artifacts[field] = { path, sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') };
    }
    const drillEvidenceBundle = writePassingExactMoneyDrillEvidence(seed.root, {
      installationId: options.installationId,
      schemaVersion: options.schemaVersion,
      appVersion: String(template.appVersion),
      backupId: options.backupId,
      executionWindow: seed.executionWindow,
    }, String(template.createdAt)).reference;
    const artifactsWithDrillEvidence = { ...artifacts, drillEvidenceBundle };
    return {
      evidence: {
        verifiedBackupId: options.backupId,
        restoreDrillVerificationId: options.verificationId,
        executionWindow: seed.executionWindow,
        artifacts: artifactsWithDrillEvidence,
      },
      cleanup: seed.cleanup,
    };
  } catch (error) {
    seed.cleanup();
    throw error;
  }
}

export const EM8_EXTRA_ARTIFACTS = {
  activePolicyRulesExport: 'active_policy_rules_export',
  pendingApprovalsExport: 'pending_approvals_export',
  customerCreditExportReview: 'customer_credit_export_review',
  customerCreditDigitPreservationCertification: 'customer_credit_digit_preservation_certification',
} as const;

export const EM10_EXTRA_ARTIFACTS = {
  ownerReadRetirementApproval: 'owner_read_retirement_approval',
  noSupportedConsumerEvidence: 'no_supported_consumer_evidence',
  auditExportArchive: 'audit_export_archive',
  migrationReportArchive: 'migration_report_archive',
  strictStaticGuardEvidence: 'strict_static_guard_evidence',
} as const;
