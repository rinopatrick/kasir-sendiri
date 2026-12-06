import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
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
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 12);
  assert.equal(SCHEMA_VERSION, 12);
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
    assert.throws(() => releaseContinuityMarker(db, owner, prepared.id, 'activation'), /activation.*not implemented|non-mutating/i);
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
