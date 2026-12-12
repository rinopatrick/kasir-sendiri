import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import type { ActorContext } from '../src/identity/types.ts';
import {
  assertBackupCompatibility,
  copyBackupToLocalDirectory,
  createLocalBackup,
  listBackups,
  listBackupCopies,
  prepareRestoreIncarnation,
  releaseContinuityMarker,
  runRestoreFileDrill,
  verifyBackupSnapshot,
  verifyBackupCopy,
} from '../src/backup/service.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  seedIdentityRoles(db);
  return db;
}

function actor(db: DatabaseSync, key: 'owner' | 'cashier' = 'owner'): ActorContext {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key=?').get(key) as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES (?,?,?,'active','x','all',1)").run(`u-${key}`, key, key);
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run(`u-${key}`, role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES (?,?,?,NULL,'active','h')").run(`d-${key}`, key, 'backoffice');
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at) VALUES (?,?,?,?,?,1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')").run(`s-${key}`, `u-${key}`, `d-${key}`, `t-${key}`, `c-${key}`);
  return { userId: `u-${key}`, username: key, displayName: key, sessionId: `s-${key}`, deviceId: `d-${key}`, deviceType: 'backoffice', locationId: null, roles: [key], isRemote: false, authVersion: 1, credentialKind: 'password' };
}

function root(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-backup-'));
}
function cleanup(path: string): void {
  rmSync(path, { recursive: true, force: true });
}
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function counts(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
}

test('schema v11 creates backup inventory verification installation and continuity primitives', () => {
  const db = openDb();
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 23);
  assert.equal(SCHEMA_VERSION, 23);
  for (const table of ['installation_identity', 'backup_inventory', 'backup_copies', 'backup_verifications', 'restore_incarnations', 'continuity_markers']) {
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
  }
  for (const trigger of ['backup_verifications_no_update', 'backup_verifications_no_delete']) {
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name=?").get(trigger), trigger);
  }
});

test('owner can create and list a local backup with immutable manifest hash metadata and audit evidence', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    assert.ok(existsSync(backup.snapshotPath));
    assert.ok(existsSync(backup.manifestPath));
    assert.equal(readFileSync(backup.manifestPath, 'utf8'), backup.manifestJson);
    const bytes = readFileSync(backup.snapshotPath);
    assert.equal(backup.snapshotSha256, sha256(bytes));
    assert.equal(backup.snapshotBytes, bytes.length);
    assert.equal(backup.schemaVersion, SCHEMA_VERSION);
    assert.equal(backup.appVersion, '0.1.0-test');
    assert.equal(backup.authenticityStatus, 'unverified');
    assert.equal(backup.manifestSha256.length, 64);
    assert.equal(counts(db, 'backup_inventory'), 1);
    const listed = listBackups(db, owner);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, backup.id);
    const audit = db.prepare("SELECT action,outcome,object_id FROM audit_events WHERE action='backup.create'").all() as Array<Record<string, unknown>>;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].outcome, 'success');
    assert.equal(audit[0].object_id, backup.id);
  } finally {
    cleanup(dir);
  }
});

test('cashier is denied backup create read verify drill and restore capabilities with denial audit', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const cashier = actor(db, 'cashier');
    assert.throws(() => createLocalBackup(db, cashier, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' }), /backup\.create/);
    assert.throws(() => listBackups(db, cashier), /backup\.read/);
    assert.throws(() => verifyBackupSnapshot(db, cashier, backup.id), /backup\.verify/);
    assert.throws(() => runRestoreFileDrill(db, cashier, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }), /backup\.drill/);
    assert.throws(() => prepareRestoreIncarnation(db, cashier, { backupId: backup.id, incidentId: 'incident-1' }), /backup\.restore|owner/);
    const denied = db.prepare("SELECT action FROM audit_events WHERE outcome='denied' ORDER BY id").all() as Array<{ action: string }>;
    for (const action of ['backup.create', 'backup.read', 'backup.verify', 'backup.drill', 'backup.restore_prepare']) {
      assert.ok(denied.some((row) => row.action === action), action);
    }
  } finally {
    cleanup(dir);
  }
});

test('snapshot verification passes a clean backup and fails closed when bytes are tampered', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const clean = verifyBackupSnapshot(db, owner, backup.id);
    assert.equal(clean.result, 'pass');
    assert.equal(clean.hashMatch, true);
    assert.equal(clean.bytesMatch, true);
    const tampered = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const path = tampered.snapshotPath;
    const bytes = readFileSync(path);
    bytes[bytes.length - 1] ^= 1;
    rmSync(path);
    writeFileSync(path, bytes);
    const bad = verifyBackupSnapshot(db, owner, tampered.id);
    assert.equal(bad.result, 'fail');
    assert.equal(bad.hashMatch, false);
    assert.equal(counts(db, 'backup_verifications') >= 2, true);
    assert.throws(() => db.prepare("UPDATE backup_verifications SET result='pass'").run(), /immutable/i);
  } finally {
    cleanup(dir);
  }
});

test('restore-file drill runs only on scratch copy and records semantic evidence', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const beforeHash = sha256(readFileSync(backup.snapshotPath));
    const drill = runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' });
    assert.equal(drill.result, 'pass');
    assert.equal(drill.kind, 'restore_file_drill');
    assert.equal(drill.integrityOk, true);
    assert.equal(drill.foreignKeyOk, true);
    assert.equal(drill.installationMatch, true);
    assert.equal(drill.semanticCounts.installationIdentityRows, 1);
    assert.equal(sha256(readFileSync(backup.snapshotPath)), beforeHash);
    const row = db.prepare("SELECT verification_kind,result,semantic_counts_json FROM backup_verifications WHERE backup_id=? ORDER BY id DESC LIMIT 1").get(backup.id) as Record<string, string>;
    assert.equal(row.verification_kind, 'restore_file_drill');
    assert.equal(row.result, 'pass');
    assert.ok(row.semantic_counts_json.includes('auditEvents'));
  } finally {
    cleanup(dir);
  }
});


test('installation mismatch guard fails closed', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    db.prepare('UPDATE installation_identity SET installation_id=?').run(randomUUID());
    assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }), /installation mismatch/i);
    const row = db.prepare('SELECT result,reason FROM backup_verifications WHERE backup_id=? ORDER BY id DESC LIMIT 1').get(backup.id) as { result: string; reason: string };
    assert.equal(row.result, 'fail');
    assert.match(row.reason, /installation mismatch/i);
  } finally { cleanup(dir); }
});

test('schema and app compatibility guard is strict fail-closed by default', () => {
  const base = { formatVersion: 1, schemaVersion: 7, appVersion: '0.1.0-test', installationId: 'install-1' };
  assert.doesNotThrow(() => assertBackupCompatibility(base, { schemaVersion: 7, appVersion: '0.1.0-test' }));
  assert.throws(() => assertBackupCompatibility({ ...base, schemaVersion: 8 }, { schemaVersion: 7, appVersion: '0.1.0-test' }), /newer|schema/i);
  assert.throws(() => assertBackupCompatibility({ ...base, schemaVersion: 6 }, { schemaVersion: 7, appVersion: '0.1.0-test' }), /same schema|forward migration/i);
  assert.throws(() => assertBackupCompatibility({ ...base, appVersion: 'other' }, { schemaVersion: 7, appVersion: '0.1.0-test' }), /same app/i);
  assert.throws(() => assertBackupCompatibility({ ...base, formatVersion: 2 }, { schemaVersion: 7, appVersion: '0.1.0-test' }), /format/i);
});

test('restore preparation is fail-closed without authenticity and explicit risk acceptance only creates continuity markers', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1' }), /drill|verification/i);
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1', ownerRiskAcceptance: { reason: 'owner-written drill review seam', witness: 'owner' } }), /drill|verification/i);
    assert.equal(runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }).result, 'pass');
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1' }), /authenticity|provenance/i);
    const prepared = prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1', ownerRiskAcceptance: { reason: 'owner-written drill review seam', witness: 'owner' } });
    assert.equal(prepared.status, 'continuity_required');
    assert.equal(prepared.continuityMode, 'fail_closed');
    const markers = db.prepare('SELECT marker_type,state FROM continuity_markers WHERE incarnation_id=? ORDER BY marker_type').all(prepared.id) as Array<{ marker_type: string; state: string }>;
    assert.deepEqual(markers.map((row) => row.marker_type), ['activation', 'replay_suppression', 'restore_gate', 'security_reconciliation']);
    assert.ok(markers.every((row) => row.state === 'pending'));
    assert.throws(() => releaseContinuityMarker(db, owner, prepared.id, 'activation'), /activation release is blocked: continuity state is missing/i);
    releaseContinuityMarker(db, owner, prepared.id, 'restore_gate');
    const gate = db.prepare("SELECT state FROM continuity_markers WHERE incarnation_id=? AND marker_type='restore_gate'").get(prepared.id) as { state: string };
    assert.equal(gate.state, 'released');
    const transitionAudit = db.prepare("SELECT outcome FROM audit_events WHERE action='backup.continuity_release' ORDER BY id DESC LIMIT 1").get() as { outcome: string };
    assert.equal(transitionAudit.outcome, 'success');
  } finally { cleanup(dir); }
});

test('restore-file drill verifies source hash before opening scratch copy', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const bytes = readFileSync(backup.snapshotPath);
    bytes[10] ^= 1;
    writeFileSync(backup.snapshotPath, bytes);
    assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }), /hash|byte/i);
    const row = db.prepare("SELECT result,reason,hash_match FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' ORDER BY id DESC LIMIT 1").get(backup.id) as { result: string; reason: string; hash_match: number };
    assert.equal(row.result, 'fail');
    assert.equal(row.hash_match, 0);
    assert.match(row.reason, /hash|byte/i);
  } finally { cleanup(dir); }
});

test('owner can create a tracked local working copy and copy verification evidence', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    assert.notEqual(copy.copyPath, backup.snapshotPath);
    assert.equal(copy.sha256, backup.snapshotSha256);
    assert.equal(copy.status, 'verified');
    assert.ok(existsSync(copy.copyPath));
    assert.ok(existsSync(copy.manifestPath));
    assert.equal(readFileSync(copy.manifestPath, 'utf8'), backup.manifestJson);
    assert.equal(sha256(readFileSync(copy.copyPath)), backup.snapshotSha256);
    assert.equal(listBackupCopies(db, owner, backup.id).length, 1);
    const verification = db.prepare('SELECT copy_id,result,hash_match FROM backup_verifications WHERE backup_id=? AND copy_id=?').get(backup.id, copy.id) as { copy_id: string; result: string; hash_match: number };
    assert.equal(verification.result, 'pass');
    assert.equal(verification.hash_match, 1);
    const cashier = actor(db, 'cashier');
    assert.throws(() => copyBackupToLocalDirectory(db, cashier, backup.id, { destinationRoot: copyDir }), /backup\.copy/);
  } finally {
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('backup artifacts refuse network paths because V1 is local-only', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    assert.throws(() => createLocalBackup(db, owner, { backupRoot: '//server/share', kind: 'manual', appVersion: '0.1.0-test' }), /local|network/i);
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    assert.throws(() => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: '//server/share' }), /local|network/i);
  } finally { cleanup(dir); }
});

test('drill rejects attacker-modified manifest metadata and network scratch paths', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: '//server/share', appVersion: '0.1.0-test' }), /local|network/i);
    db.prepare('UPDATE backup_inventory SET manifest_sha256=? WHERE id=?').run('0'.repeat(64), backup.id);
    assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }), /manifest/i);
    const row = db.prepare("SELECT result,reason FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' ORDER BY id DESC LIMIT 1").get(backup.id) as { result: string; reason: string };
    assert.equal(row.result, 'fail');
    assert.match(row.reason, /manifest/i);
  } finally { cleanup(dir); }
});

test('restore preparation rechecks current backup bytes and never overrides failed authenticity', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    assert.equal(runRestoreFileDrill(db, owner, backup.id, { scratchRoot: dir, appVersion: '0.1.0-test' }).result, 'pass');
    db.prepare("UPDATE backup_inventory SET authenticity_status='failed' WHERE id=?").run(backup.id);
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1', ownerRiskAcceptance: { reason: 'owner-written drill review seam', witness: 'owner' } }), /failed|authenticity/i);
    db.prepare("UPDATE backup_inventory SET authenticity_status='unverified' WHERE id=?").run(backup.id);
    writeFileSync(backup.manifestPath, '{}');
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1', ownerRiskAcceptance: { reason: 'owner-written drill review seam', witness: 'owner' } }), /manifest/i);
    writeFileSync(backup.manifestPath, backup.manifestJson);
    const bytes = readFileSync(backup.snapshotPath);
    bytes[20] ^= 1;
    writeFileSync(backup.snapshotPath, bytes);
    assert.throws(() => prepareRestoreIncarnation(db, owner, { backupId: backup.id, incidentId: 'incident-1', ownerRiskAcceptance: { reason: 'owner-written drill review seam', witness: 'owner' } }), /hash|byte/i);
  } finally { cleanup(dir); }
});

test('verification evidence and audit write are atomic when audit insertion fails', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const before = counts(db, 'backup_verifications');
    db.exec("CREATE TRIGGER reject_backup_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END");
    assert.throws(() => verifyBackupSnapshot(db, owner, backup.id), /audit forced failure/);
    db.exec('DROP TRIGGER reject_backup_audit_test');
    assert.equal(counts(db, 'backup_verifications'), before);
  } finally { cleanup(dir); }
});

test('owner can verify a tracked local working copy and receives append-only evidence', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    const before = counts(db, 'backup_verifications');
    const verification = verifyBackupCopy(db, owner, backup.id, copy.id);
    assert.equal(verification.result, 'pass');
    assert.equal(verification.backupId, backup.id);
    assert.equal(verification.copyId, copy.id);
    assert.equal(verification.hashMatch, true);
    assert.equal(verification.bytesMatch, true);
    assert.equal(counts(db, 'backup_verifications'), before + 1);
    const audit = db.prepare("SELECT object_type,object_id,outcome,after_json FROM audit_events WHERE action='backup.verify' ORDER BY id DESC LIMIT 1").get() as { object_type: string; object_id: string; outcome: string; after_json: string };
    assert.equal(audit.object_type, 'backup_copy');
    assert.equal(audit.object_id, copy.id);
    assert.equal(audit.outcome, 'success');
    assert.ok(audit.after_json.includes(backup.id));
  } finally {
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('copy verification fails closed when copy bytes or manifest are tampered and marks the copy failed', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    const bytes = readFileSync(copy.copyPath);
    bytes[12] ^= 1;
    writeFileSync(copy.copyPath, bytes);
    const badBytes = verifyBackupCopy(db, owner, backup.id, copy.id);
    assert.equal(badBytes.result, 'fail');
    assert.equal(badBytes.hashMatch, false);
    assert.equal((db.prepare('SELECT status FROM backup_copies WHERE id=?').get(copy.id) as { status: string }).status, 'failed');

    writeFileSync(copy.copyPath, readFileSync(backup.snapshotPath));
    writeFileSync(copy.manifestPath, '{}');
    const badManifest = verifyBackupCopy(db, owner, backup.id, copy.id);
    assert.equal(badManifest.result, 'fail');
    assert.equal(badManifest.hashMatch, true);
    assert.match(String(badManifest.reason), /manifest/i);
  } finally {
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('copy verification evidence status and audit write are atomic when audit insertion fails', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    const before = counts(db, 'backup_verifications');
    db.exec("CREATE TRIGGER reject_copy_verify_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END");
    assert.throws(() => verifyBackupCopy(db, owner, backup.id, copy.id), /audit forced failure/);
    db.exec('DROP TRIGGER reject_copy_verify_audit_test');
    assert.equal(counts(db, 'backup_verifications'), before);
    assert.equal((db.prepare('SELECT status FROM backup_copies WHERE id=?').get(copy.id) as { status: string }).status, 'verified');
  } finally {
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('copy verification fails closed when installation identity no longer matches', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    db.prepare('UPDATE installation_identity SET installation_id=?').run(randomUUID());
    const verification = verifyBackupCopy(db, owner, backup.id, copy.id);
    assert.equal(verification.result, 'fail');
    assert.equal(verification.installationMatch, false);
    assert.match(String(verification.reason), /installation mismatch/i);
    assert.equal((db.prepare('SELECT status FROM backup_copies WHERE id=?').get(copy.id) as { status: string }).status, 'failed');
  } finally {
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('backup artifact roots reject Windows network namespaces and remote hostname forms explicitly', () => {
  const bs = String.fromCharCode(92);
  const remoteRoots = [
    `${bs}${bs}server${bs}share`,
    `${bs}server${bs}share`,
    '//server/share',
    `${bs}${bs}?${bs}UNC${bs}server${bs}share`,
    'file://server/share',
    'smb://server/share',
  ];
  for (const remoteRoot of remoteRoots) {
    const db = openDb();
    const owner = actor(db);
    const dir = root();
    try {
      assert.throws(() => createLocalBackup(db, owner, { backupRoot: remoteRoot, kind: 'manual', appVersion: '0.1.0-test' }), /network|remote/i, `create ${remoteRoot}`);
      const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
      assert.throws(() => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: remoteRoot }), /network|remote/i, `copy ${remoteRoot}`);
      assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: remoteRoot, appVersion: '0.1.0-test' }), /network|remote/i, `drill ${remoteRoot}`);
    } finally {
      db.close();
      cleanup(dir);
    }
  }
});

test('backup create and copy reject pre-existing installation directory symlink escape before writing bytes', () => {
  const db = openDb();
  const owner = actor(db);
  const safeRoot = root();
  const maliciousRoot = root();
  const maliciousCopyRoot = root();
  const createOutside = root();
  const copyOutside = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: safeRoot, kind: 'manual', appVersion: '0.1.0-test' });
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(createOutside, join(maliciousRoot, backup.installationId), linkType);
    symlinkSync(copyOutside, join(maliciousCopyRoot, backup.installationId), linkType);

    assert.throws(
      () => createLocalBackup(db, owner, { backupRoot: maliciousRoot, kind: 'manual', appVersion: '0.1.0-test' }),
      /escape|symlink|reparse/i,
      'create must not follow the installation directory link',
    );
    assert.deepEqual(readdirSync(createOutside), []);
    assert.throws(
      () => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: maliciousCopyRoot }),
      /escape|symlink|reparse/i,
      'copy must not follow the installation directory link',
    );
    assert.deepEqual(readdirSync(copyOutside), []);
  } finally {
    db.close();
    for (const dir of [safeRoot, maliciousRoot, maliciousCopyRoot, createOutside, copyOutside]) cleanup(dir);
  }
});

test('network artifact paths recorded in inventory or copy metadata fail closed before reads', () => {
  const db = openDb();
  const owner = actor(db);
  const dir = root();
  const copyDir = root();
  const bs = String.fromCharCode(92);
  const remoteFile = `${bs}${bs}server${bs}share${bs}backup.sqlite`;
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: dir, kind: 'manual', appVersion: '0.1.0-test' });
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir });
    db.prepare('UPDATE backup_inventory SET snapshot_path=? WHERE id=?').run(remoteFile, backup.id);
    const verification = verifyBackupSnapshot(db, owner, backup.id);
    assert.equal(verification.result, 'fail');
    assert.match(String(verification.reason), /network|remote/i);
    assert.throws(() => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyDir }), /network|remote/i);
    assert.throws(() => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: copyDir, appVersion: '0.1.0-test' }), /network|remote/i);
    db.prepare('UPDATE backup_copies SET copy_path=? WHERE id=?').run(remoteFile, copy.id);
    const copyVerification = verifyBackupCopy(db, owner, backup.id, copy.id);
    assert.equal(copyVerification.result, 'fail');
    assert.match(String(copyVerification.reason), /network|remote/i);
  } finally {
    db.close();
    cleanup(dir);
    cleanup(copyDir);
  }
});

test('attacker-controlled nested root symlink is rejected before any directory is created outside', () => {
  const db = openDb();
  const owner = actor(db);
  const base = root();
  const outside = root();
  try {
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(outside, join(base, 'controlled'), linkType);
    const nestedRoot = join(base, 'controlled', 'backup-root');
    assert.throws(
      () => createLocalBackup(db, owner, { backupRoot: nestedRoot, kind: 'manual', appVersion: '0.1.0-test' }),
      /escape|symlink|reparse/i,
    );
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    db.close();
    cleanup(base);
    cleanup(outside);
  }
});

test('valid nested local roots that do not yet exist still work for backup copy and drill', () => {
  const db = openDb();
  const owner = actor(db);
  const base = root();
  try {
    const backupRoot = join(base, 'new', 'backups');
    const copyRoot = join(base, 'new', 'copies');
    const scratchRoot = join(base, 'new', 'scratch');
    const backup = createLocalBackup(db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    assert.ok(existsSync(backup.snapshotPath));
    const copy = copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: copyRoot });
    assert.ok(existsSync(copy.copyPath));
    assert.equal(runRestoreFileDrill(db, owner, backup.id, { scratchRoot, appVersion: '0.1.0-test' }).result, 'pass');
  } finally {
    db.close();
    cleanup(base);
  }
});

test('attacker-controlled nested scratch root symlink is rejected before drill writes', () => {
  const db = openDb();
  const owner = actor(db);
  const backupBase = root();
  const scratchBase = root();
  const outside = root();
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: backupBase, kind: 'manual', appVersion: '0.1.0-test' });
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(outside, join(scratchBase, 'controlled'), linkType);
    assert.throws(
      () => runRestoreFileDrill(db, owner, backup.id, { scratchRoot: join(scratchBase, 'controlled', 'scratch'), appVersion: '0.1.0-test' }),
      /escape|symlink|reparse/i,
    );
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    db.close();
    cleanup(backupBase);
    cleanup(scratchBase);
    cleanup(outside);
  }
});
