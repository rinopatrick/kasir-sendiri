import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function tableExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}

function objectExists(db: DatabaseSync, type: 'index' | 'trigger', name: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = ? AND name = ?").get(type, name) !== undefined;
}

function columnNames(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

test('schema v15 creates additive attachment foundation objects with exact columns indexes and triggers', () => {
  const db = openDb();
  assert.equal(SCHEMA_VERSION, 15);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 15);

  for (const table of ['attachment_blobs', 'attachments', 'attachment_links', 'attachment_events']) {
    assert.equal(tableExists(db, table), true, `${table} missing`);
  }

  assert.deepEqual(columnNames(db, 'attachment_blobs'), [
    'sha256', 'byte_size', 'mime_type', 'storage_key', 'state', 'first_seen_at',
    'first_uploaded_by', 'first_uploaded_session_id', 'first_uploaded_device_id', 'first_uploaded_location_id',
    'quarantined_at', 'quarantined_by', 'quarantine_reason',
  ]);
  assert.deepEqual(columnNames(db, 'attachments'), [
    'id', 'blob_sha256', 'original_filename', 'mime_type', 'byte_size', 'capture_source', 'normalization_json',
    'status', 'review_state', 'uploaded_at', 'uploaded_by', 'uploaded_session_id', 'uploaded_device_id', 'location_id',
    'upload_idempotency_key', 'reviewed_at', 'reviewed_by', 'review_reason', 'tombstoned_at', 'tombstoned_by', 'tombstone_reason',
  ]);
  assert.deepEqual(columnNames(db, 'attachment_links'), [
    'id', 'attachment_id', 'object_type', 'object_id', 'purpose', 'linked_at', 'linked_by',
    'linked_session_id', 'linked_device_id', 'link_idempotency_key',
  ]);
  assert.deepEqual(columnNames(db, 'attachment_events'), [
    'id', 'occurred_at', 'attachment_id', 'event_type', 'actor_user_id', 'actor_session_id', 'actor_device_id',
    'location_id', 'reason', 'payload_json', 'event_idempotency_key',
  ]);

  for (const index of ['attachments_blob_idx', 'attachments_status_review_idx', 'attachment_links_object_idx', 'attachment_events_attachment_idx']) {
    assert.equal(objectExists(db, 'index', index), true, `${index} missing`);
  }
  for (const trigger of [
    'attachment_blobs_no_delete', 'attachment_blobs_immutable_fields_no_update',
    'attachments_no_delete', 'attachments_immutable_fields_no_update',
    'attachment_links_no_update', 'attachment_links_no_delete',
    'attachment_events_no_update', 'attachment_events_no_delete',
  ]) {
    assert.equal(objectExists(db, 'trigger', trigger), true, `${trigger} missing`);
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  db.close();
});
