import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { rupiahToMinorUnits } from './money.ts';
import { postBusinessDocument, readJournalEntry } from './journal-service.ts';
import type { JournalLineInput, PostedJournalResult } from './types.ts';
import { transacted } from '../posting.ts';

export interface DrawerVarianceDecisionInput {
  cashSessionId: number;
  decision: 'accept_short' | 'accept_over' | 'no_variance';
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
  supersedesDecisionId?: string;
}

export interface DrawerVarianceDecisionResult {
  decisionId: string;
  journalId: string | null;
  replay: boolean;
}

interface SessionRow {
  id: number;
  location_id: number;
  closed_at: string | null;
  difference: number | null;
}

interface DecisionRow {
  id: string;
  cash_session_id: number;
  decision: string;
  variance_minor: bigint | number | string;
  journal_id: string | null;
  status: string;
}

const ACTION_TYPE = 'accounting.drawer_variance_decision';

function text(value: unknown, name: string, max = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
  return value.trim();
}

function assertAccess(db: DatabaseSync, actor: ActorContext, key: string, locationId: number): void {
  if (!requireCapability(db, actor, key, { locationId }).allowed) throw new Error('access denied');
}

function session(db: DatabaseSync, cashSessionId: number): SessionRow {
  if (!Number.isSafeInteger(cashSessionId) || cashSessionId <= 0) throw new TypeError('cash session id invalid');
  const row = db.prepare('SELECT id, location_id, closed_at, difference FROM cash_sessions WHERE id = ?').get(cashSessionId) as SessionRow | undefined;
  if (!row) throw new Error('drawer session not found');
  if (row.closed_at === null || row.difference === null) throw new Error('drawer session is not closed with recorded variance');
  return row;
}

function activeDecision(db: DatabaseSync, cashSessionId: number): DecisionRow | undefined {
  return db.prepare("SELECT id, cash_session_id, decision, variance_minor, journal_id, status FROM accounting_drawer_variance_decisions WHERE cash_session_id = ? AND status = 'active'").get(cashSessionId) as DecisionRow | undefined;
}

function signMatches(decision: DrawerVarianceDecisionInput['decision'], varianceMinor: bigint): boolean {
  if (decision === 'accept_short') return varianceMinor < 0n;
  if (decision === 'accept_over') return varianceMinor > 0n;
  return varianceMinor === 0n;
}

function decisionLines(decision: DrawerVarianceDecisionInput['decision'], amount: bigint, sessionRow: SessionRow): JournalLineInput[] {
  const dimensions = { locationId: sessionRow.location_id, cashSessionId: sessionRow.id, transferReference: `drawer:${sessionRow.id}` };
  if (decision === 'accept_short') return [
    { accountSlot: 'drawer.variance', debitMinor: amount, dimensions, memo: 'Accepted cash drawer shortage' },
    { accountSlot: 'drawer.cash', creditMinor: amount, dimensions, memo: 'Cash drawer short variance' },
  ];
  return [
    { accountSlot: 'drawer.cash', debitMinor: amount, dimensions, memo: 'Cash drawer over variance' },
    { accountSlot: 'drawer.variance', creditMinor: amount, dimensions, memo: 'Accepted cash drawer overage' },
  ];
}

function inverseLines(lines: JournalLineInput[]): JournalLineInput[] {
  return lines.map((line) => ({
    accountSlot: line.accountSlot,
    ...(line.creditMinor ? { debitMinor: line.creditMinor } : {}),
    ...(line.debitMinor ? { creditMinor: line.debitMinor } : {}),
    dimensions: line.dimensions,
    memo: line.memo,
  }));
}

function journalInput(actor: ActorContext, cashSessionId: number, key: string, lines: JournalLineInput[], reason: string, links: { reversalOf?: string; correctionOf?: string } = {}) {
  return {
    sourceType: 'drawer_variance',
    sourceId: `drawer:${cashSessionId}`,
    sourceEventVersion: links.reversalOf === undefined && links.correctionOf === undefined ? 1 : 2,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: key,
    actor,
    payload: { cashSessionId, reason, ...links },
    lines,
    reason,
    ...links,
  };
}

function approvalPayload(sessionRow: SessionRow, varianceMinor: bigint, input: DrawerVarianceDecisionInput): Record<string, unknown> {
  return {
    drawerId: input.cashSessionId,
    locationId: sessionRow.location_id,
    varianceMinor: varianceMinor.toString(10),
    decision: input.decision,
    reason: input.reason.trim(),
  };
}

function prepareApproval(db: DatabaseSync, actor: ActorContext, sessionRow: SessionRow, varianceMinor: bigint, input: DrawerVarianceDecisionInput): ApprovalConsumeInput | null {
  const amount = varianceMinor < 0n ? -varianceMinor : varianceMinor;
  const capped = amount > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(amount);
  const policy = evaluateActionPolicy(db, actor, ACTION_TYPE, { locationId: sessionRow.location_id, amountMinor: capped });
  if (policy.decision === 'deny') throw new Error('drawer variance decision denied by policy');
  if (policy.decision === 'require-approval' && input.approval === undefined) throw new Error('approval required');
  if (input.approval === undefined) return null;
  if (db.isTransaction) throw new Error('approval preflight must run outside caller transaction');
  const consumeInput: ApprovalConsumeInput = {
    approvalId: input.approval.approvalId,
    code: input.approval.code,
    actionType: ACTION_TYPE,
    payload: approvalPayload(sessionRow, varianceMinor, input),
    actor,
    idempotencyKey: `drawer-approval-consume:${input.idempotencyKey}`,
  };
  validateApprovalForConsumption(db, consumeInput);
  return consumeInput;
}

export function listDrawerVarianceExceptions(db: DatabaseSync, actor: ActorContext, filter: { locationId?: number } = {}): Array<Record<string, unknown>> {
  const locationId = filter.locationId ?? actor.locationId;
  if (typeof locationId !== 'number') throw new Error('location is required');
  assertAccess(db, actor, 'accounting.reconciliation.read', locationId);
  return db.prepare(`
    SELECT cs.id AS cashSessionId, cs.location_id AS locationId, cs.expected_cash AS expectedCash, cs.counted_cash AS countedCash, cs.difference AS difference, cs.closed_at AS closedAt
    FROM cash_sessions cs
    WHERE cs.closed_at IS NOT NULL AND cs.difference IS NOT NULL AND cs.difference <> 0 AND cs.location_id = ?
      AND NOT EXISTS (SELECT 1 FROM accounting_drawer_variance_decisions d WHERE d.cash_session_id = cs.id AND d.status = 'active')
    ORDER BY cs.closed_at, cs.id
  `).all(locationId) as Array<Record<string, unknown>>;
}

function insertDecision(db: DatabaseSync, input: DrawerVarianceDecisionInput, varianceMinor: bigint, journalId: string | null, actor: ActorContext, supersedesDecisionId: string | null): string {
  const id = `dvd_${randomUUID()}`;
  db.prepare(`
    INSERT INTO accounting_drawer_variance_decisions(id, cash_session_id, decision, variance_minor, reason, actor_user_id, approval_id, journal_id, supersedes_decision_id, idempotency_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.cashSessionId, input.decision, varianceMinor, input.reason.trim(), actor.userId, input.approval?.approvalId ?? null, journalId, supersedesDecisionId, input.idempotencyKey);
  return id;
}

export function decideDrawerVariance(db: DatabaseSync, actor: ActorContext, input: DrawerVarianceDecisionInput): DrawerVarianceDecisionResult {
  if (typeof input !== 'object' || input === null) throw new TypeError('drawer variance decision input must be object');
  input.reason = text(input.reason, 'reason');
  text(input.idempotencyKey, 'idempotency key', 200);
  const sessionRow = session(db, input.cashSessionId);
  assertAccess(db, actor, 'accounting.reconciliation.decide', sessionRow.location_id);
  const varianceMinor = rupiahToMinorUnits(sessionRow.difference!);
  if (!signMatches(input.decision, varianceMinor)) throw new Error('decision sign incompatible with recorded variance');
  const existingKey = db.prepare('SELECT id, journal_id FROM accounting_drawer_variance_decisions WHERE idempotency_key = ?').get(input.idempotencyKey) as { id: string; journal_id: string | null } | undefined;
  if (existingKey) return { decisionId: existingKey.id, journalId: existingKey.journal_id, replay: true };
  const approval = prepareApproval(db, actor, sessionRow, varianceMinor, input);

  return transacted(db, () => {
    const currentActive = activeDecision(db, input.cashSessionId);
    const superseding = input.supersedesDecisionId !== undefined;
    if (currentActive && !superseding) throw new Error('active decision already exists for drawer session');
    if (superseding && (!currentActive || currentActive.id !== input.supersedesDecisionId)) throw new Error('superseded decision is not active for drawer session');
    const amount = varianceMinor < 0n ? -varianceMinor : varianceMinor;
    let journalId: string | null = null;
    if (input.decision !== 'no_variance') {
      const lines = decisionLines(input.decision, amount, sessionRow);
      let posted: PostedJournalResult;
      if (superseding && currentActive?.journal_id) {
        const original = readJournalEntry(db, actor, currentActive.journal_id);
        const reversalLines = inverseLines(original.lines.map((line) => ({
          accountSlot: line.accountSlot!, debitMinor: line.debitMinor, creditMinor: line.creditMinor,
          dimensions: line.dimensions, memo: line.memo ?? undefined,
        })));
        postBusinessDocument(db, journalInput(actor, input.cashSessionId, `${input.idempotencyKey}:reversal`, reversalLines, input.reason, { reversalOf: currentActive.journal_id }));
        posted = postBusinessDocument(db, journalInput(actor, input.cashSessionId, `${input.idempotencyKey}:correction`, lines, input.reason, { correctionOf: currentActive.journal_id }));
      } else {
        posted = postBusinessDocument(db, journalInput(actor, input.cashSessionId, input.idempotencyKey, lines, input.reason));
      }
      journalId = posted.journalId;
    }
    if (superseding) {
      const changed = db.prepare("UPDATE accounting_drawer_variance_decisions SET status = 'superseded' WHERE id = ? AND status = 'active'").run(input.supersedesDecisionId!);
      if (Number(changed.changes) !== 1) throw new Error('superseded decision transition failed');
    }
    const decisionId = insertDecision(db, input, varianceMinor, journalId, actor, superseding ? input.supersedesDecisionId! : null);
    if (approval !== null) consumeApproval(db, approval);
    writeAuditEvent(db, {
      actor, action: 'accounting.drawer_variance.decided', objectType: 'cash_session', objectId: String(input.cashSessionId), outcome: 'success', approvalId: input.approval?.approvalId,
      after: { drawerId: input.cashSessionId, journalId, decision: input.decision, varianceMinor: varianceMinor.toString(10), locationId: sessionRow.location_id, decisionId, supersedesDecisionId: input.supersedesDecisionId ?? null },
    });
    return { decisionId, journalId, replay: false };
  });
}
