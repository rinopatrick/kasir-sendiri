import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { restoreProtectedBackupToMigratedScratch } from '../src/backup/legacy-forward-restore.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { SCHEMA_VERSION } from '../src/db/schema.ts';
import { createLegacyProtectedFixture, closeLegacyProtectedFixture, recoveryKeys } from './helpers/legacy-protected-backup-fixture.ts';

function sqliteFilesUnder(root: string): string[] {
  try {
    return readdirSync(root, { recursive: true })
      .map((entry) => join(root, String(entry)))
      .filter((path) => path.endsWith('.sqlite') && statSync(path).isFile());
  } catch {
    return [];
  }
}

for (const legacyVersion of [7, 11, 19, 23]) {
  test(`authenticated legacy protected backup v${legacyVersion} restores to scratch and forward-migrates to v${SCHEMA_VERSION} with invariants`, (t) => {
    const fixture = createLegacyProtectedFixture(legacyVersion);
    t.after(() => closeLegacyProtectedFixture(fixture));
    const scratchRoot = join(fixture.dir, 'scratch');
    const restored = restoreProtectedBackupToMigratedScratch(fixture.db, fixture.owner, fixture.backup.id, {
      scratchRoot,
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
      ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
      targetSchemaVersion: SCHEMA_VERSION,
    });
    t.after(() => rmSync(dirname(restored.restoredDatabasePath), { recursive: true, force: true }));

    assert.equal(restored.sourceSchemaVersion, legacyVersion);
    assert.equal(restored.targetSchemaVersion, SCHEMA_VERSION);
    assert.equal(restored.migrationApplied, true);
    assert.equal(restored.integrityOk, true);
    assert.equal(restored.foreignKeyOk, true);
    assert.equal(restored.installationMatch, true);
    assert.equal(restored.custodyChainVerified, true);
    assert.equal(restored.invariants.result, 'pass');
    assert.equal(restored.invariants.rowCountsMatch, true);
    assert.equal(restored.invariants.moneyConservationMatch, true);
    assert.equal(restored.invariants.auditEventsFingerprintMatch, true);
    assert.match(restored.evidenceHash, /^[a-f0-9]{64}$/);

    const scratch = new DatabaseSync(restored.restoredDatabasePath);
    try {
      assert.equal(Number((scratch.prepare('PRAGMA user_version').get() as { user_version: number }).user_version), SCHEMA_VERSION);
      assert.equal(Number((scratch.prepare('SELECT COUNT(*) AS count FROM items').get() as { count: number }).count), 2);
      assert.equal(Number((scratch.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count), 2);
      assert.equal(Number((scratch.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count), 1);
      assert.equal(Number((scratch.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number }).count), 1);
      const installation = scratch.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
      assert.equal(installation?.installation_id, fixture.installationId);
    } finally {
      scratch.close();
    }
  });
}

test('legacy invariant validation scales beyond small canonical-payload budgets', (t) => {
  const fixture = createLegacyProtectedFixture(23, {
    mutateLegacySnapshot(db) {
      const movement = db.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key)
        VALUES (?,?,?,?,?,?,?,?,?,?)`);
      for (let id = 3; id <= 502; id += 1) {
        movement.run(id, 'purchase', 1, 1, null, 1, null, '2023-01-01T00:02:00.000Z', 'legacy-device', `legacy-bulk-move-${id}`);
      }
      db.prepare(`INSERT INTO audit_events(occurred_at,actor_user_id,actor_session_id,actor_device_id,location_id,is_remote,action,object_type,object_id,outcome,reason,before_json,after_json,payload_hash,approval_id,correlation_id,network_context_json)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        '2023-01-01T00:03:00.000Z', 'legacy-cashier', 'legacy-session', 'legacy-device', 1, 0,
        'sale.note', 'sale_document', 'legacy-sale-1', 'success', null, null, JSON.stringify({ note: 'x'.repeat(5000) }), 'b'.repeat(64), null, 'legacy-long-correlation', null,
      );
    },
  });
  t.after(() => closeLegacyProtectedFixture(fixture));
  const restored = restoreProtectedBackupToMigratedScratch(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot: join(fixture.dir, 'large-scratch'),
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    targetSchemaVersion: SCHEMA_VERSION,
  });
  t.after(() => rmSync(dirname(restored.restoredDatabasePath), { recursive: true, force: true }));
  assert.equal(restored.invariants.result, 'pass');
  assert.equal(restored.invariants.rowCounts.movements?.before, 502);
  assert.equal(restored.invariants.rowCounts.movements?.after, 502);
  assert.equal(restored.invariants.auditEventsFingerprintMatch, true);
});

test('pre-v7 legacy payloads are refused explicitly rather than silently widening the validated matrix', (t) => {
  const fixture = createLegacyProtectedFixture(5);
  t.after(() => closeLegacyProtectedFixture(fixture));
  const scratchRoot = join(fixture.dir, 'unsupported-scratch');
  assert.throws(() => restoreProtectedBackupToMigratedScratch(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot,
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    targetSchemaVersion: SCHEMA_VERSION,
  }), /unsupported legacy schema/i);
  assert.deepEqual(sqliteFilesUnder(scratchRoot), []);
});

test('protected restore drill accepts a legacy backup only through the authenticated forward-migration path', (t) => {
  const fixture = createLegacyProtectedFixture(23);
  t.after(() => closeLegacyProtectedFixture(fixture));
  const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot: join(fixture.dir, 'drill-scratch'),
    appVersion: '0.1.0-test',
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    runNegativeTamperCase: true,
  });
  assert.equal(drill.status, 'pass');
  assert.equal(drill.authenticityResult, 'pass');
  assert.equal(drill.schemaCompatibilityResult, 'pass');
  assert.equal(drill.appCompatibilityResult, 'pass');
  assert.equal(drill.installationMatchResult, 'pass');
  const row = fixture.db.prepare('SELECT evidence_json,semantic_counts_json FROM backup_restore_drill_runs WHERE id=?').get(drill.drillRunId) as { evidence_json: string; semantic_counts_json: string };
  const evidence = JSON.parse(row.evidence_json) as Record<string, any>;
  const counts = JSON.parse(row.semantic_counts_json) as Record<string, any>;
  assert.equal(evidence.forwardMigration.status, 'pass');
  assert.equal(evidence.forwardMigration.sourceSchemaVersion, 23);
  assert.equal(evidence.forwardMigration.targetSchemaVersion, SCHEMA_VERSION);
  assert.equal(evidence.forwardMigration.invariants.moneyConservationMatch, true);
  assert.equal(evidence.forwardMigration.invariants.auditEventsFingerprintMatch, true);
  assert.equal(evidence.forwardMigration.custodyChainVerified, true);
  assert.equal(counts.schemaVersion, SCHEMA_VERSION);
});

test('tampered legacy payload fails closed before any migrated scratch database is exposed', (t) => {
  const fixture = createLegacyProtectedFixture(19);
  t.after(() => closeLegacyProtectedFixture(fixture));
  const bytes = Buffer.from(readFileSync(fixture.packagePath));
  bytes[bytes.length - 20] = bytes[bytes.length - 20]! ^ 1;
  writeFileSync(fixture.packagePath, bytes);
  const scratchRoot = join(fixture.dir, 'tamper-scratch');
  assert.throws(() => restoreProtectedBackupToMigratedScratch(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot,
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    targetSchemaVersion: SCHEMA_VERSION,
  }), /authenticity|integrity|signature|checksum|hash/i);
  assert.deepEqual(sqliteFilesUnder(scratchRoot), []);
});
