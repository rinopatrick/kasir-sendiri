import type { BackupArtifactBlobRef } from './manifest.ts';
import { BackupError } from './service.ts';

const HEX_64 = /^[0-9a-f]{64}$/;
const BLOB_STATES: ReadonlySet<BackupArtifactBlobRef['state']> = new Set(['active', 'quarantined']);

export function failArtifact(code: string, message: string): never {
  throw new BackupError(code, message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Fail-closed validation of one candidate blob ref. Anything malformed — a bad hash,
 * a negative/unsafe byte size, an unknown state — is a substrate failure and must
 * never be silently omitted from the index, because omission would understate coverage.
 */
export function validateArtifactBlobRow(input: unknown): BackupArtifactBlobRef {
  if (!isObject(input)) failArtifact('artifact_blob_malformed', 'backup artifact blob row must be an object');
  const sha256 = input.sha256;
  if (typeof sha256 !== 'string' || !HEX_64.test(sha256)) {
    failArtifact('artifact_blob_malformed', 'backup artifact blob sha256 must be lowercase sha256 hex');
  }
  const byteSize = input.byteSize;
  if (!Number.isSafeInteger(byteSize) || (byteSize as number) < 0) {
    failArtifact('artifact_blob_malformed', 'backup artifact blob byte size must be a non-negative safe integer');
  }
  const state = input.state;
  if (typeof state !== 'string' || !BLOB_STATES.has(state as BackupArtifactBlobRef['state'])) {
    failArtifact('artifact_blob_malformed', 'backup artifact blob state is unknown');
  }
  const referencedAttachmentCount = input.referencedAttachmentCount;
  const tombstonedAttachmentCount = input.tombstonedAttachmentCount;
  if (!Number.isSafeInteger(referencedAttachmentCount) || (referencedAttachmentCount as number) < 0
    || !Number.isSafeInteger(tombstonedAttachmentCount) || (tombstonedAttachmentCount as number) < 0) {
    failArtifact('artifact_blob_malformed', 'backup artifact blob attachment reference counts must be non-negative safe integers');
  }
  if ((tombstonedAttachmentCount as number) > (referencedAttachmentCount as number)) {
    failArtifact('artifact_blob_malformed', 'tombstoned attachment count cannot exceed total attachment reference count');
  }
  return {
    sha256: sha256 as string,
    byteSize: byteSize as number,
    state: state as BackupArtifactBlobRef['state'],
    referencedAttachmentCount: referencedAttachmentCount as number,
    tombstonedAttachmentCount: tombstonedAttachmentCount as number,
  };
}

/** Canonical ordering: ascending by sha256 in UTF-16 code unit order (byte order for lowercase hex). */
export function sortArtifactBlobRefs(blobs: readonly BackupArtifactBlobRef[]): BackupArtifactBlobRef[] {
  const sorted = [...blobs].sort((first, second) => (first.sha256 < second.sha256 ? -1 : first.sha256 > second.sha256 ? 1 : 0));
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index - 1].sha256 === sorted[index].sha256) {
      failArtifact('artifact_blob_duplicate', 'backup artifact blob index contains a duplicate sha256');
    }
  }
  return sorted;
}

export function sumArtifactTotalBytes(blobs: readonly BackupArtifactBlobRef[]): number {
  let totalBytes = 0;
  for (const blob of blobs) {
    totalBytes += blob.byteSize;
    if (!Number.isSafeInteger(totalBytes)) {
      failArtifact('artifact_total_bytes_overflow', 'backup artifact total bytes overflow the safe integer range');
    }
  }
  return totalBytes;
}

/**
 * The store fingerprint is non-secret installation/store identity material: a SHA-256
 * digest of canonical store identity inputs computed by the caller. A raw absolute
 * path can be sensitive and is never accepted as a fingerprint.
 */
export function assertArtifactStoreFingerprint(input: unknown): string {
  if (typeof input !== 'string' || !HEX_64.test(input)) {
    failArtifact('invalid_store_fingerprint', 'artifact store fingerprint must be a lowercase sha256 hex digest of canonical store identity inputs, never a raw path');
  }
  return input;
}
