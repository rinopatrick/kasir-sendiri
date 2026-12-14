import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { listOpenReceivableItems } from '../src/receivables/read-models.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function tableExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}

function viewExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'view' AND name = ?").get(name) !== undefined;
}

function columns(db: DatabaseSync, table: string): Map<string, string> {
  return new Map((db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string }>).map((row) => [row.name, row.type]));
}

function seedBase(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM'), (2, 'Cabang', 'CBG');
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('user-owner', 'owner', 'Owner', 'active', 'verifier');
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-owner');
  `);
}

function insertJournal(db: DatabaseSync, id: string, key: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-owner', 'device-1', ?)
  `).run(id, `JRN-TEST-${key}`, key, key);
}

function seedReceivables(db: DatabaseSync): void {
  seedBase(db);
  db.exec(`
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (1, 1, 'user-owner', 0, 'device-1', 'open-1');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-1', 'sale-key-1', 1, 1, 0, 0, 0, 'user-owner', 'device-1'),
    ('sale-2', 'sale-key-2', 1, 1, 0, 0, 0, 'user-owner', 'device-1'),
    ('sale-3', 'sale-key-3', 1, 1, 0, 0, 0, 'user-owner', 'device-1');
  `);
  for (const id of ['journal-inv-1', 'journal-inv-2', 'journal-inv-3', 'journal-pay-1', 'journal-rev-1', 'journal-cancel-1']) insertJournal(db, id, id);
  db.exec(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES
      ('inv-1', 'AR-1', 'customer-1', 'sale', 'sale-1', '2026-01-01', '2026-01-11', 10000, 10000, 1, 'customer', 'journal-inv-1', 'user-owner', 'device-1', 'inv-key-1'),
      ('inv-2', 'AR-2', 'customer-1', 'sale', 'sale-2', '2026-01-01', '2026-01-11', 5000, 5000, 2, 'customer', 'journal-inv-2', 'user-owner', 'device-1', 'inv-key-2'),
      ('inv-3', 'AR-3', 'customer-1', 'sale', 'sale-3', '2026-01-01', '2026-01-11', 2000, 2000, 1, 'customer', 'journal-inv-3', 'user-owner', 'device-1', 'inv-key-3');
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('pay-1', 'PTG-1', 'customer-1', 'payment', 'counter', '2026-01-05', 1, 'device-1', 'none', 6000, 0, 6000, 'journal-pay-1', 'user-owner', 'device-1', 'pay-key-1');
    INSERT INTO receivable_payment_tenders(id, payment_document_id, line_no, channel_code, custody, gross_minor, change_minor, idempotency_key)
    VALUES ('tender-1', 'pay-1', 1, 'cash', 'cash_drawer', 6000, 0, 'tender-key-1');
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES
      ('alloc-1', 'pay-1', 1, 'inv-1', 'payment', 4000, 1, 'alloc-key-1'),
      ('alloc-2', 'pay-1', 2, 'inv-3', 'payment', 2000, 1, 'alloc-key-2');
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('rev-1', 'PTG-R1', 'customer-1', 'reversal', 'pay-1', 'counter', '2026-01-06', 1, 'device-1', 'none', 1000, 0, 1000, 'journal-rev-1', 'user-owner', 'device-1', 'rev-key-1');
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-rev-1', 'rev-1', 1, 'inv-1', 'reversal', 1000, 1, 'alloc-rev-key-1');
    INSERT INTO receivable_document_cancellations(
      id, receivable_id, source_reversal_type, source_reversal_id, cancelled_amount_minor, reason,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('cancel-1', 'inv-2', 'sale_reversal', 'sale-reversal-1', 5000, 'sale cancelled before payment', 'journal-cancel-1', 'user-owner', 'device-1', 'cancel-key-1');
  `);
}

test('schema v14 creates exact receivable foundation objects without new REAL money columns', () => {
  const db = openDb();
  assert.equal(SCHEMA_VERSION, 24);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 24);
  for (const table of [
    'receivable_documents',
    'receivable_payment_documents',
    'receivable_payment_tenders',
    'receivable_payment_allocations',
    'receivable_document_cancellations',
    'receivable_outstanding_projection',
  ]) assert.ok(tableExists(db, table), `${table} missing`);
  assert.ok(viewExists(db, 'receivable_outstanding_derived'));
  assert.ok(viewExists(db, 'receivable_reminder_open_items'));

  for (const table of ['receivable_documents', 'receivable_payment_documents', 'receivable_payment_tenders', 'receivable_payment_allocations', 'receivable_document_cancellations']) {
    const moneyLike = [...columns(db, table).entries()].filter(([name]) => name.includes('amount') || name.includes('minor') || name.includes('tendered') || name.includes('change'));
    assert.ok(moneyLike.length > 0, `${table} must expose exact money columns`);
    for (const [name, type] of moneyLike) assert.equal(type, 'INTEGER', `${table}.${name} must be SQLite INTEGER`);
  }

  const reminderColumns = columns(db, 'receivable_reminder_open_items');
  assert.equal(reminderColumns.has('original_amount'), false, 'legacy REAL original_amount projection must not exist');
  assert.equal(reminderColumns.has('outstanding_amount'), false, 'legacy REAL outstanding_amount projection must not exist');
  assert.equal(reminderColumns.get('original_amount_minor'), 'INTEGER');
  assert.equal(reminderColumns.get('outstanding_amount_minor'), 'INTEGER');

  const channelColumns = columns(db, 'payment_channels');
  for (const name of ['creates_receivable', 'usable_for_receivable_payment', 'usable_for_credit_sale', 'combination_policy_json']) assert.ok(channelColumns.has(name), `payment_channels.${name} missing`);
  const credit = db.prepare('SELECT * FROM payment_channels WHERE code = ?').get('customer_credit') as Record<string, unknown>;
  assert.equal(credit.name, 'Kredit/Piutang');
  assert.equal(Number(credit.creates_receivable), 1);
  assert.equal(Number(credit.affects_cash_drawer), 0);
  assert.equal(Number(credit.requires_bank), 0);
  assert.equal(Number(credit.usable_for_receivable_payment), 0);
  assert.equal(Number(credit.usable_for_credit_sale), 1);

  const saleColumns = columns(db, 'sale_documents');
  for (const name of ['customer_id', 'total_tendered_minor', 'total_financed_minor', 'change_minor']) {
    assert.ok(saleColumns.has(name), `sale_documents.${name} missing`);
    if (name.endsWith('_minor')) assert.equal(saleColumns.get(name), 'INTEGER');
  }
  db.close();
});

test('receivable facts enforce normalized child keys positive exact amounts and append-only immutability', () => {
  const db = openDb();
  seedReceivables(db);

  assert.throws(() => db.exec(`
    INSERT INTO receivable_payment_tenders(id, payment_document_id, line_no, channel_code, custody, gross_minor, idempotency_key)
    VALUES ('tender-dupe-line', 'pay-1', 1, 'cash', 'cash_drawer', 1, 'tender-dupe-key')
  `), /UNIQUE|constraint/i);
  assert.throws(() => db.exec(`
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-zero', 'pay-1', 9, 'inv-1', 'payment', 0, 1, 'alloc-zero-key')
  `), /CHECK|constraint/i);
  assert.throws(() => db.exec(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('rev-dupe', 'PTG-RD', 'customer-1', 'reversal', 'pay-1', 'counter', '2026-01-06', 1, 'device-1', 'none', 1, 0, 1, 'journal-rev-1', 'user-owner', 'device-1', 'rev-dupe-key')
  `), /UNIQUE|constraint/i);
  assert.throws(() => db.exec(`
    INSERT INTO receivable_document_cancellations(
      id, receivable_id, source_reversal_type, source_reversal_id, cancelled_amount_minor, reason, journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('cancel-dupe', 'inv-2', 'sale_reversal', 'other', 5000, 'duplicate', 'journal-cancel-1', 'user-owner', 'device-1', 'cancel-dupe-key')
  `), /UNIQUE|constraint/i);

  for (const [table, where, mutationColumn] of [
    ['receivable_documents', "id = 'inv-1'", 'document_no'],
    ['receivable_payment_documents', "id = 'pay-1'", 'payment_no'],
    ['receivable_payment_tenders', "id = 'tender-1'", 'settlement_reference'],
    ['receivable_payment_allocations', "id = 'alloc-1'", 'journal_line_no'],
    ['receivable_document_cancellations', "id = 'cancel-1'", 'reason'],
  ] as const) {
    assert.throws(() => db.exec(`UPDATE ${table} SET ${mutationColumn} = 'mutated' WHERE ${where}`), /immutable/i);
    assert.throws(() => db.exec(`DELETE FROM ${table} WHERE ${where}`), /immutable/i);
  }
  db.close();
});

test('allocation database triggers reject cross-customer credit-tender and over-allocation facts', () => {
  const db = openDb();
  seedReceivables(db);
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-2', 'CUST-2', 'Customer Two', 'ctype-individual', 'ctier-umum', 'admin', 'user-owner');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-4', 'sale-key-4', 1, 1, 0, 0, 0, 'user-owner', 'device-1');
  `);
  insertJournal(db, 'journal-inv-4', 'journal-inv-4');
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('inv-other-customer', 'AR-OTHER', 'customer-2', 'sale', 'sale-4', '2026-01-01', '2026-01-11', 1000, 1000, 1, 'customer', 'journal-inv-4', 'user-owner', 'device-1', 'inv-key-other')
  `).run();

  assert.throws(() => db.prepare(`
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-cross-customer', 'pay-1', 90, 'inv-other-customer', 'payment', 1, 1, 'alloc-cross-customer-key')
  `).run(), /customer mismatch/i);

  assert.throws(() => db.prepare(`
    INSERT INTO receivable_payment_tenders(id, payment_document_id, line_no, channel_code, custody, gross_minor, change_minor, idempotency_key)
    VALUES ('tender-credit-channel', 'pay-1', 90, 'customer_credit', 'cash_drawer', 1, 0, 'tender-credit-channel-key')
  `).run(), /credit financing channel|not usable for receivable payment/i);

  insertJournal(db, 'journal-pay-over', 'journal-pay-over');
  db.prepare(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('pay-over', 'PTG-OVER', 'customer-1', 'payment', 'counter', '2026-01-07', 1, 'device-1', 'none', 7001, 0, 7001, 'journal-pay-over', 'user-owner', 'device-1', 'pay-over-key')
  `).run();
  assert.throws(() => db.prepare(`
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-over', 'pay-over', 1, 'inv-1', 'payment', 7001, 1, 'alloc-over-key')
  `).run(), /overallocates invoice/i);
  db.close();
});

test('sale receivable original amount must equal initial outstanding', () => {
  const db = openDb();
  seedReceivables(db);
  db.exec(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-mismatch', 'sale-key-mismatch', 1, 1, 0, 0, 0, 'user-owner', 'device-1');
  `);
  insertJournal(db, 'journal-inv-mismatch', 'journal-inv-mismatch');
  assert.throws(() => db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('inv-mismatch', 'AR-MISMATCH', 'customer-1', 'sale', 'sale-mismatch', '2026-01-01', '2026-01-11', 1000, 999, 1, 'customer', 'journal-inv-mismatch', 'user-owner', 'device-1', 'inv-key-mismatch')
  `).run(), /CHECK|constraint/i);
  db.close();
});

test('outstanding and reminder projections derive payment reversal paid and cancelled states exactly', () => {
  const db = openDb();
  seedReceivables(db);
  const rows = db.prepare('SELECT receivable_id, allocated_minor, outstanding_minor, derived_status FROM receivable_outstanding_projection ORDER BY receivable_id').all() as Array<Record<string, unknown>>;
  assert.deepEqual(rows.map((row) => ({ ...row })), [
    { receivable_id: 'inv-1', allocated_minor: 3000, outstanding_minor: 7000, derived_status: 'partial' },
    { receivable_id: 'inv-2', allocated_minor: 0, outstanding_minor: 0, derived_status: 'cancelled' },
    { receivable_id: 'inv-3', allocated_minor: 2000, outstanding_minor: 0, derived_status: 'paid' },
  ]);
  const reminder = db.prepare('SELECT invoice_id, customer_id, customer_name, location_id, original_amount_minor, original_amount_unknown, outstanding_amount_minor, status FROM receivable_reminder_open_items ORDER BY invoice_id').all() as Array<Record<string, unknown>>;
  assert.deepEqual(reminder.map((row) => ({ ...row })), [
    { invoice_id: 'inv-1', customer_id: 'customer-1', customer_name: 'Customer One', location_id: 1, original_amount_minor: 10000, original_amount_unknown: 0, outstanding_amount_minor: 7000, status: 'partial' },
    { invoice_id: 'inv-2', customer_id: 'customer-1', customer_name: 'Customer One', location_id: 2, original_amount_minor: 5000, original_amount_unknown: 0, outstanding_amount_minor: 0, status: 'cancelled' },
    { invoice_id: 'inv-3', customer_id: 'customer-1', customer_name: 'Customer One', location_id: 1, original_amount_minor: 2000, original_amount_unknown: 0, outstanding_amount_minor: 0, status: 'paid' },
  ]);
  db.close();
});


test('schema v14 prevents reversal documents themselves from becoming reversal targets', () => {
  const db = openDb();
  seedReceivables(db);
  insertJournal(db, 'journal-rev-of-rev', 'journal-rev-of-rev');
  assert.throws(() => db.prepare(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('rev-of-rev', 'PTG-RR1', 'customer-1', 'reversal', 'rev-1', 'counter', '2026-01-07', 1, 'device-1', 'none', 1000, 0, 1000, 'journal-rev-of-rev', 'user-owner', 'device-1', 'rev-of-rev-key')
  `).run(), /original payment|reversal target|reversal document/i);
  db.close();
});


test('schema v14 rejects cancellation while an invoice still has net positive payment allocation', () => {
  const db = openDb();
  seedReceivables(db);
  insertJournal(db, 'journal-cancel-net-paid', 'journal-cancel-net-paid');
  assert.throws(() => db.prepare(`
    INSERT INTO receivable_document_cancellations(
      id, receivable_id, source_reversal_type, source_reversal_id, cancelled_amount_minor, reason,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('cancel-net-paid', 'inv-1', 'sale_reversal', 'sale-reversal-net-paid', 7000, 'must be blocked after payment', 'journal-cancel-net-paid', 'user-owner', 'device-1', 'cancel-net-paid-key')
  `).run(), /net positive payment|before payment|cancel/i);
  db.close();
});

test('schema v14 versions sale posting rules and seeds payment rule sets fail-closed by slot', () => {
  const db = openDb();
  const sale = db.prepare("SELECT id, version, status FROM accounting_posting_rule_sets WHERE source_type = 'sale' AND status = 'active'").get() as Record<string, unknown>;
  assert.deepEqual({ ...sale }, { id: 'rules-sale-v2', version: 2, status: 'active' });
  const saleV1 = db.prepare("SELECT status FROM accounting_posting_rule_sets WHERE id = 'rules-sale-v1'").get() as { status: string };
  assert.equal(saleV1.status, 'superseded');
  const saleAr = db.prepare("SELECT required_dimensions_json FROM accounting_posting_rule_lines WHERE rule_set_id = 'rules-sale-v2' AND slot = 'sale.asset.receivable'").get() as { required_dimensions_json: string };
  assert.deepEqual(JSON.parse(saleAr.required_dimensions_json), ['counterpartyType', 'counterpartyId', 'locationId', 'originLocationId']);

  for (const sourceType of ['receivable_payment', 'receivable_payment_reversal']) {
    const ruleSet = db.prepare("SELECT id, status FROM accounting_posting_rule_sets WHERE source_type = ? AND status = 'active'").get(sourceType) as Record<string, unknown>;
    assert.ok(ruleSet, `${sourceType} active rule set missing`);
    const slots = db.prepare('SELECT slot, required_dimensions_json FROM accounting_posting_rule_lines WHERE rule_set_id = ? ORDER BY slot').all(String(ruleSet.id)) as Array<{ slot: string; required_dimensions_json: string }>;
    assert.deepEqual(slots.map((row) => [row.slot, JSON.parse(row.required_dimensions_json)]), [
      ['receivable_payment.asset.bank', ['locationId', 'bankId']],
      ['receivable_payment.asset.cash', ['locationId', 'cashSessionId']],
      ['receivable_payment.asset.clearing', ['locationId', 'paymentChannelCode']],
      ['receivable_payment.asset.receivable', ['counterpartyType', 'counterpartyId', 'originLocationId']],
    ]);
  }
  db.close();
});

test('schema v24 backfills existing facts into the materialized outstanding projection', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, 23);
  seedReceivables(db);
  applyMigrations(db, 24);
  const rows = db.prepare(`
    SELECT receivable_id, initial_outstanding_minor, allocated_minor, outstanding_minor, cancelled_amount_minor, derived_status, last_payment_at
    FROM receivable_outstanding_projection ORDER BY receivable_id
  `).all() as Array<Record<string, unknown>>;
  assert.deepEqual(rows.map((row) => ({ ...row })), [
    { receivable_id: 'inv-1', initial_outstanding_minor: 10000, allocated_minor: 3000, outstanding_minor: 7000, cancelled_amount_minor: 0, derived_status: 'partial', last_payment_at: '2026-01-05' },
    { receivable_id: 'inv-2', initial_outstanding_minor: 5000, allocated_minor: 0, outstanding_minor: 0, cancelled_amount_minor: 5000, derived_status: 'cancelled', last_payment_at: null },
    { receivable_id: 'inv-3', initial_outstanding_minor: 2000, allocated_minor: 2000, outstanding_minor: 0, cancelled_amount_minor: 0, derived_status: 'paid', last_payment_at: '2026-01-05' },
  ]);
  const definition = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'view' AND name = 'receivable_outstanding_derived'").get() as { sql: string };
  assert.match(definition.sql, /receivable_outstanding_projection/i);
  assert.doesNotMatch(definition.sql, /receivable_payment_allocations/i);
  db.close();
});

test('outstanding projection rolls back with the posting transaction', () => {
  const db = openDb();
  seedReceivables(db);
  const before = db.prepare("SELECT allocated_minor, outstanding_minor, derived_status FROM receivable_outstanding_projection WHERE receivable_id = 'inv-1'").get() as Record<string, unknown>;
  db.exec('BEGIN');
  try {
    insertJournal(db, 'journal-pay-rollback', 'journal-pay-rollback');
    db.prepare(`
      INSERT INTO receivable_payment_documents(
        id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
        overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
        journal_id, actor_user_id, actor_device_id, idempotency_key
      ) VALUES ('pay-rollback', 'PTG-ROLLBACK', 'customer-1', 'payment', 'counter', '2026-01-07', 1, 'device-1', 'none', 1000, 0, 1000, 'journal-pay-rollback', 'user-owner', 'device-1', 'pay-rollback-key')
    `).run();
    db.prepare(`
      INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
      VALUES ('alloc-rollback', 'pay-rollback', 1, 'inv-1', 'payment', 1000, 1, 'alloc-rollback-key')
    `).run();
    const inside = db.prepare("SELECT allocated_minor, outstanding_minor, derived_status FROM receivable_outstanding_projection WHERE receivable_id = 'inv-1'").get() as Record<string, unknown>;
    assert.deepEqual({ ...inside }, { allocated_minor: 4000, outstanding_minor: 6000, derived_status: 'partial' });
    db.exec('ROLLBACK');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
  const after = db.prepare("SELECT allocated_minor, outstanding_minor, derived_status FROM receivable_outstanding_projection WHERE receivable_id = 'inv-1'").get() as Record<string, unknown>;
  assert.deepEqual({ ...after }, { ...before });
  db.close();
});

test('outstanding projection returns to open after a fully reversed payment cycle', () => {
  const db = openDb();
  seedReceivables(db);
  db.exec(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-cycle', 'sale-key-cycle', 1, 1, 0, 0, 0, 'user-owner', 'device-1');
  `);
  for (const id of ['journal-inv-cycle', 'journal-pay-cycle', 'journal-rev-cycle']) insertJournal(db, id, id);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('inv-cycle', 'AR-CYCLE', 'customer-1', 'sale', 'sale-cycle', '2026-01-01', '2026-01-11', 1000, 1000, 1, 'customer', 'journal-inv-cycle', 'user-owner', 'device-1', 'inv-key-cycle')
  `).run();
  db.prepare(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('pay-cycle', 'PTG-CYCLE', 'customer-1', 'payment', 'counter', '2026-01-06', 1, 'device-1', 'none', 1000, 0, 1000, 'journal-pay-cycle', 'user-owner', 'device-1', 'pay-key-cycle')
  `).run();
  db.prepare(`INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-pay-cycle', 'pay-cycle', 1, 'inv-cycle', 'payment', 1000, 1, 'alloc-pay-cycle-key')`).run();
  db.prepare(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('rev-cycle', 'PTG-RCYCLE', 'customer-1', 'reversal', 'pay-cycle', 'counter', '2026-01-07', 1, 'device-1', 'none', 1000, 0, 1000, 'journal-rev-cycle', 'user-owner', 'device-1', 'rev-key-cycle')
  `).run();
  db.prepare(`INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES ('alloc-rev-cycle', 'rev-cycle', 1, 'inv-cycle', 'reversal', 1000, 1, 'alloc-rev-cycle-key')`).run();
  const row = db.prepare("SELECT allocated_minor, outstanding_minor, derived_status, last_payment_at FROM receivable_outstanding_projection WHERE receivable_id = 'inv-cycle'").get() as Record<string, unknown>;
  assert.deepEqual({ ...row }, { allocated_minor: 0, outstanding_minor: 1000, derived_status: 'open', last_payment_at: '2026-01-06' });
  db.close();
});

test('open-items reads do not depend on the compatibility derived view', () => {
  const db = openDb();
  seedReceivables(db);
  const reminder = db.prepare("SELECT outstanding_amount_minor, status FROM receivable_reminder_open_items WHERE invoice_id = 'inv-1'").get() as Record<string, unknown>;
  assert.deepEqual({ ...reminder }, { outstanding_amount_minor: 7000, status: 'partial' });
  db.exec('DROP VIEW receivable_outstanding_derived');
  const rows = listOpenReceivableItems(db, { asOfDate: '2026-01-21', includePaid: true });
  assert.equal(rows.find((row) => row.invoiceId === 'inv-1')?.outstandingAmountMinor, '7000');
  db.close();
});

test('forced failure during migration rolls back atomically without advancing user_version', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE receivable_documents(id TEXT PRIMARY KEY)');
  assert.throws(() => applyMigrations(db), /already exists|receivable_documents/i);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 0);
  assert.equal(tableExists(db, 'receivable_payment_documents'), false);
  assert.equal(tableExists(db, 'payment_channels'), false);
  db.close();
});
