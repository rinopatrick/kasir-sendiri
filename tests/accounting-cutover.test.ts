import test from 'node:test';
import assert from 'node:assert/strict';
import { approveOpeningBalanceBatch, createOpeningBalanceBatch, postOpeningBalanceBatch } from '../src/accounting/cutover.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
  const approver = seedIdentityActor(db, { userId: 'approver-user', roleKey: 'owner', locationId: 1 });
  const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner', roleKey: 'owner', isRemote: true });
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES (?, 'remote.admin', 'deny', 'test remote restriction without remote admin escape', ?)
  `).run(remoteOwner.userId, remoteOwner.userId);
  db.prepare("INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU1', 'Item Satu', 1000)").run();
  db.prepare("INSERT INTO accounting_counterparties(id, type, display_name, active, created_by) VALUES ('sup-1', 'supplier', 'Supplier Satu', 1, 'test')").run();
  db.prepare("INSERT INTO banks(id, name, kind, active) VALUES (1, 'Bank Utama', 'bank', 1)").run();
  return { db, owner, approver, cashier, remoteOwner };
}

function openingInput(overrides: Record<string, unknown> = {}) {
  return {
    cutoverDate: '2026-12-01',
    source: 'legacy_evidence',
    evidenceSummary: 'stock opname dan invoice supplier terlampir',
    idempotencyKey: 'opening-batch-1',
    lines: [
      {
        accountCode: '1200', debitMinor: 100000n,
        dimensions: { itemId: 1, locationId: 1 }, evidenceRef: 'opname-2026-12-01',
      },
      {
        accountCode: '2000', creditMinor: 40000n,
        dimensions: { counterpartyType: 'supplier', counterpartyId: 'sup-1', originLocationId: 1 },
        evidenceRef: 'supplier-invoice-001',
      },
    ],
    ...overrides,
  };
}

function batchLineCounts(db: ReturnType<typeof openIdentityTestDb>) {
  return {
    batches: Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_opening_balance_batches').get() as { count: number }).count),
    lines: Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_opening_balance_lines').get() as { count: number }).count),
    journals: Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count),
  };
}

function journalRows(db: ReturnType<typeof openIdentityTestDb>, journalId: string) {
  return db.prepare(`
    SELECT a.code, l.debit_minor AS debit, l.credit_minor AS credit, l.counterparty_id AS counterpartyId,
      l.item_id AS itemId, l.location_id AS locationId, l.origin_location_id AS originLocationId
    FROM accounting_journal_lines l JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.journal_id = ? ORDER BY l.line_no
  `).all(journalId) as Array<Record<string, unknown>>;
}

test('balanced evidence batch moves draft approved posted and automatic 3900 offset posts one exact immutable journal', () => {
  const { db, owner } = fixture();
  const batch = createOpeningBalanceBatch(db, owner, openingInput());
  assert.equal(batch.status, 'draft');
  assert.equal(approveOpeningBalanceBatch(db, owner, batch.id).status, 'approved');
  const posted = postOpeningBalanceBatch(db, owner, batch.id, 'opening-post-1');
  assert.equal(posted.replay, false);
  assert.deepEqual(journalRows(db, posted.journalId).map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 100000, 0],
    ['2000', 0, 40000],
    ['3900', 0, 60000],
  ]);
  const stored = db.prepare('SELECT status, journal_id AS journalId, approved_by AS approvedBy FROM accounting_opening_balance_batches WHERE id = ?').get(batch.id) as Record<string, unknown>;
  assert.deepEqual([stored.status, stored.journalId, stored.approvedBy], ['posted', posted.journalId, owner.userId]);
  const replay = postOpeningBalanceBatch(db, owner, batch.id, 'opening-post-1');
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, posted.journalId);
  assert.equal(batchLineCounts(db).journals, 1);
  assert.throws(() => db.prepare("UPDATE accounting_opening_balance_lines SET evidence_ref = 'changed' WHERE batch_id = ?").run(batch.id), /immutable/);
  const auditActions = (db.prepare("SELECT action FROM audit_events WHERE action LIKE 'accounting.opening_balance.%' ORDER BY rowid").all() as Array<{ action: string }>).map((row) => row.action);
  assert.deepEqual(auditActions, ['accounting.opening_balance.created', 'accounting.opening_balance.approved', 'accounting.opening_balance.posted']);
});

test('unbalanced explicit offset missing evidence and unknown cash bank evidence are rejected before side effects', () => {
  const { db, owner } = fixture();
  assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({
    idempotencyKey: 'bad-unbalanced',
    lines: [
      { accountCode: '1200', debitMinor: 100000n, dimensions: { itemId: 1, locationId: 1 }, evidenceRef: 'opname' },
      { accountCode: '3900', creditMinor: 50000n, dimensions: {}, evidenceRef: 'offset' },
    ],
  })), /balanced/);
  assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({
    idempotencyKey: 'bad-evidence',
    lines: [{ accountCode: '1200', debitMinor: 1000n, dimensions: { itemId: 1, locationId: 1 }, evidenceRef: ' ' }],
  })), /evidenceRef/);
  for (const accountCode of ['1000', '1010']) {
    assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({
      idempotencyKey: `unknown-${accountCode}`,
      lines: [{
        accountCode, debitMinor: 1000n,
        dimensions: accountCode === '1000' ? { locationId: 1 } : { bankId: 1, locationId: 1 },
        evidenceRef: 'unknown',
      }],
    })), /unknown settlement|evidence/i);
  }
  assert.deepEqual(batchLineCounts(db), { batches: 0, lines: 0, journals: 0 });
});

test('control account dimensions are validated exactly and inactive or missing counterparty cannot post', () => {
  const { db, owner } = fixture();
  const cases: Array<Record<string, unknown>> = [
    { accountCode: '1200', debitMinor: 1000n, dimensions: { locationId: 1 }, evidenceRef: 'opname' },
    { accountCode: '1100', debitMinor: 1000n, dimensions: { counterpartyType: 'customer', counterpartyId: 'cust-missing', originLocationId: 1 }, evidenceRef: 'invoice' },
    { accountCode: '1010', debitMinor: 1000n, dimensions: { locationId: 1 }, evidenceRef: 'bank-statement' },
    { accountCode: '1020', debitMinor: 1000n, dimensions: { paymentChannelCode: 'qris', locationId: 1 }, evidenceRef: 'provider-export' },
  ];
  cases.forEach((line, index) => {
    assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({ idempotencyKey: `bad-dim-${index}`, lines: [line] })), /dimension|counterparty/i);
  });
  assert.deepEqual(batchLineCounts(db), { batches: 0, lines: 0, journals: 0 });
});

test('permission and remote restriction are enforced for create approve and post', () => {
  const { db, owner, cashier, remoteOwner } = fixture();
  assert.throws(() => createOpeningBalanceBatch(db, cashier, openingInput()), /access denied/);
  assert.throws(() => createOpeningBalanceBatch(db, remoteOwner, openingInput()), /access denied/);
  const batch = createOpeningBalanceBatch(db, owner, openingInput());
  assert.throws(() => approveOpeningBalanceBatch(db, cashier, batch.id), /access denied/);
  assert.throws(() => postOpeningBalanceBatch(db, cashier, batch.id, 'denied-post'), /access denied/);
  assert.equal((db.prepare('SELECT status FROM accounting_opening_balance_batches WHERE id = ?').get(batch.id) as { status: string }).status, 'draft');
  assert.equal(batchLineCounts(db).journals, 0);
});

test('identity require-approval policy forces four-eyes approval consume exactly once before batch approval', () => {
  const { db, owner, approver, cashier } = fixture();
  const batch = createOpeningBalanceBatch(db, owner, openingInput());
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, requires_approval, active, created_by)
    VALUES ('pol-cutover-test', 'accounting.cutover.post', 'global', 1, 1, 'owner-user')
  `).run();
  assert.throws(() => approveOpeningBalanceBatch(db, owner, batch.id), /approval required/);
  const payload = {
    actionType: 'accounting.cutover.post',
    batchId: batch.id,
    cutoverDate: '2026-12-01',
    locationId: 1,
    totalDebitMinor: '100000',
  };
  const approval = requestApproval(db, cashier, {
    actionType: 'accounting.cutover.post',
    payload,
    reason: 'opening balance evidence reviewed',
  });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'approved');
  const approved = approveOpeningBalanceBatch(db, owner, batch.id, { approvalId: approval.id, code: decision.code! });
  assert.equal(approved.status, 'approved');
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(approval.id) as { status: string }).status, 'consumed');
  const posted = postOpeningBalanceBatch(db, owner, batch.id, 'opening-post-approved');
  assert.ok(posted.journalId);
});

test('invalid state transitions and conflicting create idempotency fail closed', () => {
  const { db, owner } = fixture();
  const batch = createOpeningBalanceBatch(db, owner, openingInput());
  assert.throws(() => postOpeningBalanceBatch(db, owner, batch.id, 'post-before-approve'), /approved/);
  const replay = createOpeningBalanceBatch(db, owner, openingInput());
  assert.equal(replay.id, batch.id);
  assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({ evidenceSummary: 'different evidence' })), /idempotency/);
  approveOpeningBalanceBatch(db, owner, batch.id);
  assert.throws(() => approveOpeningBalanceBatch(db, owner, batch.id), /draft|state/);
});

test('opening balance active rule set uses the approved whitelist and P&L accounts are rejected before side effects', () => {
  const { db, owner } = fixture();
  const activeRule = db.prepare(`
    SELECT id, version, status FROM accounting_posting_rule_sets
    WHERE source_type = 'opening_balance' AND status = 'active'
  `).get() as { id: string; version: number; status: string };
  assert.equal(activeRule.id, 'rules-opening-balance-v2');
  assert.equal(activeRule.version, 2);
  const slots = (db.prepare(`
    SELECT slot FROM accounting_posting_rule_lines WHERE rule_set_id = ? ORDER BY slot
  `).all(activeRule.id) as Array<{ slot: string }>).map((row) => row.slot);
  assert.ok(slots.includes('opening.offset'));
  assert.ok(slots.includes('opening.account.3900'));
  for (const pnl of ['4000', '4100', '5000', '5100', '5200', '5300']) {
    assert.equal(slots.includes(`opening.account.${pnl}`), false, `P&L slot ${pnl} must not be opening-postable`);
    assert.throws(() => createOpeningBalanceBatch(db, owner, openingInput({
      idempotencyKey: `bad-pnl-${pnl}`,
      lines: [{ accountCode: pnl, debitMinor: 1000n, dimensions: {}, evidenceRef: `bad-pnl-${pnl}` }],
    })), /opening balance account is not allowed|neraca|balance sheet/i);
  }
  assert.deepEqual(batchLineCounts(db), { batches: 0, lines: 0, journals: 0 });
});
