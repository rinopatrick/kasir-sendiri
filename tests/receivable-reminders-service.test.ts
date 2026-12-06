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

test('createRecipient reports duplicate active telegram chat ids as validation instead of a storage failure', () => {
  const db = openDb();
  const actor = seedActor(db);
  const input = {
    displayName: 'Owner Telegram', channel: 'telegram' as const, privacyMode: 'ringkas' as const, scopeMode: 'selected' as const,
    locationIds: [1], telegramChatId: '12345',
  };
  createRecipient(db, actor, input);
  assert.throws(() => createRecipient(db, actor, { ...input, displayName: 'Duplicate' }), /already.*active|duplicate/i);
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

test('createRecipient rejects invalid enum and location shapes as validation before persistence', () => {
  const db = openDb();
  const actor = seedActor(db);
  const base: Parameters<typeof createRecipient>[2] = {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'ringkas', scopeMode: 'selected', locationIds: [1],
    telegramChatId: '12345',
  };
  assert.throws(() => createRecipient(db, actor, { ...base, channel: 'sms' } as any), /channel/i);
  assert.throws(() => createRecipient(db, actor, { ...base, privacyMode: 'public' } as any), /privacyMode/i);
  assert.throws(() => createRecipient(db, actor, { ...base, scopeMode: 'nearby' } as any), /scopeMode/i);
  assert.throws(() => createRecipient(db, actor, { ...base, locationIds: [0] }), /location/i);
  assert.throws(() => createRecipient(db, actor, { ...base, locationIds: [1, 1] }), /duplicate/i);
  assert.throws(() => createRecipient(db, actor, { ...base, locationIds: [99] }), /location/i);
  assert.throws(() => createRecipient(db, actor, { ...base, channel: 'in_app', telegramChatId: null }), /in-app recipient/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_recipients').get() as any).n, 0);
});

test('createRecipient cannot grant locations beyond the actor user location scope', () => {
  const db = openDb();
  const actor = seedActor(db);
  db.prepare(`UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = ?`).run(actor.userId);
  db.prepare(`INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, 1)`).run(actor.userId);
  const base = {
    displayName: 'Scoped Telegram', channel: 'telegram', privacyMode: 'ringkas', telegramChatId: '12345',
  } as const;
  assert.throws(() => createRecipient(db, actor, { ...base, scopeMode: 'selected', locationIds: [2] }), /outside actor scope/i);
  assert.throws(() => createRecipient(db, actor, { ...base, scopeMode: 'all', locationIds: [] }), /all-location scope/i);
  const allowed = createRecipient(db, actor, { ...base, scopeMode: 'selected', locationIds: [1] });
  assert.deepEqual(allowed.locationIds, [1]);
});

test('config and recipient writes roll back when their audit event cannot be written', () => {
  const db = openDb();
  const actor = seedActor(db);
  db.exec(`
    CREATE TRIGGER fail_piutang_config_audit BEFORE INSERT ON audit_events
    WHEN NEW.action = 'piutang.reminder.config_updated' BEGIN
      SELECT RAISE(ABORT, 'forced config audit failure');
    END;
    CREATE TRIGGER fail_piutang_recipient_audit BEFORE INSERT ON audit_events
    WHEN NEW.action = 'piutang.reminder.recipient_created' BEGIN
      SELECT RAISE(ABORT, 'forced recipient audit failure');
    END;
  `);
  try {
    assert.throws(() => upsertReminderConfig(db, actor, {
      timezone: 'Asia/Jakarta', sendTime: '06:30', h7Enabled: true, h1Enabled: true,
      dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail',
    }), /forced config audit failure/);
    assert.equal((db.prepare('SELECT send_time FROM receivable_reminder_configs').get() as any).send_time, '07:00', 'config mutation must roll back with audit failure');
    assert.throws(() => createRecipient(db, actor, {
      displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'ringkas', scopeMode: 'selected', locationIds: [1], telegramChatId: '12345',
    }), /forced recipient audit failure/);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_recipients').get() as any).n, 0, 'recipient mutation must roll back with audit failure');
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_recipient_locations').get() as any).n, 0, 'recipient scope rows must roll back with audit failure');
  } finally {
    db.exec('DROP TRIGGER fail_piutang_config_audit; DROP TRIGGER fail_piutang_recipient_audit;');
  }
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

test('snooze and follow-up validate enum date and required promise shape before persistence', () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  assert.throws(() => snoozeReminderTarget(db, actor, {
    targetType: 'supplier' as any, targetId: 'INV-1', locationId: 1, snoozedUntil: '2026-12-07', reason: 'x',
  }), /targetType/i);
  assert.throws(() => snoozeReminderTarget(db, actor, {
    targetType: 'invoice', targetId: ' ', locationId: 1, snoozedUntil: '2026-12-07', reason: 'x',
  }), /targetId/i);
  assert.throws(() => snoozeReminderTarget(db, actor, {
    targetType: 'invoice', targetId: 'INV-1', locationId: 1, snoozedUntil: '2026-02-31', reason: 'x',
  }), /snoozedUntil/i);
  assert.throws(() => recordFollowUp(db, actor, {
    invoiceId: 'INV-1', locationId: 1, outcome: 'magic' as any,
  }), /outcome/i);
  assert.throws(() => recordFollowUp(db, actor, {
    invoiceId: 'INV-1', locationId: 1, outcome: 'promise_to_pay',
  }), /promiseDate/i);
  assert.throws(() => recordFollowUp(db, actor, {
    invoiceId: 'INV-1', locationId: 1, outcome: 'promise_to_pay', promiseDate: '2026-02-31',
  }), /promiseDate/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_snoozes').get() as any).n, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_followups').get() as any).n, 0);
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

test('actor-triggered external delivery requires configure capability inside the domain service', async () => {
  const db = openDb();
  const actor = seedActor(db);
  db.prepare(`DELETE FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'piutang.reminder.configure'`).run(actor.userId);
  await assert.rejects(
    () => runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', actor }),
    /capability|permission|deny|denied/i,
  );
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_runs').get() as any).n, 0);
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

test('failed external delivery retries once with current digest and revalidates paid items before send', async () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  const sent: string[] = [];
  let failFirst = true;
  const sender = async (message: string) => {
    if (failFirst) throw new Error('telegram unavailable');
    sent.push(message);
  };
  const first = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(first.status, 'failed');
  assert.equal(first.sentCount, 0);
  db.prepare(`UPDATE receivable_reminder_open_items SET outstanding_amount = 0, status = 'paid' WHERE invoice_id = 'INV-1'`).run();
  failFirst = false;
  const second = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(second.status, 'success');
  assert.equal(second.deliveriesCreated, 0, 'retry resumes the same logical delivery rather than creating a duplicate');
  assert.equal(second.sentCount, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].includes('INV-1'), false, 'paid invoice must be removed before retry send');
  assert.match(sent[0], /INV-2/);
  const rows = db.prepare(`SELECT invoice_id, status FROM receivable_reminder_outbox_items ORDER BY invoice_id`).all() as any[];
  assert.deepEqual(rows.map((row) => ({ invoiceId: row.invoice_id, status: row.status })), [
    { invoiceId: 'INV-1', status: 'skipped_paid' },
    { invoiceId: 'INV-2', status: 'sent' },
  ]);
  const delivery = db.prepare(`SELECT status, retry_count FROM receivable_reminder_deliveries`).get() as any;
  assert.deepEqual({ status: delivery.status, retryCount: delivery.retry_count }, { status: 'sent', retryCount: 1 });
});

test('failed external delivery does not retry beyond the single bounded retry', async () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  let calls = 0;
  const sender = async () => { calls += 1; throw new Error('telegram unavailable'); };
  await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(calls, 2);
  const third = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(calls, 2, 'third same-day run must not keep retrying external delivery');
  assert.equal(third.status, 'failed');
  assert.match(third.error ?? '', /retry limit/i);
});

test('same-day retry preparation never mutates outbox state for a delivery that is already sent', async () => {
  const db = openDb();
  const actor = seedActor(db);
  createOpenItemsSource(db);
  createRecipient(db, actor, {
    displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'detail', scopeMode: 'all', locationIds: [],
    telegramChatId: '12345',
  });
  const sender = async () => {};
  await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  db.prepare(`INSERT INTO receivable_reminder_open_items VALUES
    ('INV-LATE','cust-4','PT Terlambat',1,'2026-12-06','2026-12-06',500000,500000,'open')`).run();
  const before = (db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_outbox_items').get() as any).n;
  const second = await runExternalReminderDelivery(db, { now: NOW, businessDate: '2026-12-06', triggerType: 'manual', sender });
  assert.equal(second.deliveriesCreated, 0);
  assert.equal(second.sentCount, 0);
  const afterRows = db.prepare('SELECT invoice_id, status FROM receivable_reminder_outbox_items ORDER BY invoice_id').all() as any[];
  assert.equal(afterRows.length, before, 'closed sent delivery must not absorb late same-day invoices as pending work');
  assert.equal(afterRows.some((row) => row.invoice_id === 'INV-LATE'), false);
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
