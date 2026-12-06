import test from 'node:test';
import assert from 'node:assert/strict';
import { getChannelCustody, postSettlementEvidence, upsertChannelCustody } from '../src/accounting/custody.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
  const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner', roleKey: 'owner', isRemote: true });
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES (?, 'remote.admin', 'deny', 'test remote restriction without remote admin escape', ?)
  `).run(remoteOwner.userId, remoteOwner.userId);
  const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  db.prepare("INSERT INTO banks(id, name, kind, active) VALUES (1, 'Bank Utama', 'bank', 1)").run();
  return { db, owner, remoteOwner, cashier };
}

function settlementInput(overrides: Record<string, unknown> = {}) {
  return {
    evidenceRef: 'qris-settle-001',
    channelCode: 'qris',
    bankId: 1,
    locationId: 1,
    grossMinor: 100000n,
    feeMinor: 2500n,
    netMinor: 97500n,
    settledAt: '2026-12-06T10:00:00.000Z',
    source: 'manual_evidence' as const,
    idempotencyKey: 'settle-evidence-1',
    ...overrides,
  };
}

function journalLines(db: ReturnType<typeof openIdentityTestDb>, journalId: string) {
  return db.prepare(`
    SELECT a.code, l.debit_minor AS debit, l.credit_minor AS credit, l.payment_channel_code AS channelCode, l.bank_id AS bankId, l.location_id AS locationId
    FROM accounting_journal_lines l JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.journal_id = ? ORDER BY l.line_no
  `).all(journalId) as Array<Record<string, unknown>>;
}

test('default custody seed is conservative cash drawer and provider custody', () => {
  const { db } = fixture();
  assert.equal(getChannelCustody(db, 'cash').custody, 'cash_drawer');
  assert.equal(getChannelCustody(db, 'qris').custody, 'provider_custody');
  assert.equal(getChannelCustody(db, 'transfer_debit').custody, 'provider_custody');
});

test('owner can version custody mapping atomically with old-to-new audit while cashier and remote are denied', () => {
  const { db, owner, remoteOwner, cashier } = fixture();
  assert.throws(() => upsertChannelCustody(db, cashier, {
    channelCode: 'qris', custody: 'bank_direct', bankId: 1, reason: 'bank terverifikasi',
  }), /access denied/);
  assert.throws(() => upsertChannelCustody(db, remoteOwner, {
    channelCode: 'qris', custody: 'bank_direct', bankId: 1, reason: 'bank terverifikasi',
  }), /access denied/);

  const before = getChannelCustody(db, 'qris');
  const after = upsertChannelCustody(db, owner, {
    channelCode: 'qris', custody: 'bank_direct', bankId: 1, reason: 'bank terverifikasi',
  });
  assert.equal(after.custody, 'bank_direct');
  assert.equal(after.bankId, 1);
  const versions = db.prepare('SELECT custody, active FROM accounting_channel_custody_versions WHERE channel_code = ? ORDER BY created_at, rowid').all('qris') as Array<{ custody: string; active: number }>;
  assert.equal(versions.length, 2);
  assert.deepEqual(versions.map((row) => row.active), [0, 1]);
  const audit = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'accounting.custody.upsert'").get() as { before_json: string; after_json: string };
  assert.ok(audit.before_json.includes(before.custody));
  assert.ok(audit.after_json.includes('bank_direct'));
  assert.equal(getChannelCustody(db, 'qris').custody, 'bank_direct');
});

test('settlement evidence posts automatic clearing journal exact net fee and gross', () => {
  const { db, owner } = fixture();
  const result = postSettlementEvidence(db, owner, settlementInput());
  assert.ok(result.evidenceId);
  assert.ok(result.journalId);
  assert.deepEqual(journalLines(db, result.journalId).map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1010', 97500, 0],
    ['5200', 2500, 0],
    ['1020', 0, 100000],
  ]);
  const evidence = db.prepare('SELECT evidence_ref, gross_minor AS gross, fee_minor AS fee, net_minor AS net, journal_id AS journalId FROM accounting_settlement_evidence WHERE id = ?')
    .get(result.evidenceId) as Record<string, unknown>;
  assert.deepEqual([evidence.evidence_ref, Number(evidence.gross), Number(evidence.fee), Number(evidence.net), evidence.journalId], ['qris-settle-001', 100000, 2500, 97500, result.journalId]);
  const audit = db.prepare("SELECT action, after_json FROM audit_events WHERE action = 'accounting.settlement_evidence.posted'").get() as { after_json: string };
  assert.ok(audit.after_json.includes('"grossMinor":"100000"'));
});

test('duplicate settlement evidence replay is idempotent and conflicting reuse is rejected', () => {
  const { db, owner } = fixture();
  const first = postSettlementEvidence(db, owner, settlementInput());
  const replay = postSettlementEvidence(db, owner, settlementInput());
  assert.deepEqual(replay, first);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_settlement_evidence').get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'settlement'").get() as { count: number }).count, 1);
  assert.throws(() => postSettlementEvidence(db, owner, settlementInput({ grossMinor: 100001n, netMinor: 97501n })), /idempotency key conflict/);
  assert.throws(() => postSettlementEvidence(db, owner, settlementInput({ idempotencyKey: 'settle-evidence-2' })), /evidence reference already exists/);
});

test('invalid settlement equation permission and remote access hard-fail before evidence or journal side effects', () => {
  const { db, owner, remoteOwner, cashier } = fixture();
  assert.throws(() => postSettlementEvidence(db, owner, settlementInput({ feeMinor: 1n })), /gross.*net.*fee/i);
  assert.throws(() => postSettlementEvidence(db, cashier, settlementInput({ idempotencyKey: 'cashier-denied' })), /access denied/);
  assert.throws(() => postSettlementEvidence(db, remoteOwner, settlementInput({ idempotencyKey: 'remote-denied' })), /access denied/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_settlement_evidence').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'settlement'").get() as { count: number }).count, 0);
});
