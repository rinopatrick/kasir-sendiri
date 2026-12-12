import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedEm7CanonicalExecutionEvidence } from './exact-money-em7-execution-evidence.ts';
import type { ExactMoneyArtifactReference } from '../../src/db/exact-money-precondition-artifacts.ts';
import type { ExactMoneyCoreExecutionArtifacts } from '../../src/db/exact-money-em8-precondition-artifacts.ts';
import { writePassingExactMoneyDrillEvidence } from './exact-money-drill-evidence.ts';

export interface CanonicalSeedOptions {
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly backupId: string;
  readonly verificationId: number;
  readonly actor: string;
  readonly process: string;
  readonly extraArtifacts?: Record<string, string>;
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
