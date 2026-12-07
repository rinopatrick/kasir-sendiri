import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { decodeCanonicalBase64, detectAndValidateImage } from './file-type.ts';
import { resolveAttachmentTarget, validatePurposeForTarget, type AttachmentObjectType, type AttachmentPurpose } from './object-registry.ts';
import { moveToOrphans, moveToQuarantine, readVerifiedBlob, writeBlobAtomic, type AttachmentStorageRoot } from './storage.ts';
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
  if (targetValue.type !== 'payment_allocation' && targetValue.type !== 'sale_document') throw new AttachmentError('invalid_attachment_target', 'invalid attachment target');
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

      const dedupeKey=`${input.idempotencyKey}:deduplicated`;
      const priorDedupe=db.prepare('SELECT attachment_id,payload_json FROM attachment_events WHERE event_idempotency_key=?').get(dedupeKey) as {attachment_id:string;payload_json:string}|undefined;
      if(priorDedupe!==undefined){
        const payload=JSON.parse(priorDedupe.payload_json) as {requestFingerprint?:string};
        if(payload.requestFingerprint!==fingerprint)throw new AttachmentError('idempotency_conflict','idempotency key conflict');
        const original=db.prepare(attachmentRow('WHERE a.id=?')).get(priorDedupe.attachment_id) as ExistingAttachmentRow|undefined;
        if(original===undefined)throw new AttachmentError('idempotency_conflict','idempotency key conflict');
        return result(original,true,false);
      }

      const duplicate = db.prepare(attachmentRow("WHERE a.blob_sha256=? AND l.object_type=? AND l.object_id=? AND l.purpose=? AND a.status='active' ORDER BY a.uploaded_at, a.id LIMIT 1"))
        .get(stored.sha256, input.target.type, input.target.id, input.purpose) as ExistingAttachmentRow | undefined;
      if (duplicate !== undefined) {
        insertEvent(db, { attachmentId: duplicate.id, eventType: 'deduplicated', actor, locationId: target.locationId, payload: { requestFingerprint: fingerprint, sha256: stored.sha256, targetType: input.target.type, targetId: input.target.id, purpose: input.purpose }, idempotencyKey: dedupeKey });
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

interface LifecycleRow extends Record<string, unknown> {
  id: string; blob_sha256: string; byte_size: number; mime_type: string; status: string; review_state: string;
  uploaded_by: string; location_id: number; storage_key: string; blob_state: string;
}
export interface AttachmentDetail {
  attachmentId: string; sha256: string; byteSize: number; mimeType: string; status: string; reviewState: string;
  originalFilename: string; captureSource: string; uploadedAt: string; uploadedBy: string; locationId: number;
  links: Array<{ objectType: string; objectId: string; purpose: string }>;
  review?: { reviewedAt: string | null; reviewedBy: string | null; reason: string | null };
  tombstone?: { tombstonedAt: string | null; tombstonedBy: string | null; reason: string | null };
}
function lifecycleRow(db: DatabaseSync, id: string): LifecycleRow | undefined {
  return db.prepare(`SELECT a.id,a.blob_sha256,a.byte_size,a.mime_type,a.status,a.review_state,a.uploaded_by,a.location_id,b.storage_key,b.state AS blob_state
    FROM attachments a JOIN attachment_blobs b ON b.sha256=a.blob_sha256 WHERE a.id=?`).get(id) as LifecycleRow | undefined;
}
function ownerUser(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare("SELECT 1 AS found FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.key='owner' AND r.active=1 LIMIT 1").get(actor.userId) !== undefined;
}
function ownLinked(db: DatabaseSync, row: LifecycleRow, actor: ActorContext): boolean {
  if (row.uploaded_by === actor.userId) return true;
  const links = db.prepare('SELECT object_type,object_id FROM attachment_links WHERE attachment_id=?').all(row.id) as unknown as Array<{object_type:string;object_id:string}>;
  return links.some((link) => { try { return resolveAttachmentTarget(db, link.object_type, link.object_id).saleActorId === actor.userId; } catch { return false; } });
}
function readAccess(db: DatabaseSync, actor: ActorContext, row: LifecycleRow): 'none'|'own'|'sensitive' {
  const locationId = Number(row.location_id);
  if (requireCapability(db, actor, 'attachment.read', { locationId }).allowed) return 'sensitive';
  if (requireCapability(db, actor, 'attachment.read_own', { locationId }).allowed && ownLinked(db,row,actor)) return 'own';
  return 'none';
}
function assertReadable(db: DatabaseSync, actor: ActorContext, row: LifecycleRow | undefined, metadata = false): asserts row is LifecycleRow {
  if (row === undefined) throw new AttachmentError('attachment_not_found','attachment not found');
  const access = readAccess(db,actor,row);
  const visible = access === 'sensitive' || (access === 'own' && row.status === 'active');
  if (!visible) {
    writeAuditEvent(db,{actor,action:metadata?'attachment.read_metadata':'attachment.bytes_read',objectType:'transaction_attachment',objectId:row.id,outcome:'denied',reason:'access denied'});
    throw new AttachmentError('attachment_not_found','attachment not found');
  }
}
function detail(db: DatabaseSync, row: LifecycleRow): AttachmentDetail {
  const base = db.prepare('SELECT original_filename,capture_source,uploaded_at,reviewed_at,reviewed_by,review_reason,tombstoned_at,tombstoned_by,tombstone_reason FROM attachments WHERE id=?').get(row.id) as Record<string, unknown>;
  const links = db.prepare('SELECT object_type,object_id,purpose FROM attachment_links WHERE attachment_id=? ORDER BY id').all(row.id) as unknown as Array<{objectType:string;object_id:string;purpose:string}>;
  return { attachmentId:row.id,sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type),status:String(row.status),reviewState:String(row.review_state),originalFilename:String(base.original_filename),captureSource:String(base.capture_source),uploadedAt:String(base.uploaded_at),uploadedBy:String(row.uploaded_by),locationId:Number(row.location_id),links:links.map((link)=>({objectType:String((link as unknown as Record<string,unknown>).object_type),objectId:String((link as unknown as Record<string,unknown>).object_id),purpose:String(link.purpose)})),review:{reviewedAt:base.reviewed_at as string|null,reviewedBy:base.reviewed_by as string|null,reason:base.review_reason as string|null},tombstone:{tombstonedAt:base.tombstoned_at as string|null,tombstonedBy:base.tombstoned_by as string|null,reason:base.tombstone_reason as string|null} };
}
export function readAttachmentDetail(db: DatabaseSync, actor: ActorContext, id: string): AttachmentDetail {
  const row = lifecycleRow(db,id); assertReadable(db,actor,row,true);
  writeAuditEvent(db,{actor,action:'attachment.read_metadata',objectType:'transaction_attachment',objectId:id,outcome:'success',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type)}});
  return detail(db,row);
}
export function listAttachments(db: DatabaseSync, actor: ActorContext, filter: { objectType?: string; objectId?: string; purpose?: string } = {}): AttachmentDetail[] {
  const rows = db.prepare(`SELECT DISTINCT a.id FROM attachments a JOIN attachment_links l ON l.attachment_id=a.id
    WHERE (? IS NULL OR l.object_type=?) AND (? IS NULL OR l.object_id=?) AND (? IS NULL OR l.purpose=?) ORDER BY a.uploaded_at,a.id`)
    .all(filter.objectType??null,filter.objectType??null,filter.objectId??null,filter.objectId??null,filter.purpose??null,filter.purpose??null) as unknown as Array<{id:string}>;
  const out: AttachmentDetail[] = [];
  for (const item of rows) { const row=lifecycleRow(db,item.id); if(row!==undefined){ const access=readAccess(db,actor,row); if(access==='sensitive'||(access==='own'&&row.status==='active')) out.push(detail(db,row)); } }
  writeAuditEvent(db,{actor,action:'attachment.read_metadata',objectType:'transaction_attachment',outcome:'success',after:{count:out.length,filterHash:canonicalPayloadHash({objectType:filter.objectType??null,objectId:filter.objectId??null,purpose:filter.purpose??null})}});
  return out;
}
function recordIntegrityOnce(db: DatabaseSync, actor: ActorContext, row: LifecycleRow, error: AttachmentError): void {
  const reason = String(error.details?.reason ?? 'unknown');
  const eventType = reason === 'missing' ? 'integrity_missing' : 'integrity_mismatch';
  if (!['missing','hash_mismatch','size_mismatch','path_unsafe'].includes(reason)) return;
  withTransaction(db,()=>{
    if (db.prepare('SELECT 1 AS found FROM attachment_events WHERE attachment_id=? AND event_type=?').get(row.id,eventType)===undefined) {
      insertEvent(db,{attachmentId:row.id,eventType,actor,locationId:Number(row.location_id),reason,payload:{sha256:row.blob_sha256,integrityReason:reason}});
      writeAuditEvent(db,{actor,action:`attachment.${eventType}`,objectType:'transaction_attachment',objectId:row.id,outcome:'error',reason,after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type)}});
    }
    writeAuditEvent(db,{actor,action:'attachment.bytes_read',objectType:'transaction_attachment',objectId:row.id,outcome:'error',reason:'attachment_blob_unavailable'});
  });
}
export function readAttachmentBytes(db: DatabaseSync, actor: ActorContext, id: string, storage: AttachmentStorageRoot): Buffer {
  const row = lifecycleRow(db,id); assertReadable(db,actor,row);
  if (row.status === 'quarantined' || row.blob_state === 'quarantined') {
    writeAuditEvent(db,{actor,action:'attachment.bytes_read',objectType:'transaction_attachment',objectId:row.id,outcome:'denied',reason:'attachment quarantined'});
    throw new AttachmentError('attachment_quarantined','attachment is quarantined');
  }
  if (row.status === 'tombstoned' && readAccess(db,actor,row) !== 'sensitive') throw new AttachmentError('attachment_not_found','attachment not found');
  try {
    const bytes = readVerifiedBlob(storage,{storageKey:String(row.storage_key),sha256:String(row.blob_sha256),byteSize:Number(row.byte_size)});
    withTransaction(db,()=>{
      insertEvent(db,{attachmentId:row.id,eventType:'bytes_read',actor,locationId:Number(row.location_id),payload:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type)}});
      writeAuditEvent(db,{actor,action:'attachment.bytes_read',objectType:'transaction_attachment',objectId:row.id,outcome:'success',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type)}});
    });
    return bytes;
  } catch (error) {
    if (error instanceof AttachmentError && error.code === 'attachment_blob_unavailable') recordIntegrityOnce(db,actor,row,error);
    throw error;
  }
}
function lifecycleInput(value: unknown, decision = false): {idempotencyKey:string;reason?:string;decision?:string} {
  const body=asObject(value,'request body'); exactKeys(body,decision?['idempotencyKey','decision','reason']:['idempotencyKey','reason']);
  const out:{idempotencyKey:string;reason?:string;decision?:string}={idempotencyKey:safeText(body.idempotencyKey,'idempotencyKey',128)};
  if(body.reason!==undefined) out.reason=safeText(body.reason,'reason',500);
  if(decision){ if(!['accepted_as_evidence','needs_replacement','rejected'].includes(String(body.decision))) validation('invalid review decision'); out.decision=String(body.decision); }
  return out;
}
function requireLifecyclePermission(db: DatabaseSync, actor: ActorContext, row: LifecycleRow, key: string, action: string): void {
  const access=requireCapability(db,actor,key,{locationId:Number(row.location_id)});
  if(access.allowed)return;
  writeAuditEvent(db,{actor,action,objectType:'transaction_attachment',objectId:row.id,outcome:'denied',reason:access.reason});
  throw new AttachmentError('permission_denied','access denied');
}

function priorLifecycleEvent(db: DatabaseSync, key: string, attachmentId: string): {payload_json:string}|undefined {
  const row=db.prepare('SELECT attachment_id,payload_json FROM attachment_events WHERE event_idempotency_key=?').get(key) as {attachment_id:string;payload_json:string}|undefined;
  if(row===undefined)return undefined;
  if(row.attachment_id!==attachmentId)throw new AttachmentError('idempotency_conflict','idempotency key conflict');
  return row;
}
function currentDetail(db: DatabaseSync,id:string): AttachmentDetail { const row=lifecycleRow(db,id); if(row===undefined)throw new AttachmentError('attachment_not_found','attachment not found'); return detail(db,row); }
export function reviewAttachment(db: DatabaseSync, actor: ActorContext, id: string, raw: unknown): AttachmentDetail {
  const input=lifecycleInput(raw,true); const row=lifecycleRow(db,id); if(row===undefined)throw new AttachmentError('attachment_not_found','attachment not found');
  requireLifecyclePermission(db,actor,row,'attachment.review','attachment.review');
  if(row.status==='quarantined'||row.blob_state==='quarantined')throw new AttachmentError('attachment_quarantined','attachment is quarantined');
  if(row.uploaded_by===actor.userId&&!ownerUser(db,actor))throw new AttachmentError('permission_denied','self-review denied');
  if(input.decision===undefined)validation('invalid review decision');
  if((input.decision==='needs_replacement'||input.decision==='rejected')&&input.reason===undefined)validation('review reason required');
  const decision=input.decision;
  return withTransaction(db,()=>{
    const eventType=input.decision==='accepted_as_evidence'?'review_accepted':`review_${input.decision}`;
    const prior=priorLifecycleEvent(db,`${input.idempotencyKey}:review`,id);
    if(prior!==undefined){const payload=JSON.parse(prior.payload_json) as {decision?:string;reason?:string};if(payload.decision!==input.decision||(payload.reason??undefined)!==input.reason)throw new AttachmentError('idempotency_conflict','idempotency key conflict');return currentDetail(db,id);}
    const at=nowIso();
    const reviewReason=input.reason??null;
    db.prepare('UPDATE attachments SET review_state=?,reviewed_at=?,reviewed_by=?,review_reason=? WHERE id=?').run(decision,at,actor.userId,reviewReason,id);
    insertEvent(db,{attachmentId:id,eventType,actor,locationId:Number(row.location_id),reason:input.reason,payload:{decision:input.decision,reason:input.reason??null},idempotencyKey:`${input.idempotencyKey}:review`});
    writeAuditEvent(db,{actor,action:'attachment.review',objectType:'transaction_attachment',objectId:id,outcome:'success',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type),reviewState:input.decision}});
    return currentDetail(db,id);
  });
}
export function tombstoneAttachment(db: DatabaseSync, actor: ActorContext, id: string, raw: unknown): AttachmentDetail {
  const input=lifecycleInput(raw); if(input.reason===undefined)validation('tombstone reason required'); const row=lifecycleRow(db,id); if(row===undefined)throw new AttachmentError('attachment_not_found','attachment not found');
  requireLifecyclePermission(db,actor,row,'attachment.tombstone','attachment.tombstone');
  if(row.status==='quarantined'||row.blob_state==='quarantined')throw new AttachmentError('attachment_quarantined','attachment is quarantined');
  return withTransaction(db,()=>{
    const prior=priorLifecycleEvent(db,`${input.idempotencyKey}:tombstone`,id);
    if(prior!==undefined){const payload=JSON.parse(prior.payload_json) as {reason?:string};if(payload.reason!==input.reason)throw new AttachmentError('idempotency_conflict','idempotency key conflict');return currentDetail(db,id);}
    if(row.status==='tombstoned')throw new AttachmentError('conflict','attachment already tombstoned');
    const at=nowIso();
    const tombstoneReason=input.reason??null;
    db.prepare('UPDATE attachments SET status=?,tombstoned_at=?,tombstoned_by=?,tombstone_reason=? WHERE id=?').run('tombstoned',at,actor.userId,tombstoneReason,id);
    insertEvent(db,{attachmentId:id,eventType:'tombstoned',actor,locationId:Number(row.location_id),reason:input.reason,payload:{reason:input.reason},idempotencyKey:`${input.idempotencyKey}:tombstone`});
    writeAuditEvent(db,{actor,action:'attachment.tombstone',objectType:'transaction_attachment',objectId:id,outcome:'success',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type),status:'tombstoned'}});
    return currentDetail(db,id);
  });
}
export function quarantineAttachment(db: DatabaseSync, actor: ActorContext, id: string, raw: unknown, storage: AttachmentStorageRoot): AttachmentDetail {
  const input=lifecycleInput(raw); if(input.reason===undefined)validation('quarantine reason required'); const row=lifecycleRow(db,id); if(row===undefined)throw new AttachmentError('attachment_not_found','attachment not found');
  requireLifecyclePermission(db,actor,row,'attachment.quarantine','attachment.quarantine');
  let movedBlob:{storageKey:string;sha256:string;byteSize:number}|null=null;
  const result=withTransaction(db,()=>{
    const prior=priorLifecycleEvent(db,`${input.idempotencyKey}:quarantine`,id);
    if(prior!==undefined){const payload=JSON.parse(prior.payload_json) as {reason?:string};if(payload.reason!==input.reason)throw new AttachmentError('idempotency_conflict','idempotency key conflict');return currentDetail(db,id);}
    if(row.status!=='quarantined'){
      const at=nowIso();
      db.prepare('UPDATE attachments SET status=? WHERE id=?').run('quarantined',id);
      const quarantineReason=input.reason??null;
      db.prepare('UPDATE attachment_blobs SET state=?,quarantined_at=?,quarantined_by=?,quarantine_reason=? WHERE sha256=?').run('quarantined',at,actor.userId,quarantineReason,row.blob_sha256);
      insertEvent(db,{attachmentId:id,eventType:'quarantined',actor,locationId:Number(row.location_id),reason:input.reason,payload:{reason:input.reason},idempotencyKey:`${input.idempotencyKey}:quarantine`});
      writeAuditEvent(db,{actor,action:'attachment.quarantine',objectType:'transaction_attachment',objectId:id,outcome:'success',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type),status:'quarantined'}});
      movedBlob={storageKey:String(row.storage_key),sha256:String(row.blob_sha256),byteSize:Number(row.byte_size)};
    }
    return currentDetail(db,id);
  });
  if(movedBlob!==null){
    try{moveToQuarantine(storage,movedBlob)}catch(error){
      try{writeAuditEvent(db,{actor,action:'attachment.quarantine_storage',objectType:'transaction_attachment',objectId:id,outcome:'error',reason:error instanceof Error?error.message:'quarantine storage move failed',after:{sha256:row.blob_sha256,byteSize:Number(row.byte_size),mimeType:String(row.mime_type)}})}catch{}
    }
  }
  return result;
}
