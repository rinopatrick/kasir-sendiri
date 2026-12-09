import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { canonicalJson } from '../lib/canonical-json.ts';
import {
  failArtifact,
  sortArtifactBlobRefs,
  sumArtifactTotalBytes,
  validateArtifactBlobRow,
} from './artifact-provider.ts';

/**
 * Dependency-inverted attachment backup contract (attachment backup integration plan
 * section 3). This module implements only the snapshot index extractor: it reads the
 * SQLite backup snapshot file — never the live database — and commits every
 * `attachment_blobs` row, active and quarantined, including blobs referenced only by
 * tombstoned attachments, into a deterministic canonical index.
 *
 * The index is opaque-evidence metadata only. It is not a malware scan and makes no
 * byte-safety claim; `malwareScanPosture` says so explicitly. The index never carries
 * storage keys, absolute paths, uploader identity metadata, or secret material.
 */
export type AttachmentBackupBlobState = 'active' | 'quarantined';

export interface AttachmentBackupBlobRef {
  sha256: string;
  byteSize: number;
  state: AttachmentBackupBlobState;
  /**
   * Count of every attachment row referencing this blob, regardless of attachment
   * lifecycle status. A tombstoned attachment still references the blob — that
   * reference is exactly why the evidence bytes must be retained — so tombstoned
   * rows are counted here as well as in `tombstonedAttachmentCount`.
   */
  referencedAttachmentCount: number;
  /** Count of referencing attachment rows whose status is `tombstoned`; always `<= referencedAttachmentCount`. */
  tombstonedAttachmentCount: number;
}

export interface AttachmentArtifactIndex {
  artifactSetId: 'attachment-external-bytes';
  formatVersion: 1;
  installationId: string;
  databaseSnapshotSha256: string;
  blobCount: number;
  totalBytes: number;
  blobIndexSha256: string;
  blobs: readonly AttachmentBackupBlobRef[];
  malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim';
}

export interface AttachmentArtifactIndexInput {
  snapshotPath: string;
  installationId: string;
  databaseSnapshotSha256: string;
}

const HEX_64 = /^[0-9a-f]{64}$/;
const OBJECT_KEY = /^objects\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{64})$/;
const ATTACHMENT_STATUSES: ReadonlySet<string> = new Set(['active', 'quarantined', 'tombstoned']);
const REQUIRED_TABLES = ['attachment_blobs', 'attachments'] as const;

function assertSnapshotPath(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0 || input.includes('\0')) {
    failArtifact('invalid_snapshot_path', 'snapshot path must be a non-empty string without NUL');
  }
  return input;
}

function assertInstallationId(input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0 || input.length > 512 || /[\u0000-\u001f\u007f]/.test(input)) {
    failArtifact('invalid_installation_id', 'installation id must be a non-empty bounded string without control characters');
  }
  return input;
}

function assertSnapshotHash(input: unknown): string {
  if (typeof input !== 'string' || !HEX_64.test(input)) {
    failArtifact('invalid_snapshot_hash', 'database snapshot sha256 must be lowercase sha256 hex');
  }
  return input;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The extractor output claims the snapshot bytes are the ones the caller committed to.
 * Reading anything else — a rotated, replaced, or wrong-path file — would silently bind
 * the index to the wrong evidence, so a mismatch fails closed before SQLite is opened.
 */
function readVerifiedSnapshotBytes(snapshotPath: string, databaseSnapshotSha256: string): void {
  let bytes: Buffer;
  try {
    bytes = readFileSync(snapshotPath);
  } catch (error) {
    failArtifact('artifact_snapshot_unreadable', `attachment artifact snapshot cannot be read: ${reason(error)}`);
  }
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (actualSha256 !== databaseSnapshotSha256) {
    failArtifact('artifact_snapshot_hash_mismatch', 'snapshot file bytes do not match the committed database snapshot sha256');
  }
}

function openSnapshotReadOnly(snapshotPath: string): DatabaseSync {
  try {
    // readBigInts: SQLite int64 values outside the JavaScript safe-integer range would
    // otherwise make the driver throw mid-query, misreporting a corrupt row as an
    // unreadable index. Reading bigints lets validation reject them row by row.
    return new DatabaseSync(snapshotPath, { readOnly: true, readBigInts: true });
  } catch (error) {
    failArtifact('artifact_snapshot_unreadable', `attachment artifact snapshot is not a readable SQLite database: ${reason(error)}`);
  }
}

/**
 * SQLite INTEGERs arrive as bigint because of readBigInts. Values inside the safe
 * integer range convert exactly; anything outside it is corrupt evidence metadata and
 * fails closed as malformed, never as a silent truncation. Non-integer storage classes
 * (real, text, null) pass through so downstream validation rejects them unchanged.
 */
function convertSqliteInteger(value: unknown, code: string, message: string): unknown {
  if (typeof value !== 'bigint') return value;
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(-Number.MAX_SAFE_INTEGER)) {
    failArtifact(code, message);
  }
  return Number(value);
}

function assertRequiredTablesPresent(db: DatabaseSync): void {
  let rows: unknown[];
  try {
    rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('attachment_blobs','attachments')").all() as unknown[];
  } catch (error) {
    failArtifact('artifact_snapshot_unreadable', `attachment artifact snapshot is not a readable SQLite database: ${reason(error)}`);
  }
  const present = new Set(rows.map((row) => String((row as Record<string, unknown>).name)));
  for (const table of REQUIRED_TABLES) {
    if (!present.has(table)) {
      failArtifact('artifact_table_absent', `attachment table ${table} is absent from the snapshot; this is a substrate failure, not empty coverage`);
    }
  }
}

function queryRows(db: DatabaseSync, sql: string, noun: string): Array<Record<string, unknown>> {
  try {
    return db.prepare(sql).all() as Array<Record<string, unknown>>;
  } catch (error) {
    failArtifact('artifact_index_unreadable', `attachment artifact ${noun} cannot be read; this is a substrate failure, not empty coverage: ${reason(error)}`);
  }
}

/**
 * Storage keys never appear in the index output. They are validated anyway because a
 * malformed or non-canonical key is corrupt evidence metadata: every valid blob row is
 * written with the content-addressed canonical object key derived from its own sha256
 * (`src/attachments/storage.ts`), the key is immutable afterwards, and quarantine moves
 * do not rewrite it. Anything else means the snapshot cannot be trusted.
 */
function assertCanonicalStorageKey(storageKey: unknown, sha256: string): void {
  if (typeof storageKey !== 'string' || !OBJECT_KEY.test(storageKey)) {
    failArtifact('artifact_blob_malformed', 'attachment blob storage key is not a canonical object key');
  }
  const canonical = `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
  if (storageKey !== canonical) {
    failArtifact('artifact_blob_malformed', 'attachment blob storage key is not derived from the blob sha256');
  }
}

interface AttachmentReferenceCounts {
  referenced: number;
  tombstoned: number;
}

/**
 * Aggregate join over attachment_blobs/attachments. Attachment rows are validated as
 * strictly as blob rows: an unknown status or a malformed/dangling blob reference means
 * the snapshot is corrupt, and silently miscounting evidence is worse than failing.
 */
function collectReferenceCounts(db: DatabaseSync, blobSha256Set: ReadonlySet<string>): ReadonlyMap<string, AttachmentReferenceCounts> {
  const rows = queryRows(db, 'SELECT blob_sha256, status, COUNT(*) AS ref_count FROM attachments GROUP BY blob_sha256, status', 'attachment reference counts');
  const counts = new Map<string, AttachmentReferenceCounts>();
  for (const row of rows) {
    const blobSha256 = row.blob_sha256;
    if (typeof blobSha256 !== 'string' || !HEX_64.test(blobSha256)) {
      failArtifact('artifact_attachment_malformed', 'attachment row blob reference must be lowercase sha256 hex');
    }
    if (!blobSha256Set.has(blobSha256)) {
      failArtifact('artifact_attachment_malformed', 'attachment row references a blob that is absent from attachment_blobs');
    }
    const status = row.status;
    if (typeof status !== 'string' || !ATTACHMENT_STATUSES.has(status)) {
      failArtifact('artifact_attachment_malformed', 'attachment row status is unknown');
    }
    const refCount = convertSqliteInteger(row.ref_count, 'artifact_attachment_malformed', 'attachment reference count must be a positive safe integer');
    if (!Number.isSafeInteger(refCount) || (refCount as number) < 1) {
      failArtifact('artifact_attachment_malformed', 'attachment reference count must be a positive safe integer');
    }
    const entry = counts.get(blobSha256) ?? { referenced: 0, tombstoned: 0 };
    entry.referenced += refCount as number;
    if (status === 'tombstoned') entry.tombstoned += refCount as number;
    if (!Number.isSafeInteger(entry.referenced) || !Number.isSafeInteger(entry.tombstoned)) {
      failArtifact('artifact_attachment_malformed', 'attachment reference counts overflow the safe integer range');
    }
    counts.set(blobSha256, entry);
  }
  return counts;
}

/**
 * SHA-256 over the canonical JSON array of blob refs sorted by sha256. Each ref is
 * serialized with the repository canonical JSON implementation and concatenated as
 * `[ref,ref,...]` with no whitespace, which is byte-identical to canonical-json of the
 * whole array — but streaming per ref keeps full stores within budget, because the
 * canonical payload budgets bound single payloads, not evidence arrays that scale with
 * the attachment store. Determinism is pinned by tests against canonicalPayloadHash.
 */
function attachmentBlobIndexSha256(sortedBlobs: readonly AttachmentBackupBlobRef[]): string {
  const hash = createHash('sha256');
  hash.update('[', 'utf8');
  for (const [index, blob] of sortedBlobs.entries()) {
    if (index > 0) hash.update(',', 'utf8');
    hash.update(canonicalJson(blob), 'utf8');
  }
  hash.update(']', 'utf8');
  return hash.digest('hex');
}

/**
 * Read-only extraction of the attachment artifact index from a SQLite backup snapshot
 * file. The live database is never accepted here: the input is a path, the file is
 * opened read-only, and the committed snapshot hash is verified before extraction.
 * Fail closed: unknown states, malformed hashes/keys/sizes, absent tables, unreadable
 * snapshots, and hash mismatches are typed substrate failures, never empty coverage.
 */
export function collectAttachmentArtifactIndexFromSnapshot(input: AttachmentArtifactIndexInput): AttachmentArtifactIndex {
  const snapshotPath = assertSnapshotPath(input?.snapshotPath);
  const installationId = assertInstallationId(input?.installationId);
  const databaseSnapshotSha256 = assertSnapshotHash(input?.databaseSnapshotSha256);
  readVerifiedSnapshotBytes(snapshotPath, databaseSnapshotSha256);
  const snapshotDb = openSnapshotReadOnly(snapshotPath);
  try {
    assertRequiredTablesPresent(snapshotDb);
    const blobRows = queryRows(snapshotDb, 'SELECT sha256, byte_size, storage_key, state FROM attachment_blobs', 'blob index');
    const baseRefs = sortArtifactBlobRefs(blobRows.map((row) => {
      const byteSize = convertSqliteInteger(row.byte_size, 'artifact_blob_malformed', 'backup artifact blob byte size must be a non-negative safe integer');
      const ref = validateArtifactBlobRow({ sha256: row.sha256, byteSize, state: row.state });
      assertCanonicalStorageKey(row.storage_key, ref.sha256);
      return ref;
    }));
    const blobSha256Set = new Set(baseRefs.map((ref) => ref.sha256));
    const referenceCounts = collectReferenceCounts(snapshotDb, blobSha256Set);
    const blobs: AttachmentBackupBlobRef[] = baseRefs.map((ref) => {
      const counts = referenceCounts.get(ref.sha256) ?? { referenced: 0, tombstoned: 0 };
      return {
        sha256: ref.sha256,
        byteSize: ref.byteSize,
        state: ref.state,
        referencedAttachmentCount: counts.referenced,
        tombstonedAttachmentCount: counts.tombstoned,
      };
    });
    return {
      artifactSetId: 'attachment-external-bytes',
      formatVersion: 1,
      installationId,
      databaseSnapshotSha256,
      blobCount: blobs.length,
      totalBytes: sumArtifactTotalBytes(blobs),
      blobIndexSha256: attachmentBlobIndexSha256(blobs),
      blobs,
      malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
    };
  } finally {
    snapshotDb.close();
  }
}
