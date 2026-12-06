import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import type { ActorContext } from '../src/identity/types.ts';
import {
  createRecipient,
  listRecipients,
  readInAppDigest,
  recordFollowUp,
  revalidatePendingReminderOutbox,
  revokeRecipient,
  runExternalReminderDelivery,
  snoozeReminderTarget,
  upsertReminderConfig,
} from '../src/receivable-reminders/service.ts';
import { createDeliveryWithOutbox } from '../src/receivable-reminders/store.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  seedIdentityRoles(db);
  db.exec(`INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')`);
  return db;
}

function seedActor(db: DatabaseSync, userId = 'owner-1', locationId: number | null = null): ActorContext {
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, auth_version)
    VALUES (?, ?, ?, 'active', 'x', 1)`).run(userId, userId, userId);
  db.prepare(`INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash)
    VALUES ('dev-' || ?, 'dev', 'backoffice', ?, 'active', 'x')`).run(userId, locationId);
  db.prepare(`INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
    VALUES ('sess-' || ?, ?, 'dev-' || ?, 'tok-' || ?, 'csrf-' || ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z')`)
    .run(userId, userId, userId, userId, userId);
  for (const key of ['piutang.reminder.view', 'piutang.reminder.configure', 'piutang.reminder.manage_recipients', 'piutang.followup.create']) {
    db.prepare(`INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, 'allow', 'test', 'test')`).run(userId, key);
  }
  return {
    userId,
    username: userId,
    displayName: userId,
    sessionId: `sess-${userId}`,
    deviceId: `dev-${userId}`,
    deviceType: 'backoffice',
    locationId,
    roles: [],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
}

function createOpenItemsSource(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE receivable_reminder_open_items (
      invoice_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      location_id INTEGER NOT NULL,
      document_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      original_amount REAL NOT NULL,
      outstanding_amount REAL NOT NULL,
      status TEXT NOT NULL
    );
    INSERT INTO receivable_reminder_open_items VALUES
      ('INV-1','cust-1','PT Maju',1,'2026-11-20','2026-11-24',9800000,9800000,'open'),
      ('INV-2','cust-2','CV Cabang',2,'2026-12-01','2026-12-13',4000000,4000000,'open'),
      ('INV-PAID','cust-3','PT Lunas',1,'2026-11-01','2026-12-01',1000,0,'paid');
  `);
}

const NOW = new Date('2026-12-06T00:00:00.000Z');

test('readInAppDigest reports unavailable source explicitly instead of pretending there is no piutang', () => {
  const db = openDb();
  const actor = seedActor(db);
  const digest = readInAppDigest(db, actor, { locationId: 1, now: NOW });
  assert.equal(digest.sourceStatus, 'unavailable');
  assert.equal(digest.totalCount, 0);
});

test('readInAppDigest filters location, suppresses active snooze, and uses reminder permission', () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  snoozeReminderTarget(db, actor, {
    targetType: 'invoice', targetId: 'INV-1', locationId: 1, snoozedUntil: '2026-12-07', reason: 'sudah dihubungi',
  });
  const digest = readInAppDigest(db, actor, { locationId: 1, now: NOW });
  assert.equal(digest.sourceStatus, 'available');
  assert.equal(digest.totalCount, 0);
  const allLocations = readInAppDigest(db, actor, { locationId: 2, now: NOW });
  assert.equal(allLocations.totalCount, 1);
  assert.equal(allLocations.items[0].invoiceId, 'INV-2');
});

test('upsertReminderConfig validates operational shape and writes audit event', () => {
  const db = openDb();
  const actor = seedActor(db);
  upsertReminderConfig(db, actor, {
    timezone: 'Asia/Jakarta', sendTime: '06:30', h7Enabled: true, h1Enabled: true,
    dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail',
  });
  const row = db.prepare('SELECT send_time, privacy_mode FROM receivable_reminder_configs').get() as any;
  assert.equal(row.send_time, '06:30');
  assert.equal(row.privacy_mode, 'detail');
  assert.throws(() => upsertReminderConfig(db, actor, {
    timezone: 'Not/AZone', sendTime: '06:30', h7Enabled: true, h1Enabled: true,
    dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail',
  }), /timezone/i);
  const audit = db.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE action = 'piutang.reminder.config_updated'`).get() as any;
  assert.equal(audit.n, 1);
});

test('recipient management stores selected locations, masks nothing internally, audits, and revokes additively', () => {
  const db = openDb();
  const actor = seedActor(db);
  const recipient = createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'ringkas', scopeMode: 'selected', locationIds: [1],
    telegramChatId: '12345', telegramUsername: 'owner',
  });
  const listed = listRecipients(db, actor);
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0].locationIds, [1]);
  assert.equal(listed[0].telegramChatId, '12345');
  assert.ok(recipient.id);
  const audit = db.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE action = 'piutang.reminder.recipient_created'`).get() as any;
  assert.equal(audit.n, 1);
  const revoked = revokeRecipient(db, actor, recipient.id);
  assert.equal(revoked.status, 'revoked');
  const listedAfter = listRecipients(db, actor);
  assert.equal(listedAfter[0].status, 'revoked');
  assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM receivable_reminder_recipients WHERE id = ?`).get(recipient.id) as any).n, 1, 'revocation must not delete recipient history');
  const revokeAudit = db.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE action = 'piutang.reminder.recipient_revoked'`).get() as any;
  assert.equal(revokeAudit.n, 1);
});

test('recordFollowUp validates invoice and appends immutable follow-up plus audit', () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  const followup = recordFollowUp(db, actor, {
    invoiceId: 'INV-1', locationId: 1, outcome: 'promise_to_pay', promiseDate: '2026-12-10', note: 'janji transfer',
  });
  assert.ok(followup.id);
  assert.throws(() => recordFollowUp(db, actor, {
    invoiceId: 'INV-NOPE', locationId: 1, outcome: 'contacted', note: 'x',
  }), /invoice/i);
  assert.throws(() => db.prepare('UPDATE receivable_followups SET note = ? WHERE id = ?').run('edit', followup.id), /immutable/i);
  const audit = db.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE action = 'piutang.followup.recorded'`).get() as any;
  assert.equal(audit.n, 1);
});

test('pending outbox revalidation marks paid and cancelled invoices before any retry', () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  const recipient = createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  createDeliveryWithOutbox(db, {
    recipientId: recipient.id,
    channel: 'telegram',
    businessDate: '2026-12-06',
    summaryJson: '{}',
    messageHash: 'hash',
    items: [
      { invoiceId: 'INV-1', locationId: 1, bucket: 'overdue', outstandingAmount: 9800000 },
      { invoiceId: 'INV-2', locationId: 2, bucket: 'h7', outstandingAmount: 4000000 },
    ] as any,
  });
  db.prepare(`UPDATE receivable_reminder_open_items SET outstanding_amount = 0, status = 'paid' WHERE invoice_id = 'INV-1'`).run();
  db.prepare(`UPDATE receivable_reminder_open_items SET status = 'cancelled' WHERE invoice_id = 'INV-2'`).run();
  const result = revalidatePendingReminderOutbox(db);
  assert.deepEqual(result, { paid: 1, cancelled: 1 });
  const statuses = db.prepare(`SELECT invoice_id, status FROM receivable_reminder_outbox_items ORDER BY invoice_id`).all() as any[];
  assert.deepEqual(statuses.map((row) => ({ invoiceId: row.invoice_id, status: row.status })), [
    { invoiceId: 'INV-1', status: 'skipped_paid' },
    { invoiceId: 'INV-2', status: 'skipped_cancelled' },
  ]);
  const delivery = db.prepare(`SELECT status FROM receivable_reminder_deliveries`).get() as any;
  assert.equal(delivery.status, 'cancelled');
});

test('external delivery without configured sender fails before creating dedupe state', async () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  const result = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual' });
  assert.equal(result.status, 'failed');
  assert.equal(result.deliveriesCreated, 0);
  assert.match(result.error ?? '', /sender is not configured/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_deliveries').get() as any).n, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_outbox_items').get() as any).n, 0);
});

test('external delivery is logically deduped and does not create a new delivery after payment', async () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  const sent: string[] = [];
  const sender = async (message: string) => { sent.push(message); };
  const first = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(first.deliveriesCreated, 1);
  assert.equal(first.sentCount, 1);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /INV-1/);
  const second = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(second.deliveriesCreated, 0);
  assert.equal(second.sentCount, 0);
  db.prepare(`UPDATE receivable_reminder_open_items SET outstanding_amount = 0, status = 'paid' WHERE invoice_id = 'INV-1'`).run();
  const third = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-07', triggerType: 'manual', sender });
  assert.equal(third.deliveriesCreated, 0);
  const skipped = db.prepare(`SELECT COUNT(*) AS n FROM receivable_reminder_outbox_items WHERE status = 'skipped_paid'`).get() as any;
  assert.equal(skipped.n, 0, 'sent outbox facts must stay immutable; only pending rows are revalidated');
  const runs = db.prepare(`SELECT COUNT(*) AS n FROM receivable_reminder_runs`).get() as any;
  assert.equal(runs.n, 3);
});
