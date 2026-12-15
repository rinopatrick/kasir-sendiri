import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { createDeliveryWithOutbox, prepareReminderDeliveryRetry } from '../src/receivable-reminders/store.ts';

function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'reminder-em10-test', 'reminder-em10', 8100);
  const activation = activateEm9(db, 'reminder-em10-test', 'reminder-em10', 8103, chain.em8ReportHash);
  retireEm10(db, 'reminder-em10-test', 'reminder-em10', 8104, activation.checksum);
  return db;
}

function outboxRows(db: DatabaseSync, deliveryId: string): Array<Record<string, unknown>> {
  const statement = db.prepare(`
    SELECT invoice_id, bucket, amount_minor, status, error
    FROM receivable_reminder_outbox_items
    WHERE delivery_id = ?
    ORDER BY invoice_id
  `);
  statement.setReadBigInts(true);
  return statement.all(deliveryId).map((row) => ({ ...(row as Record<string, unknown>) }));
}

function insertRetryDelivery(db: DatabaseSync, deliveryId: string, businessDate: string): void {
  db.prepare(`
    INSERT INTO receivable_reminder_deliveries(id, recipient_id, channel, business_date, status, summary_json, message_hash)
    VALUES (?, 'em0-recipient', 'in_app', ?, 'failed', '{}', 'old-message-hash')
  `).run(deliveryId, businessDate);
}

function insertExactOutboxItem(db: DatabaseSync, input: {
  id: string;
  deliveryId: string;
  invoiceId: string;
  businessDate: string;
  amountMinor: bigint;
  status: 'pending' | 'failed' | 'cancelled';
}): void {
  db.prepare(`
    INSERT INTO receivable_reminder_outbox_items(
      id, delivery_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount_minor, status
    ) VALUES (?, ?, 1, ?, 'overdue', ?, 'em0-recipient', 'in_app', ?, ?)
  `).run(input.id, input.deliveryId, input.invoiceId, input.businessDate, input.amountMinor, input.status);
}

test('EM10 createDeliveryWithOutbox persists outbox exact amount_minor after legacy amount retirement', () => {
  const db = retiredDb();
  const columns = db.prepare("SELECT name FROM pragma_table_info('receivable_reminder_outbox_items')").all() as Array<{ name: string }>;
  assert.equal(columns.some((column) => column.name === 'amount'), false, 'test must run against the EM10 retired outbox schema');

  const created = createDeliveryWithOutbox(db, {
    recipientId: 'em0-recipient',
    channel: 'in_app',
    businessDate: '2026-12-15',
    summaryJson: '{}',
    messageHash: 'create-message-hash',
    items: [{ invoiceId: 'INV-EM10-CREATE', locationId: 1, bucket: 'overdue', outstandingAmountMinor: '123456789' }],
  });

  assert.equal(created.created, true);
  assert.deepEqual(outboxRows(db, created.deliveryId), [{
    invoice_id: 'INV-EM10-CREATE',
    bucket: 'overdue',
    amount_minor: 123456789n,
    status: 'pending',
    error: null,
  }]);
  db.close();
});

test('EM10 retry preparation updates an existing matching outbox item through amount_minor', () => {
  const db = retiredDb();
  insertRetryDelivery(db, 'retry-update-delivery', '2026-12-16');
  insertExactOutboxItem(db, {
    id: 'retry-update-item', deliveryId: 'retry-update-delivery', invoiceId: 'INV-RETRY-MATCH',
    businessDate: '2026-12-16', amountMinor: 1000n, status: 'failed',
  });

  const result = prepareReminderDeliveryRetry(db, {
    deliveryId: 'retry-update-delivery',
    recipientId: 'em0-recipient',
    channel: 'in_app',
    businessDate: '2026-12-16',
    summaryJson: '{"retry":true}',
    messageHash: 'new-message-hash',
    items: [{ invoiceId: 'INV-RETRY-MATCH', locationId: 1, bucket: 'overdue', outstandingAmountMinor: '2000' }],
  });

  assert.equal(result, 'ready');
  assert.deepEqual(outboxRows(db, 'retry-update-delivery'), [{
    invoice_id: 'INV-RETRY-MATCH',
    bucket: 'overdue',
    amount_minor: 2000n,
    status: 'pending',
    error: null,
  }]);
  db.close();
});

test('EM10 retry preparation inserts a newly digested outbox item through amount_minor', () => {
  const db = retiredDb();
  insertRetryDelivery(db, 'retry-insert-delivery', '2026-12-17');
  insertExactOutboxItem(db, {
    id: 'retry-obsolete-item', deliveryId: 'retry-insert-delivery', invoiceId: 'INV-RETRY-OBSOLETE',
    businessDate: '2026-12-17', amountMinor: 1000n, status: 'failed',
  });

  const result = prepareReminderDeliveryRetry(db, {
    deliveryId: 'retry-insert-delivery',
    recipientId: 'em0-recipient',
    channel: 'in_app',
    businessDate: '2026-12-17',
    summaryJson: '{"retry":true}',
    messageHash: 'new-message-hash',
    items: [{ invoiceId: 'INV-RETRY-NEW', locationId: 1, bucket: 'overdue', outstandingAmountMinor: '3000' }],
  });

  assert.equal(result, 'ready');
  assert.deepEqual(outboxRows(db, 'retry-insert-delivery'), [
    {
      invoice_id: 'INV-RETRY-NEW',
      bucket: 'overdue',
      amount_minor: 3000n,
      status: 'pending',
      error: null,
    },
    {
      invoice_id: 'INV-RETRY-OBSOLETE',
      bucket: 'overdue',
      amount_minor: 1000n,
      status: 'cancelled',
      error: 'not present in retry digest',
    },
  ]);
  db.close();
});
