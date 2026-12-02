import type { DatabaseSync } from 'node:sqlite';
import { postTransfer, transacted, type Actor, type PostingPolicy, type PostingResult } from './posting.ts';

export interface TransferRecord {
  refId: string; itemId: number; qty: number; fromLoc: number; toLoc: number;
  createdAt: string; actorId: string; note: string | null;
}
export interface InstantTransferInput {
  itemId: number; qty: number; fromLoc: number; toLoc: number;
  actor: Actor; deviceId: string; idempotencyKey: string; note?: string;
}
export interface InstantTransferResult extends PostingResult { refId: string }

function positiveId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertInput(input: InstantTransferInput): void {
  positiveId(input.itemId, 'itemId'); positiveId(input.fromLoc, 'fromLoc'); positiveId(input.toLoc, 'toLoc');
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error('qty must be positive');
  if (input.fromLoc === input.toLoc) throw new Error('transfer locations must differ');
}
function nextRefId(db: DatabaseSync): string {
  const row = db.prepare("SELECT COUNT(DISTINCT ref_id) AS count FROM movements WHERE type = 'transfer'").get() as { count: number };
  return `TRF-${String(row.count + 1).padStart(6, '0')}`;
}

export function postInstantTransfer(db: DatabaseSync, input: InstantTransferInput, policy: PostingPolicy): InstantTransferResult {
  assertInput(input);
  return transacted(db, () => {
    const existing = db.prepare('SELECT ref_id FROM movements WHERE idempotency_key = ?').get(`${input.idempotencyKey}:out`) as { ref_id: string } | undefined;
    const refId = existing?.ref_id ?? nextRefId(db);
    const result = postTransfer(db, {
      itemId: input.itemId, fromLocationId: input.fromLoc, toLocationId: input.toLoc, qty: input.qty,
      actor: input.actor, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey, refId, note: input.note,
    }, policy);
    return { ...result, refId };
  });
}

export function listTransfers(db: DatabaseSync): TransferRecord[] {
  const rows = db.prepare(`
    SELECT ref_id, item_id, qty, from_loc, to_loc, created_at, actor_id, note
    FROM movements
    WHERE type = 'transfer' AND qty < 0
    ORDER BY id DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    refId: String(row.ref_id), itemId: Number(row.item_id), qty: -Number(row.qty),
    fromLoc: Number(row.from_loc), toLoc: Number(row.to_loc), createdAt: String(row.created_at),
    actorId: String(row.actor_id), note: row.note === null ? null : String(row.note),
  }));
}
