import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeProtectedFixture, createProtectedFixture, tempRoot, cleanupRoot } from './helpers/backup-protected-fixture.ts';
import { copyProtectedBackupToUsb, verifyCopiedBackupPackage } from '../scripts/ops/lib/backup-copy.ts';

test('USB rotation copies the latest protected backup package and verifies every checksum', () => {
  const fixture = createProtectedFixture();
  const usbRoot = tempRoot();
  try {
    const result = copyProtectedBackupToUsb({ backupRoot: fixture.backupRoot, usbRoot });
    assert.equal(result.status, 'pass');
    assert.equal(result.backupId, fixture.backup.id);
    assert.ok(result.copyPackageDirectory.includes(fixture.backup.id));
    const entries = readdirSync(result.copyPackageDirectory).sort();
    assert.deepEqual(entries, [`${fixture.backup.id}.ksbrpkg`, `${fixture.backup.id}.manifest.v2.json`, `${fixture.backup.id}.sig`].sort());
    assert.equal(entries.some((entry) => entry.endsWith('.sqlite')), false);
    for (const entry of entries) assert.ok(existsSync(join(result.copyPackageDirectory, entry)), entry);

    const verification = verifyCopiedBackupPackage({ copyPackageDirectory: result.copyPackageDirectory });
    assert.equal(verification.status, 'pass');
    assert.equal(verification.manifestHashMatch, true);
    assert.equal(verification.payloadHashMatch, true);
    assert.equal(verification.signatureBytesMatch, true);
    assert.equal(verification.unexpectedEntries.length, 0);
  } finally {
    closeProtectedFixture(fixture);
    cleanupRoot(usbRoot);
  }
});

test('USB rotation verification fails closed when the copied encrypted payload is tampered', () => {
  const fixture = createProtectedFixture();
  const usbRoot = tempRoot();
  try {
    const result = copyProtectedBackupToUsb({ backupRoot: fixture.backupRoot, usbRoot });
    writeFileSync(join(result.copyPackageDirectory, `${fixture.backup.id}.ksbrpkg`), Buffer.from('tampered'));
    const verification = verifyCopiedBackupPackage({ copyPackageDirectory: result.copyPackageDirectory });
    assert.equal(verification.status, 'fail');
    assert.equal(verification.payloadHashMatch, false);
    assert.match(verification.reasons.join('\n'), /payload|hash|checksum/i);
  } finally {
    closeProtectedFixture(fixture);
    cleanupRoot(usbRoot);
  }
});
