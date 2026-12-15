import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { parseMoneyMinorString } from '../lib/exact-values.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';
import type { ReceivableOpenItem, ReminderConfigValues, ReminderPrivacyMode, ReminderSnoozeInput } from './types.ts';

export interface ReminderConfig extends ReminderConfigValues {
  timezone: string;
  sendTime: string;
}

export interface ReminderRecipient {
  id: string;
  userId: string | null;
  channel: 'in_app' | 'telegram';
  displayName: string;
  privacyMode: 'inherit' | ReminderPrivacyMode;
  scopeMode: 'all' | 'selected';
  status: 'active' | 'revoked';
  telegramChatId: string | null;
  telegramUsername: string | null;
  locationIds: number[];
}

function bool(value: unknown): boolean {
  return Number(value) === 1;
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function hasOpenItemsSource(db: DatabaseSync): boolean {
  const row = db.prepare(`SELECT 1 AS found FROM sqlite_master WHERE type IN ('table','view') AND name = 'receivable_reminder_open_items'`).get() as { found: number } | undefined;
  return row !== undefined;
}

export interface OpenItemsReadOptions {
  locationIds?: readonly number[];
  invoiceId?: string;
  openOnly?: boolean;
}

export function readOpenItems(db: DatabaseSync, options: OpenItemsReadOptions = {}): ReceivableOpenItem[] | null {
  if (!hasOpenItemsSource(db)) return null;
  if (options.locationIds !== undefined && options.locationIds.length === 0) return [];
  const where: string[] = [];
  const params: SQLInputValue[] = [];
  if (options.locationIds !== undefined) {
    for (const locationId of options.locationIds) {
      if (!Number.isSafeInteger(locationId) || locationId <= 0) throw new TypeError('locationIds must contain positive integers');
    }
    where.push(`location_id IN (${options.locationIds.map(() => '?').join(',')})`);
    params.push(...options.locationIds);
  }
  if (options.invoiceId !== undefined) {
    if (typeof options.invoiceId !== 'string' || options.invoiceId.trim() === '') throw new TypeError('invoiceId must be non-empty string');
    where.push('invoice_id = ?');
    params.push(options.invoiceId);
  }
  if (options.openOnly === true) where.push("outstanding_amount_minor > 0 AND status IN ('open','partial')");
  const statement = db.prepare(`
    SELECT invoice_id, customer_id, customer_name, location_id, document_date, due_date,
      original_amount_minor, original_amount_unknown, outstanding_amount_minor, status
    FROM receivable_reminder_open_items
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(...params) as Array<Record<string, unknown>>;
  const customerIds = [...new Set(rows.map((row) => String(row.customer_id)))];
  const customerPhones = new Map<string, string | null>();
  const contacts = new Map<string, { name: string; phone: string | null }>();
  if (customerIds.length > 0) {
    const placeholders = customerIds.map(() => '?').join(',');
    const customerRows = db.prepare(`SELECT id, phone FROM customers WHERE id IN (${placeholders})`).all(...customerIds) as Array<Record<string, unknown>>;
    for (const customer of customerRows) customerPhones.set(String(customer.id), customer.phone === null ? null : String(customer.phone));
    const contactRows = db.prepare(`
      SELECT customer_id, name, phone
      FROM customer_contact_persons
      WHERE customer_id IN (${placeholders}) AND active = 1 AND phone IS NOT NULL AND trim(phone) <> ''
      ORDER BY customer_id, is_primary DESC, name COLLATE NOCASE
    `).all(...customerIds) as Array<Record<string, unknown>>;
    for (const contact of contactRows) {
      const customerId = String(contact.customer_id);
      if (!contacts.has(customerId)) contacts.set(customerId, { name: String(contact.name), phone: contact.phone === null ? null : String(contact.phone) });
    }
  }
  return rows.map((row) => {
    const originalAmountMinor = row.original_amount_minor === null
      ? null
      : exactSqliteBigInt(row.original_amount_minor, 'receivable_reminder_open_items.original_amount_minor').toString(10);
    const originalAmountUnknown = exactSqliteBigInt(row.original_amount_unknown, 'receivable_reminder_open_items.original_amount_unknown') === 1n;
    if (originalAmountUnknown !== (originalAmountMinor === null)) {
      throw new TypeError(`original amount metadata mismatch for ${String(row.invoice_id)}`);
    }
    return {
      invoiceId: String(row.invoice_id),
      customerId: String(row.customer_id),
      customerName: String(row.customer_name),
      customerPhone: customerPhones.get(String(row.customer_id)) ?? null,
      contactName: contacts.get(String(row.customer_id))?.name ?? null,
      contactPhone: contacts.get(String(row.customer_id))?.phone ?? null,
      locationId: Number(exactSqliteBigInt(row.location_id, 'receivable_reminder_open_items.location_id')),
      documentDate: String(row.document_date),
      dueDate: String(row.due_date),
      originalAmountMinor,
      originalAmountUnknown,
      outstandingAmountMinor: exactSqliteBigInt(row.outstanding_amount_minor, 'receivable_reminder_open_items.outstanding_amount_minor').toString(10),
      status: String(row.status),
    };
  });
}

function legacyOutboxRealAmount(minor: string, invoiceId: string): number {
  const units = parseMoneyMinorString(minor).units;
  const maximum = BigInt(Number.MAX_SAFE_INTEGER);
  if (units <= 0n || units > maximum) {
    throw new TypeError(`legacy outbox REAL amount cannot exactly represent ${minor} minor units for ${invoiceId}`);
  }
  return Number(units);
}

function insertOutboxItem(db: DatabaseSync, input: { deliveryId: string; locationId: number; invoiceId: string; bucket: string; businessDate: string; recipientId: string; channel: 'in_app' | 'telegram'; outstandingAmountMinor: string }): void {
  const amountMinor = parseMoneyMinorString(input.outstandingAmountMinor).units;
  if (isExactMoneyEm10RetirementComplete(db)) {
    db.prepare("INSERT OR IGNORE INTO receivable_reminder_outbox_items(id, delivery_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount_minor, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')")
      .run(randomUUID(), input.deliveryId, input.locationId, input.invoiceId, input.bucket, input.businessDate, input.recipientId, input.channel, amountMinor);
    return;
  }
  const amount = legacyOutboxRealAmount(input.outstandingAmountMinor, input.invoiceId);
  const hasExact = db.prepare("SELECT 1 AS found FROM pragma_table_info('receivable_reminder_outbox_items') WHERE name='amount_minor'").get() !== undefined;
  if (hasExact) {
    db.prepare("INSERT OR IGNORE INTO receivable_reminder_outbox_items(id, delivery_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount, amount_minor, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')")
      .run(randomUUID(), input.deliveryId, input.locationId, input.invoiceId, input.bucket, input.businessDate, input.recipientId, input.channel, amount, amountMinor);
    return;
  }
  db.prepare("INSERT OR IGNORE INTO receivable_reminder_outbox_items(id, delivery_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')")
    .run(randomUUID(), input.deliveryId, input.locationId, input.invoiceId, input.bucket, input.businessDate, input.recipientId, input.channel, amount);
}

export function readReminderConfig(db: DatabaseSync): ReminderConfig {
  const row = db.prepare('SELECT * FROM receivable_reminder_configs WHERE tenant_id = ?').get('local') as Record<string, unknown> | undefined;
  if (!row) throw new Error('reminder config row is missing');
  return {
    timezone: String(row.timezone),
    sendTime: String(row.send_time),
    h7Enabled: bool(row.h7_enabled),
    h1Enabled: bool(row.h1_enabled),
    dueTodayEnabled: bool(row.due_today_enabled),
    overdueEnabled: bool(row.overdue_enabled),
    privacyMode: row.privacy_mode as ReminderPrivacyMode,
  };
}

export function writeReminderConfig(db: DatabaseSync, input: ReminderConfig, updatedBy: string): void {
  db.prepare(`
    UPDATE receivable_reminder_configs
    SET timezone = ?, send_time = ?, h7_enabled = ?, h1_enabled = ?, due_today_enabled = ?, overdue_enabled = ?,
      privacy_mode = ?, updated_by = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE tenant_id = 'local'
  `).run(
    input.timezone, input.sendTime,
    input.h7Enabled ? 1 : 0, input.h1Enabled ? 1 : 0, input.dueTodayEnabled ? 1 : 0, input.overdueEnabled ? 1 : 0,
    input.privacyMode, updatedBy,
  );
}

export function insertRecipient(db: DatabaseSync, input: {
  displayName: string;
  channel: 'in_app' | 'telegram';
  privacyMode: 'inherit' | ReminderPrivacyMode;
  scopeMode: 'all' | 'selected';
  locationIds: number[];
  userId?: string | null;
  telegramChatId?: string | null;
  telegramUsername?: string | null;
  createdBy: string;
}): ReminderRecipient {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO receivable_reminder_recipients(
      id, user_id, channel, display_name, privacy_mode, scope_mode, telegram_chat_id, telegram_username, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, input.userId ?? null, input.channel, input.displayName, input.privacyMode, input.scopeMode,
    input.telegramChatId ?? null, input.telegramUsername ?? null, input.createdBy,
  );
  const locationStmt = db.prepare('INSERT INTO receivable_reminder_recipient_locations(recipient_id, location_id) VALUES (?, ?)');
  for (const locationId of input.locationIds) locationStmt.run(id, locationId);
  return { ...input, id, userId: input.userId ?? null, telegramChatId: input.telegramChatId ?? null, telegramUsername: input.telegramUsername ?? null, status: 'active' };
}

export function revokeReminderRecipient(db: DatabaseSync, recipientId: string, actorUserId: string, reason?: string | null): boolean {
  const result = db.prepare(`
    UPDATE receivable_reminder_recipients
    SET status = 'revoked', revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ? AND tenant_id = 'local' AND status = 'active'
  `).run(reason ?? null, recipientId);
  return result.changes > 0;
}

export function listReminderRecipients(db: DatabaseSync, activeOnly = false): ReminderRecipient[] {
  const rows = db.prepare(`
    SELECT * FROM receivable_reminder_recipients
    ${activeOnly ? `WHERE status = 'active'` : ''}
    ORDER BY created_at ASC, id ASC
  `).all() as Array<Record<string, unknown>>;
  const locations = db.prepare('SELECT recipient_id, location_id FROM receivable_reminder_recipient_locations ORDER BY location_id ASC').all() as Array<Record<string, unknown>>;
  const byRecipient = new Map<string, number[]>();
  for (const row of locations) {
    const key = String(row.recipient_id);
    byRecipient.set(key, [...(byRecipient.get(key) ?? []), Number(row.location_id)]);
  }
  return rows.map((row) => ({
    id: String(row.id),
    userId: row.user_id === null ? null : String(row.user_id),
    channel: row.channel as 'in_app' | 'telegram',
    displayName: String(row.display_name),
    privacyMode: row.privacy_mode as 'inherit' | ReminderPrivacyMode,
    scopeMode: row.scope_mode as 'all' | 'selected',
    status: row.status as 'active' | 'revoked',
    telegramChatId: row.telegram_chat_id === null ? null : String(row.telegram_chat_id),
    telegramUsername: row.telegram_username === null ? null : String(row.telegram_username),
    locationIds: byRecipient.get(String(row.id)) ?? [],
  }));
}

export function activeSnoozes(db: DatabaseSync, businessDate: string): ReminderSnoozeInput[] {
  const rows = db.prepare(`
    SELECT target_type, target_id, snoozed_until FROM receivable_reminder_snoozes
    WHERE revoked_at IS NULL AND snoozed_until >= ?
  `).all(businessDate) as Array<Record<string, unknown>>;
  return rows.map((row) => ({ targetType: row.target_type as 'invoice' | 'customer', targetId: String(row.target_id), snoozedUntil: String(row.snoozed_until) }));
}

export function insertSnooze(db: DatabaseSync, input: ReminderSnoozeInput & { locationId: number; reason: string; actorUserId: string; actorSessionId: string; actorDeviceId: string }): string {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO receivable_reminder_snoozes(id, target_type, target_id, location_id, snoozed_until, reason, actor_user_id, actor_session_id, actor_device_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.targetType, input.targetId, input.locationId, input.snoozedUntil, input.reason, input.actorUserId, input.actorSessionId, input.actorDeviceId);
  return id;
}

export function insertFollowUp(db: DatabaseSync, input: {
  invoiceId: string;
  customerId: string | null;
  locationId: number;
  outcome: 'contacted' | 'promise_to_pay' | 'invoice_requested' | 'dispute' | 'no_response' | 'other';
  promiseDate?: string | null;
  note?: string | null;
  actorUserId: string;
  actorSessionId: string;
  actorDeviceId: string;
}): { id: string } {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO receivable_followups(id, invoice_id, customer_id, location_id, outcome, promise_date, note, actor_user_id, actor_session_id, actor_device_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.invoiceId, input.customerId, input.locationId, input.outcome, input.promiseDate ?? null, input.note ?? null, input.actorUserId, input.actorSessionId, input.actorDeviceId);
  return { id };
}

export function createDeliveryWithOutbox(db: DatabaseSync, input: {
  recipientId: string;
  channel: 'in_app' | 'telegram';
  businessDate: string;
  summaryJson: string;
  messageHash: string;
  items: Array<{ invoiceId: string; locationId: number; bucket: string; outstandingAmountMinor: string }>;
}): { deliveryId: string; created: boolean } {
  return withImmediateTransaction(db, () => {
    const deliveryId = randomUUID();
    const inserted = db.prepare(`
      INSERT OR IGNORE INTO receivable_reminder_deliveries(id, recipient_id, channel, business_date, status, summary_json, message_hash)
      VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `).run(deliveryId, input.recipientId, input.channel, input.businessDate, input.summaryJson, input.messageHash);
    if (inserted.changes === 0) {
      const existing = db.prepare('SELECT id FROM receivable_reminder_deliveries WHERE recipient_id = ? AND channel = ? AND business_date = ?')
        .get(input.recipientId, input.channel, input.businessDate) as { id: string };
      return { deliveryId: existing.id, created: false };
    }
    for (const item of input.items) {
      insertOutboxItem(db, { deliveryId, locationId: item.locationId, invoiceId: item.invoiceId, bucket: item.bucket, businessDate: input.businessDate, recipientId: input.recipientId, channel: input.channel, outstandingAmountMinor: item.outstandingAmountMinor });
    }
    return { deliveryId, created: true };
  });
}

type ReminderRetryItem = { invoiceId: string; locationId: number; bucket: string; outstandingAmountMinor: string };

type ReminderRetryInput = {
  deliveryId: string;
  recipientId: string;
  channel: 'in_app' | 'telegram';
  businessDate: string;
  summaryJson: string;
  messageHash: string;
  items: ReminderRetryItem[];
};

function synchronizeRetryOutboxItems(db: DatabaseSync, input: ReminderRetryInput, writes: {
  reactivate: (item: ReminderRetryItem, rowId: string) => void;
  insert: (item: ReminderRetryItem) => void;
}): void {
  const desired = new Map<string, ReminderRetryItem>();
  for (const item of input.items) {
    desired.set(`${item.locationId}\0${item.invoiceId}\0${item.bucket}`, item);
  }
  const existingRows = db.prepare(`
    SELECT id, location_id, invoice_id, bucket, status
    FROM receivable_reminder_outbox_items
    WHERE delivery_id = ?
  `).all(input.deliveryId) as Array<Record<string, unknown>>;
  const existingKeys = new Set<string>();
  const cancel = db.prepare(`
    UPDATE receivable_reminder_outbox_items
    SET status = 'cancelled', error = 'not present in retry digest', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ?
  `);
  for (const row of existingRows) {
    const key = `${Number(row.location_id)}\0${String(row.invoice_id)}\0${String(row.bucket)}`;
    existingKeys.add(key);
    const desiredItem = desired.get(key);
    const status = String(row.status);
    if (desiredItem && ['pending', 'failed', 'cancelled'].includes(status)) {
      writes.reactivate(desiredItem, String(row.id));
    } else if (!desiredItem && ['pending', 'failed'].includes(status)) {
      cancel.run(String(row.id));
    }
  }
  for (const [key, item] of desired) {
    if (existingKeys.has(key)) continue;
    writes.insert(item);
  }
  db.prepare(`
    UPDATE receivable_reminder_deliveries
    SET status = 'pending', error = NULL, summary_json = ?, message_hash = ?, retry_count = retry_count + 1,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ?
  `).run(input.summaryJson, input.messageHash, input.deliveryId);
}

export function prepareReminderDeliveryRetry(db: DatabaseSync, input: ReminderRetryInput): 'ready' | 'exhausted' | 'closed' {
  const delivery = db.prepare('SELECT status, retry_count FROM receivable_reminder_deliveries WHERE id = ?')
    .get(input.deliveryId) as { status: string; retry_count: number } | undefined;
  if (!delivery) throw new Error('reminder delivery was not found for retry preparation');
  if (delivery.status !== 'pending' && delivery.status !== 'failed') return 'closed';
  if (Number(delivery.retry_count) >= 1) return 'exhausted';
  if (isExactMoneyEm10RetirementComplete(db)) {
    return withImmediateTransaction(db, () => {
      const reactivate = db.prepare(`
        UPDATE receivable_reminder_outbox_items
        SET status = 'pending', amount_minor = ?, error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?
      `);
      synchronizeRetryOutboxItems(db, input, {
        reactivate: (item, rowId) => {
          reactivate.run(parseMoneyMinorString(item.outstandingAmountMinor).units, rowId);
        },
        insert: (item) => {
          insertOutboxItem(db, {
            deliveryId: input.deliveryId,
            locationId: item.locationId,
            invoiceId: item.invoiceId,
            bucket: item.bucket,
            businessDate: input.businessDate,
            recipientId: input.recipientId,
            channel: input.channel,
            outstandingAmountMinor: item.outstandingAmountMinor,
          });
        },
      });
      return 'ready' as const;
    });
  }
  return withImmediateTransaction(db, () => {
    const reactivate = db.prepare(`
      UPDATE receivable_reminder_outbox_items
      SET status = 'pending', amount = ?, error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ?
    `);
    const insert = db.prepare(`
      INSERT OR IGNORE INTO receivable_reminder_outbox_items(id, delivery_id, location_id, invoice_id, bucket, business_date, recipient_id, channel, amount, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `);
    synchronizeRetryOutboxItems(db, input, {
      reactivate: (item, rowId) => {
        reactivate.run(legacyOutboxRealAmount(item.outstandingAmountMinor, item.invoiceId), rowId);
      },
      insert: (item) => {
        insert.run(randomUUID(), input.deliveryId, item.locationId, item.invoiceId, item.bucket, input.businessDate, input.recipientId, input.channel, legacyOutboxRealAmount(item.outstandingAmountMinor, item.invoiceId));
      },
    });
    return 'ready' as const;
  });
}

export function revalidatePendingOutbox(db: DatabaseSync): { paid: number; cancelled: number } {
  const items = readOpenItems(db);
  if (items === null) return { paid: 0, cancelled: 0 };
  const byInvoice = new Map(items.map((item) => [item.invoiceId, item]));
  const rows = db.prepare(`
    SELECT item.id, item.delivery_id, item.invoice_id
    FROM receivable_reminder_outbox_items item
    JOIN receivable_reminder_deliveries delivery ON delivery.id = item.delivery_id
    WHERE item.status IN ('pending', 'failed') AND delivery.status IN ('pending', 'failed')
  `).all() as Array<Record<string, unknown>>;
  const markItem = db.prepare(`
    UPDATE receivable_reminder_outbox_items
    SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ? AND status IN ('pending', 'failed')
  `);
  let paid = 0;
  let cancelled = 0;
  const affectedDeliveries = new Set<string>();
  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const invoiceId = String(row.invoice_id);
      const item = byInvoice.get(invoiceId);
      const invoiceCancelled = item !== undefined && ['cancelled', 'void'].includes(item.status.toLowerCase());
      const invoicePaid = item === undefined || parseMoneyMinorString(item.outstandingAmountMinor).units <= 0n || item.status.toLowerCase() === 'paid';
      if (!invoiceCancelled && !invoicePaid) continue;
      const status = invoiceCancelled ? 'skipped_cancelled' : 'skipped_paid';
      const changed = markItem.run(status, String(row.id)).changes;
      if (changed > 0) {
        if (status === 'skipped_paid') paid += 1;
        else cancelled += 1;
        affectedDeliveries.add(String(row.delivery_id));
      }
    }
    const pendingCount = db.prepare(`SELECT COUNT(*) AS n FROM receivable_reminder_outbox_items WHERE delivery_id = ? AND status = 'pending'`);
    const cancelDelivery = db.prepare(`
      UPDATE receivable_reminder_deliveries
      SET status = 'cancelled', error = 'all pending outbox items became obsolete before send', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ? AND status = 'pending'
    `);
    for (const deliveryId of affectedDeliveries) {
      const count = pendingCount.get(deliveryId) as { n: number };
      if (count.n === 0) cancelDelivery.run(deliveryId);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { paid, cancelled };
}

export function markDelivery(db: DatabaseSync, deliveryId: string, status: 'sent' | 'failed' | 'skipped_empty', error?: string): void {
  db.prepare(`
    UPDATE receivable_reminder_deliveries
    SET status = ?, error = ?, sent_at = CASE WHEN ? = 'sent' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE sent_at END,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ?
  `).run(status, error ?? null, status, deliveryId);
  db.prepare(`
    UPDATE receivable_reminder_outbox_items
    SET status = CASE WHEN ? = 'sent' THEN 'sent' WHEN ? = 'failed' THEN 'failed' ELSE 'cancelled' END,
      error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE delivery_id = ? AND status = 'pending'
  `).run(status, status, error ?? null, deliveryId);
}

export function insertRun(db: DatabaseSync, input: {
  triggerType: 'scheduled' | 'app_open' | 'manual' | 'test';
  businessDate: string;
  status: 'success' | 'failed' | 'no_source' | 'skipped';
  error?: string | null;
  documentsCount: number;
  candidatesCount: number;
  deliveriesCreated: number;
  sentCount: number;
  actorUserId?: string | null;
  actorSessionId?: string | null;
  actorDeviceId?: string | null;
}): string {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO receivable_reminder_runs(id, trigger_type, business_date, status, finished_at, error, documents_count, candidates_count, deliveries_created, sent_count, actor_user_id, actor_session_id, actor_device_id)
    VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.triggerType, input.businessDate, input.status, input.error ?? null, input.documentsCount, input.candidatesCount, input.deliveriesCreated, input.sentCount, input.actorUserId ?? null, input.actorSessionId ?? null, input.actorDeviceId ?? null);
  return id;
}
