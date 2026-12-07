import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

test('schema v10 creates receivable reminder persistence with logical dedupe key', () => {
  const db = openDb();
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 16);

  for (const table of [
    'receivable_reminder_configs',
    'receivable_reminder_recipients',
    'receivable_reminder_recipient_locations',
    'receivable_reminder_pairing_codes',
    'receivable_reminder_snoozes',
    'receivable_followups',
    'receivable_reminder_deliveries',
    'receivable_reminder_outbox_items',
    'receivable_reminder_runs',
  ]) {
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table), `${table} missing`);
  }

  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO receivable_reminder_recipients(id, tenant_id, channel, display_name, scope_mode, status)
    VALUES ('recipient-1', 'local', 'telegram', 'Owner', 'all', 'active');
    INSERT INTO receivable_reminder_deliveries(id, tenant_id, recipient_id, channel, business_date, status, summary_json, message_hash)
    VALUES ('delivery-1', 'local', 'recipient-1', 'telegram', '2026-12-06', 'pending', '{}', 'hash');
    INSERT INTO receivable_reminder_outbox_items(
      id, delivery_id, tenant_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount, status
    ) VALUES (
      'item-1', 'delivery-1', 'local', 1, 'INV-1', 'overdue', '2026-12-06', 'recipient-1', 'telegram', 1000, 'pending'
    );
  `);

  assert.throws(() => db.prepare(`
    INSERT INTO receivable_reminder_outbox_items(
      id, delivery_id, tenant_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount, status
    ) VALUES (
      'item-2', 'delivery-1', 'local', 1, 'INV-1', 'overdue', '2026-12-06', 'recipient-1', 'telegram', 1000, 'pending'
    )
  `).run(), /UNIQUE|constraint/i);
});

test('reminder permission surface is explicit active or reserved and registry-valid', async () => {
  const registry = await import('../src/identity/permission-registry.ts');
  const byKey = new Map(registry.PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));
  for (const key of [
    'piutang.reminder.view',
    'piutang.reminder.configure',
    'piutang.reminder.manage_recipients',
    'piutang.followup.create',
  ]) {
    assert.equal(byKey.get(key)?.status, 'active', `${key} active`);
  }
  assert.equal(byKey.get('piutang.payment.create')?.status, 'active');
  assert.ok(registry.LOCATION_REQUIRED_PERMISSION_KEYS.includes('piutang.payment.create'));
  assert.equal(byKey.get('customer.credit_hold.write')?.status, 'active');
  assert.ok(registry.LOCATION_REQUIRED_PERMISSION_KEYS.includes('piutang.reminder.view'));
  assert.ok(registry.LOCATION_REQUIRED_PERMISSION_KEYS.includes('piutang.followup.create'));
  assert.equal(registry.PIN_SESSION_ALLOWED_KEYS.includes('piutang.reminder.view'), false, 'piutang visibility must not be PIN-session scope');
  assert.doesNotThrow(() => registry.validatePermissionRegistry());
});
