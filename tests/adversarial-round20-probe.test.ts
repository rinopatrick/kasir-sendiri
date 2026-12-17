import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { copyBackupToLocalDirectory, createLocalBackup } from '../src/backup/service.ts';
import { validateArtifactBlobRow } from '../src/backup/artifact-provider.ts';
import { parseBackupManifestV2 } from '../src/backup/manifest.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import { parseCreateAttachmentInput } from '../src/attachments/service.ts';
import { resolveAttachmentRoot, writeBlobAtomic } from '../src/attachments/storage.ts';
import { resolveDataRoot, prepareApplicationRuntime } from '../src/runtime/environment.ts';
import { assertProductionBindAllowed } from '../src/server/bind-policy.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function cleanup(path: string): void {
  rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

function makeDirectoryLink(target: string, link: string): void {
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

function validManifestV2() {
  const hex = '0'.repeat(64);
  return {
    formatVersion: 2,
    backupId: 'backup-round20',
    backupSequence: 1,
    installationId: 'install-round20',
    createdAt: '2026-01-01T00:00:00.000Z',
    kind: 'manual',
    appVersion: '0.1.0',
    schemaVersion: 1,
    snapshotSha256: hex,
    snapshotBytes: 0,
    payloadSha256: hex,
    payloadBytes: 0,
    encryption: {
      algorithm: 'RSA_OAEP_SHA256+AES_256_GCM',
      recipientKeyFingerprint: hex,
      recoveryKeyEpochId: 'recovery-epoch',
    },
    authenticity: {
      signatureAlgorithm: 'Ed25519',
      signingKeyFingerprint: hex,
      signingKeyEpochId: 'signing-epoch',
      signedManifestSha256: hex,
    },
    artifactCoverage: 'database_only_no_external_bytes_claimed',
    artifactSets: [],
    copyCustody: { custodyRequired: true, catalogAnchorRequired: true },
  } as const;
}

test('ADV20-SUPPLYCHAIN-01 MIXED: lockfile pins integrity, but no post-install node_modules integrity verification exists at application startup', () => {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages?: Record<string, { integrity?: string; resolved?: string }> };
  const packageEntries = Object.entries(lock.packages ?? {}).filter(([name]) => name !== '');
  assert.ok(packageEntries.length > 0);
  assert.equal(packageEntries.every(([, entry]) => typeof entry.integrity === 'string' && entry.integrity.startsWith('sha')), true,
    'positive control: npm lockfile entries carry integrity hashes for install-time verification');
  const installScriptPackages = packageEntries.filter(([, entry]) => (entry as { hasInstallScript?: boolean }).hasInstallScript === true).map(([name]) => name);
  assert.deepEqual(installScriptPackages, ['node_modules/fsevents'],
    'positive control: the only install-script package is optional/dev fsevents; no runtime dependency executes install-time code');

  const startupSources = [
    'src/server/index.ts',
    'src/runtime/environment.ts',
    'src/lib/app-meta.ts',
  ].map((path) => readFileSync(path, 'utf8')).join('\n');
  assert.doesNotMatch(startupSources, /package-lock\.json|node_modules|integrity\s*[:=]|createHash/,
    'probe baseline: startup does not re-verify installed dependency file integrity after npm ci completes');
  assert.match(readFileSync('src/lib/app-meta.ts', 'utf8'), /readFileSync\(new URL\('\.\.\/\.\.\/package\.json'/,
    'probe baseline: application version is trusted directly from mutable package.json at runtime');
});

test('ADV20-ENV-01 MIXED: database-location envs are validated, but they remain single-process control plane for the live database; plaintext remote bind has an env-only opt-in', () => {
  const dir = tempDir('kasir-adv20-env-');
  let runtime: ReturnType<typeof prepareApplicationRuntime> | undefined;
  try {
    const dataRoot = join(dir, 'explicit-data');
    runtime = prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: dataRoot }, lockTimeoutMs: 200 });
    assert.equal(runtime.dataRootSource, 'environment');
    assert.equal(runtime.databasePath, join(runtime.dataRoot, 'kasir-sendiri.sqlite'),
      'probe baseline: whoever controls KASIR_DATA_ROOT selects the live operational database location');
    runtime.close();
    runtime = undefined;

    assert.throws(
      () => prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: join(dir, 'a'), KASIR_DB: join(dir, 'b', 'kasir.sqlite') }, lockTimeoutMs: 200 }),
      /tidak boleh dipakai bersamaan|ambiguous_database_location/,
      'positive control: ambiguous database location fails closed',
    );
    assert.throws(() => resolveDataRoot({ env: { KASIR_DATA_ROOT: 'relative-data' }, homeDir: join(dir, 'home'), platform: process.platform }), /absolut/i,
      'positive control: relative KASIR_DATA_ROOT is rejected');
    assert.throws(() => resolveDataRoot({ env: { KASIR_DATA_ROOT: process.platform === 'win32' ? '\\\\server\\share\\pos' : '//server/share/pos' }, homeDir: join(dir, 'home'), platform: process.platform }), /remote|jaringan/i,
      'positive control: remote data-root syntax is rejected');

    assert.throws(() => assertProductionBindAllowed({ host: '192.0.2.10', plaintextRemoteAccepted: false, allowedBindIPs: ['192.0.2.10'] }), /plaintext/i);
    const bound = assertProductionBindAllowed({ host: '192.0.2.10', plaintextRemoteAccepted: true, allowedBindIPs: ['192.0.2.10'] });
    assert.equal(bound.boundHost, '192.0.2.10',
      'probe baseline: setting the plaintext opt-in environment variable is the only application-layer switch needed after an operator allowlists the interface');
  } finally {
    runtime?.close();
    cleanup(dir);
  }
});

test('ADV20-SYMLINK-01 PASS: backup creation and tracked copy reject pre-planted junction/symlink indirection in backup roots', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'adv20-backup-owner', roleKey: 'owner', locationId: 1 });
  const dir = tempDir('kasir-adv20-link-');
  try {
    const backupRoot = join(dir, 'backup-root');
    mkdirSync(backupRoot, { recursive: true });
    const backup = createLocalBackup(db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });

    const realDestination = join(dir, 'real-destination');
    mkdirSync(realDestination, { recursive: true });
    const linkedDestination = join(dir, 'linked-destination');
    makeDirectoryLink(realDestination, linkedDestination);
    assert.throws(
      () => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: linkedDestination }),
      /symlink|junction|reparse|escape|invalid_backup_path/i,
      'positive control: a destination root that is itself a junction/symlink is refused before copy write',
    );
    assert.equal(readdirSync(realDestination).length, 0, 'positive control: no bytes are written through the refused destination junction');

    const installationDirectory = dirname(backup.snapshotPath);
    const outside = join(dir, 'outside-installation-target');
    mkdirSync(outside, { recursive: true });
    rmSync(installationDirectory, { recursive: true, force: true });
    makeDirectoryLink(outside, installationDirectory);
    assert.throws(
      () => createLocalBackup(db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' }),
      /symlink|junction|reparse|escape|invalid_backup_path/i,
      'positive control: replacing the per-installation backup directory with a junction is refused',
    );
    assert.equal(readdirSync(outside).length, 0, 'positive control: no snapshot or manifest is written through the refused installation junction');
  } finally {
    db.close();
    cleanup(dir);
  }
});

test('ADV20-ZIPSLIP-01 MIXED: traversal filenames survive as uploader metadata, but generated storage and backup artifact paths do not consume them', () => {
  const parsed = parseCreateAttachmentInput({
    idempotencyKey: 'adv20-zipslip',
    target: { type: 'sale_document', id: 'sale-round20' },
    purpose: 'transaction_document',
    fileName: '..\\..\\windows\\system32\\evil.png',
    captureSource: 'file_picker',
    mimeType: 'image/png',
    bytesBase64: 'AAAA',
    normalization: {},
  });
  assert.equal(parsed.fileName, '..\\..\\windows\\system32\\evil.png',
    'probe baseline: traversal text is accepted as metadata because it is not a filesystem path contract');

  const dir = tempDir('kasir-adv20-storage-');
  try {
    const root = resolveAttachmentRoot({ configuredRoot: dir, quotaBytes: 1024 * 1024 });
    const blob = writeBlobAtomic(root, new Uint8Array([1, 2, 3, 4]));
    assert.match(blob.storageKey, /^objects\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{64}$/,
      'positive control: stored object path is content-addressed and independent of uploader filename');
    assert.equal(blob.storageKey.includes('..'), false);
  } finally {
    cleanup(dir);
  }

  assert.throws(() => validateArtifactBlobRow({
    sha256: '../../etc/passwd',
    byteSize: 1,
    state: 'active',
    referencedAttachmentCount: 1,
    tombstonedAttachmentCount: 0,
  }), /sha256/i, 'positive control: backup artifact blob names cannot carry traversal text');
});

test('ADV20-PROTO-01 PASS/MIXED: canonical manifest JSON rejects __proto__-shaped keys and parsing does not mutate object prototypes', () => {
  const before = Object.getPrototypeOf({});
  const canonical = canonicalJson(validManifestV2());
  const parsedValid = parseBackupManifestV2(canonical);
  assert.equal(parsedValid.backupId, 'backup-round20', 'positive control: exact canonical valid v2 manifest parses');

  const poisonedText = canonical.replace('{', '{"__proto__":{"polluted":true},');
  assert.notEqual(poisonedText, canonical);
  assert.throws(() => parseBackupManifestV2(poisonedText), /unknown or missing fields|differ from canonical/i,
    'positive control: strict exact-key manifest validation rejects the extra __proto__ own property');
  assert.equal(Object.getPrototypeOf({}), before);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  const raw = JSON.parse('{"__proto__":{"polluted":true},"safe":1}') as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(raw, '__proto__'), true,
    'probe baseline: JSON.parse materializes __proto__ as an own data key rather than mutating Object.prototype');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(canonicalJson(raw), '{"__proto__":{"polluted":true},"safe":1}',
    'probe baseline: canonical JSON preserves hostile keys as evidence instead of merging or executing them');
});
