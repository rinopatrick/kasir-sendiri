import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';

test('lane-local backup substrate migration creates protected copy scheduler custody and drill tables', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.equal(SCHEMA_VERSION, 19);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 19);
  for (const table of [
    'backup_key_epochs','backup_payload_protection','backup_catalog_anchors','backup_copy_destinations',
    'backup_copy_packages','backup_custody_events','backup_scheduler_state','backup_scheduler_runs',
    'backup_staleness_events','backup_restore_drill_runs','restore_security_evidence','restore_continuity_states',
    'backup_key_custody_attestations','backup_catalog_configs','first_trusted_device_ceremonies','backup_protected_verifications',
  ]) {
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
  }
  assert.equal((db.prepare('SELECT enabled FROM backup_scheduler_state WHERE id=1').get() as { enabled: number }).enabled, 0);
});

const HEX_A = 'a'.repeat(64);
const HEX_B = 'b'.repeat(64);
const HEX_C = 'c'.repeat(64);
const HEX_D = 'd'.repeat(64);
const NOW = '2026-12-08T00:00:00.000Z';

function openMigratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function insertKeyEpoch(db: DatabaseSync, id: string, kind: 'recovery' | 'signing', fingerprint: string, status = 'active'): void {
  db.prepare(`INSERT INTO backup_key_epochs(
    id, key_kind, public_key_pem, public_key_fingerprint, status, owner_decision_ref, created_at
  ) VALUES (?, ?, 'pem', ?, ?, 'BR-G4', ?)`).run(id, kind, fingerprint, status, NOW);
}

function insertBackupInventory(db: DatabaseSync, id = 'backup-1'): void {
  db.prepare(`INSERT INTO backup_inventory(
    id, installation_id, created_at, kind, status, app_version, schema_version,
    snapshot_path, snapshot_sha256, snapshot_bytes, manifest_json, manifest_path, manifest_sha256, authenticity_status
  ) VALUES (?, 'installation-1', ?, 'manual', 'created', 'test', 19, '/snapshot', ?, 0, '{}', '/manifest', ?, 'unverified')`)
    .run(id, NOW, HEX_A, HEX_B);
}

test('only one active key epoch per key kind is allowed', () => {
  const db = openMigratedDb();
  insertKeyEpoch(db, 'recovery-1', 'recovery', HEX_A);
  insertKeyEpoch(db, 'signing-1', 'signing', HEX_B);
  assert.throws(
    () => insertKeyEpoch(db, 'recovery-2', 'recovery', HEX_C),
    /UNIQUE|constraint/i,
  );
  insertKeyEpoch(db, 'recovery-retired', 'recovery', HEX_D, 'retired');
});

test('custody attestations and staleness events reject update and delete as immutable', () => {
  const db = openMigratedDb();
  insertKeyEpoch(db, 'recovery-1', 'recovery', HEX_A);
  db.prepare(`INSERT INTO backup_key_custody_attestations(
    id, key_epoch_id, copy_label, storage_class, custodian_label, separation_assertion, attested_at, attested_by_user_id
  ) VALUES ('custody-1', 'recovery-1', 'copy-a', 'offline_usb', 'owner', 'stored separately from the host machine', ?, 'owner')`).run(NOW);
  assert.throws(
    () => db.prepare("UPDATE backup_key_custody_attestations SET custodian_label='other' WHERE id='custody-1'").run(),
    /immutable/i,
  );
  assert.throws(
    () => db.prepare("DELETE FROM backup_key_custody_attestations WHERE id='custody-1'").run(),
    /immutable/i,
  );

  db.prepare(`INSERT INTO backup_staleness_events(
    tier, event_type, due_at, detected_at, reason, details_json
  ) VALUES ('local_snapshot', 'missed', ?, ?, 'test missed interval', '{}')`).run(NOW, NOW);
  assert.throws(
    () => db.prepare("UPDATE backup_staleness_events SET reason='rewrite' WHERE id=1").run(),
    /immutable/i,
  );
  assert.throws(
    () => db.prepare('DELETE FROM backup_staleness_events WHERE id=1').run(),
    /immutable/i,
  );
});

test('invalid artifact coverage destination kind and scheduler interval below floor fail CHECK constraints', () => {
  const db = openMigratedDb();
  insertBackupInventory(db);
  insertKeyEpoch(db, 'recovery-1', 'recovery', HEX_A);
  insertKeyEpoch(db, 'signing-1', 'signing', HEX_B);
  assert.throws(
    () => db.prepare(`INSERT INTO backup_payload_protection(
      backup_id, payload_format_version, payload_path, payload_sha256, payload_bytes,
      plaintext_sha256, plaintext_bytes, encryption_algorithm, recovery_key_epoch_id,
      wrapped_dek_sha256, signature_algorithm, signature, signing_key_epoch_id,
      signed_manifest_sha256, artifact_coverage, created_at, created_by_actor_id
    ) VALUES (
      'backup-1', 1, '/payload', ?, 0, ?, 0,
      'RSA_OAEP_SHA256+AES_256_GCM', 'recovery-1', ?, 'Ed25519', 'sig', 'signing-1',
      ?, 'invalid_coverage', ?, 'service-backup'
    )`).run(HEX_A, HEX_B, HEX_C, HEX_D, NOW),
    /CHECK|constraint/i,
  );

  assert.throws(
    () => db.prepare(`INSERT INTO backup_copy_destinations(
      id, label, kind, root_path, created_at, created_by_user_id
    ) VALUES ('destination-invalid', 'invalid', 'network_share', '/nowhere', ?, 'owner')`).run(NOW),
    /CHECK|constraint/i,
  );

  assert.throws(
    () => db.prepare('UPDATE backup_scheduler_state SET snapshot_interval_minutes=14 WHERE id=1').run(),
    /CHECK|constraint/i,
  );
});

test('migration failure leaves user_version unchanged and no partial substrate tables in a fresh file-backed database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'backup-substrate-schema-'));
  try {
    const dbPath = join(dir, 'failure.sqlite');
    const setup = new DatabaseSync(dbPath);
    setup.exec('CREATE TABLE blocker (id INTEGER); CREATE INDEX backup_scheduler_state ON blocker(id);');
    setup.close();

    let db: DatabaseSync | undefined;
    try {
      const opened = new DatabaseSync(dbPath);
      db = opened;
      assert.throws(() => applyMigrations(opened), /already/i);
      assert.equal((opened.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 0);
      for (const table of [
        'backup_key_epochs','backup_payload_protection','backup_catalog_anchors','backup_copy_destinations',
        'backup_copy_packages','backup_custody_events','backup_scheduler_state','backup_scheduler_runs',
        'backup_staleness_events','backup_restore_drill_runs','restore_security_evidence','restore_continuity_states',
        'backup_key_custody_attestations','backup_catalog_configs','first_trusted_device_ceremonies','backup_protected_verifications',
      ]) {
        assert.equal(opened.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), undefined, table);
      }
    } finally {
      db?.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});

test('backup copy destinations are fail-closed by default', () => {
  const db = openMigratedDb();
  db.prepare(`INSERT INTO backup_copy_destinations(
    id, label, kind, root_path, created_at, created_by_user_id
  ) VALUES ('destination-1', 'USB A', 'usb_rotation_a', '/usb-a', ?, 'owner')`).run(NOW);
  const row = db.prepare('SELECT active, owner_approved FROM backup_copy_destinations WHERE id=?').get('destination-1') as { active: number; owner_approved: number };
  assert.equal(row.active, 0);
  assert.equal(row.owner_approved, 0);
});
