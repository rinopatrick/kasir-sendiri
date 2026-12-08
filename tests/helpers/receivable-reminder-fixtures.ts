import type { DatabaseSync } from 'node:sqlite';

export interface ReceivableReminderFixtureItem {
  invoiceId: string;
  customerId: string;
  customerName: string;
  locationId: number;
  documentDate: string;
  dueDate: string;
  originalAmountMinor: bigint | string;
  status?: 'open' | 'paid' | 'cancelled';
}

function exactMinor(value: bigint | string): bigint {
  const amount = typeof value === 'bigint' ? value : /^[0-9]+$/.test(value) ? BigInt(value) : null;
  if (amount === null || amount <= 0n) throw new TypeError('fixture amount must be positive exact minor units');
  return amount;
}

function insertJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', ?, 'fixture-owner', 'fixture-device', ?)
  `).run(id, `JRN-FIXTURE-${id}`, id, `hash-${id}`, `journal-key-${id}`);
}

function ensureFixtureBase(db: DatabaseSync): void {
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG');
    INSERT OR IGNORE INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (901, 1, 'fixture-owner', 0, 'fixture-device', 'fixture-open-901');
  `);
}

function insertPaymentFact(db: DatabaseSync, invoiceId: string, customerId: string, locationId: number, amountMinor: bigint, suffix: string): void {
  const journalId = `journal-pay-${invoiceId}-${suffix}`;
  const paymentId = `pay-${invoiceId}-${suffix}`;
  insertJournal(db, journalId);
  db.prepare(`
    INSERT INTO receivable_payment_documents(
      id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
      overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, ?, 'payment', 'counter', '2026-01-05', ?, 'fixture-device', 'none', ?, 0, ?, ?, 'fixture-owner', 'fixture-device', ?)
  `).run(paymentId, `PTG-FIXTURE-${invoiceId}-${suffix}`, customerId, locationId, amountMinor, amountMinor, journalId, `pay-key-${invoiceId}-${suffix}`);
  db.prepare(`
    INSERT INTO receivable_payment_tenders(id, payment_document_id, line_no, channel_code, custody, gross_minor, change_minor, idempotency_key)
    VALUES (?, ?, 1, 'cash', 'cash_drawer', ?, 0, ?)
  `).run(`tender-${invoiceId}-${suffix}`, paymentId, amountMinor, `tender-key-${invoiceId}-${suffix}`);
  db.prepare(`
    INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key)
    VALUES (?, ?, 1, ?, 'payment', ?, ?, ?)
  `).run(`alloc-${invoiceId}-${suffix}`, paymentId, invoiceId, amountMinor, locationId, `alloc-key-${invoiceId}-${suffix}`);
}

function outstandingMinor(db: DatabaseSync, invoiceId: string): bigint {
  const statement = db.prepare('SELECT outstanding_minor FROM receivable_outstanding_derived WHERE receivable_id = ?');
  statement.setReadBigInts(true);
  const row = statement.get(invoiceId) as { outstanding_minor: bigint } | undefined;
  if (!row) throw new Error(`fixture invoice missing: ${invoiceId}`);
  return row.outstanding_minor;
}

function fixtureOwnerId(db: DatabaseSync): string {
  const row = db.prepare('SELECT id FROM auth_users ORDER BY rowid LIMIT 1').get() as { id: string } | undefined;
  if (!row) throw new Error('receivable reminder fixture requires an existing auth user');
  return row.id;
}

export function seedReceivableReminderItems(db: DatabaseSync, items: readonly ReceivableReminderFixtureItem[]): void {
  ensureFixtureBase(db);
  const ownerId = fixtureOwnerId(db);
  for (const item of items) {
    const amountMinor = exactMinor(item.originalAmountMinor);
    db.prepare(`
      INSERT OR IGNORE INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
      VALUES (?, ?, ?, 'ctype-individual', 'ctier-umum', 'admin', ?)
    `).run(item.customerId, item.customerId, item.customerName, ownerId);
    db.prepare(`
      INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
      VALUES (?, ?, ?, 901, 0, 0, 0, 'fixture-owner', 'fixture-device')
    `).run(`sale-${item.invoiceId}`, `sale-key-${item.invoiceId}`, item.locationId);
    insertJournal(db, `journal-inv-${item.invoiceId}`);
    db.prepare(`
      INSERT INTO receivable_documents(
        id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
        original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
        journal_id, actor_user_id, actor_device_id, idempotency_key
      ) VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, ?, ?, 'customer', ?, 'fixture-owner', 'fixture-device', ?)
    `).run(
      item.invoiceId,
      item.invoiceId,
      item.customerId,
      `sale-${item.invoiceId}`,
      item.documentDate,
      item.dueDate,
      amountMinor,
      amountMinor,
      item.locationId,
      `journal-inv-${item.invoiceId}`,
      `inv-key-${item.invoiceId}`,
    );
    if (item.status === 'paid') insertPaymentFact(db, item.invoiceId, item.customerId, item.locationId, amountMinor, 'initial');
    if (item.status === 'cancelled') markReceivableReminderItemCancelled(db, item.invoiceId);
  }
}

export function markReceivableReminderItemPaid(db: DatabaseSync, invoiceId: string): void {
  const row = db.prepare('SELECT customer_id, origin_location_id FROM receivable_documents WHERE id = ?').get(invoiceId) as { customer_id: string; origin_location_id: number } | undefined;
  if (!row) throw new Error(`fixture invoice missing: ${invoiceId}`);
  const amount = outstandingMinor(db, invoiceId);
  if (amount > 0n) insertPaymentFact(db, invoiceId, row.customer_id, row.origin_location_id, amount, `paid-${Date.now()}`);
}

export function markReceivableReminderItemCancelled(db: DatabaseSync, invoiceId: string): void {
  const amount = outstandingMinor(db, invoiceId);
  const journalId = `journal-cancel-${invoiceId}`;
  insertJournal(db, journalId);
  db.prepare(`
    INSERT INTO receivable_document_cancellations(
      id, receivable_id, source_reversal_type, source_reversal_id, cancelled_amount_minor, reason,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'fixture_reversal', ?, ?, 'fixture cancellation', ?, 'fixture-owner', 'fixture-device', ?)
  `).run(`cancel-${invoiceId}`, invoiceId, `cancel-source-${invoiceId}`, amount, journalId, `cancel-key-${invoiceId}`);
}

export function seedOpeningUnknownReceivableReminderItem(db: DatabaseSync, item: {
  invoiceId: string;
  customerId: string;
  customerName: string;
  locationId: number;
  documentDate: string;
  dueDate: string;
  initialOutstandingMinor: bigint | string;
}): void {
  ensureFixtureBase(db);
  const ownerId = fixtureOwnerId(db);
  const outstanding = exactMinor(item.initialOutstandingMinor);
  db.prepare(`
    INSERT OR IGNORE INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES (?, ?, ?, 'ctype-individual', 'ctier-umum', 'admin', ?)
  `).run(item.customerId, item.customerId, item.customerName, ownerId);
  insertJournal(db, `journal-opening-${item.invoiceId}`);
  db.prepare("INSERT INTO accounting_opening_balance_batches(id, status, cutover_date, source, evidence_summary, canonical_hash, created_by, idempotency_key) VALUES (?, 'posted', '2026-01-01', ?, 'fixture opening evidence', ?, ?, ?)")
    .run(`opening-batch-${item.invoiceId}`, `opening-source-${item.invoiceId}`, `opening-hash-${item.invoiceId}`, ownerId, `opening-key-${item.invoiceId}`);
  const arAccount = db.prepare("SELECT id FROM accounting_accounts WHERE code = '1100'").get() as { id: number };
  db.prepare(`
    INSERT INTO accounting_opening_balance_lines(batch_id, line_no, account_id, debit_minor, credit_minor, dimensions_json, evidence_ref, memo)
    VALUES (?, 1, ?, ?, 0, ?, ?, ?)
  `).run(`opening-batch-${item.invoiceId}`, arAccount.id, outstanding, JSON.stringify({ counterpartyType: 'customer', counterpartyId: item.customerId, originLocationId: item.locationId }), `opening-evidence-${item.invoiceId}`, 'fixture opening receivable');
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, opening_balance_batch_id, opening_balance_line_no, document_date, due_date,
      original_amount_minor, original_amount_unknown, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, ?, 'opening_balance', ?, 1, ?, ?, NULL, 1, ?, ?, 'migration', ?, 'fixture-owner', 'fixture-device', ?)
  `).run(
    item.invoiceId,
    item.invoiceId,
    item.customerId,
    `opening-batch-${item.invoiceId}`,
    item.documentDate,
    item.dueDate,
    outstanding,
    item.locationId,
    `journal-opening-${item.invoiceId}`,
    `opening-inv-key-${item.invoiceId}`,
  );
}
