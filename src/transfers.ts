import type { DatabaseSync } from 'node:sqlite';
import { postTransfer, transacted, type Actor, type PostingPolicy, type PostingResult } from './posting.ts';

export const IN_TRANSIT_LOCATION_ID = 0;
export type TransferStatus = 'draft' | 'dikirim' | 'diterima';
export interface TransferDocument {
  id: number; refId: string; itemId: number; qty: number; fromLoc: number; toLoc: number;
  status: TransferStatus; note: string | null; createdBy: string; createdAt: string;
  sentBy: string | null; sentAt: string | null; receivedBy: string | null; receivedAt: string | null;
}
export interface TransferDraftInput { itemId: number; qty: number; fromLoc: number; toLoc: number; actor: Actor; note?: string }
export interface TransferActionInput { actor: Actor; deviceId: string; idempotencyKey: string }

function rowToTransfer(row: Record<string, unknown>): TransferDocument {
  return {
    id: Number(row.id), refId: String(row.ref_id), itemId: Number(row.item_id), qty: Number(row.qty),
    fromLoc: Number(row.from_loc), toLoc: Number(row.to_loc), status: row.status as TransferStatus,
    note: row.note === null ? null : String(row.note), createdBy: String(row.created_by), createdAt: String(row.created_at),
    sentBy: row.sent_by === null ? null : String(row.sent_by), sentAt: row.sent_at === null ? null : String(row.sent_at),
    receivedBy: row.received_by === null ? null : String(row.received_by), receivedAt: row.received_at === null ? null : String(row.received_at),
  };
}
function getTransfer(db: DatabaseSync, id: number): TransferDocument {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('transferId must be a positive integer');
  const row = db.prepare('SELECT * FROM transfer_documents WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new Error('transfer not found');
  return rowToTransfer(row);
}
function positiveId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertDraftInput(input: TransferDraftInput): void {
  positiveId(input.itemId, 'itemId'); positiveId(input.fromLoc, 'fromLoc'); positiveId(input.toLoc, 'toLoc');
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error('qty must be positive');
  if (input.fromLoc === input.toLoc) throw new Error('transfer locations must differ');
}

export function createTransferDraft(db: DatabaseSync, input: TransferDraftInput): number {
  assertDraftInput(input);
  return transacted(db, () => {
    const marker = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM transfer_documents').get() as { next_id: number };
    const refId = `TRF-${String(marker.next_id).padStart(6, '0')}`;
    const result = db.prepare(`
      INSERT INTO transfer_documents(ref_id, item_id, qty, from_loc, to_loc, status, note, created_by)
      VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(refId, input.itemId, input.qty, input.fromLoc, input.toLoc, input.note ?? null, input.actor.id);
    return Number(result.lastInsertRowid);
  });
}

export function listTransfers(db: DatabaseSync): TransferDocument[] {
  const rows = db.prepare('SELECT * FROM transfer_documents ORDER BY id DESC').all() as Array<Record<string, unknown>>;
  return rows.map(rowToTransfer);
}

export function sendTransfer(db: DatabaseSync, transferId: number, input: TransferActionInput, policy: PostingPolicy): PostingResult {
  return transacted(db, () => {
    const transfer = getTransfer(db, transferId);
    if (transfer.status !== 'draft') throw new Error('transfer must be draft');
    const result = postTransfer(db, {
      itemId: transfer.itemId, fromLocationId: transfer.fromLoc, toLocationId: IN_TRANSIT_LOCATION_ID,
      qty: transfer.qty, actor: input.actor, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
      refId: transfer.refId, note: transfer.note ?? undefined,
    }, policy);
    db.prepare("UPDATE transfer_documents SET status = 'dikirim', sent_by = ?, sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(input.actor.id, transferId);
    return result;
  });
}

export function receiveTransfer(db: DatabaseSync, transferId: number, input: TransferActionInput, policy: PostingPolicy): PostingResult {
  return transacted(db, () => {
    const transfer = getTransfer(db, transferId);
    if (transfer.status !== 'dikirim') throw new Error('transfer must be dikirim');
    const result = postTransfer(db, {
      itemId: transfer.itemId, fromLocationId: IN_TRANSIT_LOCATION_ID, toLocationId: transfer.toLoc,
      qty: transfer.qty, actor: input.actor, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
      refId: transfer.refId, note: transfer.note ?? undefined,
    }, policy);
    db.prepare("UPDATE transfer_documents SET status = 'diterima', received_by = ?, received_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(input.actor.id, transferId);
    return result;
  });
}
