import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { postBusinessDocument } from '../accounting/journal-service.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { exactDecimalToString, parseExactDecimal } from '../lib/exact-number.ts';
import type { PostingAuditContext, PostingPolicy } from '../posting.ts';
import { transacted } from '../posting.ts';
import { legacyQuantityNumber, scaledUnitsFromDecimalText } from './exact-math.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';
import { buildSalesReturnJournalLines } from './journal.ts';
import { nextSalesReturnRef } from './refs.ts';
import type { ReverseSalesReturnInput, ReverseSalesReturnResult } from './types.ts';

function bigintOf(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?(?:0|[1-9]\d*)$/.test(value)) return BigInt(value);
  throw new Error('exact integer evidence invalid');
}
function legacyQtyScaled(value: unknown): bigint {
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error('legacy movement quantity is not exact evidence');
  return scaledUnitsFromDecimalText(exactDecimalToString(parseExactDecimal(value)), 6, 'legacy movement qty');
}
function movementQtyScaled(row: Record<string, unknown>): bigint {
  return row.qty_scaled === null || row.qty_scaled === undefined ? legacyQtyScaled(row.qty) : bigintOf(row.qty_scaled);
}
function exactStockAtLocation(db: DatabaseSync, itemId: number, locationId: number): bigint {
  const rows = db.prepare(isExactMoneyEm10RetirementComplete(db)
    ? 'SELECT qty_scaled, from_loc, to_loc FROM movements WHERE item_id = ? AND (to_loc = ? OR from_loc = ?)'
    : 'SELECT qty, qty_scaled, from_loc, to_loc FROM movements WHERE item_id = ? AND (to_loc = ? OR from_loc = ?)').all(itemId, locationId, locationId) as Array<Record<string, unknown>>;
  let total = 0n;
  for (const row of rows) {
    const qty = movementQtyScaled(row);
    if ((qty < 0n && Number(row.from_loc) === locationId) || (qty > 0n && Number(row.to_loc) === locationId)) total += qty;
  }
  return total;
}
function unitCostMinor(row: Record<string, unknown>): bigint | null {
  if (row.unit_cost_minor !== null && row.unit_cost_minor !== undefined) return bigintOf(row.unit_cost_minor);
  if (row.unit_cost === null || row.unit_cost === undefined) return null;
  return scaledUnitsFromDecimalText(exactDecimalToString(parseExactDecimal(row.unit_cost as number)), 2, 'legacy unit cost');
}
function assertReason(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 500) throw new TypeError('reason must be non-empty bounded string');
  return value;
}

function buildReversalResult(db: DatabaseSync, id: string, replay: boolean): ReverseSalesReturnResult {
  const reversal = db.prepare('SELECT * FROM sales_return_reversals WHERE return_id = ?').get(id) as Record<string, unknown>;
  const movementRows = db.prepare("SELECT id FROM movements WHERE ref_id = ? AND type='reversal' ORDER BY id").all(String(reversal.ref_id)) as Array<{ id: number }>;
  const claimNow = db.prepare('SELECT c.status FROM refund_repayment_claims c JOIN refund_allocations a ON a.id=c.refund_allocation_id WHERE a.return_id=?').get(id) as { status: string } | undefined;
  const doc = db.prepare('SELECT ref_id FROM sales_return_documents WHERE id = ?').get(id) as { ref_id: string };
  return { reversalId: String(reversal.id), reversalRefId: String(reversal.ref_id), returnId: id, returnRefId: String(doc.ref_id), journalId: String(reversal.journal_id), inventoryReversalMovementIds: movementRows.map((row) => Number(row.id)), claimStatus: claimNow?.status === 'cancelled' ? 'cancelled' : null, idempotentReplay: replay };
}

export function reverseSalesReturn(db: DatabaseSync, returnId: string, input: ReverseSalesReturnInput, policy: PostingPolicy, actor: ActorContext, auditContext: PostingAuditContext = {}): ReverseSalesReturnResult {
  void policy;
  assertReason(returnId); assertReason(input.idempotencyKey); const reason = assertReason(input.reason);
  const doc = db.prepare('SELECT * FROM sales_return_documents WHERE id = ? OR ref_id = ?').get(returnId, returnId) as Record<string, unknown> | undefined;
  if (!doc) throw new Error('return not found');
  const id = String(doc.id);
  const locationId = Number(doc.location_id);
  if (!requireCapability(db, actor, 'sales_return.reverse', { locationId }).allowed) throw new Error('forbidden');
  const allocation = db.prepare('SELECT * FROM refund_allocations WHERE return_id = ?').get(id) as Record<string, unknown>;
  const isCash = allocation.settlement_kind === 'drawer_cash_out';
  const reversalCashSessionId = isCash ? Number(allocation.cash_session_id) : null;
  const amountMinor = bigintOf(doc.refund_total_minor);
  const payload = { actionType: 'sales_return.reverse', version: 'sales-return-reversal-v1', returnId: id, returnRefId: String(doc.ref_id), refundTotalMinor: amountMinor.toString(10), reason, cashSessionId: reversalCashSessionId };
  const replayRow = db.prepare('SELECT * FROM sales_return_reversals WHERE idempotency_key = ?').get(input.idempotencyKey) as Record<string, unknown> | undefined;
  if (replayRow !== undefined) {
    if (String(replayRow.return_id) !== id
      || String(replayRow.actor_user_id) !== actor.userId
      || String(replayRow.payload_hash) !== canonicalPayloadHash(payload)
      || (replayRow.approval_id === null ? null : String(replayRow.approval_id)) !== (input.approval?.approvalId ?? null)) {
      throw new Error('idempotency key conflict');
    }
    return buildReversalResult(db, id, true);
  }
  if (db.prepare('SELECT 1 FROM sales_return_reversals WHERE return_id = ?').get(id)) throw new Error('return already reversed');
  const claim = db.prepare('SELECT * FROM refund_repayment_claims WHERE refund_allocation_id = ?').get(String(allocation.id)) as Record<string, unknown> | undefined;
  if (claim?.status === 'verified') throw new Error('verified claim blocks reversal');
  if (isCash) {
    const session = db.prepare('SELECT closed_at FROM cash_sessions WHERE id = ?').get(reversalCashSessionId) as { closed_at: string | null } | undefined;
    if (!session || session.closed_at !== null) throw new Error('return_reversal_session_closed');
  }
  const lines = db.prepare('SELECT * FROM sales_return_lines WHERE return_id = ? ORDER BY line_no').all(id) as Array<Record<string, unknown>>;
  const decision = evaluateActionPolicy(db, actor, 'sales_return.reverse', { locationId, amountMinor });
  if (decision.decision === 'deny') throw new Error('policy denied');
  let consumeInput: ApprovalConsumeInput | undefined;
  if (decision.decision === 'require-approval') {
    if (!input.approval) throw new Error('approval required');
    consumeInput = { approvalId: input.approval.approvalId, code: input.approval.code, actionType: 'sales_return.reverse', payload, actor, idempotencyKey: `${input.idempotencyKey}:approval-consume`.slice(0, 128) };
    validateApprovalForConsumption(db, consumeInput);
  }
  const journalResult = transacted(db, () => {
    if (db.prepare('SELECT 1 FROM sales_return_reversals WHERE return_id = ?').get(id)) throw new Error('return already reversed');
    const reversalRef = nextSalesReturnRef(db, 'RV', locationId);
    const reversalId = `srr_${randomUUID()}`;
    const journalLines = buildSalesReturnJournalLines({
      locationId,
      ...(isCash ? { cashSessionId: reversalCashSessionId as number } : {}),
      channelCode: String(allocation.channel_code), bankId: allocation.bank_id === null ? null : Number(allocation.bank_id),
      cashAmountMinor: isCash ? amountMinor : 0n, externalAmountMinor: isCash ? 0n : amountMinor, inverse: true,
      lines: lines.map((line) => ({ lineId: String(line.id), itemId: Number(line.item_id), grossReversalMinor: bigintOf(line.gross_reversal_minor), discountReversalMinor: bigintOf(line.discount_reversal_minor), costReversalMinor: bigintOf(line.cost_reversal_minor) })),
    });
    return postBusinessDocument(db, {
      sourceType: 'sales_return', sourceId: `sales_return:${String(doc.ref_id)}`, sourceEventVersion: 2,
      documentDate: new Date().toISOString().slice(0, 10), idempotencyKey: input.idempotencyKey, actor, payload, lines: journalLines,
      reversalOf: String(doc.journal_id), ...(input.approval ? { approvalId: input.approval.approvalId } : {}), reason, memo: `sales return reversal ${reversalRef}`,
      businessWrite: (journalId) => {
        const movementIds: number[] = [];
        for (const line of lines) {
          if (line.inventory_movement_id === null) continue;
          const original = db.prepare('SELECT * FROM movements WHERE id = ?').get(Number(line.inventory_movement_id)) as Record<string, unknown>;
          const inverseQtyScaled = -bigintOf(line.qty_scaled);
          if (inverseQtyScaled < 0n && exactStockAtLocation(db, Number(line.item_id), locationId) + inverseQtyScaled < 0n) throw new Error('negative stock would result');
          const movementInsert = isExactMoneyEm10RetirementComplete(db)
            ? db.prepare(`INSERT INTO movements(type,item_id,from_loc,ref_id,device_id,idempotency_key,actor_id,reversal_of,note,qty_scaled,unit_cost_minor)
              VALUES ('reversal',?,?,?,?,?,?,?,?,?,?)`).run(Number(line.item_id), inverseQtyScaled < 0n ? locationId : null, reversalRef, actor.deviceId, `${input.idempotencyKey}:line:${line.line_no}:inventory`, actor.userId, Number(line.inventory_movement_id), `sales_return_reversal:${reason}`, inverseQtyScaled, unitCostMinor(original))
            : db.prepare(`INSERT INTO movements(type,item_id,qty,from_loc,ref_id,device_id,idempotency_key,actor_id,unit_cost,reversal_of,note,qty_scaled,unit_cost_minor)
              VALUES ('reversal',?,?,?,?,?,?,?,?,?,?,?,?)`).run(Number(line.item_id), legacyQuantityNumber(inverseQtyScaled), inverseQtyScaled < 0n ? locationId : null, reversalRef, actor.deviceId, `${input.idempotencyKey}:line:${line.line_no}:inventory`, actor.userId, original.unit_cost === null ? null : Number(original.unit_cost), Number(line.inventory_movement_id), `sales_return_reversal:${reason}`, inverseQtyScaled, unitCostMinor(original));
          movementIds.push(Number(movementInsert.lastInsertRowid));
        }
        db.prepare(`INSERT INTO sales_return_reversals(id,return_id,ref_id,actor_user_id,actor_device_id,location_id,cash_session_id,reason,journal_id,approval_id,payload_hash,idempotency_key)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(reversalId, id, reversalRef, actor.userId, actor.deviceId, locationId, reversalCashSessionId, reason, journalId, input.approval?.approvalId ?? null, canonicalPayloadHash(payload), input.idempotencyKey);
        if (claim?.status === 'unverified') {
          const cancelled = db.prepare(`UPDATE refund_repayment_claims SET status='cancelled', cancelled_by_user_id=?, cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), cancellation_reason=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='unverified'`).run(actor.userId, `return reversed: ${reversalRef}`, String(claim.id));
          if (Number(cancelled.changes) !== 1) throw new Error('claim_not_unverified');
        }
        if (consumeInput) consumeApproval(db, consumeInput);
        writeAuditEvent(db, { actor, action: 'sales_return.reversed', objectType: 'sales_return_reversal', objectId: reversalId, outcome: 'success', approvalId: input.approval?.approvalId, after: { returnId: id, returnRefId: String(doc.ref_id), reversalRefId: reversalRef, journalId, cashSessionId: reversalCashSessionId, inventoryReversalMovementIds: movementIds }, networkContext: auditContext.networkContext });
      },
    });
  });
  return buildReversalResult(db, id, journalResult.replay);
}
