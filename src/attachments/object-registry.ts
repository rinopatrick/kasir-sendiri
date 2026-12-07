import type { DatabaseSync } from 'node:sqlite';
import { AttachmentError } from './types.ts';

export type AttachmentObjectType = 'payment_allocation' | 'sale_document';
export type AttachmentPurpose = 'payment_evidence' | 'transaction_document';

export interface AttachmentTarget {
  objectType: AttachmentObjectType;
  objectId: string;
  locationId: number;
  saleActorId: string;
}

function invalidTarget(): never {
  throw new AttachmentError('invalid_attachment_target', 'invalid attachment target');
}

export function resolveAttachmentTarget(db: DatabaseSync, objectType: unknown, objectId: unknown): AttachmentTarget {
  if ((objectType !== 'payment_allocation' && objectType !== 'sale_document') || typeof objectId !== 'string' || objectId.length === 0 || objectId.length > 128 || objectId.trim() !== objectId || /[\u0000-\u001f\u007f]/.test(objectId)) invalidTarget();
  if (objectType === 'sale_document') {
    const row = db.prepare('SELECT ref_id, location_id, actor_id FROM sale_documents WHERE ref_id = ?').get(objectId) as { ref_id: string; location_id: number; actor_id: string } | undefined;
    if (row === undefined) invalidTarget();
    return { objectType, objectId, locationId: Number(row.location_id), saleActorId: String(row.actor_id) };
  }
  if (!/^[1-9][0-9]*$/.test(objectId)) invalidTarget();
  const row = db.prepare(`
    SELECT p.id, s.location_id, s.actor_id
    FROM payment_allocations p JOIN sale_documents s ON s.ref_id = p.sale_ref
    WHERE p.id = ?
  `).get(Number(objectId)) as { id: number; location_id: number; actor_id: string } | undefined;
  if (row === undefined) invalidTarget();
  return { objectType, objectId, locationId: Number(row.location_id), saleActorId: String(row.actor_id) };
}

export function validatePurposeForTarget(objectType: AttachmentObjectType, purpose: unknown): asserts purpose is AttachmentPurpose {
  if ((objectType === 'payment_allocation' && purpose === 'payment_evidence') || (objectType === 'sale_document' && purpose === 'transaction_document')) return;
  throw new AttachmentError('validation', 'invalid attachment purpose for target');
}
