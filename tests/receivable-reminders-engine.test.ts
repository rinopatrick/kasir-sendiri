import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketForDate, buildDigest, businessDateAndTime, renderDigestMessage } from '../src/receivable-reminders/engine.ts';
import type { ReceivableOpenItem } from '../src/receivable-reminders/types.ts';

function item(overrides: Partial<ReceivableOpenItem>): ReceivableOpenItem {
  return {
    invoiceId: 'INV-1',
    customerId: 'CUST-1',
    customerName: 'PT Maju',
    locationId: 1,
    documentDate: '2026-11-01',
    dueDate: '2026-12-13',
    originalAmount: 10_000,
    outstandingAmount: 10_000,
    status: 'open',
    ...overrides,
  };
}

test('bucketForDate separates H-7 H-1 due today overdue and unrelated dates exactly', () => {
  assert.equal(bucketForDate('2026-12-13', '2026-12-06'), 'h7');
  assert.equal(bucketForDate('2026-12-07', '2026-12-06'), 'h1');
  assert.equal(bucketForDate('2026-12-06', '2026-12-06'), 'due_today');
  assert.equal(bucketForDate('2026-12-05', '2026-12-06'), 'overdue');
  assert.equal(bucketForDate('2026-12-14', '2026-12-06'), 'none');
});

test('businessDateAndTime uses the configured IANA timezone rather than UTC date', () => {
  const instant = new Date('2026-12-06T17:30:00.000Z');
  assert.deepEqual(businessDateAndTime(instant, 'Asia/Jakarta'), { businessDate: '2026-12-07', time: '00:30' });
  assert.deepEqual(businessDateAndTime(instant, 'America/New_York'), { businessDate: '2026-12-06', time: '12:30' });
});

test('buildDigest excludes paid void cancelled snoozed and disabled buckets while totaling exact buckets', () => {
  const digest = buildDigest({
    businessDate: '2026-12-06',
    generatedAt: new Date('2026-12-06T00:00:00.000Z'),
    timezone: 'Asia/Jakarta',
    config: { h7Enabled: true, h1Enabled: true, dueTodayEnabled: false, overdueEnabled: true, privacyMode: 'ringkas' },
    items: [
      item({ invoiceId: 'H7', dueDate: '2026-12-13', outstandingAmount: 1000 }),
      item({ invoiceId: 'H1', dueDate: '2026-12-07', outstandingAmount: 2000 }),
      item({ invoiceId: 'TODAY', dueDate: '2026-12-06', outstandingAmount: 3000 }),
      item({ invoiceId: 'LATE', dueDate: '2026-12-01', outstandingAmount: 4000 }),
      item({ invoiceId: 'PAID', dueDate: '2026-12-01', outstandingAmount: 0 }),
      item({ invoiceId: 'VOID', dueDate: '2026-12-01', outstandingAmount: 5000, status: 'void' }),
      item({ invoiceId: 'SNOOZED', dueDate: '2026-12-01', outstandingAmount: 6000 }),
    ],
    snoozes: [{ targetType: 'invoice', targetId: 'SNOOZED', snoozedUntil: '2026-12-06' }],
  });

  assert.deepEqual(digest.buckets.h7, { count: 1, amount: 1000 });
  assert.deepEqual(digest.buckets.h1, { count: 1, amount: 2000 });
  assert.deepEqual(digest.buckets.due_today, { count: 0, amount: 0 });
  assert.deepEqual(digest.buckets.overdue, { count: 1, amount: 4000 });
  assert.equal(digest.totalCount, 3);
  assert.equal(digest.totalAmount, 7000);
  assert.deepEqual(digest.items.map((row) => row.invoiceId).sort(), ['H1', 'H7', 'LATE']);
});

test('buildDigest filters locations and suppresses customer-level snoozes', () => {
  const digest = buildDigest({
    businessDate: '2026-12-06',
    generatedAt: new Date('2026-12-06T00:00:00.000Z'),
    timezone: 'Asia/Jakarta',
    config: { h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'ringkas' },
    locationIds: [1],
    items: [
      item({ invoiceId: 'KEEP', customerId: 'CUST-KEEP', dueDate: '2026-12-01', locationId: 1 }),
      item({ invoiceId: 'OTHER-LOCATION', customerId: 'CUST-KEEP', dueDate: '2026-12-01', locationId: 2 }),
      item({ invoiceId: 'CUSTOMER-SNOOZED', customerId: 'CUST-BLOCK', dueDate: '2026-12-01', locationId: 1 }),
    ],
    snoozes: [{ targetType: 'customer', targetId: 'CUST-BLOCK', snoozedUntil: '2026-12-31' }],
  });
  assert.deepEqual(digest.items.map((row) => row.invoiceId), ['KEEP']);
});

test('priority customers rank overdue exposure before nominal and preserve day count', () => {
  const digest = buildDigest({
    businessDate: '2026-12-06',
    generatedAt: new Date('2026-12-06T00:00:00.000Z'),
    timezone: 'Asia/Jakarta',
    config: { h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'ringkas' },
    items: [
      item({ invoiceId: 'A1', customerId: 'A', customerName: 'Alpha', dueDate: '2026-12-05', outstandingAmount: 3000 }),
      item({ invoiceId: 'A2', customerId: 'A', customerName: 'Alpha', dueDate: '2026-11-25', outstandingAmount: 2000 }),
      item({ invoiceId: 'B1', customerId: 'B', customerName: 'Beta', dueDate: '2026-12-01', outstandingAmount: 9000 }),
    ],
  });
  assert.deepEqual(digest.priorityCustomers[0], {
    customerId: 'B', customerName: 'Beta', documentCount: 1, amount: 9000, oldestOverdueDays: 5,
  });
  assert.deepEqual(digest.priorityCustomers[1], {
    customerId: 'A', customerName: 'Alpha', documentCount: 2, amount: 5000, oldestOverdueDays: 11,
  });
});

test('ringkas message carries bucket totals and per-data-applications timestamp without invoice detail', () => {
  const digest = buildDigest({
    businessDate: '2026-12-06',
    generatedAt: new Date('2026-12-06T00:00:00.000Z'),
    timezone: 'Asia/Jakarta',
    config: { h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'ringkas' },
    items: [
      item({ invoiceId: 'INV-H7', dueDate: '2026-12-13', outstandingAmount: 12_400_000 }),
      item({ invoiceId: 'INV-LATE', dueDate: '2026-11-24', outstandingAmount: 9_800_000 }),
    ],
  });
  const message = renderDigestMessage(digest, 'ringkas');
  assert.match(message, /Piutang per data aplikasi pukul 07:00 — 06\/12\/2026/);
  assert.match(message, /H-7: 1 dokumen • Rp12\.400\.000/);
  assert.match(message, /Overdue: 1 dokumen • Rp9\.800\.000/);
  assert.match(message, /Prioritas: PT Maju \(1 dok, Rp9\.800\.000, overdue 12 hari\)/);
  assert.equal(message.includes('INV-H7'), false);
  assert.equal(message.includes('[Buka Piutang]'), true);
  assert.equal(message.includes('[Catat Pembayaran]'), false, 'payment posting is reserved-future and must not be advertised as an available action');
});

test('detail message opts into invoice numbers due dates and remaining amounts', () => {
  const digest = buildDigest({
    businessDate: '2026-12-06',
    generatedAt: new Date('2026-12-06T00:00:00.000Z'),
    timezone: 'Asia/Jakarta',
    config: { h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail' },
    items: [item({ invoiceId: 'INV-77', dueDate: '2026-12-13', outstandingAmount: 12_400_000 })],
  });
  const message = renderDigestMessage(digest, 'detail');
  assert.match(message, /INV-77/);
  assert.match(message, /jatuh tempo 13\/12\/2026/);
  assert.match(message, /sisa Rp12\.400\.000/);
});
