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
import { expectedDrawerCashMinor } from '../payments.ts';
import { computeReturnLineComputation, fixedDecimalString, legacyQuantityNumber, parseQuantityText, quantityText, scaledUnitsFromDecimalText } from './exact-math.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';
import { buildSalesReturnJournalLines } from './journal.ts';
import { nextSalesReturnRef } from './refs.ts';
import { getReturnableSale } from './returnable.ts';
import type { CreateSalesReturnInput, CreateSalesReturnResult, ReturnableSaleLine } from './types.ts';

function assertText(value: unknown, name: string, max = 500): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}
function bigintOf(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error('exact integer evidence invalid');
}
function exactCostMinorUnits(text: string): bigint {
  return scaledUnitsFromDecimalText(text, 2, 'cost');
}
function exactCostNumber(text: string): number {
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || exactDecimalToString(parseExactDecimal(numeric)) !== exactDecimalToString(parseExactDecimal(text))) throw new Error('cost cannot be represented in legacy movement projection');
  return numeric;
}
function custodyForChannel(db: DatabaseSync, channelCode: string): { custody: 'cash_drawer'|'bank_direct'|'provider_custody'; bankId: number | null } {
  const row = db.prepare('SELECT custody, bank_id AS bankId FROM accounting_channel_custody_versions WHERE channel_code = ? AND active = 1').get(channelCode) as { custody: 'cash_drawer'|'bank_direct'|'provider_custody'; bankId: number | null } | undefined;
  if (!row) throw new Error('active channel custody mapping missing');
  return row;
}
function consumeKey(key: string): string { return `${key}:approval-consume`.slice(0, 128); }

interface PreparedCreate {
  read: ReturnType<typeof getReturnableSale>;
  computed: Array<{ input: CreateSalesReturnInput['lines'][number]; evidence: ReturnableSaleLine; calc: ReturnType<typeof computeReturnLineComputation>; lineId: string }>;
  refundTotalMinor: bigint;
  costTotalMinor: bigint;
  payload: Record<string, unknown>;
}

function createPayload(input: CreateSalesReturnInput, refundTotalMinor: bigint | number): Record<string, unknown> {
  return {
    actionType: 'sales_return.create',
    version: 'sales-return-v1',
    referenceSaleRef: input.referenceSaleRef,
    locationId: input.locationId,
    cashSessionId: input.cashSessionId ?? null,
    reasonCategory: input.reasonCategory,
    reasonNote: input.reasonNote,
    lines: input.lines.map((line) => ({ originalMovementId: line.originalMovementId, qty: line.qty, condition: line.condition, inspectionNote: line.inspectionNote ?? null })),
    refund: { channelCode: input.refund.channelCode, bankId: input.refund.bankId ?? null, originalPaymentAllocationId: input.refund.originalPaymentAllocationId ?? null },
    refundTotalMinor: String(refundTotalMinor),
  };
}

function prepareCreate(db: DatabaseSync, input: CreateSalesReturnInput, actor: ActorContext): PreparedCreate {
  assertText(input.idempotencyKey, 'idempotencyKey', 128); assertText(input.referenceSaleRef, 'referenceSaleRef'); assertText(input.reasonCategory, 'reasonCategory'); assertText(input.reasonNote, 'reasonNote');
  if (input.receiptMode !== 'anchored') throw new Error('feature_disabled');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('return lines required');
  const read = getReturnableSale(db, { referenceSaleRef: input.referenceSaleRef }, actor);
  if (read.sale.locationId !== input.locationId) throw new Error('return location mismatch');
  if (read.sale.eligibility.status !== 'eligible') throw new Error(`sale not returnable: ${read.sale.eligibility.reasons[0]}`);
  const byMovement = new Map(read.lines.map((line) => [line.originalMovementId, line]));
  const seen = new Set<number>();
  const computed = input.lines.map((line, index) => {
    if (seen.has(line.originalMovementId)) throw new Error('duplicate original movement line');
    seen.add(line.originalMovementId);
    const evidence = byMovement.get(line.originalMovementId);
    if (!evidence) throw new Error('original movement line not found');
    if (evidence.eligibility.status !== 'eligible') throw new Error(`sale line not returnable: ${evidence.eligibility.reasons[0]}`);
    if (!['sellable','damaged'].includes(line.condition)) throw new TypeError('condition invalid');
    if (line.condition === 'damaged' && (typeof line.inspectionNote !== 'string' || line.inspectionNote.trim() === '')) throw new Error('inspection note required');
    const qtyScaled = parseQuantityText(line.qty);
    const retired = isExactMoneyEm10RetirementComplete(db);
    const movementEvidence = db.prepare(retired
      ? 'SELECT unit_cost_minor AS unitCostMinor FROM movements WHERE id = ?'
      : 'SELECT unit_cost AS unitCost FROM movements WHERE id = ?').get(line.originalMovementId) as { unitCost: number | null; unitCostMinor: bigint | number | null } | undefined;
    const authoritativeEvidence = retired
      ? (movementEvidence?.unitCostMinor == null ? evidence : { ...evidence, unitCostText: fixedDecimalString(bigintOf(movementEvidence.unitCostMinor), 2) })
      : (movementEvidence?.unitCost == null ? evidence : { ...evidence, unitCostText: exactDecimalToString(parseExactDecimal(movementEvidence.unitCost)) });
    if (line.condition === 'sellable' && authoritativeEvidence.unitCostText === null) throw new Error('missing_sellable_cost_evidence');
    const calc = computeReturnLineComputation({ evidence: authoritativeEvidence, qtyBeforeScaled: evidence.returnedQtyScaled, qtyAfterScaled: evidence.returnedQtyScaled + qtyScaled, condition: line.condition });

    return { input: line, evidence: authoritativeEvidence, calc, lineId: `srl_${randomUUID()}` };
  });
  const refundTotalMinor = computed.reduce((sum, line) => sum + line.calc.refundMinor, 0n);
  const costTotalMinor = computed.reduce((sum, line) => sum + line.calc.costReversalMinor, 0n);
  if (refundTotalMinor <= 0n) throw new Error('refund_amount_zero');
  const payload = createPayload(input, refundTotalMinor);
  return { read, computed, refundTotalMinor, costTotalMinor, payload };
}

function buildResult(db: DatabaseSync, idempotencyKey: string, replay: boolean): CreateSalesReturnResult {
  const doc = db.prepare('SELECT * FROM sales_return_documents WHERE idempotency_key = ?').get(idempotencyKey) as Record<string, unknown>;
  const allocation = db.prepare('SELECT * FROM refund_allocations WHERE return_id = ?').get(String(doc.id)) as Record<string, unknown>;
  const claim = db.prepare('SELECT * FROM refund_repayment_claims WHERE refund_allocation_id = ?').get(String(allocation.id)) as Record<string, unknown> | undefined;
  const lines = db.prepare('SELECT id, original_movement_id, qty_scaled FROM sales_return_lines WHERE return_id = ? ORDER BY line_no').all(String(doc.id)) as Array<Record<string, unknown>>;
  return {
    returnId: String(doc.id), refId: String(doc.ref_id), status: 'posted', refundTotalMinor: String(doc.refund_total_minor), journalId: String(doc.journal_id),
    lines: lines.map((line) => {
      const retired = isExactMoneyEm10RetirementComplete(db);
      const movement = db.prepare(retired ? 'SELECT qty_scaled AS qtyScaled FROM movements WHERE id = ?' : 'SELECT qty FROM movements WHERE id = ?').get(Number(line.original_movement_id)) as { qty: number; qtyScaled: bigint | number | null };
      const originalQty = retired
        ? (bigintOf(movement.qtyScaled) < 0n ? -bigintOf(movement.qtyScaled) : bigintOf(movement.qtyScaled))
        : scaledUnitsFromDecimalText(exactDecimalToString(parseExactDecimal(Math.abs(movement.qty))), 6, 'original qty');
      const returnedRow = db.prepare(`
        SELECT COALESCE(SUM(l.qty_scaled),0) AS qty FROM sales_return_lines l
        JOIN sales_return_documents d ON d.id=l.return_id
        LEFT JOIN sales_return_reversals r ON r.return_id=d.id
        WHERE r.id IS NULL AND l.original_movement_id=?
      `).get(Number(line.original_movement_id)) as { qty: number | bigint };
      const returnedQty = typeof returnedRow.qty === 'bigint' ? returnedRow.qty : BigInt(Number(returnedRow.qty));
      return { lineId: String(line.id), remainingQtyAfter: quantityText(originalQty - returnedQty) };
    }),
    refundAllocation: { id: String(allocation.id), settlementKind: allocation.settlement_kind as 'drawer_cash_out'|'external_repayment_claim', amountMinor: String(allocation.amount_minor) },
    claim: claim ? { id: String(claim.id), status: 'unverified' } : null,
    idempotentReplay: replay,
  };
}

export function createSalesReturn(db: DatabaseSync, input: CreateSalesReturnInput, policy: PostingPolicy, actor: ActorContext, auditContext: PostingAuditContext = {}): CreateSalesReturnResult {
  void policy; void auditContext;
  const base = requireCapability(db, actor, 'sales_return.create', { locationId: input.locationId });
  if (!base.allowed) throw new Error('forbidden');
  const existing = db.prepare('SELECT payload_hash AS hash, approval_id AS approvalId, refund_total_minor AS refundTotalMinor, actor_user_id AS actorUserId FROM sales_return_documents WHERE idempotency_key = ?').get(input.idempotencyKey) as { hash: string; approvalId: string | null; refundTotalMinor: number; actorUserId: string } | undefined;
  if (existing !== undefined) {
    if (existing.actorUserId !== actor.userId || existing.hash !== canonicalPayloadHash(createPayload(input, existing.refundTotalMinor)) || (existing.approvalId ?? null) !== (input.approval?.approvalId ?? null)) throw new Error('idempotency key conflict');
    return buildResult(db, input.idempotencyKey, true);
  }
  const prepared = prepareCreate(db, input, actor);
  const channel = db.prepare('SELECT * FROM payment_channels WHERE code = ? AND active = 1').get(input.refund.channelCode) as Record<string, unknown> | undefined;
  if (!channel) throw new Error('payment channel not found or inactive');
  const custody = custodyForChannel(db, input.refund.channelCode);
  const isCash = custody.custody === 'cash_drawer' && Number(channel.affects_cash_drawer) === 1;
  const settlementPermission = isCash ? 'sales_return.refund.cash' : 'sales_return.refund.external';
  const direct = requireCapability(db, actor, settlementPermission, { locationId: input.locationId }).allowed;
  const decision = evaluateActionPolicy(db, actor, 'sales_return.create', { locationId: input.locationId, amountMinor: prepared.refundTotalMinor });
  if (decision.decision === 'deny') throw new Error('policy denied');
  let consumeInput: ApprovalConsumeInput | undefined;
  if (!direct || decision.decision === 'require-approval') {
    if (!input.approval) throw new Error('approval required');
    consumeInput = { approvalId: input.approval.approvalId, code: input.approval.code, actionType: 'sales_return.create', payload: prepared.payload, actor, idempotencyKey: consumeKey(input.idempotencyKey) };
    validateApprovalForConsumption(db, consumeInput);
  }
  if (Number(channel.requires_bank) === 1) {
    if (input.refund.bankId == null) throw new Error('settlement bank required');
    if (!db.prepare('SELECT 1 FROM banks WHERE id = ? AND active = 1').get(input.refund.bankId)) throw new Error('settlement bank not found or inactive');
  } else if (input.refund.bankId != null) throw new Error('settlement bank not allowed for this channel');
  if (isCash) {
    if (input.refund.bankId != null) throw new Error('cash refund cannot have bank id');
    if (input.cashSessionId === undefined) throw new Error('drawer_session_required');
    const session = db.prepare('SELECT * FROM cash_sessions WHERE id = ? AND closed_at IS NULL').get(input.cashSessionId) as Record<string, unknown> | undefined;
    if (!session) throw new Error('drawer session not found or closed');
    if (Number(session.location_id) !== input.locationId) throw new Error('drawer session location mismatch');
    if (String(session.device_id) !== actor.deviceId) throw new Error('drawer session device mismatch');
    if (String(session.cashier_id) !== actor.userId) throw new Error('shared cashier drawer session denied');
    if (expectedDrawerCashMinor(db, input.cashSessionId) < prepared.refundTotalMinor) throw new Error('insufficient_drawer_cash');
  } else {
    if (input.cashSessionId !== undefined) throw new Error('external refund cannot allocate drawer session');
    if (custody.custody === 'cash_drawer') throw new Error('external refund custody invalid');
  }
  if (input.refund.originalPaymentAllocationId !== undefined) {
    const allocation = db.prepare('SELECT * FROM payment_allocations WHERE id = ?').get(input.refund.originalPaymentAllocationId) as Record<string, unknown> | undefined;
    if (!allocation || String(allocation.sale_ref) !== input.referenceSaleRef) throw new Error('original payment allocation mismatch');
    if (String(allocation.channel_code) !== input.refund.channelCode) throw new Error('original payment allocation mismatch');
    if ((allocation.bank_id === null ? null : Number(allocation.bank_id)) !== (input.refund.bankId ?? null)) throw new Error('original payment allocation mismatch');
  }

  const journalResult = transacted(db, () => {
    const recheck = prepareCreate(db, input, actor);
    if (canonicalPayloadHash(recheck.payload) !== canonicalPayloadHash(prepared.payload)) throw new Error('approval payload mismatch');
    const refId = nextSalesReturnRef(db, 'RJ', input.locationId);
    const returnId = `srt_${randomUUID()}`;
    const allocationId = `rfa_${randomUUID()}`;
    const claimId = isCash ? null : `rfc_${randomUUID()}`;
    const lines = buildSalesReturnJournalLines({
      locationId: input.locationId,
      ...(isCash ? { cashSessionId: input.cashSessionId as number } : {}),
      channelCode: input.refund.channelCode,
      bankId: input.refund.bankId ?? null,
      cashAmountMinor: isCash ? prepared.refundTotalMinor : 0n,
      externalAmountMinor: isCash ? 0n : prepared.refundTotalMinor,
      lines: prepared.computed.map((line) => ({ lineId: line.lineId, itemId: line.evidence.itemId, grossReversalMinor: line.calc.grossReversalMinor, discountReversalMinor: line.calc.discountReversalMinor, costReversalMinor: line.calc.costReversalMinor })),
    });
    return postBusinessDocument(db, {
      sourceType: 'sales_return', sourceId: `sales_return:${refId}`, sourceEventVersion: 1, documentDate: new Date().toISOString().slice(0, 10),
      idempotencyKey: input.idempotencyKey, actor, payload: prepared.payload, lines,
      ...(input.approval ? { approvalId: input.approval.approvalId } : {}), reason: input.reasonNote, memo: `sales return ${refId}`,
      businessWrite: (journalId) => {
        db.prepare(`INSERT INTO sales_return_documents(id,ref_id,receipt_mode,reference_sale_ref,location_id,cash_session_id,actor_user_id,actor_device_id,reason_category,reason_note,refund_total_minor,inventory_cost_total_minor,journal_id,approval_id,payload_hash,idempotency_key)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(returnId, refId, 'anchored', input.referenceSaleRef, input.locationId, isCash ? input.cashSessionId ?? null : null, actor.userId, actor.deviceId, input.reasonCategory, input.reasonNote, prepared.refundTotalMinor, prepared.costTotalMinor, journalId, input.approval?.approvalId ?? null, canonicalPayloadHash(prepared.payload), input.idempotencyKey);
        prepared.computed.forEach((line, index) => {
          let inventoryMovementId: number | null = null;
          if (line.input.condition === 'sellable') {
            const movementInsert = isExactMoneyEm10RetirementComplete(db)
              ? db.prepare(`INSERT INTO movements(type,item_id,to_loc,ref_id,device_id,idempotency_key,actor_id,note,qty_scaled,unit_cost_minor)
                VALUES ('adjust',?,?,?,?,?,?,?,?,?)`).run(line.evidence.itemId, input.locationId, refId, actor.deviceId, `${input.idempotencyKey}:line:${index}:inventory`, actor.userId, `sales_return:${input.reasonCategory}`, line.calc.qtyScaled, exactCostMinorUnits(line.evidence.unitCostText as string))
              : db.prepare(`INSERT INTO movements(type,item_id,qty,to_loc,ref_id,device_id,idempotency_key,actor_id,unit_cost,note,qty_scaled,unit_cost_minor)
                VALUES ('adjust',?,?,?,?,?,?,?,?,?,?,?)`).run(line.evidence.itemId, legacyQuantityNumber(line.calc.qtyScaled), input.locationId, refId, actor.deviceId, `${input.idempotencyKey}:line:${index}:inventory`, actor.userId, exactCostNumber(line.evidence.unitCostText as string), `sales_return:${input.reasonCategory}`, line.calc.qtyScaled, exactCostMinorUnits(line.evidence.unitCostText as string));
            inventoryMovementId = Number(movementInsert.lastInsertRowid);
          }
          db.prepare(`INSERT INTO sales_return_lines(id,return_id,line_no,original_movement_id,item_id,qty_scaled,qty_text,unit_price_text,discount_percent_text,unit_cost_text,gross_reversal_minor,discount_reversal_minor,refund_minor,cost_reversal_minor,condition,inventory_movement_id,inspection_note)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(line.lineId, returnId, index + 1, line.input.originalMovementId, line.evidence.itemId, line.calc.qtyScaled, line.calc.qtyText, line.evidence.unitPriceText, line.evidence.discountPercentText, line.evidence.unitCostText, line.calc.grossReversalMinor, line.calc.discountReversalMinor, line.calc.refundMinor, line.calc.costReversalMinor, line.input.condition, inventoryMovementId, line.input.inspectionNote ?? null);
        });
        db.prepare(`INSERT INTO refund_allocations(id,return_id,allocation_no,original_payment_allocation_id,channel_code,bank_id,amount_minor,custody_snapshot,affects_cash_drawer_snapshot,settlement_kind,cash_session_id,journal_id,idempotency_key)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(allocationId, returnId, 1, input.refund.originalPaymentAllocationId ?? null, input.refund.channelCode, input.refund.bankId ?? null, prepared.refundTotalMinor, custody.custody, Number(channel.affects_cash_drawer), isCash ? 'drawer_cash_out' : 'external_repayment_claim', isCash ? input.cashSessionId ?? null : null, journalId, `${input.idempotencyKey}:allocation`);
        if (claimId !== null) db.prepare('INSERT INTO refund_repayment_claims(id,refund_allocation_id,return_id,amount_minor,status) VALUES (?,?,?,?,?)').run(claimId, allocationId, returnId, prepared.refundTotalMinor, 'unverified');
        if (consumeInput) consumeApproval(db, consumeInput);
        writeAuditEvent(db, { actor, action: 'sales_return.posted', objectType: 'sales_return_document', objectId: returnId, outcome: 'success', approvalId: input.approval?.approvalId, after: { refId, referenceSaleRef: input.referenceSaleRef, refundTotalMinor: prepared.refundTotalMinor.toString(10), lineCount: prepared.computed.length, settlementKind: isCash ? 'drawer_cash_out' : 'external_repayment_claim' }, networkContext: auditContext.networkContext });
      },
    });
  });
  return buildResult(db, input.idempotencyKey, journalResult.replay);
}
