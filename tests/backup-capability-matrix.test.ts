import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { backupServiceActor, isBackupServiceActor } from '../src/backup/service-actor.ts';
import { assertBackupCapability } from '../src/backup/capability-matrix.ts';
import { copyBackupToLocalDirectory, createLocalBackup, listBackups, prepareRestoreIncarnation, verifyBackupSnapshot } from '../src/backup/service.ts';
import { loginWithPassword } from '../src/identity/session-service.ts';

function closeDb(db: DatabaseSync): void {
  db.close();
}

test('backup service actors are frozen non-login audit principals with exact shape', () => {
  const scheduler = backupServiceActor('backup.scheduler');
  assert.equal(scheduler.userId, 'service:backup.scheduler');
  assert.equal(scheduler.username, 'backup.scheduler');
  assert.equal(scheduler.displayName, 'backup.scheduler');
  assert.equal(scheduler.sessionId, 'service:backup.scheduler');
  assert.equal(scheduler.deviceId, 'service-local');
  assert.equal(scheduler.deviceType, 'backoffice');
  assert.equal(scheduler.locationId, null);
  assert.deepEqual(scheduler.roles, []);
  assert.equal(scheduler.isRemote, false);
  assert.equal(scheduler.authVersion, 0);
  assert.equal(scheduler.credentialKind, 'password');
  assert.equal(scheduler.serviceActorId, 'backup.scheduler');
  assert.ok(Object.isFrozen(scheduler));
  assert.ok(isBackupServiceActor(scheduler));

  const verifier = backupServiceActor('backup.verifier');
  assert.equal(verifier.userId, 'service:backup.verifier');
  assert.ok(isBackupServiceActor(verifier));
  assert.throws(() => backupServiceActor('backup.unknown' as never), /unknown backup service actor/i);

  const db = openIdentityTestDb();
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    assert.equal(isBackupServiceActor(owner), false);
    const serviceRows = db.prepare("SELECT COUNT(*) AS count FROM auth_users WHERE id LIKE 'service:backup.%'").get() as { count: number };
    assert.equal(serviceRows.count, 0);
  } finally {
    closeDb(db);
  }
});

test('backup.scheduler can automatic-create but cannot restore export or plaintext-copy', () => {
  const db = openIdentityTestDb();
  try {
    const scheduler = backupServiceActor('backup.scheduler');
    assert.doesNotThrow(() => assertBackupCapability(db, scheduler, 'automatic_create'));
    for (const capability of ['manual_create', 'read_metadata', 'verify', 'drill', 'copy_tracked_local', 'restore', 'export_bytes', 'remote_restore', 'retire_package'] as const) {
      assert.throws(() => assertBackupCapability(db, scheduler, capability), /service actor .* cannot/i, capability);
    }
  } finally {
    closeDb(db);
  }
});

test('backup.verifier can read verify and drill evidence but cannot copy restore export or create', () => {
  const db = openIdentityTestDb();
  try {
    const verifier = backupServiceActor('backup.verifier');
    for (const capability of ['read_metadata', 'verify', 'drill'] as const) {
      assert.doesNotThrow(() => assertBackupCapability(db, verifier, capability));
    }
    for (const capability of ['automatic_create', 'manual_create', 'copy_tracked_local', 'restore', 'export_bytes', 'remote_restore', 'retire_package'] as const) {
      assert.throws(() => assertBackupCapability(db, verifier, capability), /service actor .* cannot/i, capability);
    }
  } finally {
    closeDb(db);
  }
});

test('owner uses exact backup permissions while export remote restore and human automatic create stay structurally closed', () => {
  const db = openIdentityTestDb();
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    for (const capability of ['manual_create', 'read_metadata', 'verify', 'drill', 'copy_tracked_local', 'restore', 'retire_package'] as const) {
      assert.doesNotThrow(() => assertBackupCapability(db, owner, capability), capability);
    }
    assert.throws(() => assertBackupCapability(db, owner, 'automatic_create'), /automatic.*service|service-only|human/i);
    assert.throws(() => assertBackupCapability(db, owner, 'remote_restore'), /remote restore is rejected/i);
    assert.throws(() => assertBackupCapability(db, owner, 'export_bytes'), /backup_export_not_implemented/);
    assert.throws(() => assertBackupCapability(db, owner, 'retention_hold'), /backup_retention_hold_not_implemented/);
    assert.throws(() => assertBackupCapability(db, owner, 'write_approved_encrypted_copy'), /approved_encrypted_copy_not_implemented/);
  } finally {
    closeDb(db);
  }
});

test('admin without exact backup permission is denied and explicit admin grant allows only the granted capability', () => {
  const db = openIdentityTestDb();
  try {
    const admin = seedIdentityActor(db, { userId: 'admin-user', roleKey: 'admin' });
    assert.throws(() => assertBackupCapability(db, admin, 'manual_create'), /backup\.create|permission|deny/i);
    assert.throws(() => assertBackupCapability(db, admin, 'read_metadata'), /backup\.read|permission|deny/i);
    db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(admin.userId, 'backup.create', 'allow', 'explicit backup operator grant', admin.userId);
    assert.doesNotThrow(() => assertBackupCapability(db, admin, 'manual_create'));
    assert.throws(() => assertBackupCapability(db, admin, 'read_metadata'), /backup\.read|permission|deny/i);
  } finally {
    closeDb(db);
  }
});

test('retention hold is owner-only even when an admin receives the exact permission grant', () => {
  const db = openIdentityTestDb();
  try {
    const admin = seedIdentityActor(db, { userId: 'admin-user', roleKey: 'admin' });
    db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(admin.userId, 'backup.retention_hold', 'allow', 'test owner-only boundary', admin.userId);
    assert.throws(() => assertBackupCapability(db, admin, 'retention_hold'), /backup_retention_hold_not_implemented/);
  } finally {
    closeDb(db);
  }
});


test('retire package requires exact backup.retire permission and remains owner-only even when delegated', () => {
  const db = openIdentityTestDb();
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    assert.doesNotThrow(() => assertBackupCapability(db, owner, 'retire_package'));

    const admin = seedIdentityActor(db, { userId: 'admin-user', roleKey: 'admin' });
    assert.throws(() => assertBackupCapability(db, admin, 'retire_package'), /backup\.retire|permission|deny/i);
    db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(admin.userId, 'backup.retire', 'allow', 'attempt delegated retirement grant', admin.userId);
    assert.throws(() => assertBackupCapability(db, admin, 'retire_package'), /owner-only|owner_required/i);

    const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner', roleKey: 'owner', isRemote: true, deviceType: 'owner_remote' });
    assert.throws(() => assertBackupCapability(db, remoteOwner, 'retire_package'), /local-only|remote/i);

    const scheduler = backupServiceActor('backup.scheduler');
    assert.throws(() => assertBackupCapability(db, scheduler, 'retire_package'), /service actor .*cannot/i);
  } finally {
    closeDb(db);
  }
});

test('remote actor is denied for remote-restricted backup operations without remote.admin and local-only operations stay local', () => {
  const db = openIdentityTestDb();
  try {
    const remoteAdmin = seedIdentityActor(db, { userId: 'remote-admin', roleKey: 'admin', isRemote: true, deviceType: 'owner_remote' });
    db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(remoteAdmin.userId, 'backup.create', 'allow', 'explicit backup operator grant', remoteAdmin.userId);
    assert.throws(() => assertBackupCapability(db, remoteAdmin, 'manual_create'), /remote-restricted|remote\.admin/i);

    const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner', roleKey: 'owner', isRemote: true, deviceType: 'owner_remote' });
    for (const capability of ['drill', 'copy_tracked_local', 'restore'] as const) {
      assert.throws(() => assertBackupCapability(db, remoteOwner, capability), /local-only|local only|remote/i, capability);
    }
    assert.throws(() => assertBackupCapability(db, remoteOwner, 'write_approved_encrypted_copy'), /approved_encrypted_copy_not_implemented/);
  } finally {
    closeDb(db);
  }
});

function insertDestination(db: DatabaseSync, id: string, options: { active?: boolean; ownerApproved?: boolean; retired?: boolean } = {}): void {
  db.prepare(`INSERT INTO backup_copy_destinations(
    id,label,kind,root_path,active,owner_approved,approved_by_user_id,approved_at,media_rotation_group,notes,created_at,created_by_user_id,retired_at,retired_by_user_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id,
    `Destination ${id}`,
    'usb_rotation_a',
    'D:\backup-media',
    options.active ? 1 : 0,
    options.ownerApproved ? 1 : 0,
    options.ownerApproved ? 'owner-user' : null,
    options.ownerApproved ? '2026-12-08T00:00:00.000Z' : null,
    'usb-a',
    null,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    options.retired ? '2026-12-09T00:00:00.000Z' : null,
    options.retired ? 'owner-user' : null,
  );
}

test('approved encrypted copy stays fail-closed because no production consumer exists', () => {
  const db = openIdentityTestDb();
  try {
    const scheduler = backupServiceActor('backup.scheduler');
    assert.throws(() => assertBackupCapability(db, scheduler, 'write_approved_encrypted_copy'), /approved_encrypted_copy_not_implemented/);

    insertDestination(db, 'dest-approved', { active: true, ownerApproved: true });
    assert.throws(
      () => assertBackupCapability(db, scheduler, 'write_approved_encrypted_copy', { approvedDestinationId: 'dest-approved', operation: 'replicate_encrypted_package' }),
      /approved_encrypted_copy_not_implemented/,
    );

    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    assert.throws(
      () => assertBackupCapability(db, owner, 'write_approved_encrypted_copy', { approvedDestinationId: 'dest-approved' }),
      /approved_encrypted_copy_not_implemented/,
    );
  } finally {
    closeDb(db);
  }
});

test('forged or partial service actor representations fail closed', () => {
  const db = openIdentityTestDb();
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    const forged = { ...owner, serviceActorId: 'backup.scheduler' };
    assert.throws(() => assertBackupCapability(db, forged, 'automatic_create'), /invalid service actor/i);
  } finally {
    closeDb(db);
  }
});

test('backup create service wiring derives manual versus automatic capability from backup kind', () => {
  const db = openIdentityTestDb();
  const backupRoot = mkdtempSync(join(tmpdir(), 'kasir-backup-create-capability-'));
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
    const scheduler = backupServiceActor('backup.scheduler');

    const manual = createLocalBackup(db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    assert.equal(manual.kind, 'manual');
    assert.throws(
      () => createLocalBackup(db, owner, { backupRoot, kind: 'scheduled', appVersion: '0.1.0-test' }),
      /automatic backup creation is service-only|service-only/i,
    );
    assert.throws(
      () => createLocalBackup(db, scheduler, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' }),
      /service actor backup\.scheduler cannot/i,
    );
    const scheduled = createLocalBackup(db, scheduler, { backupRoot, kind: 'scheduled', appVersion: '0.1.0-test' });
    assert.equal(scheduled.kind, 'scheduled');
    assert.equal(scheduled.createdByUserId, 'service:backup.scheduler');
  } finally {
    rmSync(backupRoot, { recursive: true, force: true });
    closeDb(db);
  }
});

test('matrix-aware backup service lets verifier read metadata and records exact service attribution', () => {
  const db = openIdentityTestDb();
  try {
    const verifier = backupServiceActor('backup.verifier');
    assert.deepEqual(listBackups(db, verifier), []);
    const audit = db.prepare("SELECT actor_user_id,actor_session_id,actor_device_id,outcome,reason FROM audit_events WHERE action='backup.read' ORDER BY id DESC LIMIT 1").get() as {
      actor_user_id: string; actor_session_id: string; actor_device_id: string; outcome: string; reason: string | null;
    };
    assert.equal(audit.actor_user_id, 'service:backup.verifier');
    assert.equal(audit.actor_session_id, 'service:backup.verifier');
    assert.equal(audit.actor_device_id, 'service-local');
    assert.equal(audit.outcome, 'success');
    assert.equal(audit.reason, null);
  } finally {
    closeDb(db);
  }
});

test('matrix-aware backup service denies scheduler plaintext metadata and copy surfaces with secret-free denial audit', () => {
  const db = openIdentityTestDb();
  const destinationRoot = mkdtempSync(join(tmpdir(), 'kasir-backup-capability-'));
  try {
    const scheduler = backupServiceActor('backup.scheduler');
    assert.throws(() => listBackups(db, scheduler), /service actor backup\.scheduler cannot/i);
    assert.throws(
      () => copyBackupToLocalDirectory(db, scheduler, 'missing-backup', { destinationRoot }),
      /service actor backup\.scheduler cannot/i,
    );
    assert.throws(
      () => verifyBackupSnapshot(db, scheduler, 'missing-backup'),
      /service actor backup\.scheduler cannot/i,
    );

    for (const action of ['backup.read', 'backup.copy', 'backup.verify']) {
      const audit = db.prepare('SELECT actor_user_id,actor_session_id,actor_device_id,outcome,reason FROM audit_events WHERE action=? AND outcome=? ORDER BY id DESC LIMIT 1')
        .get(action, 'denied') as { actor_user_id: string; actor_session_id: string; actor_device_id: string; outcome: string; reason: string } | undefined;
      assert.ok(audit, `${action} denial audit missing`);
      assert.equal(audit.actor_user_id, 'service:backup.scheduler');
      assert.equal(audit.actor_session_id, 'service:backup.scheduler');
      assert.equal(audit.actor_device_id, 'service-local');
      assert.match(audit.reason, /service actor backup\.scheduler cannot/i);
      assert.doesNotMatch(audit.reason, /password|token|secret|csrf|verifier|authorization|cookie/i);
    }
  } finally {
    rmSync(destinationRoot, { recursive: true, force: true });
    closeDb(db);
  }
});

test('matrix-aware backup service denies verifier restore and copy surfaces with service attribution', () => {
  const db = openIdentityTestDb();
  const destinationRoot = mkdtempSync(join(tmpdir(), 'kasir-backup-capability-'));
  try {
    const verifier = backupServiceActor('backup.verifier');
    assert.throws(
      () => copyBackupToLocalDirectory(db, verifier, 'missing-backup', { destinationRoot }),
      /service actor backup\.verifier cannot/i,
    );
    assert.throws(
      () => prepareRestoreIncarnation(db, verifier, { backupId: 'missing-backup', incidentId: 'incident-1' }),
      /service actor backup\.verifier cannot/i,
    );
    for (const action of ['backup.copy', 'backup.restore_prepare']) {
      const audit = db.prepare('SELECT actor_user_id,outcome,reason FROM audit_events WHERE action=? AND outcome=? ORDER BY id DESC LIMIT 1')
        .get(action, 'denied') as { actor_user_id: string; outcome: string; reason: string } | undefined;
      assert.ok(audit, `${action} denial audit missing`);
      assert.equal(audit.actor_user_id, 'service:backup.verifier');
      assert.match(audit.reason, /service actor backup\.verifier cannot/i);
      assert.doesNotMatch(audit.reason, /password|token|secret|csrf|authorization|cookie/i);
    }
  } finally {
    rmSync(destinationRoot, { recursive: true, force: true });
    closeDb(db);
  }
});

test('backup service actors cannot authenticate as login accounts', () => {
  const db = openIdentityTestDb();
  try {
    for (const id of ['backup.scheduler', 'backup.verifier'] as const) {
      assert.throws(
        () => loginWithPassword(db, { username: id, password: 'not-a-real-password', deviceSecret: 'not-a-real-device-secret' }),
        /invalid credentials/i,
      );
    }
  } finally {
    closeDb(db);
  }
});
