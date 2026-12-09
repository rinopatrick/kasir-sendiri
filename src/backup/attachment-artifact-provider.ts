import type { DatabaseSync } from 'node:sqlite';
import {
  validateBackupArtifactSetManifest,
  type BackupArtifactProvider,
  type BackupArtifactSetManifest,
} from './manifest.ts';
import {
  assertArtifactStoreFingerprint,
  canonicalArtifactBlobIndexSha256,
  failArtifact,
  sortArtifactBlobRefs,
  sumArtifactTotalBytes,
  validateArtifactBlobRow,
} from './artifact-provider.ts';

/**
 * Interface-only artifact manifest provider for the `attachment-external-bytes`
 * artifact set (backup substrate plan task 6). It commits the protected manifest to
 * the exact attachment blob index — every row of `attachment_blobs`, active and
 * quarantined — through the canonical hash-of-index. It never copies bytes and never
 * claims byte coverage: `copyStatus` is always `interface_only_not_copied` here.
 * Byte replication/verification belongs to the later attachment backup lane.
 *
 * Fail-closed posture: a missing/unreadable `attachment_blobs` table is a substrate
 * failure, never silent empty coverage; malformed rows fail the whole backup rather
 * than being dropped, because dropping them would understate the committed index.
 */
export function createAttachmentArtifactManifestProvider(db: DatabaseSync, input: {
  storeFingerprint: string;
  includeBlobRefs?: boolean;
}): BackupArtifactProvider {
  if (!db || typeof db.prepare !== 'function') {
    failArtifact('artifact_store_unavailable', 'an open database is required to collect the attachment artifact index');
  }
  const storeFingerprint = assertArtifactStoreFingerprint(input?.storeFingerprint);
  const includeBlobRefs = input?.includeBlobRefs === true;
  return {
    artifactSetId: 'attachment-external-bytes',
    collectManifest({ installationId, createdAt }: { installationId: string; createdAt: string }): BackupArtifactSetManifest {
      let rows: unknown[];
      try {
        rows = db.prepare('SELECT sha256, byte_size, state FROM attachment_blobs').all() as unknown[];
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        failArtifact('artifact_index_unreadable', `attachment blob index cannot be read; this is a substrate failure, not empty coverage: ${reason}`);
      }
      const blobs = sortArtifactBlobRefs(rows!.map((row) => validateArtifactBlobRow(
        row !== null && typeof row === 'object'
          ? { sha256: (row as Record<string, unknown>).sha256, byteSize: (row as Record<string, unknown>).byte_size, state: (row as Record<string, unknown>).state }
          : row,
      )));
      const manifest: BackupArtifactSetManifest = {
        artifactSetId: 'attachment-external-bytes',
        formatVersion: 1,
        installationId,
        storeFormatVersion: 1,
        storeFingerprint,
        blobCount: blobs.length,
        totalBytes: sumArtifactTotalBytes(blobs),
        blobIndexSha256: canonicalArtifactBlobIndexSha256(blobs),
        ...(includeBlobRefs ? { blobs } : {}),
        createdAt,
        encryptionPosture: 'same_as_parent_backup_package',
        authenticityPosture: 'signed_by_parent_manifest',
        provenancePosture: 'anchored_with_parent_manifest',
        copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
        copyStatus: 'interface_only_not_copied',
      };
      return validateBackupArtifactSetManifest(manifest);
    },
  };
}
