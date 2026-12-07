import test from 'node:test';
import assert from 'node:assert/strict';
import { decideDrawerVariance, listDrawerVarianceExceptions, reconcileCashSessionJournal } from '../src/accounting/drawer-reconciliation.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
  const approver = seedIdentityActor(db, { userId: 'approver-user', roleKey: 'owner', locationId: 1 });
  const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner', roleKey: 'owner', isRemote: true });
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES (?, 'remote.admin', 'deny', 'test remote restriction without remote admin escape', ?)
  `).run(remoteOwner.userId, remoteOwner.userId);
  const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  return { db, owner, approver, remoteOwner, cashier };
}

function closedSession(db: ReturnType<typeof openIdentityTestDb>, difference: number, suffix = '1'): number {
  const result = db.prepare(`
    INSERT INTO cash_sessions(
      location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash,
      difference, closed_by, device_id, open_idempotency_key, close_idempotency_key
    ) VALUES (1, 'cashier-user', 100, '2026-12-06T08:00:00.000Z', '2026-12-06T18:00:00.000Z', 100, ?, ?, 'cashier-user', 'dev', ?, ?)
  `).run(100 + difference, difference, `open-${suffix}`, `close-${suffix}`);
  return Number(result.lastInsertRowid);
}

function decisionInput(cashSessionId: number, overrides: Record<string, unknown> = {}) {
  return {
    cashSessionId,
    decision: 'accept_short' as const,
    reason: 'selisih kas diverifikasi pemilik',
    idempotencyKey: `drawer-decision-${cashSessionId}`,
    ...overrides,
  };
}

function lines(db: ReturnType<typeof openIdentityTestDb>, journalId: string) {
  return db.prepare(`
    SELECT a.code, l.debit_minor AS debit, l.credit_minor AS credit, l.location_id AS locationId, l.cash_session_id AS cashSessionId
    FROM accounting_journal_lines l JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.journal_id = ? ORDER BY l.line_no
  `).all(journalId) as Array<Record<string, unknown>>;
}

test('closed drawer variance is listed and accept_short posts exact short journal and audit', () => {
  const { db, owner } = fixture();
  const sessionId = closedSession(db, -12.34);
  const exceptions = listDrawerVarianceExceptions(db, owner, { locationId: 1 });
  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].cashSessionId, sessionId);
  assert.equal(exceptions[0].varianceMinor, '-1234');

  const result = decideDrawerVariance(db, owner, decisionInput(sessionId));
  assert.ok(result.decisionId);
  assert.ok(result.journalId);
  assert.deepEqual(lines(db, result.journalId!).map((row) => [row.code, Number(row.debit), Number(row.credit), row.locationId, row.cashSessionId]), [
    ['5300', 1234, 0, 1, sessionId],
    ['1000', 0, 1234, 1, sessionId],
  ]);
  const decision = db.prepare('SELECT variance_minor AS variance, status, journal_id AS journalId FROM accounting_drawer_variance_decisions WHERE id = ?').get(result.decisionId) as Record<string, unknown>;
  assert.deepEqual([Number(decision.variance), decision.status, decision.journalId], [-1234, 'active', result.journalId]);
  const audit = db.prepare("SELECT object_id AS objectId, after_json FROM audit_events WHERE action = 'accounting.drawer_variance.decided'").get() as { objectId: string; after_json: string };
  assert.equal(audit.objectId, String(sessionId));
  assert.ok(audit.after_json.includes('"varianceMinor":"-1234"'));
  assert.equal(listDrawerVarianceExceptions(db, owner, { locationId: 1 }).length, 0);
});

test('null-location backoffice reads all accessible drawer exceptions without a location filter', () => {
  const { db, owner } = fixture();
  const sessionId = closedSession(db, -12.34);
  const exceptions = listDrawerVarianceExceptions(db, owner, {});
  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].cashSessionId, sessionId);
  assert.equal(exceptions[0].locationId, 1);
});

test('accept_over posts inverse journal and sign validation rejects mismatched decisions exactly', () => {
  const { db, owner } = fixture();
  const overSession = closedSession(db, 5.67, 'over');
  const over = decideDrawerVariance(db, owner, decisionInput(overSession, { decision: 'accept_over' }));
  assert.deepEqual(lines(db, over.journalId!).map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1000', 567, 0],
    ['5300', 0, 567],
  ]);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(overSession, { decision: 'accept_short', idempotencyKey: 'wrong-sign-1' })), /already decided|sign/);

  const shortSession = closedSession(db, -1, 'short-sign');
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(shortSession, { decision: 'accept_over' })), /sign/);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(shortSession, { decision: 'no_variance' })), /sign/);
  const zeroSession = closedSession(db, 0, 'zero');
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(zeroSession, { decision: 'accept_short' })), /sign/);
  const zero = decideDrawerVariance(db, owner, decisionInput(zeroSession, { decision: 'no_variance' }));
  assert.equal(zero.journalId, null);
});

test('active duplicate is rejected while explicit supersede chain atomically supersedes old decision and writes correction evidence', () => {
  const { db, owner } = fixture();
  const sessionId = closedSession(db, -12.34);
  const first = decideDrawerVariance(db, owner, decisionInput(sessionId));
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(sessionId, { idempotencyKey: 'duplicate-active' })), /already decided/);

  const second = decideDrawerVariance(db, owner, decisionInput(sessionId, {
    idempotencyKey: 'supersede-decision',
    reason: 'alasan keputusan pertama dikoreksi oleh evidence baru',
    supersedesDecisionId: first.decisionId,
  }));
  const rows = db.prepare('SELECT id, status, supersedes_decision_id AS supersedes, journal_id AS journalId FROM accounting_drawer_variance_decisions WHERE cash_session_id = ? ORDER BY created_at, rowid')
    .all(sessionId) as Array<Record<string, unknown>>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, 'superseded');
  assert.equal(rows[1].status, 'active');
  assert.equal(rows[1].supersedes, first.decisionId);
  assert.ok(rows[1].journalId);
  const reversalCount = db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE reversal_of = ?').get(first.journalId) as { count: number };
  assert.equal(Number(reversalCount.count), 1);
  const correction = db.prepare('SELECT correction_of AS correctionOf FROM accounting_journal_entries WHERE id = ?').get(second.journalId) as { correctionOf: string | null };
  assert.equal(correction.correctionOf, first.journalId);
  assert.equal(second.journalId, rows[1].journalId);
});

test('permission remote approval policy and replay semantics are fail closed and atomic', () => {
  const { db, owner, approver, remoteOwner, cashier } = fixture();
  const sessionId = closedSession(db, -12.34);
  assert.throws(() => decideDrawerVariance(db, cashier, decisionInput(sessionId)), /access denied/);
  assert.throws(() => decideDrawerVariance(db, remoteOwner, decisionInput(sessionId)), /access denied/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 0);

  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, requires_approval, active, created_by)
    VALUES ('pol-drawer-test', 'accounting.drawer_variance_decision', 'global', 1, 1, 'owner-user')
  `).run();
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(sessionId)), /approval required/);

  const payload = {
    drawerId: sessionId,
    locationId: 1,
    varianceMinor: '-1234',
    decision: 'accept_short',
    reason: 'selisih kas diverifikasi pemilik',
  };
  const approval = requestApproval(db, cashier, {
    actionType: 'accounting.drawer_variance_decision',
    payload,
    reason: 'selisih kas diverifikasi pemilik',
  });
  const decided = decideApproval(db, approver, approval.id, 'approve', 'approved');
  const result = decideDrawerVariance(db, owner, decisionInput(sessionId, {
    approval: { approvalId: approval.id, code: decided.code! },
  }));
  assert.ok(result.journalId);
  const replay = decideDrawerVariance(db, owner, decisionInput(sessionId));
  assert.equal(replay.decisionId, result.decisionId);
  assert.equal(replay.journalId, result.journalId);
  assert.equal((db.prepare("SELECT status FROM approvals WHERE id = ?").get(approval.id) as { status: string }).status, 'consumed');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 1);
});

test('invalid reason unclosed drawer malformed stored money and unknown supersede target fail before side effects', () => {
  const { db, owner } = fixture();
  const sessionId = closedSession(db, -12.34);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(sessionId, { reason: ' ' })), /reason/);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(sessionId, { supersedesDecisionId: 'missing' })), /supersede/);
  db.prepare("INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1, 'cashier-user', 100, 'dev', 'open-unclosed')").run();
  const openId = Number((db.prepare("SELECT id FROM cash_sessions WHERE open_idempotency_key = 'open-unclosed'").get() as { id: number }).id);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(openId)), /closed/);
  db.exec('DROP TRIGGER cash_sessions_closed_immutable');
  db.prepare('UPDATE cash_sessions SET difference = 0.0000001 WHERE id = ?').run(sessionId);
  assert.throws(() => decideDrawerVariance(db, owner, decisionInput(sessionId, { decision: 'no_variance' })), /sign|exact/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 0);
});


test('drawer variance journals are explicit reconciling items rather than operational cash mismatches', () => {
  const { db, owner } = fixture();
  const sessionId = closedSession(db, -12.34, 'recon-variance');
  const before = reconcileCashSessionJournal(db, sessionId);
  assert.equal(before.status, 'matched');
  assert.equal(before.operationalMovementMinor, '0');
  assert.equal(before.journalCashNetMinor, '0');

  decideDrawerVariance(db, owner, decisionInput(sessionId, { idempotencyKey: 'drawer-decision-recon-variance' }));
  const after = reconcileCashSessionJournal(db, sessionId);
  assert.equal(after.status, 'matched');
  assert.equal(after.journalCashNetMinor, '-1234');
  assert.equal(after.varianceCashNetMinor, '-1234');
  assert.equal(after.operationalJournalCashNetMinor, '0');
  assert.equal(after.discrepancyMinor, '0');
  assert.deepEqual(after.discrepancies, []);
});
