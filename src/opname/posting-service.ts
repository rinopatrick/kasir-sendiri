import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { postExactAdjustmentInventoryJournal } from '../accounting/inventory-posting.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { formatQuantityString, quantityFromUnits } from '../lib/exact-values.ts';
import {
  OpnameDomainError,
  allocateInventoryDocumentNumber,
  classifyCanonicalMutation,
  executeCanonicalMutation,
} from './primitives.ts';
import {
  computeReviewPayloadHash,
  readObservationRow,
  readOpnameLineRows,
  readOpnameSessionRow,
  scanPostingInterimMovements,
} from './session-service.ts';
import { exactCurrentStock, insertExactInventoryMovement } from './stock.ts';

export interface OpnamePostingAdjustmentResult {
  adjustmentId: string;
  documentNo: string;
  lineId: string;
  itemId: number;
  varianceQty: string;
  unitCostMinor: string;
  amountMinor: string;
  movementId: number;
  journalId: string | null;
  journalState: string;
}

export interface OpnamePostingResult {
  sessionId: string;
  documentNo: string;
  status: 'posted';
  version: number;
  adjustments: OpnamePostingAdjustmentResult[];
}

function requirePostCapability(db: DatabaseSync, actor: ActorContext, locationId: number, sessionId: string): void {
  const access = requireCapability(db, actor, 'inventory.opname.post', { locationId });
  if (!access.allowed) {
    writeAuditEvent(db, { actor, action: 'inventory.opname.access_denied', objectType: 'stock_opname_session', objectId: sessionId, outcome: 'denied', reason: 'inventory.opname.post denied' });
    throw new OpnameDomainError('access_denied', 'access denied');
  }
}

function bigintUnits(value: number | bigint | null, label: string): bigint {
  if (value === null) throw new OpnameDomainError('invalid_input', `${label} missing`);
  return typeof value === 'bigint' ? value : BigInt(value);
}

function postingFacts(db: DatabaseSync, sessionId: string) {
  const session = readOpnameSessionRow(db, sessionId);
  const lines = readOpnameLineRows(db, sessionId);
  if (lines.length === 0) throw new OpnameDomainError('opname_invalid_state', 'posting requires opname lines');
  let nonZeroAdjustmentCount = 0;
  let totalAbsoluteVarianceMinor = 0n;
  const facts = lines.filter((line) => line.state !== 'excluded').map((line) => {
    if (line.state !== 'accepted') throw new OpnameDomainError('opname_invalid_state', 'posting requires every included line to be accepted');
    const observation = readObservationRow(db, line.final_observation_id);
    if (!observation) throw new OpnameDomainError('opname_uncounted_lines', 'accepted line is missing count evidence');
    const variance = bigintUnits(line.final_variance_qty_scaled, 'line variance');
    const cost = variance === 0n
      ? (observation.valuation_unit_cost_minor === null ? 0n : bigintUnits(observation.valuation_unit_cost_minor, 'observation unit cost'))
      : bigintUnits(line.final_unit_cost_minor, 'line unit cost');
    const amount = variance === 0n ? 0n : bigintUnits(line.final_variance_amount_minor, 'line variance amount');
    if (variance !== 0n) {
      nonZeroAdjustmentCount += 1;
      totalAbsoluteVarianceMinor += amount;
      if (!line.reason_code) throw new OpnameDomainError('invalid_reason_code', 'nonzero variance requires a reason code');
    }
    return { line, observation, variance, cost, amount };
  });
  const reviewPayloadHash = computeReviewPayloadHash(db, sessionId);
  if (session.review_payload_hash !== reviewPayloadHash) throw new OpnameDomainError('opname_invalid_state', 'review payload hash no longer matches accepted line evidence');
  const approvalPayload = {
    actionType: 'inventory.opname.post',
    sessionId: session.id,
    documentNo: session.document_no,
    locationId: session.location_id,
    sessionVersion: Number(session.version),
    reviewPayloadHash,
    lineCount: facts.length,
    nonZeroAdjustmentCount,
    totalAbsoluteVarianceMinor: totalAbsoluteVarianceMinor.toString(10),
    reason: 'stock opname posting',
  };
  return { session, lines, facts, reviewPayloadHash, approvalPayload };
}

function assertApprovedSessionState(session: { status: string; version: number | bigint }, expectedSessionVersion: number): void {
  if (session.status !== 'approved') throw new OpnameDomainError('opname_invalid_state', `cannot post while ${session.status}`);
  if (Number(session.version) !== expectedSessionVersion) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
}

export function postOpnameSession(db: DatabaseSync, actor: ActorContext, input: {
  sessionId: string;
  expectedSessionVersion: number;
  idempotencyKey: string;
  reason: string;
  approval?: { approvalId: string; code: string };
}): OpnamePostingResult {
  if (typeof input.idempotencyKey !== 'string' || input.idempotencyKey.trim().length === 0) throw new OpnameDomainError('invalid_input', 'posting idempotency key required');
  if (typeof input.reason !== 'string' || input.reason.trim().length === 0 || input.reason.length > 500) throw new OpnameDomainError('invalid_input', 'posting reason invalid');
  const mutationKey = `opname:v1:post:${input.idempotencyKey}`;
  const mutationPayload = { actorUserId: actor.userId, expectedSessionVersion: input.expectedSessionVersion, reason: input.reason, sessionId: input.sessionId };
  const mutationState = classifyCanonicalMutation(db, mutationKey, mutationPayload);
  if (mutationState === 'replay') {
    return executeCanonicalMutation(db, mutationKey, mutationPayload, () => {
      throw new OpnameDomainError('opname_invalid_state', 'committed posting replay missing');
    });
  }
  if (mutationState === 'conflict') throw new OpnameDomainError('idempotency_key_conflict', 'idempotency key conflict');
  const preflight = postingFacts(db, input.sessionId);
  requirePostCapability(db, actor, preflight.session.location_id, input.sessionId);
  assertApprovedSessionState(preflight.session, input.expectedSessionVersion);
  const approvalPayload = { ...preflight.approvalPayload, reason: input.reason };
  if (!input.approval) {
    throw new OpnameDomainError('approval_required', 'stock opname posting requires approved one-time approval', { approvalPayload });
  }
  const consumeInput = {
    approvalId: input.approval.approvalId,
    code: input.approval.code,
    actionType: 'inventory.opname.post',
    payload: approvalPayload,
    actor,
    idempotencyKey: `opname-approval-consume:${input.idempotencyKey}`,
  };
  validateApprovalForConsumption(db, consumeInput);
  return executeCanonicalMutation(db, mutationKey, mutationPayload, () => {
    const current = postingFacts(db, input.sessionId);
    requirePostCapability(db, actor, current.session.location_id, input.sessionId);
    assertApprovedSessionState(current.session, input.expectedSessionVersion);
    if (canonicalPayloadHash(approvalPayload) !== canonicalPayloadHash({ ...current.approvalPayload, reason: input.reason })) {
      throw new OpnameDomainError('approval_payload_mismatch', 'approval payload no longer matches posting facts');
    }
    for (const fact of current.facts) scanPostingInterimMovements(db, current.session, fact.line, fact.observation);
    const consumed = consumeApproval(db, consumeInput);
    const timestamp = new Date().toISOString();
    const adjustments: OpnamePostingAdjustmentResult[] = [];
    for (const fact of current.facts) {
      if (fact.variance === 0n) {
        db.prepare("UPDATE stock_opname_lines SET state = 'posted', version = version + 1, updated_at = ? WHERE id = ?").run(timestamp, fact.line.id);
        continue;
      }
      const currentStock = exactCurrentStock(db, { itemId: fact.line.item_id, locationId: current.session.location_id });
      if (currentStock.units + fact.variance < 0n) throw new OpnameDomainError('opname_movement_conflict', 'posting variance would make exact stock negative');
      const adjustmentId = `adj_${randomUUID()}`;
      const documentNo = allocateInventoryDocumentNumber(db, { documentKind: 'ADJ', locationId: current.session.location_id, domainId: adjustmentId });
      const lineKey = `${input.idempotencyKey}:line:${fact.line.id}`;
      const movementId = insertExactInventoryMovement(db, {
        type: 'adjust',
        itemId: fact.line.item_id,
        qtyExact: formatQuantityString(quantityFromUnits(fact.variance)),
        fromLocationId: fact.variance < 0n ? current.session.location_id : null,
        toLocationId: fact.variance > 0n ? current.session.location_id : null,
        unitCostMinor: fact.cost.toString(10),
        refId: documentNo,
        idempotencyKey: lineKey,
        actor,
        note: `stock opname ${current.session.document_no}`,
      });
      const journal = postExactAdjustmentInventoryJournal(db, {
        itemId: fact.line.item_id,
        locationId: current.session.location_id,
        qtyScaled: fact.variance,
        unitCostMinor: fact.cost,
        amountMinor: fact.amount,
        idempotencyKey: `${lineKey}:journal`,
        actorContext: actor,
        sourceLineId: adjustmentId,
      });
      const adjustmentPayloadHash = canonicalPayloadHash({
        adjustmentId,
        documentNo,
        sessionId: current.session.id,
        lineId: fact.line.id,
        itemId: fact.line.item_id,
        locationId: current.session.location_id,
        varianceQtyScaled: fact.variance.toString(10),
        unitCostMinor: fact.cost.toString(10),
        amountMinor: fact.amount.toString(10),
      });
      db.prepare(`
        INSERT INTO inventory_adjustments(
          id, document_no, source_kind, opname_line_id, item_id, location_id, qty_scaled,
          unit_cost_minor, amount_minor, reason_code, note, movement_id, journal_id, journal_state,
          approval_id, actor_user_id, actor_device_id, actor_session_id, created_at, idempotency_key, payload_hash
        ) VALUES (?, ?, 'stock_opname', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        adjustmentId,
        documentNo,
        fact.line.id,
        fact.line.item_id,
        current.session.location_id,
        fact.variance,
        fact.cost,
        fact.amount,
        fact.line.reason_code,
        input.reason,
        movementId,
        journal?.journalId ?? null,
        journal === null ? 'not_required_zero_value' : 'posted',
        consumed.id,
        actor.userId,
        actor.deviceId,
        actor.sessionId,
        timestamp,
        lineKey,
        adjustmentPayloadHash,
      );
      db.prepare("UPDATE stock_opname_lines SET state = 'posted', version = version + 1, updated_at = ? WHERE id = ?").run(timestamp, fact.line.id);
      adjustments.push({
        adjustmentId,
        documentNo,
        lineId: fact.line.id,
        itemId: fact.line.item_id,
        varianceQty: formatQuantityString(quantityFromUnits(fact.variance)),
        unitCostMinor: fact.cost.toString(10),
        amountMinor: fact.amount.toString(10),
        movementId,
        journalId: journal?.journalId ?? null,
        journalState: journal === null ? 'not_required_zero_value' : 'posted',
      });
    }
    const updated = db.prepare(`
      UPDATE stock_opname_sessions
      SET status = 'posted', version = version + 1, posted_at = ?, posting_idempotency_key = ?, updated_at = ?
      WHERE id = ? AND version = ? AND status = 'approved'
    `).run(timestamp, input.idempotencyKey, timestamp, input.sessionId, input.expectedSessionVersion);
    if (Number(updated.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    writeAuditEvent(db, {
      actor,
      action: 'inventory.opname.posted',
      objectType: 'stock_opname_session',
      objectId: input.sessionId,
      outcome: 'success',
      approvalId: consumed.id,
      after: {
        documentNo: current.session.document_no,
        adjustmentCount: adjustments.length,
        totalAbsoluteVarianceMinor: current.approvalPayload.totalAbsoluteVarianceMinor,
        reviewPayloadHash: current.reviewPayloadHash,
      },
    });
    return {
      sessionId: input.sessionId,
      documentNo: current.session.document_no,
      status: 'posted',
      version: input.expectedSessionVersion + 1,
      adjustments,
    };
  });
}
