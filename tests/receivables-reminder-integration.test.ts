import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { seedOpeningUnknownReceivableReminderItem, seedReceivableReminderItems } from './helpers/receivable-reminder-fixtures.ts';
import { readOpenItems } from '../src/receivable-reminders/store.ts';
import { createRecipient, readInAppDigest, runExternalReminderDelivery } from '../src/receivable-reminders/service.ts';
import { postReceivablePayment } from '../src/receivables/receivable-service.ts';
import { openDrawerSession } from '../src/payments.ts';

const NOW = new Date('2026-01-11T00:00:00.000Z');

function fixture(): { db: DatabaseSync; actor: ReturnType<typeof seedIdentityActor> } {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', deviceType: 'counter', locationId: 1, deviceId: 'dev-1', sessionId: 'sess-1' });
  return { db, actor };
}

function seedExactFacts(db: DatabaseSync): void {
  seedReceivableReminderItems(db, [
    { invoiceId: 'INV-A', customerId: 'cust-a', customerName: 'PT Alpha', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 123456789n },
    { invoiceId: 'INV-B', customerId: 'cust-a', customerName: 'PT Alpha', locationId: 1, documentDate: '2026-01-02', dueDate: '2026-01-10', originalAmountMinor: 987654321n },
    { invoiceId: 'INV-C', customerId: 'cust-c', customerName: 'CV H7', locationId: 1, documentDate: '2026-01-03', dueDate: '2026-01-18', originalAmountMinor: 5555n },
  ]);
}

test('readOpenItems consumes exact projection minor columns as canonical strings including opening unknown', () => {
  const { db, actor } = fixture();
  void actor;
  seedExactFacts(db);
  seedOpeningUnknownReceivableReminderItem(db, {
    invoiceId: 'INV-OPENING', customerId: 'cust-open', customerName: 'PT Opening', locationId: 1,
    documentDate: '2026-01-01', dueDate: '2026-01-10', initialOutstandingMinor: 777n,
  });
  const rows = readOpenItems(db);
  assert.ok(rows);
  const byId = new Map(rows.map((row) => [row.invoiceId, row]));
  assert.equal(byId.get('INV-A')?.originalAmountMinor, '123456789');
  assert.equal(byId.get('INV-A')?.outstandingAmountMinor, '123456789');
  assert.equal(byId.get('INV-B')?.outstandingAmountMinor, '987654321');
  assert.equal(byId.get('INV-OPENING')?.originalAmountMinor, null);
  assert.equal(byId.get('INV-OPENING')?.originalAmountUnknown, true);
  assert.equal(byId.get('INV-OPENING')?.outstandingAmountMinor, '777');
  const digest = readInAppDigest(db, actor, { locationId: 1, now: NOW });
  const openingDigestItem = digest.items.find((row) => row.invoiceId === 'INV-OPENING');
  assert.equal(openingDigestItem?.originalAmountMinor, null);
  assert.equal(openingDigestItem?.originalAmountUnknown, true);
  assert.equal(openingDigestItem?.outstandingAmountMinor, '777');
  db.close();
});


test('readOpenItems and in-app digest carry customer master phone plus primary contact person without mutating raw contact data', () => {
  const { db, actor } = fixture();
  seedExactFacts(db);
  db.prepare("UPDATE customers SET phone = '0812-0000-1111' WHERE id = 'cust-a'").run();
  db.prepare(`
    INSERT INTO customer_contact_persons(id, customer_id, name, role_title, phone, is_primary, active, created_by_user_id)
    VALUES ('contact-a', 'cust-a', 'Bu Rina', 'Admin', '0813 2222 3333', 1, 1, ?)
  `).run(actor.userId);
  db.prepare("UPDATE customers SET phone = '+62 812-4444-5555' WHERE id = 'cust-c'").run();

  const rows = readOpenItems(db);
  assert.ok(rows);
  const alpha = rows.find((row) => row.invoiceId === 'INV-A');
  assert.equal(alpha?.customerPhone, '0812-0000-1111');
  assert.equal(alpha?.contactName, 'Bu Rina');
  assert.equal(alpha?.contactPhone, '0813 2222 3333');
  const h7 = rows.find((row) => row.invoiceId === 'INV-C');
  assert.equal(h7?.customerPhone, '+62 812-4444-5555');
  assert.equal(h7?.contactName, null);
  assert.equal(h7?.contactPhone, null);

  const digest = readInAppDigest(db, actor, { locationId: 1, now: NOW });
  const digestAlpha = digest.items.find((row) => row.invoiceId === 'INV-A');
  assert.equal(digestAlpha?.customerPhone, '0812-0000-1111');
  assert.equal(digestAlpha?.contactName, 'Bu Rina');
  assert.equal(digestAlpha?.contactPhone, '0813 2222 3333');
  assert.equal(db.prepare("SELECT phone FROM customers WHERE id = 'cust-a'").get()?.phone, '0812-0000-1111');
  db.close();
});

test('real receivable facts produce exactly agreeing open items digest message API evidence and outbox evidence', async () => {
  const { db, actor } = fixture();
  seedExactFacts(db);
  const digest = readInAppDigest(db, actor, { locationId: 1, now: NOW });

  assert.equal(digest.sourceStatus, 'available');
  assert.equal(digest.totalCount, 3);
  assert.equal(digest.totalAmountMinor, '1111116665');
  assert.deepEqual(digest.buckets.overdue, { count: 2, amountMinor: '1111111110' });
  assert.deepEqual(digest.buckets.h7, { count: 1, amountMinor: '5555' });
  assert.deepEqual(digest.priorityCustomers[0], {
    customerId: 'cust-a', customerName: 'PT Alpha', documentCount: 2,
    amountMinor: '1111111110', oldestOverdueDays: 1,
  });
  const itemA = digest.items.find((item) => item.invoiceId === 'INV-A');
  assert.equal(itemA?.outstandingAmountMinor, '123456789');
  assert.equal(itemA?.daysOverdue, 1);

  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [], telegramChatId: 'chat-1',
  });
  const sent: string[] = [];
  const result = await runExternalReminderDelivery(db, {
    now: NOW, businessDate: '2026-01-11', triggerType: 'manual', actor,
    sender: (message) => { sent.push(message); },
  });
  assert.equal(result.status, 'success');
  assert.equal(result.sentCount, 1);
  assert.match(sent[0], /Overdue: 2 dokumen • Rp11\.111\.111,10/);
  assert.match(sent[0], /H-7: 1 dokumen • Rp55,55/);
  assert.match(sent[0], /INV-A • PT Alpha • overdue 1 hari • sisa Rp1\.234\.567,89/);

  const delivery = db.prepare('SELECT summary_json FROM receivable_reminder_deliveries').get() as { summary_json: string };
  const summary = JSON.parse(delivery.summary_json) as Record<string, unknown>;
  assert.equal(summary.totalAmountMinor, '1111116665');
  assert.deepEqual(summary.buckets, digest.buckets);
  const outbox = db.prepare('SELECT invoice_id, amount FROM receivable_reminder_outbox_items ORDER BY invoice_id').all() as Array<{ invoice_id: string; amount: number }>;
  assert.deepEqual(outbox.map((row) => [row.invoice_id, BigInt(row.amount).toString(10)]), [
    ['INV-A', '123456789'],
    ['INV-B', '987654321'],
    ['INV-C', '5555'],
  ]);
  db.close();
});

test('adapter fails closed instead of numeric-coercing non-integer exact projection values', () => {
  const { db } = fixture();
  db.exec('DROP VIEW receivable_reminder_open_items');
  db.exec(`
    CREATE VIEW receivable_reminder_open_items AS
    SELECT 'BAD' invoice_id, 'cust' customer_id, 'Customer' customer_name, 1 location_id,
      '2026-01-01' document_date, '2026-01-10' due_date,
      '100' original_amount, '1.00' outstanding_amount,
      '100' original_amount_minor, 0 original_amount_unknown,
      '100.5' outstanding_amount_minor, 'open' status
  `);
  assert.throws(() => readOpenItems(db), /integer|bigint|exact/i);
  db.close();
});

test('posting a real receivable payment does not write reminder outbox follow-up or snooze state', () => {
  const { db, actor } = fixture();
  db.prepare(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('cust-a', 'cust-a', 'PT Alpha', 'ctype-individual', 'ctier-umum', 'admin', ?)
  `).run(actor.userId);
  db.prepare(`INSERT INTO accounting_counterparties(id, type, display_name, active, created_by) VALUES ('cust-a', 'customer', 'PT Alpha', 1, ?)`).run(actor.userId);
  const drawer = openDrawerSession(db, { locationId: 1, cashierId: actor.userId, openingFloat: 0, deviceId: actor.deviceId, idempotencyKey: 'drawer-integration' });
  seedExactFacts(db);
  const countState = () => (['receivable_reminder_outbox_items', 'receivable_reminder_deliveries', 'receivable_followups', 'receivable_reminder_snoozes'] as const)
    .map((table) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
  const before = countState();
  const payment = postReceivablePayment(db, {
    customerId: 'cust-a', collectionContext: 'counter', locationId: 1, deviceId: actor.deviceId, cashSessionId: drawer.sessionId,
    idempotencyKey: 'payment-integration', tenders: [{ channelCode: 'cash', grossMinor: 100n, changeMinor: 0n }],
    allocations: [{ receivableId: 'INV-A', amountMinor: 100n }],
  }, actor);
  assert.equal(payment.totalAllocatedMinor, '100');
  assert.deepEqual(countState(), before);
  const rows = readOpenItems(db);
  assert.equal(rows?.find((row) => row.invoiceId === 'INV-A')?.outstandingAmountMinor, '123456689');
  db.close();
});

test('readOpenItems accepts scoped open-only source reads without dropping revalidation visibility', () => {
  const { db } = fixture();
  seedReceivableReminderItems(db, [
    { invoiceId: 'INV-OPEN-1', customerId: 'cust-open-1', customerName: 'PT Open Satu', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 1000n },
    { invoiceId: 'INV-OPEN-2', customerId: 'cust-open-2', customerName: 'PT Open Dua', locationId: 2, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 2000n },
    { invoiceId: 'INV-PAID-1', customerId: 'cust-paid-1', customerName: 'PT Lunas', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 3000n, status: 'paid' },
    { invoiceId: 'INV-CANCEL-1', customerId: 'cust-cancel-1', customerName: 'PT Batal', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 4000n, status: 'cancelled' },
  ]);

  assert.deepEqual(readOpenItems(db)?.map((row) => row.invoiceId).sort(), ['INV-CANCEL-1', 'INV-OPEN-1', 'INV-OPEN-2', 'INV-PAID-1']);
  assert.deepEqual(readOpenItems(db, { locationIds: [1], openOnly: true })?.map((row) => row.invoiceId), ['INV-OPEN-1']);
  assert.deepEqual(readOpenItems(db, { locationIds: [1, 2], openOnly: true })?.map((row) => row.invoiceId).sort(), ['INV-OPEN-1', 'INV-OPEN-2']);
  assert.deepEqual(readOpenItems(db, { locationIds: [], openOnly: true }), []);
  assert.deepEqual(readOpenItems(db, { locationIds: [1], invoiceId: 'INV-OPEN-1', openOnly: true })?.map((row) => row.invoiceId), ['INV-OPEN-1']);
  assert.deepEqual(readOpenItems(db, { locationIds: [1], invoiceId: 'INV-PAID-1', openOnly: true }), []);
  db.close();
});
