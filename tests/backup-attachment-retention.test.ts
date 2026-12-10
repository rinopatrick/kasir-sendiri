import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  ownerActor,
  recoveryKeys,
  registerProtectedKeys,
  signingKeys,
  tempRoot,
} from './helpers/backup-protected-fixture.ts';
import {
  moveToQuarantine,
  resolveAttachmentRoot,
  writeBlobAtomic,
  type AttachmentBlobMetadata,
  type AttachmentStorageRoot,
} from '../src/attachments/storage.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { assertBackupCapability } from '../src/backup/capability-matrix.ts';
import {
  createAttachmentArtifactManifestProvider,
  createAttachmentArtifactProvider,
} from '../src/backup/attachment-artifact-provider.ts';
import {
  appendBackupCustodyEvent,
  backupCustodyHoldState,
  verifyBackupCustodyChain,
} from '../src/backup/custody.ts';
import {
  evaluateBackupPackageRetention,
  reconcileBackupPackageRetirement,
  retireBackupPackage,
} from '../src/backup/retention.ts';
import type { BackupRecord } from '../src/backup/service.ts';
import type { ActorContext } from '../src/identity/types.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);

// Backup retention is package lifecycle only. It must never become attachment
// lifecycle deletion: attachment source store bytes (objects/quarantine/orphans)
// are immutable evidence outside backup package containment, and the still-closed
// copy/hold capabilities must remain closed. These tests prove all-or-nothing
// package retention, hash-chained custody evidence, and artifact-inclusive size
// accounting without any production-readiness or malware-safety claim.

interface SeededBlob {
  metadata: AttachmentBlobMetadata;
  bytes: Buffer;
  blobState: 'active' | 'quarantined';
  attachmentStatus: 'active' | 'quarantined' | 'tombstoned';
}

interface BaseFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  storage: AttachmentStorageRoot;
  seeded: SeededBlob[];
  recoveryEpochId: string;
  signingEpochId: string;
}

interface RetentionFixture extends BaseFixture {
  backup: BackupRecord;
  packageDirectory: string;
}

function insertBlob(db: DatabaseSync, metadata: AttachmentBlobMetadata, state: 'active' | 'quarantined'): void {
  db.prepare(`INSERT INTO attachment_blobs(
    sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by
  ) VALUES (?,?,?,?,?,?,?)`).run(
    metadata.sha256,
    metadata.byteSize,
    'image/jpeg',
    metadata.storageKey,
    state,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
  );
}

function insertAttachment(
  db: DatabaseSync,
  input: { id: string; blob: AttachmentBlobMetadata; status: 'active' | 'quarantined' | 'tombstoned' },
): void {
  db.prepare(`INSERT INTO attachments(
    id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
    normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    input.id,
    input.blob.sha256,
    `${input.id}.jpg`,
    'image/jpeg',
    input.blob.byteSize,
    'file_picker',
    '{"reencoded":true}',
    input.status,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    1,
    `ik-${input.id}`,
  );
}

function seedEvidence(db: DatabaseSync, storage: AttachmentStorageRoot): SeededBlob[] {
  const activeBytes = Buffer.from('active attachment bytes for retention evidence', 'utf8');
  const quarantinedBytes = Buffer.from('quarantined attachment bytes for retention evidence', 'utf8');
  const tombstonedBytes = Buffer.from('tombstoned attachment bytes for retention evidence', 'utf8');
  const activeMetadata = writeBlobAtomic(storage, activeBytes);
  const quarantinedMetadata = writeBlobAtomic(storage, quarantinedBytes);
  moveToQuarantine(storage, quarantinedMetadata);
  const tombstonedMetadata = writeBlobAtomic(storage, tombstonedBytes);

  const seeded: SeededBlob[] = [
    { metadata: activeMetadata, bytes: activeBytes, blobState: 'active', attachmentStatus: 'active' },
    { metadata: quarantinedMetadata, bytes: quarantinedBytes, blobState: 'quarantined', attachmentStatus: 'quarantined' },
    { metadata: tombstonedMetadata, bytes: tombstonedBytes, blobState: 'active', attachmentStatus: 'tombstoned' },
  ];
  for (const [index, blob] of seeded.entries()) {
    insertBlob(db, blob.metadata, blob.blobState);
    insertAttachment(db, { id: `att-retention-${index}`, blob: blob.metadata, status: blob.attachmentStatus });
  }
  return seeded;
}

function createBaseFixture(): BaseFixture {
  const db = openIdentityTestDb();
  const owner = ownerActor(db);
  const dir = tempRoot();
  const backupRoot = join(dir, 'backup');
  const catalogDir = join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true, mode: 0o700 });
  mkdirSync(catalogDir, { recursive: true, mode: 0o700 });
  const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
  const { recoveryEpoch, signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const storage = resolveAttachmentRoot({ configuredRoot: join(dir, 'data') });
  const seeded = seedEvidence(db, storage);
  return { db, owner, dir, backupRoot, catalogPath, signer, storage, seeded, recoveryEpochId: recoveryEpoch.id, signingEpochId: signingEpoch.id };
}

function closeFixture(fixture: Pick<BaseFixture, 'db' | 'dir'>): void {
  fixture.db.close();
  cleanupRoot(fixture.dir);
}

function createBackupFixture(coverage: 'verified' | 'interface-only' | 'none', kind: 'manual' | 'pre_update' | 'pre_restore' | 'drill' = 'manual'): RetentionFixture {
  const fixture = createBaseFixture();
  try {
    const artifactProviders = coverage === 'verified'
      ? [createAttachmentArtifactProvider({ sourceRoot: fixture.storage.rootPath, storeFingerprint: STORE_FINGERPRINT })]
      : coverage === 'interface-only'
        ? [createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT })]
        : undefined;
    const backup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind,
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      ...(artifactProviders === undefined ? {} : { artifactProviders }),
    });
    return {
      ...fixture,
      backup,
      packageDirectory: join(fixture.backupRoot, backup.installationId),
    };
  } catch (error) {
    closeFixture(fixture);
    throw error;
  }
}

function packagePaths(fixture: RetentionFixture): {
  sqlite: string;
  payload: string;
  manifest: string;
  signature: string;
  artifactRoot: string;
  artifactSet: string;
} {
  const id = fixture.backup.id;
  return {
    sqlite: join(fixture.packageDirectory, `${id}.sqlite`),
    payload: join(fixture.packageDirectory, `${id}.ksbrpkg`),
    manifest: join(fixture.packageDirectory, `${id}.manifest.v2.json`),
    signature: join(fixture.packageDirectory, `${id}.sig`),
    artifactRoot: join(fixture.packageDirectory, `${id}.artifacts`),
    artifactSet: join(fixture.packageDirectory, `${id}.artifacts`, 'attachment-external-bytes'),
  };
}

function measurementExpectation(fixture: RetentionFixture): {
  packageBytes: number;
  artifactBytes: number;
  packageFileCount: number;
  artifactFileCount: number;
} {
  const paths = packagePaths(fixture);
  const sqliteBytes = lstatSync(paths.sqlite).size;
  const payloadBytes = lstatSync(paths.payload).size;
  const manifestBytes = lstatSync(paths.manifest).size;
  const signatureBytes = lstatSync(paths.signature).size;
  const indexBytes = lstatSync(join(paths.artifactSet, 'index.json')).size;
  const blobBytes = fixture.seeded.reduce((total, blob) => total + blob.bytes.byteLength, 0);
  return {
    packageBytes: sqliteBytes + payloadBytes + manifestBytes + signatureBytes + indexBytes + blobBytes,
    artifactBytes: indexBytes + blobBytes,
    packageFileCount: 4 + 1 + fixture.seeded.length,
    artifactFileCount: 1 + fixture.seeded.length,
  };
}

function custodyEvents(db: DatabaseSync, backupId: string): Array<Record<string, unknown>> {
  return db.prepare('SELECT * FROM backup_custody_events WHERE backup_id=? ORDER BY id ASC').all(backupId) as unknown as Array<Record<string, unknown>>;
}

function recomputeEventHash(row: Record<string, unknown>): string {
  return createHash('sha256').update(canonicalJson({
    backupId: row.backup_id,
    copyPackageId: row.copy_package_id,
    eventType: row.event_type,
    actorKind: row.actor_kind,
    actorId: row.actor_id,
    occurredAt: row.occurred_at,
    previousEventHash: row.previous_event_hash,
    evidence: JSON.parse(String(row.evidence_json)),
  }), 'utf8').digest('hex');
}

function sourceStoreSnapshot(fixture: BaseFixture): Map<string, Buffer> {
  const snapshot = new Map<string, Buffer>();
  const walk = (root: string): void => {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) snapshot.set(path, readFileSync(path));
    }
  };
  for (const area of [fixture.storage.objectsPath, fixture.storage.quarantinePath, fixture.storage.orphansPath, fixture.storage.incomingPath]) {
    walk(area);
  }
  return snapshot;
}

function assertSourceStoreUnchanged(fixture: BaseFixture, before: Map<string, Buffer>): void {
  const after = sourceStoreSnapshot(fixture);
  assert.equal(after.size, before.size, 'attachment source store file count must not change under backup retention');
  for (const [path, bytes] of before.entries()) {
    assert.ok(after.has(path), `attachment source store byte must survive backup retention: ${path}`);
    assert.ok(after.get(path)!.equals(bytes), `attachment source store bytes must be untouched: ${path}`);
  }
}

test('protected backup creation writes a hash-chained package_created custody event with artifact byte accounting and no absolute paths', () => {
  const fixture = createBackupFixture('verified');
  try {
    const events = custodyEvents(fixture.db, fixture.backup.id);
    assert.equal(events.length, 1);
    const event = events[0];
    assert.equal(event.event_type, 'package_created');
    assert.equal(event.copy_package_id, null);
    assert.equal(event.actor_kind, 'human');
    assert.equal(event.actor_id, 'owner-user');
    assert.equal(event.previous_event_hash, null);
    assert.match(String(event.event_hash), /^[0-9a-f]{64}$/);
    assert.equal(event.event_hash, recomputeEventHash(event));

    const evidence = JSON.parse(String(event.evidence_json)) as Record<string, unknown>;
    assert.equal(evidence.artifactCoverage, 'database_plus_external_bytes');
    const expectedBlobBytes = fixture.seeded.reduce((total, blob) => total + blob.bytes.byteLength, 0);
    assert.equal(evidence.artifactBlobBytes, expectedBlobBytes);
    assert.equal(evidence.artifactBlobCount, fixture.seeded.length);
    assert.equal(typeof evidence.payloadBytes, 'number');
    assert.equal(typeof evidence.snapshotSha256, 'string');
    const rawEvidence = String(event.evidence_json);
    assert.ok(!rawEvidence.includes(fixture.dir), 'custody evidence must not contain absolute paths');
    assert.ok(!rawEvidence.includes(fixture.backupRoot), 'custody evidence must not contain the backup root path');
    assert.ok(!rawEvidence.includes(fixture.storage.rootPath), 'custody evidence must not contain the attachment store path');

    const verification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(verification.result, 'pass');
    assert.equal(verification.eventCount, 1);
    assert.equal(verification.firstBreakEventId, null);
  } finally {
    closeFixture(fixture);
  }
});

test('custody events are immutable and chain verification detects forged linkage or hash tampering without repairing', () => {
  const fixture = createBackupFixture('verified');
  try {
    assert.throws(
      () => fixture.db.prepare('UPDATE backup_custody_events SET actor_id=? WHERE backup_id=?').run('attacker', fixture.backup.id),
      /immutable/,
    );
    assert.throws(
      () => fixture.db.prepare('DELETE FROM backup_custody_events WHERE backup_id=?').run(fixture.backup.id),
      /immutable/,
    );

    appendBackupCustodyEvent(fixture.db, {
      backupId: fixture.backup.id,
      eventType: 'retention_hold_applied',
      actorKind: 'human',
      actorId: 'owner-user',
      evidence: { formatVersion: 1, reason: 'chain fixture' },
    });
    let verification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(verification.result, 'pass');
    assert.equal(verification.eventCount, 2);

    // A forged append with a false linkage claim must be detected at the first break.
    fixture.db.prepare(`INSERT INTO backup_custody_events(
      backup_id, copy_package_id, event_type, actor_kind, actor_id, occurred_at, previous_event_hash, event_hash, evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      fixture.backup.id,
      null,
      'retention_hold_released',
      'human',
      'attacker',
      new Date().toISOString(),
      '0'.repeat(64),
      '1'.repeat(64),
      '{"formatVersion":1}',
    );
    verification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(verification.result, 'fail');
    assert.ok(verification.firstBreakEventId !== null);
    assert.match(String(verification.reason), /previous|chain|linkage|hash/i);
  } finally {
    closeFixture(fixture);
  }
});

test('custody chain verification detects a forged event whose linkage is correct but whose hash does not match its fields', () => {
  const fixture = createBackupFixture('verified');
  try {
    const prior = custodyEvents(fixture.db, fixture.backup.id)[0];
    fixture.db.prepare(`INSERT INTO backup_custody_events(
      backup_id, copy_package_id, event_type, actor_kind, actor_id, occurred_at, previous_event_hash, event_hash, evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      fixture.backup.id,
      null,
      'retention_hold_released',
      'human',
      'attacker',
      new Date().toISOString(),
      String(prior.event_hash),
      '2'.repeat(64),
      '{"formatVersion":1}',
    );
    const verification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(verification.result, 'fail');
    assert.ok(verification.firstBreakEventId !== null);
    assert.match(String(verification.reason), /hash|tamper/i);

    // A broken custody chain is inconsistent evidence: retention deletion must fail closed.
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'retain');
    assert.ok(evaluation.blockingReasons.some((reason) => /custody chain/i.test(reason)));
    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'attempted retirement over broken custody chain' }),
      (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
    );
    assert.ok(existsSync(packagePaths(fixture).artifactRoot), 'broken custody chain must preserve every package byte');
  } finally {
    closeFixture(fixture);
  }
});

test('retiring one package never touches a sibling backup package in the same installation directory', () => {
  const fixture = createBackupFixture('verified');
  try {
    const sibling = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      artifactProviders: [createAttachmentArtifactProvider({ sourceRoot: fixture.storage.rootPath, storeFingerprint: STORE_FINGERPRINT })],
    });
    const siblingPaths = {
      sqlite: join(fixture.packageDirectory, `${sibling.id}.sqlite`),
      payload: join(fixture.packageDirectory, `${sibling.id}.ksbrpkg`),
      manifest: join(fixture.packageDirectory, `${sibling.id}.manifest.v2.json`),
      signature: join(fixture.packageDirectory, `${sibling.id}.sig`),
      artifactRoot: join(fixture.packageDirectory, `${sibling.id}.artifacts`),
    };
    const siblingBytesBefore = new Map<string, Buffer>();
    for (const path of [siblingPaths.sqlite, siblingPaths.payload, siblingPaths.manifest, siblingPaths.signature]) {
      siblingBytesBefore.set(path, readFileSync(path));
    }
    const siblingIndexBefore = readFileSync(join(siblingPaths.artifactRoot, 'attachment-external-bytes', 'index.json'));

    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'owner exact retirement decision with sibling present' });
    assert.equal(result.executed, true);

    for (const [path, bytes] of siblingBytesBefore.entries()) {
      assert.ok(existsSync(path), `sibling package member must survive: ${path}`);
      assert.ok(readFileSync(path).equals(bytes), `sibling package member bytes must be untouched: ${path}`);
    }
    assert.ok(readFileSync(join(siblingPaths.artifactRoot, 'attachment-external-bytes', 'index.json')).equals(siblingIndexBefore), 'sibling artifact index must be untouched');
    for (const blob of fixture.seeded) {
      const blobPath = join(siblingPaths.artifactRoot, 'attachment-external-bytes', 'blobs', blob.metadata.sha256.slice(0, 2), blob.metadata.sha256);
      assert.ok(readFileSync(blobPath).equals(blob.bytes), 'sibling artifact blob bytes must be untouched');
    }
    const siblingEvaluation = evaluateBackupPackageRetention(fixture.db, sibling.id);
    assert.equal(siblingEvaluation.metadataConsistent, true);
    assert.equal(siblingEvaluation.action, 'eligible_for_retirement');
  } finally {
    closeFixture(fixture);
  }
});

test('retention evaluation counts artifact bytes in package size accounting for external byte coverage', () => {
  const fixture = createBackupFixture('verified');
  try {
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'eligible_for_retirement');
    assert.equal(evaluation.alreadyRetired, false);
    assert.equal(evaluation.metadataConsistent, true);
    assert.equal(evaluation.consistencyFailure, null);
    assert.deepEqual(evaluation.blockingReasons, []);
    assert.equal(evaluation.custodyHoldActive, false);
    assert.ok(evaluation.measurement !== null);
    const expected = measurementExpectation(fixture);
    assert.equal(evaluation.measurement.packageBytes, expected.packageBytes);
    assert.equal(evaluation.measurement.artifactBytes, expected.artifactBytes);
    assert.equal(evaluation.measurement.packageFileCount, expected.packageFileCount);
    assert.equal(evaluation.measurement.artifactFileCount, expected.artifactFileCount);
    assert.ok(evaluation.measurement.artifactBytes > 0, 'artifact bytes must be counted in package accounting');
  } finally {
    closeFixture(fixture);
  }
});

test('retention evaluation accounts smaller honest packages for interface-only and database-only coverage', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.action, 'eligible_for_retirement', coverage);
      assert.equal(evaluation.metadataConsistent, true, coverage);
      assert.ok(evaluation.measurement !== null, coverage);
      assert.equal(evaluation.measurement.artifactBytes, 0, coverage);
      assert.equal(evaluation.measurement.artifactFileCount, 0, coverage);
      assert.equal(evaluation.measurement.packageFileCount, 4, coverage);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('dry run retirement deletes nothing and writes no custody evidence', () => {
  const fixture = createBackupFixture('verified');
  try {
    const paths = packagePaths(fixture);
    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: false, reason: 'dry run evidence check' });
    assert.equal(result.dryRun, true);
    assert.equal(result.executed, false);
    assert.equal(result.custodyEventId, null);
    assert.equal(result.removedBytes, null);
    assert.equal(result.evaluation.action, 'eligible_for_retirement');
    for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot]) {
      assert.ok(existsSync(path), `dry run must not remove ${path}`);
    }
    assert.equal(custodyEvents(fixture.db, fixture.backup.id).length, 1, 'dry run must not append custody events');
    const status = fixture.db.prepare('SELECT status FROM backup_inventory WHERE id=?').get(fixture.backup.id) as { status: string };
    assert.equal(status.status, 'created');
  } finally {
    closeFixture(fixture);
  }
});

test('owner execution retires the complete package as one unit with hash-chained custody evidence and exact byte accounting', () => {
  const fixture = createBackupFixture('verified');
  try {
    const paths = packagePaths(fixture);
    const expected = measurementExpectation(fixture);
    const storeBefore = sourceStoreSnapshot(fixture);
    assert.ok(storeBefore.size > 0, 'fixture must seed attachment source bytes');

    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, {
      execute: true,
      reason: 'owner verified redundant interval evidence superseded by newer media rotation decision ADR-test',
    });
    assert.equal(result.executed, true);
    assert.equal(result.dryRun, false);
    assert.equal(result.removedBytes, expected.packageBytes);
    assert.ok(result.custodyEventId !== null);

    for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot]) {
      assert.ok(!existsSync(path), `all-or-nothing retirement must remove the complete package unit: ${path}`);
    }
    assert.equal(readdirSync(fixture.packageDirectory).filter((name) => name.startsWith(`${fixture.backup.id}.`)).length, 0, 'no package member may survive retirement');

    const events = custodyEvents(fixture.db, fixture.backup.id);
    assert.equal(events.length, 2);
    assert.equal(events[1].event_type, 'retirement_executed');
    assert.equal(events[1].previous_event_hash, events[0].event_hash, 'custody chain must link retirement to creation');
    assert.equal(events[1].event_hash, recomputeEventHash(events[1]));
    const verification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(verification.result, 'pass');
    assert.equal(verification.eventCount, 2);

    const retirementEvidence = JSON.parse(String(events[1].evidence_json)) as Record<string, unknown>;
    assert.equal(retirementEvidence.packageBytes, expected.packageBytes);
    assert.equal(retirementEvidence.artifactBytes, expected.artifactBytes);
    assert.ok(!String(events[1].evidence_json).includes(fixture.dir), 'retirement evidence must not contain absolute paths');

    const status = fixture.db.prepare('SELECT status FROM backup_inventory WHERE id=?').get(fixture.backup.id) as { status: string };
    assert.equal(status.status, 'superseded');
    const audit = fixture.db.prepare(`SELECT outcome, object_id FROM audit_events WHERE action='backup.package_retired' AND object_id=?`).get(fixture.backup.id) as { outcome: string } | undefined;
    assert.ok(audit !== undefined, 'retirement must be audited');
    assert.equal(audit.outcome, 'success');

    assertSourceStoreUnchanged(fixture, storeBefore);
  } finally {
    closeFixture(fixture);
  }
});

test('interface-only and database-only packages retire as complete smaller units with zero artifact bytes accounted', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const storeBefore = sourceStoreSnapshot(fixture);
      const paths = packagePaths(fixture);
      const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: `owner exact retirement decision for ${coverage} coverage` });
      assert.equal(result.executed, true, coverage);
      assert.ok(result.removedBytes !== null && result.removedBytes > 0, coverage);
      assert.equal(result.evaluation.measurement?.artifactBytes, 0, coverage);
      for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature]) {
        assert.ok(!existsSync(path), `${coverage}: package member must be removed: ${path}`);
      }
      const events = custodyEvents(fixture.db, fixture.backup.id);
      assert.equal(events.length, 2, coverage);
      assert.equal(events[1].event_type, 'retirement_executed', coverage);
      const evidence = JSON.parse(String(events[1].evidence_json)) as Record<string, unknown>;
      assert.equal(evidence.artifactBytes, 0, coverage);
      assert.equal(evidence.artifactFileCount, 0, coverage);
      assertSourceStoreUnchanged(fixture, storeBefore);
    } finally {
      closeFixture(fixture);
    }
  }
});



test('retirement execution refuses an outer transaction because evidence must commit before byte deletion', () => {
  const fixture = createBackupFixture('verified');
  try {
    const paths = packagePaths(fixture);
    fixture.db.exec('BEGIN IMMEDIATE');
    try {
      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'outer transaction must not hide the evidence commit boundary' }),
        /transaction|evidence commit|boundary/i,
      );
    } finally {
      fixture.db.exec('ROLLBACK');
    }
    for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot]) {
      assert.ok(existsSync(path), `outer-transaction refusal must preserve package bytes: ${path}`);
    }
    assert.equal(custodyEvents(fixture.db, fixture.backup.id).length, 1);
  } finally {
    closeFixture(fixture);
  }
});

test('missing custody chain evidence fails closed and blocks retirement even when package bytes are consistent', () => {
  const fixture = createBackupFixture('verified');
  try {
    fixture.db.exec('DROP TRIGGER backup_custody_events_no_delete');
    fixture.db.prepare('DELETE FROM backup_custody_events WHERE backup_id=?').run(fixture.backup.id);
    const chainVerification = verifyBackupCustodyChain(fixture.db, fixture.backup.id);
    assert.equal(chainVerification.result, 'fail');
    assert.match(chainVerification.reason ?? '', /missing|empty|genesis/i);
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'retain');
    assert.ok(evaluation.blockingReasons.some((reason) => reason.includes('custody chain evidence is missing')), evaluation.blockingReasons.join('; '));
    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'must not delete when custody evidence is missing' }),
      /custody chain evidence is missing|retention is blocked/i,
    );
    fixture.db.prepare('UPDATE backup_inventory SET status=? WHERE id=?').run('superseded', fixture.backup.id);
    assert.throws(
      () => reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id),
      /terminal custody|custody evidence|missing/i,
      'mutable superseded status alone must never authorize cleanup without terminal custody evidence',
    );
    assert.ok(existsSync(packagePaths(fixture).payload));
  } finally {
    closeFixture(fixture);
  }
});

test('terminal custody evidence failure happens before any package byte is moved or deleted', () => {
  const fixture = createBackupFixture('verified');
  try {
    fixture.db.exec(`CREATE TRIGGER fail_retirement_evidence_test
      BEFORE INSERT ON backup_custody_events
      WHEN NEW.event_type='retirement_executed'
      BEGIN SELECT RAISE(ABORT,'injected retirement evidence failure'); END`);
    const paths = packagePaths(fixture);
    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'evidence write failure injection must preserve bytes' }),
      /injected retirement evidence failure/i,
    );
    for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot]) {
      assert.ok(existsSync(path), `evidence-first retirement must not move bytes before terminal evidence commits: ${path}`);
    }
    assert.ok(!existsSync(join(fixture.packageDirectory, `${fixture.backup.id}.retirement-pending`)), 'no staging directory may appear before evidence commit');
    assert.equal(custodyEvents(fixture.db, fixture.backup.id).length, 1, 'only package_created evidence may remain after rollback');
  } finally {
    closeFixture(fixture);
  }
});

test('retirement reconciliation completes exact package cleanup after terminal evidence even from live or partially staged crash states', () => {
  for (const shape of ['live-complete', 'partially-staged'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const paths = packagePaths(fixture);
      const expected = measurementExpectation(fixture);
      const staging = join(fixture.packageDirectory, `${fixture.backup.id}.retirement-pending`);
      if (shape === 'partially-staged') {
        mkdirSync(staging, { mode: 0o700 });
        renameSync(paths.payload, join(staging, `${fixture.backup.id}.ksbrpkg`));
        renameSync(paths.artifactRoot, join(staging, `${fixture.backup.id}.artifacts`));
      }
      appendBackupCustodyEvent(fixture.db, {
        backupId: fixture.backup.id,
        eventType: 'retirement_executed',
        actorKind: 'human',
        actorId: fixture.owner.userId,
        occurredAt: '2026-12-09T00:00:00.000Z',
        evidence: {
          formatVersion: 1,
          backupId: fixture.backup.id,
          reason: 'simulated terminal evidence committed before cleanup interruption',
          packageBytes: expected.packageBytes,
          artifactBytes: expected.artifactBytes,
        },
      });
      fixture.db.prepare('UPDATE backup_inventory SET status=? WHERE id=?').run('superseded', fixture.backup.id);
      const reconciliation = reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id);
      assert.equal(reconciliation.action, 'completed_cleanup', shape);
      for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot, staging]) {
        assert.ok(!existsSync(path), `${shape}: recovery must remove exact package bytes and staging residue: ${path}`);
      }
      assert.equal(verifyBackupCustodyChain(fixture.db, fixture.backup.id).result, 'pass', shape);
    } finally {
      closeFixture(fixture);
    }
  }
});



test('retirement reconciliation refuses cleanup when terminal custody chain verification is broken', () => {
  const fixture = createBackupFixture('verified');
  try {
    appendBackupCustodyEvent(fixture.db, {
      backupId: fixture.backup.id,
      eventType: 'retirement_executed',
      actorKind: 'human',
      actorId: fixture.owner.userId,
      evidence: { formatVersion: 1, backupId: fixture.backup.id, reason: 'simulated terminal evidence before chain tamper test' },
    });
    fixture.db.prepare('UPDATE backup_inventory SET status=? WHERE id=?').run('superseded', fixture.backup.id);
    fixture.db.exec('DROP TRIGGER backup_custody_events_no_update');
    fixture.db.prepare('UPDATE backup_custody_events SET event_hash=? WHERE backup_id=? AND event_type=?')
      .run('f'.repeat(64), fixture.backup.id, 'retirement_executed');
    assert.equal(verifyBackupCustodyChain(fixture.db, fixture.backup.id).result, 'fail');
    assert.throws(
      () => reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id),
      /custody chain|broken|tamper/i,
    );
    assert.ok(existsSync(packagePaths(fixture).payload), 'broken terminal custody evidence must preserve package bytes for investigation');
  } finally {
    closeFixture(fixture);
  }
});

test('retirement reconciliation never deletes unknown files inside retirement staging', () => {
  const fixture = createBackupFixture('verified');
  try {
    const staging = join(fixture.packageDirectory, `${fixture.backup.id}.retirement-pending`);
    mkdirSync(staging, { mode: 0o700 });
    writeFileSync(join(staging, 'operator-forensic-note.txt'), 'not a package member', 'utf8');
    appendBackupCustodyEvent(fixture.db, {
      backupId: fixture.backup.id,
      eventType: 'retirement_executed',
      actorKind: 'human',
      actorId: fixture.owner.userId,
      evidence: { formatVersion: 1, backupId: fixture.backup.id, reason: 'simulated terminal evidence for unknown staging negative test' },
    });
    fixture.db.prepare('UPDATE backup_inventory SET status=? WHERE id=?').run('superseded', fixture.backup.id);
    assert.throws(
      () => reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id),
      /unexpected entries|unknown evidence/i,
    );
    assert.ok(existsSync(join(staging, 'operator-forensic-note.txt')), 'unknown staged evidence must survive fail-closed reconciliation');
    assert.ok(existsSync(packagePaths(fixture).payload), 'package bytes must also survive fail-closed reconciliation');
  } finally {
    closeFixture(fixture);
  }
});

test('retirement reconciliation rolls back pre-evidence staged bytes instead of deleting them', () => {
  const fixture = createBackupFixture('verified');
  try {
    const paths = packagePaths(fixture);
    const staging = join(fixture.packageDirectory, `${fixture.backup.id}.retirement-pending`);
    mkdirSync(staging, { mode: 0o700 });
    renameSync(paths.payload, join(staging, `${fixture.backup.id}.ksbrpkg`));
    const reconciliation = reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id);
    assert.equal(reconciliation.action, 'rolled_back_incomplete_staging');
    assert.equal(reconciliation.terminalEvidence, false);
    assert.ok(existsSync(paths.payload), 'staged payload must be restored when no terminal retirement evidence exists');
    assert.ok(!existsSync(staging));
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'eligible_for_retirement');
  } finally {
    closeFixture(fixture);
  }
});

test('an investigation hold on the inventory record blocks deletion and preserves every package byte', () => {
  const fixture = createBackupFixture('verified');
  try {
    fixture.db.prepare('UPDATE backup_inventory SET investigation_hold=1, investigation_owner=? WHERE id=?').run('owner-user', fixture.backup.id);
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'retain');
    assert.ok(evaluation.blockingReasons.some((reason) => /investigation hold/i.test(reason)));

    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'attempt under investigation hold' }),
      (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
    );
    const paths = packagePaths(fixture);
    for (const path of [paths.sqlite, paths.payload, paths.manifest, paths.signature, paths.artifactRoot]) {
      assert.ok(existsSync(path), `blocked retirement must not delete anything: ${path}`);
    }
    assert.equal(custodyEvents(fixture.db, fixture.backup.id).length, 1, 'blocked retirement must not append a retirement event');
  } finally {
    closeFixture(fixture);
  }
});

test('a custody retention hold blocks deletion until an explicit release event', () => {
  const fixture = createBackupFixture('verified');
  try {
    appendBackupCustodyEvent(fixture.db, {
      backupId: fixture.backup.id,
      eventType: 'retention_hold_applied',
      actorKind: 'human',
      actorId: 'owner-user',
      evidence: { formatVersion: 1, reason: 'owner investigation fixture' },
    });
    assert.equal(backupCustodyHoldState(fixture.db, fixture.backup.id).holdActive, true);
    let evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'retain');
    assert.equal(evaluation.custodyHoldActive, true);
    assert.ok(evaluation.blockingReasons.some((reason) => /custody retention hold/i.test(reason)));
    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'attempt under custody hold' }),
      (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
    );

    appendBackupCustodyEvent(fixture.db, {
      backupId: fixture.backup.id,
      eventType: 'retention_hold_released',
      actorKind: 'human',
      actorId: 'owner-user',
      evidence: { formatVersion: 1, reason: 'owner investigation closed fixture' },
    });
    assert.equal(backupCustodyHoldState(fixture.db, fixture.backup.id).holdActive, false);
    evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'eligible_for_retirement');
    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'owner release then retire with exact reason' });
    assert.equal(result.executed, true);
  } finally {
    closeFixture(fixture);
  }
});

test('pre-update pre-restore and drill evidence backups are never eligible for retirement deletion', () => {
  for (const kind of ['pre_update', 'pre_restore', 'drill'] as const) {
    const fixture = createBackupFixture('verified', kind);
    try {
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.action, 'retain', kind);
      assert.ok(evaluation.blockingReasons.some((reason) => /evidence/i.test(reason)), kind);
      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: `attempt to retire ${kind} evidence` }),
        (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
      );
    } finally {
      closeFixture(fixture);
    }
  }
});

test('an active or prepared restore incarnation reference blocks deletion while aborted incarnations do not', () => {
  const fixture = createBackupFixture('verified');
  try {
    fixture.db.prepare(`INSERT INTO restore_incarnations(
      id, installation_id, backup_id, incident_id, status, continuity_mode, created_at, created_by_user_id
    ) VALUES (?,?,?,?,?,?,?,?)`).run(
      'inc-active', fixture.backup.installationId, fixture.backup.id, 'incident-1', 'prepared', 'fail_closed', new Date().toISOString(), 'owner-user',
    );
    let evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'retain');
    assert.ok(evaluation.blockingReasons.some((reason) => /restore incarnation/i.test(reason)));

    fixture.db.prepare(`UPDATE restore_incarnations SET status='aborted' WHERE id='inc-active'`).run();
    evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.action, 'eligible_for_retirement');
  } finally {
    closeFixture(fixture);
  }
});

test('unreconciled live copy package evidence references block deletion while terminal copy states do not', () => {
  for (const status of ['created', 'verified', 'retirement_pending'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      seedCopyPackage(fixture, status);
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.action, 'retain', status);
      assert.ok(evaluation.blockingReasons.some((reason) => /copy package/i.test(reason)), status);
    } finally {
      closeFixture(fixture);
    }
  }
  for (const status of ['failed', 'quarantined', 'retired'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      seedCopyPackage(fixture, status);
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.action, 'eligible_for_retirement', status);
    } finally {
      closeFixture(fixture);
    }
  }
});

function seedCopyPackage(fixture: RetentionFixture, status: string): void {
  fixture.db.prepare(`INSERT INTO backup_copy_destinations(
    id, label, kind, root_path, active, owner_approved, created_at, created_by_user_id
  ) VALUES (?,?,?,?,?,?,?,?)`).run(
    `dest-${status}`, 'test destination', 'usb_rotation_a', join(fixture.dir, 'usb'), 1, 1, new Date().toISOString(), 'owner-user',
  );
  fixture.db.prepare(`INSERT INTO backup_copy_packages(
    id, backup_id, destination_id, copy_role, package_path, manifest_path, signature_path,
    package_sha256, package_bytes, manifest_sha256, status, encryption_key_epoch_id, signing_key_epoch_id, created_at, created_by_actor_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    `copy-${status}`, fixture.backup.id, `dest-${status}`, 'usb_rotation',
    join(fixture.dir, 'usb', `${fixture.backup.id}.ksbrpkg`),
    join(fixture.dir, 'usb', `${fixture.backup.id}.manifest.v2.json`),
    join(fixture.dir, 'usb', `${fixture.backup.id}.sig`),
    'a'.repeat(64), 1, 'b'.repeat(64), status, fixture.recoveryEpochId, fixture.signingEpochId, new Date().toISOString(), 'owner-user',
  );
}

test('non-owner execution is denied audited and deletes nothing', () => {
  const fixture = createBackupFixture('verified');
  try {
    const cashier = seedIdentityActor(fixture.db, { userId: 'cashier-user', roleKey: 'cashier' });
    assert.throws(
      () => retireBackupPackage(fixture.db, cashier, fixture.backup.id, { execute: true, reason: 'cashier deletion attempt must be denied' }),
      (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'permission_denied',
    );
    const audit = fixture.db.prepare(`SELECT outcome FROM audit_events WHERE action='backup.package_retired' AND object_id=?`).get(fixture.backup.id) as { outcome: string } | undefined;
    assert.ok(audit !== undefined, 'denied retirement must be audited');
    assert.equal(audit.outcome, 'denied');
    const paths = packagePaths(fixture);
    assert.ok(existsSync(paths.artifactRoot));
    assert.ok(existsSync(paths.manifest));
  } finally {
    closeFixture(fixture);
  }
});

test('missing empty or oversized retirement reasons are rejected before any deletion', () => {
  const fixture = createBackupFixture('verified');
  try {
    for (const reason of ['', '   ', 'x'.repeat(600)]) {
      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason }),
        /reason/i,
        `reason ${JSON.stringify(reason.slice(0, 12))}`,
      );
    }
    assert.ok(existsSync(packagePaths(fixture).artifactRoot));
  } finally {
    closeFixture(fixture);
  }
});

test('tampered missing or inconsistent artifact package evidence fails closed and preserves every byte', () => {
  for (const mutation of ['corrupt-blob', 'missing-artifact-root', 'missing-index', 'extra-artifact-file'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const paths = packagePaths(fixture);
      if (mutation === 'corrupt-blob') {
        const blobPath = join(paths.artifactSet, 'blobs', fixture.seeded[0].metadata.sha256.slice(0, 2), fixture.seeded[0].metadata.sha256);
        const bytes = readFileSync(blobPath);
        bytes[0] = (bytes[0] ?? 0) ^ 0xff;
        writeFileSync(blobPath, bytes, { mode: 0o600 });
      } else if (mutation === 'missing-artifact-root') {
        // Rename rather than delete so the fixture can prove nothing further is removed.
        renameSync(paths.artifactRoot, `${paths.artifactRoot}.moved-aside`);
      } else if (mutation === 'missing-index') {
        renameSync(join(paths.artifactSet, 'index.json'), join(paths.artifactSet, 'index.json.moved-aside'));
      } else {
        writeFileSync(join(paths.artifactSet, 'attacker-injected.bin'), 'injected', { mode: 0o600 });
      }

      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.metadataConsistent, false, mutation);
      assert.equal(evaluation.action, 'retain', mutation);
      assert.ok(evaluation.consistencyFailure !== null, mutation);
      assert.ok(evaluation.blockingReasons.some((reason) => /inconsistent|missing|investigation/i.test(reason)), mutation);

      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: `attempted retirement under ${mutation}` }),
        (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
        mutation,
      );
      assert.ok(existsSync(paths.manifest), `${mutation}: inconsistent evidence must be preserved, not deleted`);
      assert.ok(existsSync(paths.payload), `${mutation}: inconsistent evidence must be preserved, not deleted`);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('artifact bytes appearing beside interface-only or database-only coverage fail closed as inconsistent', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const paths = packagePaths(fixture);
      mkdirSync(paths.artifactSet, { recursive: true, mode: 0o700 });
      writeFileSync(join(paths.artifactSet, 'unexpected.bin'), 'unverified bytes', { mode: 0o600 });
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.metadataConsistent, false, coverage);
      assert.equal(evaluation.action, 'retain', coverage);
      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: `attempted retirement under inconsistent ${coverage}` }),
        (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
      );
    } finally {
      closeFixture(fixture);
    }
  }
});

test('unexpected package files or a corrupted payload fail closed instead of becoming silent deletion', () => {
  for (const mutation of ['unexpected-prefix-file', 'corrupt-payload', 'missing-sqlite'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const paths = packagePaths(fixture);
      if (mutation === 'unexpected-prefix-file') {
        writeFileSync(join(fixture.packageDirectory, `${fixture.backup.id}.unexpected`), 'unexpected', { mode: 0o600 });
      } else if (mutation === 'corrupt-payload') {
        const bytes = readFileSync(paths.payload);
        bytes[0] = (bytes[0] ?? 0) ^ 0xff;
        writeFileSync(paths.payload, bytes, { mode: 0o600 });
      } else {
        writeFileSync(paths.sqlite, readFileSync(paths.sqlite).subarray(0, 128), { mode: 0o600 });
      }
      const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
      assert.equal(evaluation.metadataConsistent, false, mutation);
      assert.equal(evaluation.action, 'retain', mutation);
      assert.throws(
        () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: `attempted retirement under ${mutation}` }),
        (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_retention_blocked',
        mutation,
      );
    } finally {
      closeFixture(fixture);
    }
  }
});

test('a retired package is terminal evidence and cannot be retired twice', () => {
  const fixture = createBackupFixture('verified');
  try {
    const first = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'owner first exact retirement decision' });
    assert.equal(first.executed, true);
    const evaluation = evaluateBackupPackageRetention(fixture.db, fixture.backup.id);
    assert.equal(evaluation.alreadyRetired, true);
    assert.equal(evaluation.action, 'retain');
    assert.throws(
      () => retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'second retirement attempt must fail closed' }),
      (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'backup_already_retired',
    );
    assert.equal(custodyEvents(fixture.db, fixture.backup.id).length, 2, 'a second retirement must not append custody evidence');
  } finally {
    closeFixture(fixture);
  }
});

test('attachment source store bytes in objects quarantine orphans and incoming are never purged by backup retention', () => {
  const fixture = createBackupFixture('verified');
  try {
    const storeBefore = sourceStoreSnapshot(fixture);
    assert.equal(storeBefore.size, fixture.seeded.length, 'fixture seeds exactly the referenced source bytes');
    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'owner exact retirement decision for source-store independence proof' });
    assert.equal(result.executed, true);
    assertSourceStoreUnchanged(fixture, storeBefore);
    // The artifact copies inside the backup package are gone with the package unit,
    // while the source store evidence they were copied from is fully intact.
    assert.ok(!existsSync(packagePaths(fixture).artifactRoot));
  } finally {
    closeFixture(fixture);
  }
});

test('previously closed copy export and retention-hold capabilities remain closed after retention work', () => {
  const fixture = createBackupFixture('verified');
  try {
    assert.throws(
      () => assertBackupCapability(fixture.db, fixture.owner, 'retention_hold'),
      /backup_retention_hold_not_implemented/,
    );
    assert.throws(
      () => assertBackupCapability(fixture.db, fixture.owner, 'write_approved_encrypted_copy'),
      /approved_encrypted_copy_not_implemented/,
    );
    assert.throws(
      () => assertBackupCapability(fixture.db, fixture.owner, 'export_bytes'),
      /backup_export_not_implemented/,
    );
  } finally {
    closeFixture(fixture);
  }
});

test('custody evidence and retirement output make no production readiness or malware safety claim', () => {
  const fixture = createBackupFixture('verified');
  try {
    const result = retireBackupPackage(fixture.db, fixture.owner, fixture.backup.id, { execute: true, reason: 'owner exact retirement decision for claim boundary proof' });
    assert.equal(result.executed, true);
    const events = custodyEvents(fixture.db, fixture.backup.id);
    for (const event of events) {
      const evidenceText = String(event.evidence_json).toLowerCase();
      assert.ok(!evidenceText.includes('production'), 'custody evidence must not claim production readiness');
      assert.ok(!evidenceText.includes('malware_free') && !evidenceText.includes('safe_to_render'), 'custody evidence must not claim byte safety');
      assert.ok(!evidenceText.includes(fixture.dir.toLowerCase()), 'custody evidence must not leak absolute paths');
    }
    const serialized = JSON.stringify(result).toLowerCase();
    assert.ok(!serialized.includes('production'), 'retirement result must not claim production readiness');
    assert.ok(!serialized.includes(fixture.dir.toLowerCase()), 'retirement result must not leak absolute paths');
  } finally {
    closeFixture(fixture);
  }
});
