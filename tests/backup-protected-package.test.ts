import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  closeProtectedFixture,
  createProtectedFixture,
  ownerActor,
  recoveryKeys,
  registerProtectedKeys,
  signingKeys,
  tempRoot,
} from './helpers/backup-protected-fixture.ts';
import { canonicalJson, canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import {
  backupManifestSigningPayload,
  parseBackupManifestV2,
  serializeBackupManifestV2,
  type BackupArtifactSetManifest,
  type BackupManifestV2,
} from '../src/backup/manifest.ts';
import { createEd25519Signer, verifyEd25519Payload } from '../src/backup/signing.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';

const otherSigning = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes as Uint8Array).digest('hex');
}
function artifactManifest(createdAt: string): BackupArtifactSetManifest {
  const blobs = [
    { sha256: '1'.repeat(64), byteSize: 3, state: 'active' as const, referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
    { sha256: '2'.repeat(64), byteSize: 5, state: 'quarantined' as const, referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
  ];
  return {
    artifactSetId: 'attachment-external-bytes',
    formatVersion: 1,
    installationId: 'installation-fixture',
    storeFormatVersion: 1,
    storeFingerprint: 'f'.repeat(64),
    blobCount: 2,
    totalBytes: 8,
    blobIndexSha256: canonicalPayloadHash(blobs),
    blobs,
    createdAt,
    encryptionPosture: 'plaintext_internal_protected_root_only',
    authenticityPosture: 'signed_by_parent_manifest',
    provenancePosture: 'anchored_with_parent_manifest',
    malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
    copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
    copyStatus: 'interface_only_not_copied',
  };
}
function manifestFixture(): BackupManifestV2 {
  return {
    formatVersion: 2,
    backupId: 'backup-fixture',
    backupSequence: 1,
    installationId: 'installation-fixture',
    createdAt: '2026-12-08T00:00:00.000Z',
    kind: 'manual',
    appVersion: '0.1.0-test',
    schemaVersion: 19,
    snapshotSha256: 'a'.repeat(64),
    snapshotBytes: 128,
    payloadSha256: 'b'.repeat(64),
    payloadBytes: 512,
    encryption: {
      algorithm: 'RSA_OAEP_SHA256+AES_256_GCM',
      recipientKeyFingerprint: 'c'.repeat(64),
      recoveryKeyEpochId: 'recovery-epoch-1',
    },
    authenticity: {
      signatureAlgorithm: 'Ed25519',
      signingKeyFingerprint: 'd'.repeat(64),
      signingKeyEpochId: 'signing-epoch-1',
      signedManifestSha256: 'e'.repeat(64),
    },
    artifactCoverage: 'database_only_no_external_bytes_claimed',
    artifactSets: [],
    copyCustody: { custodyRequired: true, catalogAnchorRequired: true },
  };
}

test('manifest v2 has stable canonical serialization exact shape validation and attachment artifact contract validation', () => {
  const manifest = manifestFixture();
  const reordered = {
    copyCustody: manifest.copyCustody,
    artifactSets: manifest.artifactSets,
    artifactCoverage: manifest.artifactCoverage,
    authenticity: manifest.authenticity,
    encryption: manifest.encryption,
    payloadBytes: manifest.payloadBytes,
    payloadSha256: manifest.payloadSha256,
    snapshotBytes: manifest.snapshotBytes,
    snapshotSha256: manifest.snapshotSha256,
    schemaVersion: manifest.schemaVersion,
    appVersion: manifest.appVersion,
    kind: manifest.kind,
    createdAt: manifest.createdAt,
    installationId: manifest.installationId,
    backupId: manifest.backupId,
    backupSequence: manifest.backupSequence,
    formatVersion: manifest.formatVersion,
  };
  const serialized = serializeBackupManifestV2(reordered);
  assert.equal(serialized, canonicalJson(manifest));
  assert.equal(canonicalPayloadHash(manifest), sha256(serialized));
  assert.deepEqual(parseBackupManifestV2(serialized), manifest);
  const signingPayload = backupManifestSigningPayload(manifest);
  assert.deepEqual(Object.keys(signingPayload.authenticity).sort(), Object.keys(manifest.authenticity).sort());
  assert.equal(signingPayload.authenticity.signedManifestSha256, '0'.repeat(64));
  assert.notEqual(canonicalPayloadHash(signingPayload), canonicalPayloadHash(manifest));

  const artifact = artifactManifest(manifest.createdAt);
  const withArtifact = { ...manifest, artifactCoverage: 'database_plus_interface_manifest_only' as const, artifactSets: [artifact] };
  assert.deepEqual(parseBackupManifestV2(serializeBackupManifestV2(withArtifact)), withArtifact);

  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({ ...manifest, unexpected: true })), /unknown|field/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({ ...manifest, artifactCoverage: 'bad-coverage' })), /artifactCoverage|coverage/i);
  assert.throws(() => parseBackupManifestV2(`${serialized} `), /canonical|serialization/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [{ ...artifact, storeFingerprint: 'C:\\attachments\\secret-root' }],
  })), /fingerprint|sha256|path|secret/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [{ ...artifact, blobs: [...artifact.blobs!].reverse() }],
  })), /sorted|order|hash|index/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [{ ...artifact, blobIndexSha256: '0'.repeat(64) }],
  })), /hash|index/i);
  const { malwareScanPosture: _omittedMalwarePosture, ...artifactWithoutMalwarePosture } = artifact;
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [artifactWithoutMalwarePosture],
  })), /unknown|missing|malware|posture/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [{ ...artifact, malwareScanPosture: 'scanned_safe' }],
  })), /malware|posture|unsupported/i);
  assert.throws(() => parseBackupManifestV2(serializeBackupManifestV2({
    ...withArtifact,
    artifactSets: [{ ...artifact, copyStatus: 'verified' }],
  })), /interface-only|copied|verified|coverage/i);
});

test('Ed25519 signing uses canonical payload bytes and wrong key mutation or malformed signature fails', () => {
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: 'signing-epoch-1' });
  assert.equal(signer.keyEpochId, 'signing-epoch-1');
  assert.match(signer.publicKeyFingerprint, /^[0-9a-f]{64}$/);
  const payload = { z: 'last', a: ['stable', 1], nested: { ok: true } };
  const signature = signer.signPayload(payload);
  assert.equal(signature, signer.signPayload({ nested: { ok: true }, a: ['stable', 1], z: 'last' }));
  assert.equal(verifyEd25519Payload(payload, signature, signingKeys.publicKey), true);
  assert.equal(verifyEd25519Payload({ ...payload, z: 'mutation' }, signature, signingKeys.publicKey), false);
  assert.equal(verifyEd25519Payload(payload, signature, otherSigning.publicKey), false);
  assert.equal(verifyEd25519Payload(payload, 'not-valid-base64!', signingKeys.publicKey), false);
  assert.throws(() => createEd25519Signer({ privateKeyPem: signingKeys.publicKey, keyEpochId: 'missing-private-key' }), /private key|Ed25519/i);
  assert.throws(() => createEd25519Signer({ privateKeyPem: recoveryKeys.privateKey, keyEpochId: 'wrong-kind' }), /Ed25519/i);
});

test('protected backup creates internal plaintext snapshot encrypted package manifest signature protection row and catalog anchor', () => {
  const fixture = createProtectedFixture();
  try {
    const { db, backup, backupRoot, catalogPath } = fixture;
    assert.equal(backup.authenticityStatus, 'unverified');
    assert.equal(backup.schemaVersion, 20);
    const names = readdirSync(join(backupRoot, backup.installationId)).sort();
    assert.deepEqual(names, [`${backup.id}.ksbrpkg`, `${backup.id}.manifest.v2.json`, `${backup.id}.sig`, `${backup.id}.sqlite`].sort());
    for (const name of names) assert.ok(existsSync(join(backupRoot, backup.installationId, name)), name);
    assert.ok(backup.snapshotPath.toLowerCase().startsWith(join(backupRoot, backup.installationId).toLowerCase()));

    const manifestText = readFileSync(backup.manifestPath, 'utf8');
    assert.equal(manifestText, backup.manifestJson);
    const manifest = parseBackupManifestV2(manifestText);
    assert.equal(manifest.formatVersion, 2);
    assert.equal(manifest.backupId, backup.id);
    assert.equal(manifest.snapshotSha256, backup.snapshotSha256);
    assert.equal(manifest.artifactCoverage, 'database_only_no_external_bytes_claimed');
    assert.deepEqual(manifest.artifactSets, []);
    assert.equal(manifest.authenticity.signingKeyEpochId, fixture.signingEpochId);
    assert.equal(sha256(manifestText), backup.manifestSha256);

    const packageBytes = readFileSync(fixture.packagePath);
    assert.equal(manifest.payloadSha256, sha256(packageBytes));
    assert.equal(manifest.payloadBytes, packageBytes.length);
    assert.equal(packageBytes.indexOf('installation_identity'), -1);

    const protection = db.prepare(`SELECT payload_format_version,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,wrapped_dek_sha256,signature,signing_key_epoch_id,signed_manifest_sha256,artifact_coverage
      FROM backup_payload_protection WHERE backup_id=?`).get(backup.id) as Record<string, unknown>;
    assert.equal(protection.payload_format_version, 1);
    assert.equal(protection.payload_sha256, manifest.payloadSha256);
    assert.equal(protection.payload_bytes, packageBytes.length);
    assert.equal(protection.plaintext_sha256, manifest.snapshotSha256);
    assert.equal(protection.plaintext_bytes, manifest.snapshotBytes);
    assert.match(String(protection.wrapped_dek_sha256), /^[0-9a-f]{64}$/);
    assert.equal(protection.signing_key_epoch_id, fixture.signingEpochId);
    assert.equal(protection.signed_manifest_sha256, manifest.authenticity.signedManifestSha256);
    assert.equal(protection.artifact_coverage, manifest.artifactCoverage);
    assert.equal(readFileSync(fixture.signaturePath, 'utf8'), protection.signature);

    const catalogText = readFileSync(catalogPath, 'utf8');
    assert.equal(catalogText.split('\n').filter(Boolean).length, 1);
    const line = JSON.parse(catalogText) as Record<string, unknown>;
    assert.equal(line.formatVersion, 2);
    assert.equal(line.anchorKind, 'manifest');
    assert.equal(line.backupId, backup.id);
    assert.equal(line.installationId, backup.installationId);
    assert.equal(line.anchorPayloadSha256, manifest.authenticity.signedManifestSha256);

    const anchor = db.prepare('SELECT anchor_kind,anchor_payload_sha256,status FROM backup_catalog_anchors WHERE backup_id=?').get(backup.id) as Record<string, unknown>;
    assert.equal(anchor.anchor_kind, 'manifest');
    assert.equal(anchor.anchor_payload_sha256, manifest.authenticity.signedManifestSha256);
    assert.equal(anchor.status, 'written');

    const auditText = String((db.prepare("SELECT coalesce(group_concat(coalesce(reason,'') || coalesce(after_json,'') || coalesce(before_json,''), '\n'), '') AS text FROM audit_events").get() as { text: string }).text);
    for (const text of [auditText, catalogText, manifestText]) {
      assert.ok(!text.includes(signingKeys.privateKey));
      assert.ok(!text.includes(recoveryKeys.privateKey));
      assert.ok(!text.includes('BEGIN PRIVATE KEY'));
    }
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('artifact provider interface manifest is carried honestly as interface-only coverage', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    const owner = ownerActor(db);
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(join(dir, 'catalog.jsonl')));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    const backup = createProtectedBackup(db, owner, {
      backupRoot: dir,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
      artifactProviders: [{
        artifactSetId: 'attachment-external-bytes',
        collectManifest: ({ installationId, createdAt }) => ({ ...artifactManifest(createdAt), installationId }),
      }],
    });
    const manifest = parseBackupManifestV2(backup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_plus_interface_manifest_only');
    assert.equal(manifest.artifactSets.length, 1);
    assert.equal(manifest.artifactSets[0].copyStatus, 'interface_only_not_copied');
    assert.equal(manifest.artifactSets[0].installationId, backup.installationId);
    for (const copyStatus of ['copied', 'verified'] as const) {
      assert.throws(() => createProtectedBackup(db, owner, {
        backupRoot: dir,
        kind: 'manual',
        appVersion: '0.1.0-test',
        signer,
        artifactProviders: [{
          artifactSetId: 'attachment-external-bytes',
          collectManifest: ({ installationId, createdAt }) => ({ ...artifactManifest(createdAt), installationId, copyStatus }),
        }],
      }), /interface-only|external-byte coverage|not verified/i);
    }
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('protected creation refuses missing keys missing catalog mismatched signer and wrong key material without inventory rows', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    const owner = ownerActor(db);
    const missingSigner = { keyEpochId: 'missing-epoch', publicKeyFingerprint: '0'.repeat(64), signPayload: () => '' };
    assert.throws(() => createProtectedBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test', signer: missingSigner }), /key epoch|signing|recovery/i);

    const { signingEpoch } = registerProtectedKeys(db, owner);
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    assert.throws(() => createProtectedBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test', signer }), /catalog|owner-approved|configuration/i);

    configureBackupCatalog(db, owner, catalogInput(join(dir, 'catalog.jsonl')));
    const wrongEpochSigner = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: 'not-the-registered-epoch' });
    assert.throws(() => createProtectedBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test', signer: wrongEpochSigner }), /epoch|active|signing/i);
    const wrongPrivateKeySigner = createEd25519Signer({ privateKeyPem: otherSigning.privateKey, keyEpochId: signingEpoch.id });
    assert.throws(() => createProtectedBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test', signer: wrongPrivateKeySigner }), /fingerprint|signature|public key|signing/i);

    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_inventory').get() as { count: number }).count, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_payload_protection').get() as { count: number }).count, 0);
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});
