import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { buildDigest, businessDateAndTime, renderDigestMessage } from './engine.ts';
import {
  activeSnoozes,
  createDeliveryWithOutbox,
  insertFollowUp,
  insertRun,
  insertSnooze,
  insertRecipient,
  listReminderRecipients,
  markDelivery,
  readOpenItems,
  readReminderConfig,
  revalidatePendingOutbox,
  revokeReminderRecipient,
  writeReminderConfig,
  type ReminderConfig,
  type ReminderRecipient,
} from './store.ts';
import type { ReceivableOpenItem, ReminderDigest, ReminderPrivacyMode } from './types.ts';

export class ReminderServiceError extends Error {}

function assertCapability(db: DatabaseSync, actor: ActorContext, key: string, locationId?: number | null): void {
  const access = requireCapability(db, actor, key, locationId === undefined ? {} : { locationId });
  if (!access.allowed) throw new ReminderServiceError(access.reason);
}

function requireLocation(locationId: number | null | undefined): number {
  if (!Number.isInteger(locationId) || Number(locationId) <= 0) throw new ReminderServiceError('locationId is required for piutang reminder access');
  return Number(locationId);
}

function configValues(config: ReminderConfig) {
  return {
    h7Enabled: config.h7Enabled,
    h1Enabled: config.h1Enabled,
    dueTodayEnabled: config.dueTodayEnabled,
    overdueEnabled: config.overdueEnabled,
    privacyMode: config.privacyMode,
  };
}

function emptyUnavailableDigest(businessDate: string, generatedAt: Date, timezone: string, config: ReminderConfig): ReminderDigest {
  return {
    sourceStatus: 'unavailable',
    businessDate,
    generatedAt,
    timezone,
    buckets: {
      h7: { count: 0, amount: 0 }, h1: { count: 0, amount: 0 },
      due_today: { count: 0, amount: 0 }, overdue: { count: 0, amount: 0 },
    },
    totalCount: 0,
    totalAmount: 0,
    items: [],
    priorityCustomers: [],
  };
}

export function readInAppDigest(db: DatabaseSync, actor: ActorContext, input: { locationId?: number | null; now?: Date } = {}): ReminderDigest {
  const locationId = requireLocation(input.locationId ?? actor.locationId);
  assertCapability(db, actor, 'piutang.reminder.view', locationId);
  const now = input.now ?? new Date();
  const config = readReminderConfig(db);
  const { businessDate } = businessDateAndTime(now, config.timezone);
  const items = readOpenItems(db);
  if (items === null) return emptyUnavailableDigest(businessDate, now, config.timezone, config);
  return buildDigest({
    items,
    businessDate,
    generatedAt: now,
    timezone: config.timezone,
    config: configValues(config),
    locationIds: [locationId],
    snoozes: activeSnoozes(db, businessDate),
  });
}

function validTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function upsertReminderConfig(db: DatabaseSync, actor: ActorContext, input: ReminderConfig): ReminderConfig {
  assertCapability(db, actor, 'piutang.reminder.configure', actor.locationId ?? undefined);
  if (!validTimezone(input.timezone)) throw new ReminderServiceError('timezone must be a valid IANA timezone');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.sendTime)) throw new ReminderServiceError('sendTime must use HH:mm 24-hour format');
  if (!input.h7Enabled && !input.h1Enabled && !input.dueTodayEnabled && !input.overdueEnabled) {
    throw new ReminderServiceError('at least one reminder bucket must stay enabled');
  }
  if (input.privacyMode !== 'ringkas' && input.privacyMode !== 'detail') throw new ReminderServiceError('privacyMode must be ringkas or detail');
  const before = readReminderConfig(db);
  writeReminderConfig(db, input, actor.userId);
  writeAuditEvent(db, {
    actor,
    action: 'piutang.reminder.config_updated',
    objectType: 'receivable_reminder_config',
    objectId: 'local',
    outcome: 'success',
    before,
    after: input,
  });
  return input;
}

export function createRecipient(db: DatabaseSync, actor: ActorContext, input: {
  displayName: string;
  channel: 'in_app' | 'telegram';
  privacyMode: 'inherit' | ReminderPrivacyMode;
  scopeMode: 'all' | 'selected';
  locationIds: number[];
  userId?: string | null;
  telegramChatId?: string | null;
  telegramUsername?: string | null;
}): ReminderRecipient {
  assertCapability(db, actor, 'piutang.reminder.manage_recipients', actor.locationId ?? undefined);
  if (!input.displayName.trim()) throw new ReminderServiceError('displayName is required');
  if (input.channel === 'telegram' && !input.telegramChatId?.trim()) throw new ReminderServiceError('telegramChatId is required until pairing flow is implemented');
  if (input.scopeMode === 'selected' && input.locationIds.length === 0) throw new ReminderServiceError('selected recipient scope requires at least one location');
  if (input.scopeMode === 'all' && input.locationIds.length !== 0) throw new ReminderServiceError('all recipient scope cannot carry explicit locations');
  const recipient = insertRecipient(db, { ...input, displayName: input.displayName.trim(), createdBy: actor.userId });
  writeAuditEvent(db, {
    actor,
    action: 'piutang.reminder.recipient_created',
    objectType: 'receivable_reminder_recipient',
    objectId: recipient.id,
    outcome: 'success',
    after: {
      displayName: recipient.displayName,
      channel: recipient.channel,
      privacyMode: recipient.privacyMode,
      scopeMode: recipient.scopeMode,
      locationIds: recipient.locationIds,
      hasTelegramChatId: recipient.telegramChatId !== null,
      telegramUsername: recipient.telegramUsername,
    },
  });
  return recipient;
}

export function revokeRecipient(db: DatabaseSync, actor: ActorContext, recipientId: string, reason?: string | null): ReminderRecipient {
  assertCapability(db, actor, 'piutang.reminder.manage_recipients', actor.locationId ?? undefined);
  const before = listReminderRecipients(db).find((recipient) => recipient.id === recipientId);
  if (!before || before.status !== 'active') throw new ReminderServiceError('active reminder recipient was not found');
  if (!revokeReminderRecipient(db, recipientId, actor.userId, reason ?? null)) throw new ReminderServiceError('active reminder recipient was not found');
  writeAuditEvent(db, {
    actor,
    action: 'piutang.reminder.recipient_revoked',
    objectType: 'receivable_reminder_recipient',
    objectId: recipientId,
    outcome: 'success',
    before: { status: before.status, displayName: before.displayName, channel: before.channel, scopeMode: before.scopeMode, locationIds: before.locationIds },
    after: { status: 'revoked', reason: reason ?? null },
  });
  return { ...before, status: 'revoked' };
}

export function listRecipients(db: DatabaseSync, actor: ActorContext): ReminderRecipient[] {
  assertCapability(db, actor, 'piutang.reminder.manage_recipients', actor.locationId ?? undefined);
  return listReminderRecipients(db);
}

export function snoozeReminderTarget(db: DatabaseSync, actor: ActorContext, input: {
  targetType: 'invoice' | 'customer';
  targetId: string;
  locationId: number;
  snoozedUntil: string;
  reason: string;
}): { id: string } {
  const locationId = requireLocation(input.locationId);
  assertCapability(db, actor, 'piutang.reminder.view', locationId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.snoozedUntil)) throw new ReminderServiceError('snoozedUntil must use YYYY-MM-DD');
  if (!input.reason.trim()) throw new ReminderServiceError('snooze reason is required');
  const id = insertSnooze(db, {
    ...input,
    locationId,
    reason: input.reason.trim(),
    actorUserId: actor.userId,
    actorSessionId: actor.sessionId,
    actorDeviceId: actor.deviceId,
  });
  writeAuditEvent(db, {
    actor,
    action: 'piutang.reminder.snoozed',
    objectType: input.targetType === 'invoice' ? 'receivable_invoice' : 'customer',
    objectId: input.targetId,
    outcome: 'success',
    after: { snoozedUntil: input.snoozedUntil, reason: input.reason.trim(), locationId },
  });
  return { id };
}

export function recordFollowUp(db: DatabaseSync, actor: ActorContext, input: {
  invoiceId: string;
  locationId: number;
  outcome: 'contacted' | 'promise_to_pay' | 'invoice_requested' | 'dispute' | 'no_response' | 'other';
  promiseDate?: string | null;
  note?: string | null;
}): { id: string } {
  const locationId = requireLocation(input.locationId);
  assertCapability(db, actor, 'piutang.followup.create', locationId);
  const items = readOpenItems(db);
  if (items === null) throw new ReminderServiceError('receivable open-items source is unavailable');
  const invoice = items.find((item) => item.invoiceId === input.invoiceId && item.locationId === locationId);
  if (!invoice) throw new ReminderServiceError('invoice is not present in the accessible piutang reminder source');
  const result = insertFollowUp(db, {
    ...input,
    customerId: invoice.customerId,
    locationId,
    actorUserId: actor.userId,
    actorSessionId: actor.sessionId,
    actorDeviceId: actor.deviceId,
  });
  writeAuditEvent(db, {
    actor,
    action: 'piutang.followup.recorded',
    objectType: 'receivable_invoice',
    objectId: input.invoiceId,
    outcome: 'success',
    after: { outcome: input.outcome, promiseDate: input.promiseDate ?? null, note: input.note ?? null, customerId: invoice.customerId, locationId },
  });
  return result;
}

export function revalidatePendingReminderOutbox(db: DatabaseSync): { paid: number; cancelled: number } {
  return revalidatePendingOutbox(db);
}

export interface DeliveryRunResult {
  businessDate: string;
  status: 'success' | 'failed' | 'no_source' | 'skipped';
  documentsCount: number;
  candidatesCount: number;
  deliveriesCreated: number;
  sentCount: number;
  error: string | null;
  runId: string;
}

export async function runExternalReminderDelivery(db: DatabaseSync, input: {
  now?: Date;
  businessDate?: string;
  triggerType: 'scheduled' | 'app_open' | 'manual' | 'test';
  sender?: (message: string, recipient: ReminderRecipient) => Promise<void> | void;
  actor?: ActorContext;
}): Promise<DeliveryRunResult> {
  const now = input.now ?? new Date();
  const config = readReminderConfig(db);
  const businessDate = input.businessDate ?? businessDateAndTime(now, config.timezone).businessDate;
  const items = readOpenItems(db);
  if (items === null) {
    const runId = insertRun(db, {
      triggerType: input.triggerType,
      businessDate,
      status: 'no_source',
      documentsCount: 0,
      candidatesCount: 0,
      deliveriesCreated: 0,
      sentCount: 0,
      actorUserId: input.actor?.userId ?? null,
      actorSessionId: input.actor?.sessionId ?? null,
      actorDeviceId: input.actor?.deviceId ?? null,
    });
    return { businessDate, status: 'no_source', documentsCount: 0, candidatesCount: 0, deliveriesCreated: 0, sentCount: 0, error: null, runId };
  }

  revalidatePendingOutbox(db);
  const recipients = listReminderRecipients(db, true).filter((recipient) => recipient.channel === 'telegram');
  const plans: Array<{ recipient: ReminderRecipient; message: string; digest: ReturnType<typeof buildDigest> }> = [];
  let candidates = 0;
  for (const recipient of recipients) {
    const digest = buildDigest({
      items,
      businessDate,
      generatedAt: now,
      timezone: config.timezone,
      config: configValues(config),
      locationIds: recipient.scopeMode === 'selected' ? recipient.locationIds : undefined,
      snoozes: activeSnoozes(db, businessDate),
    });
    candidates += digest.totalCount;
    if (digest.totalCount === 0) continue;
    const privacy = recipient.privacyMode === 'inherit' ? config.privacyMode : recipient.privacyMode;
    plans.push({ recipient, digest, message: renderDigestMessage(digest, privacy) });
  }

  if (plans.length > 0 && input.sender === undefined) {
    const error = 'telegram sender is not configured; set KASIR_PIUTANG_TELEGRAM_BOT_TOKEN in the server or CLI environment';
    const runId = insertRun(db, { triggerType: input.triggerType, businessDate, status: 'failed', error, documentsCount: items.length, candidatesCount: candidates, deliveriesCreated: 0, sentCount: 0, actorUserId: input.actor?.userId ?? null, actorSessionId: input.actor?.sessionId ?? null, actorDeviceId: input.actor?.deviceId ?? null });
    return { businessDate, status: 'failed', documentsCount: items.length, candidatesCount: candidates, deliveriesCreated: 0, sentCount: 0, error, runId };
  }

  let created = 0;
  let sent = 0;
  let firstError: string | null = null;
  for (const plan of plans) {
    const delivery = createDeliveryWithOutbox(db, {
      recipientId: plan.recipient.id,
      channel: plan.recipient.channel,
      businessDate,
      summaryJson: JSON.stringify({ totalCount: plan.digest.totalCount, totalAmount: plan.digest.totalAmount, buckets: plan.digest.buckets }),
      messageHash: createHash('sha256').update(plan.message).digest('hex'),
      items: plan.digest.items,
    });
    if (!delivery.created) continue;
    created += 1;
    try {
      await input.sender?.(plan.message, plan.recipient);
      markDelivery(db, delivery.deliveryId, 'sent');
      sent += 1;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      firstError ??= reason;
      markDelivery(db, delivery.deliveryId, 'failed', reason);
    }
  }
  const status = firstError === null ? 'success' : 'failed';
  const runId = insertRun(db, {
    triggerType: input.triggerType,
    businessDate,
    status,
    error: firstError,
    documentsCount: items.length,
    candidatesCount: candidates,
    deliveriesCreated: created,
    sentCount: sent,
    actorUserId: input.actor?.userId ?? null,
    actorSessionId: input.actor?.sessionId ?? null,
    actorDeviceId: input.actor?.deviceId ?? null,
  });
  return { businessDate, status, documentsCount: items.length, candidatesCount: candidates, deliveriesCreated: created, sentCount: sent, error: firstError, runId };
}
