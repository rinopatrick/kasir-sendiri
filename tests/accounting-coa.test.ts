import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccount, createPostingRuleSet, listAccounts, setAccountActive } from '../src/accounting/coa.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
  const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  return { db, owner, cashier };
}

test('cashier is default-denied accounting COA read and manage', () => {
  const { db, cashier } = fixture();
  assert.throws(() => listAccounts(db, cashier), /access denied/);
  assert.throws(() => createAccount(db, cashier, {
    code: '6100', name: 'Biaya Operasional', type: 'expense', normalBalance: 'debit', reason: 'testing',
  }), /access denied/);
});

test('owner can create extensible account and audit is written', () => {
  const { db, owner } = fixture();
  const account = createAccount(db, owner, {
    code: '6100', name: 'Biaya Operasional', type: 'expense', normalBalance: 'debit', reason: 'memisahkan biaya operasional',
  });
  assert.equal(account.code, '6100');
  assert.equal(account.active, true);
  const audit = db.prepare("SELECT action, object_type, object_id, after_json FROM audit_events WHERE action = 'accounting.coa.create'").get() as Record<string, unknown>;
  assert.ok(audit);
  assert.equal(String(audit.object_id), String(account.id));
});

test('control account cannot allow manual posting and used system account cannot deactivate', () => {
  const { db, owner } = fixture();
  assert.throws(() => createAccount(db, owner, {
    code: '1100', name: 'Duplicate AR', type: 'asset', normalBalance: 'debit', allowManualPosting: true, reason: 'bad',
  }), /already exists|control/i);
  const inventory = db.prepare('SELECT id FROM accounting_accounts WHERE code = ?').get('1200') as { id: number };
  assert.throws(() => setAccountActive(db, owner, inventory.id, false, 'tidak dipakai'), /used by active posting rule|system account/i);
});

test('new posting rule set supersedes active version atomically and old version is non-retroactive', () => {
  const { db, owner } = fixture();
  const expense = createAccount(db, owner, {
    code: '6150', name: 'Biaya Kanal Alternatif', type: 'expense', normalBalance: 'debit', reason: 'channel baru',
  });
  const before = db.prepare("SELECT version, status FROM accounting_posting_rule_sets WHERE source_type = 'settlement' AND status = 'active'").get() as { version: number };
  assert.equal(before.version, 1);
  const created = createPostingRuleSet(db, owner, {
    sourceType: 'settlement',
    reason: 'memakai akun biaya alternatif',
    lines: [
      { slot: 'settlement.bank_asset', accountCode: '1010', requiredDimensions: ['bankId'] },
      { slot: 'settlement.fee_expense', accountCode: expense.code, requiredDimensions: ['paymentChannelCode', 'bankId'] },
      { slot: 'settlement.clearing_asset', accountCode: '1020', requiredDimensions: ['paymentChannelCode', 'bankId'] },
    ],
  });
  assert.equal(created.version, 2);
  const rows = db.prepare("SELECT version, status FROM accounting_posting_rule_sets WHERE source_type = 'settlement' ORDER BY version").all() as Array<{ version: number; status: string }>;
  assert.deepEqual(rows.map((row) => [row.version, row.status]), [[1, 'superseded'], [2, 'active']]);
  const audit = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'accounting.posting_rule_set.create'").get() as { before_json: string; after_json: string };
  assert.ok(audit.before_json.includes('rules-settlement-v1'));
  assert.ok(audit.after_json.includes(created.id));
});
