import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { applicationVersion } from '../lib/app-meta.ts';
import { sha256Canonical } from './exact-money-conversion.ts';
import {
  validateExactMoneyExecutionArtifacts,
  type ExactMoneyArtifactReference,
  type ExactMoneyExecutionWindow,
} from './exact-money-precondition-artifacts.ts';

export interface ExactMoneyCoreExecutionArtifacts {
  readonly semanticSnapshot: ExactMoneyArtifactReference;
  readonly maintenanceWindowAttestation: ExactMoneyArtifactReference;
  readonly stoppedProcessList: ExactMoneyArtifactReference;
  readonly twoProcessWriterRehearsal: ExactMoneyArtifactReference;
  readonly continuityProcedure: ExactMoneyArtifactReference;
  readonly ownerDowntimeAcceptance: ExactMoneyArtifactReference;
  readonly serialIntegrationLock: ExactMoneyArtifactReference;
  readonly drillEvidenceBundle?: ExactMoneyArtifactReference;
}

export interface ExactMoneyCanonicalEvidence<TArtifacts = ExactMoneyCoreExecutionArtifacts> {
  readonly verifiedBackupId: string;
  readonly restoreDrillVerificationId: number;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly artifacts: TArtifacts;
}

type Row = Record<string, unknown>;
const MAX_ARTIFACT_BYTES = 1024 * 1024;

function fail(slice: string, message: string): never {
  throw new Error(`${slice} precondition evidence failed: ${message}`);
}

function object(value: unknown, label: string, slice: string): Row {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(slice, `${label} must be an object`);
  return value as Row;
}

function isoMs(value: unknown, label: string, slice: string): number {
  if (typeof value !== 'string') fail(slice, `${label} must be an ISO timestamp`);
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) fail(slice, `${label} must be an ISO timestamp`);
  return ms;
}

function validateExtraArtifact(input: {
  readonly slice: string;
  readonly reference: ExactMoneyArtifactReference | undefined;
  readonly field: string;
  readonly kind: string;
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly drillMs: number;
}): { hash: string; body: Row; artifact: Row } {
  const label = `artifact ${input.field}`;
  if (input.reference === undefined) fail(input.slice, `${label} is required`);
  if (!isAbsolute(input.reference.path)) fail(input.slice, `${label} path must be absolute`);
  if (!/^[a-f0-9]{64}$/.test(input.reference.sha256)) fail(input.slice, `${label} reference hash must be lowercase sha256 hex`);
  let bytes: Buffer;
  try {
    const stat = statSync(input.reference.path);
    if (!stat.isFile() || stat.size > MAX_ARTIFACT_BYTES) fail(input.slice, `${label} must be a regular file within the size budget`);
    bytes = readFileSync(input.reference.path);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`${input.slice} precondition evidence failed:`)) throw error;
    fail(input.slice, `${label} cannot be read`);
  }
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== input.reference.sha256) fail(input.slice, `${label} byte hash does not match its reference hash`);
  let parsed: unknown;
  try { parsed = JSON.parse(bytes.toString('utf8')); } catch { fail(input.slice, `${label} is not valid JSON`); }
  const artifact = object(parsed, label, input.slice);
  if (artifact.formatVersion !== 1 || artifact.artifactKind !== input.kind) fail(input.slice, `${label} has invalid format or kind`);
  if (artifact.installationId !== input.installationId) fail(input.slice, `${label} is not installation-bound`);
  if (artifact.schemaVersion !== input.schemaVersion || artifact.appVersion !== input.appVersion) fail(input.slice, `${label} is not schema/app-bound`);
  if (artifact.backupId !== input.backupId) fail(input.slice, `${label} is not backup-bound`);
  const window = object(artifact.executionWindow, `${label}.executionWindow`, input.slice);
  if (window.id !== input.executionWindow.id || window.startedAt !== input.executionWindow.startedAt || window.endsAt !== input.executionWindow.endsAt) {
    fail(input.slice, `${label} is not execution-window-bound`);
  }
  const start = isoMs(input.executionWindow.startedAt, 'executionWindow.startedAt', input.slice);
  const end = isoMs(input.executionWindow.endsAt, 'executionWindow.endsAt', input.slice);
  const created = isoMs(artifact.createdAt, `${label}.createdAt`, input.slice);
  if (created < start || created > end) fail(input.slice, `${label} was sealed outside the approved execution window`);
  if (created < input.drillMs) fail(input.slice, `${label} was not sealed after the restore drill`);
  if (created > Date.now()) fail(input.slice, `${label} was sealed in the future`);
  const body = object(artifact.body, `${label}.body`, input.slice);
  if (body.complete !== true) fail(input.slice, `${label} does not attest complete owner-reviewed evidence`);
  const requiredTrueFlags: Record<string, readonly string[]> = {
    activePolicyRulesExport: ['exportComplete'],
    pendingApprovalsExport: ['exportComplete'],
    customerCreditExportReview: ['ownerReviewed'],
    customerCreditDigitPreservationCertification: ['digitPreservationCertified'],
    ownerReadRetirementApproval: ['ownerApproved'],
    noSupportedConsumerEvidence: ['consumerInventoryComplete', 'noSupportedConsumers'],
    auditExportArchive: ['archiveComplete'],
    migrationReportArchive: ['archiveComplete'],
    strictStaticGuardEvidence: ['guardPassed'],
  };
  for (const flag of requiredTrueFlags[input.field] ?? []) {
    if (body[flag] !== true) fail(input.slice, `${label} does not affirm ${flag}`);
  }
  const streamingDigestArtifacts = new Set(['activePolicyRulesExport', 'pendingApprovalsExport', 'customerCreditExportReview', 'auditExportArchive', 'migrationReportArchive']);
  if (streamingDigestArtifacts.has(input.field)) {
    if (body.exportMode !== 'streaming-row-digest' || body.rowsMaterialized !== false || 'rows' in body) {
      fail(input.slice, `${label} does not use the scale-safe streaming-row-digest export contract`);
    }
    if (typeof body.rowHash !== 'string' || !/^[a-f0-9]{64}$/.test(body.rowHash)) fail(input.slice, `${label}.rowHash must be lowercase sha256 hex`);
    const digest = object(body.rowDigest, `${label}.body.rowDigest`, input.slice);
    if (digest.formatVersion !== 1 || digest.algorithm !== 'sqlite-canonical-row-sha256-chain' || digest.ordering !== 'rowid' || digest.valueEncoding !== 'sqlite-exact-canonical-row-v1') {
      fail(input.slice, `${label}.rowDigest has invalid streaming digest metadata`);
    }
    if (digest.checksum !== body.rowHash || typeof digest.checksum !== 'string' || !/^[a-f0-9]{64}$/.test(digest.checksum)) {
      fail(input.slice, `${label}.rowDigest checksum does not match rowHash`);
    }
    for (const field of ['rowCount', 'canonicalBytes', 'maxRowBytes'] as const) {
      if (typeof digest[field] !== 'number' || !Number.isSafeInteger(digest[field]) || Number(digest[field]) < 0) fail(input.slice, `${label}.rowDigest.${field} must be a non-negative safe integer`);
    }
    if (Number(digest.maxRowBytes) > Number(digest.canonicalBytes)) fail(input.slice, `${label}.rowDigest byte counters are inconsistent`);
    if (Number(digest.rowCount) === 0 && (Number(digest.canonicalBytes) !== 0 || Number(digest.maxRowBytes) !== 0)) fail(input.slice, `${label}.rowDigest empty-row counters are inconsistent`);
    if (Number(digest.rowCount) > 0 && Number(digest.maxRowBytes) === 0) fail(input.slice, `${label}.rowDigest non-empty rows lack canonical bytes`);
  }
  return { hash, body, artifact };
}

export function validateExactMoneyCanonicalPreconditions(db: DatabaseSync, input: {
  readonly slice: 'EM-8' | 'EM-9' | 'EM-10';
  readonly actor: string;
  readonly process: string;
  readonly schemaVersion: number;
  readonly predecessorReportHash: string;
  readonly evidence: ExactMoneyCanonicalEvidence<ExactMoneyCoreExecutionArtifacts> | undefined;
  readonly consumeArtifact?: boolean;
  readonly extraArtifactKinds?: Record<string, string>;
  readonly extraArtifactValidators?: Record<string, (input: {
    readonly hash: string;
    readonly body: Row;
    readonly artifact: Row;
    readonly context: {
      readonly installationId: string;
      readonly schemaVersion: number;
      readonly appVersion: string;
      readonly backupId: string;
      readonly executionWindow: ExactMoneyExecutionWindow;
      readonly drillMs: number;
    };
  }) => void>;
}): string {
  if (input.evidence === undefined) fail(input.slice, 'canonical execution evidence is required');
  const installation = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (!installation?.installation_id) fail(input.slice, 'installation identity is missing');
  const backup = db.prepare('SELECT installation_id, created_at, status, authenticity_status, schema_version, app_version FROM backup_inventory WHERE id=?').get(input.evidence.verifiedBackupId) as {
    installation_id: string; created_at: string; status: string; authenticity_status: string; schema_version: number; app_version: string;
  } | undefined;
  if (!backup || backup.status !== 'verified' || backup.authenticity_status !== 'verified') fail(input.slice, 'verified authentic backup evidence is missing');
  if (backup.installation_id !== installation.installation_id) fail(input.slice, 'backup evidence is not installation-bound');
  if (backup.schema_version !== input.schemaVersion) fail(input.slice, `backup evidence is not bound to lane-local schema ${input.schemaVersion}`);
  if (backup.app_version !== applicationVersion()) fail(input.slice, 'backup evidence is not bound to the running app version');
  const drill = db.prepare("SELECT verified_at, result, integrity_ok, foreign_key_ok, installation_match, schema_version, app_version FROM backup_verifications WHERE id=? AND backup_id=? AND verification_kind='restore_file_drill'").get(input.evidence.restoreDrillVerificationId, input.evidence.verifiedBackupId) as {
    verified_at: string; result: string; integrity_ok: number; foreign_key_ok: number; installation_match: number; schema_version: number; app_version: string;
  } | undefined;
  if (!drill || drill.result !== 'pass' || drill.integrity_ok !== 1 || drill.foreign_key_ok !== 1 || drill.installation_match !== 1) fail(input.slice, 'passing restore-file drill evidence is missing');
  if (drill.schema_version !== input.schemaVersion || drill.app_version !== backup.app_version) fail(input.slice, 'restore drill is not schema/app-bound');

  const core = validateExactMoneyExecutionArtifacts(db, {
    actor: input.actor,
    process: input.process,
    installationId: installation.installation_id,
    schemaVersion: input.schemaVersion,
    appVersion: backup.app_version,
    backupId: input.evidence.verifiedBackupId,
    backupCreatedAt: backup.created_at,
    restoreDrillVerificationId: input.evidence.restoreDrillVerificationId,
    drillVerifiedAt: drill.verified_at,
    executionWindow: input.evidence.executionWindow,
    artifacts: input.evidence.artifacts,
    em6ReportHash: input.predecessorReportHash,
    consumeArtifact: input.consumeArtifact,
  });
  const extraHashes: Record<string, string> = {};
  const drillMs = isoMs(drill.verified_at, 'restore drill verified_at', input.slice);
  for (const [field, kind] of Object.entries(input.extraArtifactKinds ?? {})) {
    const artifact = validateExtraArtifact({
      slice: input.slice,
      reference: (input.evidence.artifacts as unknown as Record<string, ExactMoneyArtifactReference | undefined>)[field],
      field,
      kind,
      installationId: installation.installation_id,
      schemaVersion: input.schemaVersion,
      appVersion: backup.app_version,
      backupId: input.evidence.verifiedBackupId,
      executionWindow: input.evidence.executionWindow,
      drillMs,
    });
    input.extraArtifactValidators?.[field]?.({
      hash: artifact.hash,
      body: artifact.body,
      artifact: artifact.artifact,
      context: {
        installationId: installation.installation_id,
        schemaVersion: input.schemaVersion,
        appVersion: backup.app_version,
        backupId: input.evidence.verifiedBackupId,
        executionWindow: input.evidence.executionWindow,
        drillMs,
      },
    });
    extraHashes[field] = artifact.hash;
  }
  return sha256Canonical({
    formatVersion: 2,
    corePreconditionEvidenceHash: core.preconditionEvidenceHash,
    extraArtifactHashes: extraHashes,
    predecessorReportHash: input.predecessorReportHash,
  });
}
