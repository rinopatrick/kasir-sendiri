import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { decodeCanonicalBase64, detectAndValidateImage } from './file-type.ts';
import { resolveAttachmentTarget, validatePurposeForTarget, type AttachmentObjectType, type AttachmentPurpose } from './object-registry.ts';
import { moveToOrphans, writeBlobAtomic, type AttachmentStorageRoot } from './storage.ts';
import { AttachmentError } from './types.ts';

const ACTIVE_BUSINESS_CAP = 5;
const ACTIVE_HARD_CAP = 20;

export interface CreateAttachmentResult {
  attachmentId: string;
  sha256: string;
  byteSize: number;
  mimeType: string;
  status: string;
  reviewState: string;
  links: Array<{ objectType: AttachmentObjectType; objectId: string; purpose: AttachmentPurpose }>;
  deduplicated: boolean;
  duplicateAcrossTargets: boolean;
  storageKey: string;
}

interface ParsedCreateInput {
  idempotencyKey: string;
  target: { type: AttachmentObjectType; id: string };
  purpose: AttachmentPurpose;
  fileName: string;
  captureSource: string;
  mimeType?: string;
  bytesBase64: string;
  normalization: Record<string, unknown>;
}

interface ExistingAttachmentRow extends Record<string, unknown> {
  id: string;
  blob_sha256: string;
  byte_size: number;
  mime_type: string;
  status: string;
  review_state: string;
  object_type: AttachmentObjectType;
  object_id: string;
  purpose: AttachmentPurpose;
  storage_key: string;
}

function validation(message = 'invalid attachment request'): never {
  throw new AttachmentError('validation', message);
}

function asObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) validation(`${label} must be an object`);
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) validation();
}

function safeText(value: unknown, key: string, maxLength: number): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) validation(`${key} invalid`);
  return value.trim();
}

function parseNormalization(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  const record = asObject(value, 'normalization');
  exactKeys(record, ['reencoded', 'exifStripped', 'maxDimensionPx', 'quality']);
  if (record.reencoded !== undefined && typeof record.reencoded !== 'boolean') validation('normalization invalid');
  if (record.exifStripped !== undefined && typeof record.exifStripped !== 'boolean') validation('normalization invalid');
  if (record.maxDimensionPx !== undefined && (!Number.isInteger(record.maxDimensionPx) || Number(record.maxDimensionPx) < 1 || Number(record.maxDimensionPx) > 10000)) validation('normalization invalid');
  if (record.quality !== undefined && (typeof record.quality !== 'number' || !Number.isFinite(record.quality) || record.quality < 0 || record.quality > 1)) validation('normalization invalid');
  return record;
}

export function parseCreateAttachmentInput(value: unknown): ParsedCreateInput {
  const body = asObject(value, 'request body');
  exactKeys(body, ['idempotencyKey', 'target', 'purpose', 'fileName', 'captureSource', 'mimeType', 'bytesBase64', 'normalization']);
  const targetValue = asObject(body.target, 'target');
  exactKeys(targetValue, ['type', 'id']);
  if (targetValue.type !== 'payment_allocation' && targetValue.type !== 'sale_document') validation('invalid attachment target');
  if (!['payment_evidence', 'transaction_document'].includes(String(body.purpose))) validation('invalid attachment purpose');
  if (!['mobile_camera', 'desktop_camera', 'file_picker', 'unknown'].includes(String(body.captureSource))) validation('invalid capture source');
  if (body.mimeType !== undefined && !['image/jpeg', 'image/png', 'image/webp'].includes(String(body.mimeType))) validation('invalid MIME type');
  if (typeof body.bytesBase64 !== 'string') validation('bytesBase64 invalid');
  return {
    idempotencyKey: safeText(body.idempotencyKey, 'idempotencyKey', 128),
    target: { type: targetValue.type, id: safeText(targetValue.id, 'target.id', 128) },
    purpose: body.purpose as AttachmentPurpose,
    fileName: safeText(body.fileName, 'fileName', 180),
    captureSource: String(body.captureSource),
    ...(body.mimeType === undefined ? {} : { mimeType: String(body.mimeType) }),
    bytesBase64: body.bytesBase64,
    normalization: parseNormalization(body.normalization),
  };
}

function nowIso(): string {
  return new Date().toISOString();
}

function insertEvent(db: DatabaseSync, input: { attachmentId: string; eventType: string; actor: ActorContext; locationId: number; payload: unknown; idempotencyKey?: string; reason?: string }): void {
  db.prepare(`INSERT INTO attachment_events(occurred_at, attachment_id, event_type, actor_user_id, actor_session_id, actor_device_id, location_id, reason, payload_json, event_idempotency_key)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(nowIso(), input.attachmentId, input.eventType, input.actor.userId, input.actor.sessionId, input.actor.deviceId, input.locationId, input.reason ?? null, canonicalJson(input.payload), input.idempotencyKey ?? null);
}

function withTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function attachmentRow(where: string): string {
  return `
    SELECT a.id,a.blob_sha256,a.byte_size,a.mime_type,a.status,a.review_state,l.object_type,l.object_id,l.purpose,b.storage_key
    FROM attachments a
    JOIN attachment_links l ON l.attachment_id=a.id
    JOIN attachment_blobs b ON b.sha256=a.blob_sha256
    ${where}
  `;
}

function result(row: ExistingAttachmentRow, deduplicated: boolean, duplicateAcrossTargets: boolean): CreateAttachmentResult {
  return {
    attachmentId: row.id,
    sha256: row.blob_sha256,
    byteSize: Number(row.byte_size),
    mimeType: String(row.mime_type),
    status: String(row.status),
    reviewState: String(row.review_state),
    links: [{ objectType: row.object_type, objectId: row.object_id, purpose: row.purpose }],
    deduplicated,
    duplicateAcrossTargets,
    storageKey: row.storage_key,
  };
}

function requestFingerprint(input: ParsedCreateInput, sha256: string): string {
  return canonicalPayloadHash({
    idempotencyKey: input.idempotencyKey,
    target: input.target,
    purpose: input.purpose,
    fileName: input.fileName,
    captureSource: input.captureSource,
    mimeType: input.mimeType ?? null,
    bytesSha256: sha256,
    normalization: input.normalization,
  });
}

function assertCreatePermission(db: DatabaseSync, actor: ActorContext, locationId: number): void {
  const access = requireCapability(db, actor, 'attachment.create', { locationId });
  if (access.allowed) return;
  writeAuditEvent(db, { actor, action: 'attachment.create', outcome: 'denied', reason: access.reason });
  if (actor.locationId !== null && actor.locationId !== locationId) throw new AttachmentError('invalid_attachment_target', 'invalid attachment target');
  throw new AttachmentError('permission_denied', 'access denied');
}

function auditCreate(db: DatabaseSync, actor: ActorContext, action: string, attachmentId: string, input: ParsedCreateInput, stored: { sha256: string; byteSize: number }, mimeType: string, duplicateAcrossTargets = false): void {
  writeAuditEvent(db, {
    actor,
    action,
    objectType: 'transaction_attachment',
    objectId: attachmentId,
    outcome: 'success',
    after: { sha256: stored.sha256, byteSize: stored.byteSize, mimeType, targetType: input.target.type, targetId: input.target.id, purpose: input.purpose, duplicateAcrossTargets },
  });
}

export function createAttachment(db: DatabaseSync, actor: ActorContext, rawInput: unknown, storage: AttachmentStorageRoot): CreateAttachmentResult {
  const input = parseCreateAttachmentInput(rawInput);
  validatePurposeForTarget(input.target.type, input.purpose);
  const target = resolveAttachmentTarget(db, input.target.type, input.target.id);
  assertCreatePermission(db, actor, target.locationId);
  const broadRead = requireCapability(db, actor, 'attachment.read', { locationId: target.locationId }).allowed;
  if (!broadRead && target.saleActorId !== actor.userId) throw new AttachmentError('invalid_attachment_target', 'invalid attachment target');
  const bytes = decodeCanonicalBase64(input.bytesBase64);
  const detected = detectAndValidateImage(bytes, input.mimeType);
  const stored = writeBlobAtomic(storage, bytes);
  const fingerprint = requestFingerprint(input, stored.sha256);
  let committed = false;
  try {
    const created = withTransaction(db, () => {
      const existing = db.prepare(attachmentRow('WHERE a.upload_idempotency_key=?')).get(input.idempotencyKey) as ExistingAttachmentRow | undefined;
      if (existing !== undefined) {
        const event = db.prepare("SELECT payload_json FROM attachment_events WHERE attachment_id=? AND event_type='created' ORDER BY id LIMIT 1").get(existing.id) as { payload_json: string } | undefined;
        const existingFingerprint = event === undefined ? null : (JSON.parse(event.payload_json) as { requestFingerprint?: string }).requestFingerprint ?? null;
        if (existingFingerprint !== fingerprint) throw new AttachmentError('idempotency_conflict', 'idempotency key conflict');
        return result(existing, false, false);
      }

      const duplicate = db.prepare(attachmentRow("WHERE a.blob_sha256=? AND l.object_type=? AND l.object_id=? AND l.purpose=? AND a.status='active' ORDER BY a.uploaded_at, a.id LIMIT 1"))
        .get(stored.sha256, input.target.type, input.target.id, input.purpose) as ExistingAttachmentRow | undefined;
      if (duplicate !== undefined) {
        insertEvent(db, { attachmentId: duplicate.id, eventType: 'deduplicated', actor, locationId: target.locationId, payload: { sha256: stored.sha256, targetType: input.target.type, targetId: input.target.id, purpose: input.purpose }, idempotencyKey: `${input.idempotencyKey}:deduplicated` });
        auditCreate(db, actor, 'attachment.deduplicated', duplicate.id, input, stored, detected.mimeType);
        return result(duplicate, true, false);
      }

      const count = Number((db.prepare(`
        SELECT COUNT(*) AS count FROM attachments a JOIN attachment_links l ON l.attachment_id=a.id
        WHERE l.object_type=? AND l.object_id=? AND l.purpose=? AND a.status='active'
      `).get(input.target.type, input.target.id, input.purpose) as { count: number }).count);
      if (count >= ACTIVE_HARD_CAP || count >= ACTIVE_BUSINESS_CAP) throw new AttachmentError('attachment_target_quota_exceeded', 'attachment target quota exceeded');

      const duplicateAcrossTargets = db.prepare(`
        SELECT 1 AS found FROM attachments a JOIN attachment_links l ON l.attachment_id=a.id
        WHERE a.blob_sha256=? AND NOT (l.object_type=? AND l.object_id=? AND l.purpose=?) LIMIT 1
      `).get(stored.sha256, input.target.type, input.target.id, input.purpose) !== undefined;
      const attachmentId = `att_${randomUUID()}`;
      const at = nowIso();
      db.prepare(`INSERT OR IGNORE INTO attachment_blobs(sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by, first_uploaded_session_id, first_uploaded_device_id, first_uploaded_location_id)
        VALUES (?,?,?,?, 'active', ?,?,?,?,?)`).run(stored.sha256, stored.byteSize, detected.mimeType, stored.storageKey, at, actor.userId, actor.sessionId, actor.deviceId, target.locationId);
      db.prepare(`INSERT INTO attachments(id, blob_sha256, original_filename, mime_type, byte_size, capture_source, normalization_json, status, review_state, uploaded_at, uploaded_by, uploaded_session_id, uploaded_device_id, location_id, upload_idempotency_key)
        VALUES (?,?,?,?,?,?,?, 'active', 'unreviewed', ?,?,?,?,?,?)`).run(attachmentId, stored.sha256, input.fileName, detected.mimeType, stored.byteSize, input.captureSource, canonicalJson(input.normalization), at, actor.userId, actor.sessionId, actor.deviceId, target.locationId, input.idempotencyKey);
      db.prepare(`INSERT INTO attachment_links(attachment_id, object_type, object_id, purpose, linked_at, linked_by, linked_session_id, linked_device_id, link_idempotency_key)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(attachmentId, input.target.type, input.target.id, input.purpose, at, actor.userId, actor.sessionId, actor.deviceId, `${input.idempotencyKey}:link`);
      insertEvent(db, { attachmentId, eventType: 'created', actor, locationId: target.locationId, payload: { requestFingerprint: fingerprint, sha256: stored.sha256, byteSize: stored.byteSize, mimeType: detected.mimeType }, idempotencyKey: `${input.idempotencyKey}:created` });
      insertEvent(db, { attachmentId, eventType: 'linked', actor, locationId: target.locationId, payload: { targetType: input.target.type, targetId: input.target.id, purpose: input.purpose }, idempotencyKey: `${input.idempotencyKey}:linked` });
      auditCreate(db, actor, 'attachment.create', attachmentId, input, stored, detected.mimeType, duplicateAcrossTargets);
      return result({
        id: attachmentId, blob_sha256: stored.sha256, byte_size: stored.byteSize, mime_type: detected.mimeType, status: 'active', review_state: 'unreviewed', object_type: input.target.type, object_id: input.target.id, purpose: input.purpose, storage_key: stored.storageKey,
      }, false, duplicateAcrossTargets);
    });
    committed = true;
    return created;
  } finally {
    if (!committed && !stored.reused) {
      try { moveToOrphans(storage, stored); } catch { }
    }
  }
}
