import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { closeProtectedFixture, createProtectedFixture } from './helpers/backup-protected-fixture.ts';
import { verifyProtectedBackupIntegrity } from '../scripts/ops/lib/backup-integrity.ts';

test('protected backup integrity verifier passes a genuine signed backup package', () => {
  const fixture = createProtectedFixture();
  try {
    const result = verifyProtectedBackupIntegrity(fixture.db, fixture.backup.id, { backupRoot: fixture.backupRoot });
    assert.equal(result.status, 'pass');
    assert.equal(result.backupId, fixture.backup.id);
    assert.equal(result.checks.inventoryMatchesManifest, true);
    assert.equal(result.checks.payloadChecksumMatchesManifest, true);
    assert.equal(result.checks.signatureCryptographicallyValid, true);
    assert.equal(result.checks.catalogAnchorValid, true);
    assert.deepEqual(result.reasons, []);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('protected backup integrity verifier fails closed on payload tampering without needing operator credentials', () => {
  const fixture = createProtectedFixture();
  try {
    writeFileSync(fixture.packagePath, Buffer.from('tampered payload'));
    const result = verifyProtectedBackupIntegrity(fixture.db, fixture.backup.id, { backupRoot: fixture.backupRoot });
    assert.equal(result.status, 'fail');
    assert.equal(result.checks.payloadChecksumMatchesManifest, false);
    assert.ok(result.reasons.some((reason) => /payload|checksum|hash/i.test(reason)));
  } finally {
    closeProtectedFixture(fixture);
  }
});
