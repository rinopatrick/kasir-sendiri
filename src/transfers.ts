import type { DatabaseSync } from 'node:sqlite';
import { postTransfer, transacted, type Actor, type PostingAuditContext, type PostingPolicy, type PostingResult } from './posting.ts';
import { isExactMoneyEm10RetirementComplete } from './db/exact-money-em10-retirement.ts';
import { formatQuantityString, quantityFromUnits } from './lib/exact-values.ts';
import type { ActorContext } from './identity/types.ts';

export interface TransferRecord {
  refId: string; itemId: number; qty: number; fromLoc: number; toLoc: number;
  createdAt: string; actorId: string; note: string | null;
  qtyScaledUnits?: bigint | null;
}
export interface InstantTransferInput {
  itemId: number; qty: number; exactInput?: { qty: string }; fromLoc: number; toLoc: number;
  actor: Actor; actorContext: ActorContext; deviceId: string; idempotencyKey: string; note?: string;
}
export interface InstantTransferResult extends PostingResult { refId: string }

function legacyTransferQty(units: bigint): number {
  const numeric = Number(formatQuantityString(quantityFromUnits(-units)));
  if (!Number.isFinite(numeric)) throw new Error('transfer qty cannot be represented in legacy read model');
  return numeric;
}
function positiveId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertInput(input: InstantTransferInput): void {
  positiveId(input.itemId, 'itemId'); positiveId(input.fromLoc, 'fromLoc'); positiveId(input.toLoc, 'toLoc');
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error('qty must be positive');
  if (input.fromLoc === input.toLoc) throw new Error('transfer locations must differ');
}
export function postInstantTransfer(db: DatabaseSync, input: InstantTransferInput, policy: PostingPolicy, auditContext: PostingAuditContext = {}): InstantTransferResult {
  assertInput(input);
  return transacted(db, () => {
    const result = postTransfer(db, {
      itemId: input.itemId, fromLocationId: input.fromLoc, toLocationId: input.toLoc, qty: input.qty, exactInput: input.exactInput,
      actor: input.actor, actorContext: input.actorContext, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey, note: input.note,
    }, policy, auditContext);
    const row = db.prepare('SELECT ref_id FROM movements WHERE id = ?').get(result.movementIds[0]) as { ref_id: string };
    return { ...result, refId: row.ref_id };
  });
}

export function listTransfers(db: DatabaseSync): TransferRecord[] {
  const statement = db.prepare(`
    SELECT ref_id, item_id, ${isExactMoneyEm10RetirementComplete(db) ? 'qty_scaled' : 'qty, qty_scaled'}, from_loc, to_loc, created_at, actor_id, note
    FROM movements
    WHERE type = 'transfer' AND ${isExactMoneyEm10RetirementComplete(db) ? 'qty_scaled' : 'qty'} < 0
    ORDER BY id DESC
  `);
  statement.setReadBigInts(true);
  const rows = statement.all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    refId: String(row.ref_id), itemId: Number(row.item_id), qty: row.qty === undefined ? legacyTransferQty(row.qty_scaled as bigint) : -Number(row.qty),
    fromLoc: Number(row.from_loc), toLoc: Number(row.to_loc), createdAt: String(row.created_at),
    actorId: String(row.actor_id), note: row.note === null ? null : String(row.note),
    qtyScaledUnits: row.qty_scaled === null || row.qty_scaled === undefined ? null : (row.qty_scaled as bigint),
  }));
}
