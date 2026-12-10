import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';

export interface BackupArtifactBlobRef {
  sha256: string;
  byteSize: number;
  state: 'active' | 'quarantined';
  /** Snapshot count of attachment rows that reference this blob. */
  referencedAttachmentCount: number;
  /** Snapshot count of tombstoned attachment rows that reference this blob; this is a subset of referencedAttachmentCount. */
  tombstonedAttachmentCount: number;
}
export interface BackupArtifactSetManifest {
  artifactSetId: 'attachment-external-bytes';
  formatVersion: 1;
  installationId: string;
  storeFormatVersion: 1;
  storeFingerprint: string;
  blobCount: number;
  totalBytes: number;
  blobIndexSha256: string;
  blobs?: readonly BackupArtifactBlobRef[];
  createdAt: string;
  encryptionPosture: 'plaintext_internal_protected_root_only';
  authenticityPosture: 'signed_by_parent_manifest';
  provenancePosture: 'anchored_with_parent_manifest';
  malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim';
  copyCustody: {
    inheritsParentCustody: true;
    custodyEventsRequired: true;
  };
  copyStatus: 'interface_only_not_copied' | 'copied' | 'verified';
}
export interface BackupArtifactProviderInput {
  installationId: string;
  createdAt: string;
  /** Read-only SQLite snapshot path and committed hash for snapshot-derived artifact metadata. */
  snapshotPath: string;
  databaseSnapshotSha256: string;
  /** Per-backup, per-artifact-set local artifact directory. Providers must never persist this path in manifests. */
  artifactDirectory: string;
}
export interface BackupArtifactProvider {
  artifactSetId: 'attachment-external-bytes';
  collectManifest(input: BackupArtifactProviderInput): BackupArtifactSetManifest;
}
export interface BackupManifestV2 {
  formatVersion: 2;
  backupId: string;
  backupSequence: number;
  installationId: string;
  createdAt: string;
  kind: 'manual' | 'scheduled' | 'pre_update' | 'pre_restore' | 'drill';
  appVersion: string;
  schemaVersion: number;
  snapshotSha256: string;
  snapshotBytes: number;
  payloadSha256: string;
  payloadBytes: number;
  encryption: {
    algorithm: 'RSA_OAEP_SHA256+AES_256_GCM';
    recipientKeyFingerprint: string;
    recoveryKeyEpochId: string;
  };
  authenticity: {
    signatureAlgorithm: 'Ed25519';
    signingKeyFingerprint: string;
    signingKeyEpochId: string;
    signedManifestSha256: string;
  };
  artifactCoverage: 'database_only_no_external_bytes_claimed' | 'database_plus_interface_manifest_only' | 'database_plus_external_bytes';
  artifactSets: readonly BackupArtifactSetManifest[];
  copyCustody: { custodyRequired: true; catalogAnchorRequired: true };
}

const HEX_64 = /^[0-9a-f]{64}$/;
const KINDS: ReadonlySet<BackupManifestV2['kind']> = new Set(['manual', 'scheduled', 'pre_update', 'pre_restore', 'drill']);
const COVERAGE: ReadonlySet<BackupManifestV2['artifactCoverage']> = new Set(['database_only_no_external_bytes_claimed', 'database_plus_interface_manifest_only', 'database_plus_external_bytes']);
const COPY_STATUS: ReadonlySet<BackupArtifactSetManifest['copyStatus']> = new Set(['interface_only_not_copied', 'copied', 'verified']);
const MANIFEST_KEYS = ['appVersion', 'artifactCoverage', 'artifactSets', 'authenticity', 'backupId', 'backupSequence', 'copyCustody', 'createdAt', 'encryption', 'formatVersion', 'installationId', 'kind', 'payloadBytes', 'payloadSha256', 'schemaVersion', 'snapshotBytes', 'snapshotSha256'];
const ENCRYPTION_KEYS = ['algorithm', 'recipientKeyFingerprint', 'recoveryKeyEpochId'];
const AUTHENTICITY_KEYS = ['signatureAlgorithm', 'signedManifestSha256', 'signingKeyEpochId', 'signingKeyFingerprint'];
const ARTIFACT_KEYS = ['artifactSetId', 'authenticityPosture', 'blobCount', 'blobIndexSha256', 'copyCustody', 'copyStatus', 'createdAt', 'encryptionPosture', 'formatVersion', 'installationId', 'malwareScanPosture', 'provenancePosture', 'storeFormatVersion', 'storeFingerprint', 'totalBytes'];
const ARTIFACT_BLOB_KEYS = ['byteSize', 'referencedAttachmentCount', 'sha256', 'state', 'tombstonedAttachmentCount'];

function fail(message: string): never {
  throw new Error(`backup manifest ${message}`);
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, expected: readonly string[], noun: string): void {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    fail(`${noun} has unknown or missing fields`);
  }
}
function nonEmptyString(value: unknown, noun: string, max = 512): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    fail(`${noun} must be a non-empty bounded string`);
  }
  return value;
}
function hex64(value: unknown, noun: string): string {
  if (typeof value !== 'string' || !HEX_64.test(value)) fail(`${noun} must be lowercase sha256 hex`);
  return value;
}
function byteCount(value: unknown, noun: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${noun} must be a non-negative safe integer`);
  return value as number;
}
function isoTime(value: unknown, noun: string): string {
  const text = nonEmptyString(value, noun, 64);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text) || Number.isNaN(Date.parse(text))) {
    fail(`${noun} must be an exact UTC ISO timestamp`);
  }
  return text;
}
function literal<T extends string>(value: unknown, allowed: ReadonlySet<T>, noun: string): T {
  if (typeof value !== 'string' || !allowed.has(value as T)) fail(`${noun} has an unsupported value`);
  return value as T;
}
function validateBlobRef(value: unknown): BackupArtifactBlobRef {
  if (!isObject(value)) fail('artifact blob ref must be an object');
  exactKeys(value, ARTIFACT_BLOB_KEYS, 'artifact blob ref');
  const referencedAttachmentCount = byteCount(value.referencedAttachmentCount, 'artifact referenced attachment count');
  const tombstonedAttachmentCount = byteCount(value.tombstonedAttachmentCount, 'artifact tombstoned attachment count');
  if (tombstonedAttachmentCount > referencedAttachmentCount) {
    fail('artifact tombstoned attachment count cannot exceed referenced attachment count');
  }
  return {
    sha256: hex64(value.sha256, 'artifact blob sha256'),
    byteSize: byteCount(value.byteSize, 'artifact blob byte size'),
    state: literal(value.state, new Set<'active' | 'quarantined'>(['active', 'quarantined']), 'artifact blob state'),
    referencedAttachmentCount,
    tombstonedAttachmentCount,
  };
}
export function validateBackupArtifactSetManifest(input: unknown): BackupArtifactSetManifest {
  if (!isObject(input)) fail('artifact set manifest must be an object');
  const hasBlobs = Object.hasOwn(input, 'blobs') && input.blobs !== undefined;
  exactKeys(input, hasBlobs ? [...ARTIFACT_KEYS, 'blobs'] : ARTIFACT_KEYS, 'artifact set manifest');
  if (hasBlobs && !Array.isArray(input.blobs)) fail('artifact blobs must be an array');
  const blobs = hasBlobs ? (input.blobs as unknown[]).map(validateBlobRef) : undefined;
  if (hasBlobs) {
    for (let index = 1; index < blobs!.length; index += 1) {
      if (blobs![index - 1].sha256 >= blobs![index].sha256) fail('artifact blobs must be sorted by unique sha256');
    }
    const count = byteCount(input.blobCount, 'artifact blob count');
    const totalBytes = byteCount(input.totalBytes, 'artifact total bytes');
    if (count !== blobs!.length) fail('artifact blob count does not match embedded blobs');
    let embeddedTotalBytes = 0;
    for (const blob of blobs!) {
      embeddedTotalBytes += blob.byteSize;
      if (!Number.isSafeInteger(embeddedTotalBytes)) fail('artifact total bytes overflow safe integer range');
    }
    if (totalBytes !== embeddedTotalBytes) fail('artifact total bytes do not match embedded blobs');
    if (hex64(input.blobIndexSha256, 'artifact blob index hash') !== canonicalPayloadHash(blobs)) {
      fail('artifact blob index hash does not match canonical sorted blob refs');
    }
  } else {
    byteCount(input.blobCount, 'artifact blob count');
    byteCount(input.totalBytes, 'artifact total bytes');
    hex64(input.blobIndexSha256, 'artifact blob index hash');
  }
  const copyCustody = input.copyCustody;
  if (!isObject(copyCustody)) fail('artifact copy custody must be an object');
  exactKeys(copyCustody, ['custodyEventsRequired', 'inheritsParentCustody'], 'artifact copy custody');
  if (copyCustody.inheritsParentCustody !== true || copyCustody.custodyEventsRequired !== true) {
    fail('artifact copy custody must inherit parent custody and require custody events');
  }
  return {
    artifactSetId: literal(input.artifactSetId, new Set(['attachment-external-bytes']), 'artifact set id'),
    formatVersion: input.formatVersion === 1 ? 1 : fail('artifact formatVersion must be 1'),
    installationId: nonEmptyString(input.installationId, 'artifact installation id'),
    storeFormatVersion: input.storeFormatVersion === 1 ? 1 : fail('artifact store format version must be 1'),
    storeFingerprint: hex64(input.storeFingerprint, 'artifact store fingerprint'),
    blobCount: byteCount(input.blobCount, 'artifact blob count'),
    totalBytes: byteCount(input.totalBytes, 'artifact total bytes'),
    blobIndexSha256: hex64(input.blobIndexSha256, 'artifact blob index hash'),
    ...(blobs === undefined ? {} : { blobs }),
    createdAt: isoTime(input.createdAt, 'artifact createdAt'),
    encryptionPosture: literal(input.encryptionPosture, new Set(['plaintext_internal_protected_root_only']), 'artifact encryption posture'),
    authenticityPosture: literal(input.authenticityPosture, new Set(['signed_by_parent_manifest']), 'artifact authenticity posture'),
    provenancePosture: literal(input.provenancePosture, new Set(['anchored_with_parent_manifest']), 'artifact provenance posture'),
    malwareScanPosture: literal(input.malwareScanPosture, new Set(['not_scanned_opaque_evidence_no_safety_claim']), 'artifact malware scan posture'),
    copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
    copyStatus: literal(input.copyStatus, COPY_STATUS, 'artifact copy status'),
  };
}
export function validateBackupManifestV2(input: unknown): BackupManifestV2 {
  if (!isObject(input)) fail('must be an object');
  exactKeys(input, MANIFEST_KEYS, 'manifest');
  if (!isObject(input.encryption)) fail('encryption must be an object');
  exactKeys(input.encryption, ENCRYPTION_KEYS, 'manifest encryption');
  if (!isObject(input.authenticity)) fail('authenticity must be an object');
  exactKeys(input.authenticity, AUTHENTICITY_KEYS, 'manifest authenticity');
  if (!isObject(input.copyCustody)) fail('copy custody must be an object');
  exactKeys(input.copyCustody, ['catalogAnchorRequired', 'custodyRequired'], 'manifest copy custody');
  if (input.copyCustody.custodyRequired !== true || input.copyCustody.catalogAnchorRequired !== true) {
    fail('copy custody and catalog anchor requirements must be true');
  }
  if (!Array.isArray(input.artifactSets)) fail('artifactSets must be an array');
  const artifactSets = input.artifactSets.map(validateBackupArtifactSetManifest);
  if (artifactSets.length > 1) fail('duplicate artifact set ids are forbidden');
  const coverage = literal(input.artifactCoverage, COVERAGE, 'artifactCoverage');
  if (artifactSets.length === 0 && coverage !== 'database_only_no_external_bytes_claimed') {
    fail('artifact coverage cannot claim artifact sets when artifactSets is empty');
  }
  if (artifactSets.length > 0 && coverage === 'database_only_no_external_bytes_claimed') {
    fail('artifact coverage cannot omit present artifact sets');
  }
  if (artifactSets.some((artifact) => artifact.copyStatus !== 'verified') && coverage === 'database_plus_external_bytes') {
    fail('external byte coverage requires every artifact set to be verified');
  }
  if (artifactSets.some((artifact) => artifact.copyStatus !== 'interface_only_not_copied') && coverage === 'database_plus_interface_manifest_only') {
    fail('interface-only artifact coverage cannot contain copied or verified artifact claims');
  }
  for (const artifact of artifactSets) {
    if (artifact.installationId !== input.installationId) fail('artifact installation id does not match the parent manifest');
    if (artifact.createdAt !== input.createdAt) fail('artifact creation timestamp does not match the parent manifest');
  }
  return {
    formatVersion: input.formatVersion === 2 ? 2 : fail('formatVersion must be 2'),
    backupId: nonEmptyString(input.backupId, 'backup id'),
    backupSequence: byteCount(input.backupSequence, 'backup sequence') > 0 ? byteCount(input.backupSequence, 'backup sequence') : fail('backup sequence must be positive'),
    installationId: nonEmptyString(input.installationId, 'installation id'),
    createdAt: isoTime(input.createdAt, 'createdAt'),
    kind: literal(input.kind, KINDS, 'backup kind'),
    appVersion: nonEmptyString(input.appVersion, 'app version', 128),
    schemaVersion: byteCount(input.schemaVersion, 'schema version') > 0 ? byteCount(input.schemaVersion, 'schema version') : fail('schema version must be positive'),
    snapshotSha256: hex64(input.snapshotSha256, 'snapshot sha256'),
    snapshotBytes: byteCount(input.snapshotBytes, 'snapshot bytes'),
    payloadSha256: hex64(input.payloadSha256, 'payload sha256'),
    payloadBytes: byteCount(input.payloadBytes, 'payload bytes'),
    encryption: {
      algorithm: input.encryption.algorithm === 'RSA_OAEP_SHA256+AES_256_GCM' ? 'RSA_OAEP_SHA256+AES_256_GCM' : fail('unsupported encryption algorithm'),
      recipientKeyFingerprint: hex64(input.encryption.recipientKeyFingerprint, 'recipient key fingerprint'),
      recoveryKeyEpochId: nonEmptyString(input.encryption.recoveryKeyEpochId, 'recovery key epoch id'),
    },
    authenticity: {
      signatureAlgorithm: input.authenticity.signatureAlgorithm === 'Ed25519' ? 'Ed25519' : fail('unsupported signature algorithm'),
      signingKeyFingerprint: hex64(input.authenticity.signingKeyFingerprint, 'signing key fingerprint'),
      signingKeyEpochId: nonEmptyString(input.authenticity.signingKeyEpochId, 'signing key epoch id'),
      signedManifestSha256: hex64(input.authenticity.signedManifestSha256, 'signed manifest sha256'),
    },
    artifactCoverage: coverage,
    artifactSets,
    copyCustody: { custodyRequired: true, catalogAnchorRequired: true },
  };
}
export function serializeBackupManifestV2(manifest: unknown): string {
  return canonicalJson(validateBackupManifestV2(manifest));
}
export function parseBackupManifestV2(text: string): BackupManifestV2 {
  if (typeof text !== 'string' || text.length === 0 || text.includes('\0')) fail('manifest text is empty or contains NUL');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('manifest is malformed JSON');
  }
  const manifest = validateBackupManifestV2(parsed);
  if (canonicalJson(manifest) !== text) fail('manifest file bytes differ from canonical serialization');
  return manifest;
}
export function backupManifestSigningPayload(manifest: unknown): BackupManifestV2 {
  const valid = validateBackupManifestV2(manifest);
  return {
    ...valid,
    authenticity: {
      ...valid.authenticity,
      signedManifestSha256: '0'.repeat(64),
    },
  };
}
