import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import type { OpenReceivableDocumentInput } from './policy.ts';
import { findDuplicateWarnings } from './duplicate-warning.ts';
import { getCustomerDetail, getEffectiveCreditPolicy, type DuplicateWarning } from './service.ts';

export interface CustomerExposureReadModel {
  status: 'exact' | 'unavailable';
  outstandingAmountMinor: string | null;
  openDocumentCount: number | null;
  maxOverdueDays: number | null;
  asOfBusinessDate: string | null;
  source: 'receivables-open-items' | 'unavailable';
  reason: string | null;
}

export interface CustomerExposureProvider {
  readModel(customerId: string): CustomerExposureReadModel;
  openDocuments(customerId: string): readonly OpenReceivableDocumentInput[] | null;
}

export type CustomerAdminSummary = ReturnType<typeof getCustomerDetail> & {
  effectivePolicy: ReturnType<typeof getEffectiveCreditPolicy>;
  duplicateWarnings: DuplicateWarning[];
  exposure: CustomerExposureReadModel;
  holdMetadata: {
    setByUserId: string | null;
    setAt: string | null;
    updatedByUserId: string | null;
    updatedAt: string | null;
  };
  manualHoldEvents: Array<{
    id: string;
    eventType: string;
    mode: string;
    activeBefore: boolean;
    activeAfter: boolean;
    reasonBefore: string | null;
    reasonAfter: string | null;
    validUntilBefore: string | null;
    validUntilAfter: string | null;
    actorUserId: string;
    actorSessionId: string | null;
    actorDeviceId: string | null;
    actorLocationId: number | null;
    occurredAt: string;
  }>;
  redaction: {
    customerNotes: boolean;
    contactNotes: boolean;
    creditNotes: boolean;
    holdReason: boolean;
    manualHoldEventReasons: boolean;
  };
};

type Row = Record<string, unknown>;

function allowed(db: DatabaseSync, actor: ActorContext, permission: string): boolean {
  return requireCapability(db, actor, permission, { locationId: actor.locationId }).allowed;
}

function assertCustomerRead(db: DatabaseSync, actor: ActorContext): void {
  if (!actor || typeof actor !== 'object') throw new TypeError('actor context is required');
  if (!allowed(db, actor, 'customer.read')) throw new Error('access denied');
}

export function unavailableCustomerExposureReadModel(): CustomerExposureReadModel {
  return Object.freeze({
    status: 'unavailable',
    outstandingAmountMinor: null,
    openDocumentCount: null,
    maxOverdueDays: null,
    asOfBusinessDate: null,
    source: 'unavailable',
    reason: 'receivables exposure provider unavailable',
  });
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function getCustomerAdminSummary(
  db: DatabaseSync,
  actor: ActorContext,
  customerId: string,
  exposureProvider?: CustomerExposureProvider,
): CustomerAdminSummary {
  assertCustomerRead(db, actor);
  const detail = getCustomerDetail(db, actor, customerId);
  const effectivePolicy = getEffectiveCreditPolicy(db, actor, customerId);
  const canWriteCustomer = allowed(db, actor, 'customer.write');
  const canWriteCreditPolicy = allowed(db, actor, 'customer.credit_policy.write');
  const canWriteHold = allowed(db, actor, 'customer.credit_hold.write');

  if (!canWriteCustomer) {
    detail.notes = null;
    for (const contact of detail.contacts) contact.notes = null;
  }
  if (!canWriteCreditPolicy) detail.creditPolicy.creditNotes = null;
  if (!canWriteHold) {
    detail.creditPolicy.holdReason = null;
    if (effectivePolicy.manualHold) effectivePolicy.manualHold.reason = null;
  }

  const policy = db.prepare(`
    SELECT hold_set_by_user_id, hold_set_at, hold_updated_by_user_id, hold_updated_at
    FROM customer_credit_policies WHERE customer_id = ?
  `).get(customerId) as Row | undefined;
  const eventRows = db.prepare(`
    SELECT id, event_type, mode, active_before, active_after, reason_before, reason_after,
      valid_until_before, valid_until_after, actor_user_id, actor_session_id, actor_device_id,
      actor_location_id, occurred_at
    FROM customer_manual_hold_events
    WHERE customer_id = ?
    ORDER BY occurred_at DESC, rowid DESC
    LIMIT 10
  `).all(customerId) as Row[];

  return {
    ...detail,
    effectivePolicy,
    duplicateWarnings: findDuplicateWarnings(db, customerId, detail.displayName, detail.phone),
    exposure: exposureProvider?.readModel(customerId) ?? unavailableCustomerExposureReadModel(),
    holdMetadata: {
      setByUserId: textOrNull(policy?.hold_set_by_user_id),
      setAt: textOrNull(policy?.hold_set_at),
      updatedByUserId: textOrNull(policy?.hold_updated_by_user_id),
      updatedAt: textOrNull(policy?.hold_updated_at),
    },
    manualHoldEvents: eventRows.map((row) => ({
      id: String(row.id),
      eventType: String(row.event_type),
      mode: String(row.mode),
      activeBefore: Number(row.active_before) === 1,
      activeAfter: Number(row.active_after) === 1,
      reasonBefore: canWriteHold ? textOrNull(row.reason_before) : null,
      reasonAfter: canWriteHold ? textOrNull(row.reason_after) : null,
      validUntilBefore: textOrNull(row.valid_until_before),
      validUntilAfter: textOrNull(row.valid_until_after),
      actorUserId: String(row.actor_user_id),
      actorSessionId: textOrNull(row.actor_session_id),
      actorDeviceId: textOrNull(row.actor_device_id),
      actorLocationId: row.actor_location_id === null ? null : Number(row.actor_location_id),
      occurredAt: String(row.occurred_at),
    })),
    redaction: {
      customerNotes: !canWriteCustomer,
      contactNotes: !canWriteCustomer,
      creditNotes: !canWriteCreditPolicy,
      holdReason: !canWriteHold,
      manualHoldEventReasons: !canWriteHold,
    },
  };
}
