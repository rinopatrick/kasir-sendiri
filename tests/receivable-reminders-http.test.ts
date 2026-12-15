import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { seedReceivableReminderItems } from './helpers/receivable-reminder-fixtures.ts';

const PASSWORD = 'owner test password';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function authenticate(port: number): Promise<Record<string, string>> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: PASSWORD, deviceName: 'API test device', locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  const cookies = bootstrap.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return {
    cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': bootstrap.json.csrfToken,
  };
}

function seedReminderItems(db: DatabaseSync): void {
  seedReceivableReminderItems(db, [
    { invoiceId: 'INV-1', customerId: 'cust-1', customerName: 'PT Maju', locationId: 1, documentDate: '2026-11-20', dueDate: '2026-11-24', originalAmountMinor: 980000000n },
    { invoiceId: 'INV-2', customerId: 'cust-2', customerName: 'CV Cabang', locationId: 2, documentDate: '2026-12-01', dueDate: '2026-12-13', originalAmountMinor: 400000000n },
  ]);
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

test('piutang reminder API serves scoped digest and explicit source state', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await authenticate(port);
    seedReminderItems(db);
    const owner = db.prepare('SELECT id FROM auth_users WHERE username = ?').get('owner') as { id: string };
    db.prepare("UPDATE customers SET phone = '0812-0000-1111' WHERE id = 'cust-1'").run();
    db.prepare(`
      INSERT INTO customer_contact_persons(id, customer_id, name, phone, is_primary, active, created_by_user_id)
      VALUES ('contact-1', 'cust-1', 'Bu Rina', '0813 2222 3333', 1, 1, ?)
    `).run(owner.id);
    const denied = await call(port, 'GET', '/api/piutang/reminders/digest');
    assert.equal(denied.status, 401);
    const digest = await call(port, 'GET', '/api/piutang/reminders/digest?locationId=1', undefined, auth);
    assert.equal(digest.status, 200);
    assert.equal(digest.json.sourceStatus, 'available');
    assert.equal(digest.json.totalCount, 1);
    assert.equal(digest.json.totalAmountMinor, '980000000');
    assert.equal(typeof digest.json.buckets.overdue.amountMinor, 'string');
    assert.equal(digest.json.items[0].invoiceId, 'INV-1');
    assert.equal(digest.json.items[0].originalAmountMinor, '980000000');
    assert.equal(digest.json.items[0].originalAmountUnknown, false);
    assert.equal(digest.json.items[0].outstandingAmountMinor, '980000000');
    assert.equal(digest.json.items[0].outstandingAmount, undefined);
    assert.equal(digest.json.items[0].customerPhone, '0812-0000-1111');
    assert.equal(digest.json.items[0].contactName, 'Bu Rina');
    assert.equal(digest.json.items[0].contactPhone, '0813 2222 3333');

    db.prepare(`INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, 'piutang.reminder.view', 'deny', 'test denial', 'test')`).run(owner.id);
    const forbidden = await call(port, 'GET', '/api/piutang/reminders/digest?locationId=1', undefined, auth);
    assert.equal(forbidden.status, 403);
  } finally {
    await close(server);
  }
});

test('piutang reminder API mutates config recipient snooze and follow-up with CSRF', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await authenticate(port);
    seedReminderItems(db);
    const noCsrf = await call(port, 'PATCH', '/api/piutang/reminders/config', {
      timezone: 'Asia/Jakarta', sendTime: '06:30', h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail',
    }, { cookie: auth.cookie });
    assert.equal(noCsrf.status, 403);

    const config = await call(port, 'PATCH', '/api/piutang/reminders/config', {
      timezone: 'Asia/Jakarta', sendTime: '06:30', h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'detail',
    }, auth);
    assert.equal(config.status, 200);
    assert.equal(config.json.sendTime, '06:30');

    const recipient = await call(port, 'POST', '/api/piutang/reminders/recipients', {
      displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'ringkas', scopeMode: 'selected', locationIds: [1], telegramChatId: '12345',
    }, auth);
    assert.equal(recipient.status, 201);
    const recipients = await call(port, 'GET', '/api/piutang/reminders/recipients', undefined, auth);
    assert.equal(recipients.status, 200);
    assert.equal(recipients.json.length, 1);
    const revoked = await call(port, 'POST', `/api/piutang/reminders/recipients/${recipient.json.id}/revoke`, { reason: 'ganti channel' }, auth);
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.status, 'revoked');
    const recipientsAfter = await call(port, 'GET', '/api/piutang/reminders/recipients', undefined, auth);
    assert.equal(recipientsAfter.json[0].status, 'revoked');

    const invalidRecipient = await call(port, 'POST', '/api/piutang/reminders/recipients', {
      displayName: 'Invalid', channel: 'sms', privacyMode: 'ringkas', scopeMode: 'selected', locationIds: [1],
    }, auth);
    assert.equal(invalidRecipient.status, 400);
    assert.match(invalidRecipient.json.error, /channel/i);

    const snooze = await call(port, 'POST', '/api/piutang/reminders/snoozes', {
      targetType: 'invoice', targetId: 'INV-1', locationId: 1, snoozedUntil: '2099-01-01', reason: 'sudah dihubungi',
    }, auth);
    assert.equal(snooze.status, 201);
    const digest = await call(port, 'GET', '/api/piutang/reminders/digest?locationId=1', undefined, auth);
    assert.equal(digest.json.totalCount, 0);

    const followup = await call(port, 'POST', '/api/piutang/followups', {
      invoiceId: 'INV-1', locationId: 1, outcome: 'promise_to_pay', promiseDate: '2099-01-05', note: 'janji transfer',
    }, auth);
    assert.equal(followup.status, 201);
    const audits = db.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE action LIKE 'piutang.%'`).get() as { n: number };
    assert.ok(audits.n >= 4);
  } finally {
    await close(server);
  }
});

test('piutang manual reminder run is CSRF protected and reports missing sender without poisoning dedupe', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await authenticate(port);
    seedReminderItems(db);
    const recipient = await call(port, 'POST', '/api/piutang/reminders/recipients', {
      displayName: 'Owner Telegram', channel: 'telegram', privacyMode: 'ringkas', scopeMode: 'all', locationIds: [], telegramChatId: '12345',
    }, auth);
    assert.equal(recipient.status, 201);
    const noCsrf = await call(port, 'POST', '/api/piutang/reminders/run', {}, { cookie: auth.cookie });
    assert.equal(noCsrf.status, 403);
    const run = await call(port, 'POST', '/api/piutang/reminders/run', {}, auth);
    assert.equal(run.status, 200);
    assert.equal(run.json.status, 'failed');
    assert.equal(run.json.deliveriesCreated, 0);
    assert.match(run.json.error, /sender is not configured/i);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM receivable_reminder_deliveries').get() as any).n, 0);
  } finally {
    await close(server);
  }
});
