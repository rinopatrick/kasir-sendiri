import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { findDuplicateWarnings } from './duplicate-warning.ts';
import { assertCreditMoneyText } from './money.ts';
import {
  evaluateProjectedCredit,
  resolveCreditPolicy,
  resolveDefaultCreditEnabled,
  type CustomerPolicyLevel,
  type DimensionLevels,
  type GlobalCreditPolicy,
  type OpenReceivableDocumentInput,
  type ProjectedCreditEvaluationInput,
  type ResolvedCreditPolicy,
  type TierPolicyLevel,
} from './policy.ts';

const ACCESS_DENIED = 'access denied';
const DIMS = ['max_outstanding_amount', 'max_open_document_count', 'max_overdue_days'] as const;

type Row = Record<string, unknown>;


const GLOBAL_POLICY_SELECT = `SELECT id, default_due_days, default_credit_enabled,
  CAST(max_outstanding_amount_minor AS TEXT) AS max_outstanding_amount_minor,
  max_outstanding_action, max_open_document_count, max_open_document_action,
  max_overdue_days, max_overdue_action, version, updated_by_user_id, updated_at
  FROM customer_credit_global_policy`;
const TIER_POLICY_SELECT = `SELECT tier_id, default_due_days, default_credit_enabled,
  max_outstanding_amount_mode, CAST(max_outstanding_amount_minor AS TEXT) AS max_outstanding_amount_minor,
  max_outstanding_action, max_open_document_count_mode, max_open_document_count, max_open_document_action,
  max_overdue_days_mode, max_overdue_days, max_overdue_action, version, updated_by_user_id, updated_at
  FROM customer_credit_tier_policies`;
const CUSTOMER_POLICY_SELECT = `SELECT customer_id, credit_enabled, default_due_days,
  max_outstanding_amount_mode, CAST(max_outstanding_amount_minor AS TEXT) AS max_outstanding_amount_minor,
  max_outstanding_action, max_open_document_count_mode, max_open_document_count, max_open_document_action,
  max_overdue_days_mode, max_overdue_days, max_overdue_action, credit_notes,
  hold_active, hold_mode, hold_reason, hold_valid_until, hold_set_by_user_id, hold_set_at,
  hold_updated_by_user_id, hold_updated_at, version, updated_by_user_id, updated_at
  FROM customer_credit_policies`;

function creditMoneyStoredAsInteger(db: DatabaseSync): boolean {
  const row = db.prepare("SELECT type FROM pragma_table_info('customer_credit_policies') WHERE name='max_outstanding_amount_minor'").get() as { type: string } | undefined;
  return row?.type.toUpperCase() === 'INTEGER';
}

function creditMoneyDbValue(db: DatabaseSync, value: string | null): string | bigint | null {
  if (value === null) return null;
  const canonical = assertCreditMoneyText(value, 'customer credit money storage');
  return creditMoneyStoredAsInteger(db) ? BigInt(canonical) : canonical;
}

export interface CustomerCreditPolicyView {
  creditEnabled: boolean; defaultDueDays: number | null; dimensions: DimensionLevels; creditNotes: string | null;
  holdActive: boolean; holdMode: unknown; holdReason: string | null; holdValidUntil: string | null; version: number;
}
export interface DuplicateWarning { customerId: string; code: string; displayName: string; reasons: string[] }
export interface CustomerView {
  id: string; code: string; displayName: string; legalName: string | null; typeKey: string; tierCode: string | null;
  status: string; phone: string | null; email: string | null; address: string | null; city: string | null; region: string | null;
  notes: string | null; source: string; verificationStatus: string; externalReference: string | null;
  creditPolicy: CustomerCreditPolicyView; createdAt: unknown; updatedAt: unknown; duplicateWarnings?: DuplicateWarning[];
}
export interface ContactView { id: unknown; customerId: unknown; name: unknown; roleTitle: unknown; phone: unknown; email: unknown; isPrimary: boolean; active: boolean; notes: unknown }


function assertCapability(db: DatabaseSync, actor: ActorContext, key: string): void {
  if (!actor || typeof actor !== 'object') throw new TypeError('actor context is required');
  if (!requireCapability(db, actor, key, { locationId: actor.locationId }).allowed) throw new Error(ACCESS_DENIED);
}
function assertAnyCapability(db: DatabaseSync, actor: ActorContext, keys: readonly string[]): void {
  if (!actor || typeof actor !== 'object') throw new TypeError('actor context is required');
  if (!keys.some((key) => requireCapability(db, actor, key, { locationId: actor.locationId }).allowed)) throw new Error(ACCESS_DENIED);
}
function text(value: unknown, name: string, max = 300): string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
  return value.trim();
}
function optionalText(value: unknown, name: string, max = 500): string | null {
  if (value === undefined || value === null || value === '') return null;
  return text(value, name, max);
}
function boolInt(value: unknown, name: string): number {
  if (typeof value !== 'boolean') throw new TypeError(`${name} must be boolean`);
  return value ? 1 : 0;
}
function minor(value: unknown, name: string): string | null {
  if (value === null) return null;
  return assertCreditMoneyText(value, name);
}
function nonNegative(value: unknown, name: string): number | null {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new TypeError(`${name} must be zero or positive integer`);
  return Number(value);
}
function businessDate(value: unknown, name: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw new TypeError(`${name} invalid`);
  return value;
}
function nowIso(): string { return new Date().toISOString(); }
function auditSnapshot(value: unknown): unknown {
  return value === undefined || value === null ? null : JSON.parse(JSON.stringify(value));
}
function audit(db: DatabaseSync, actor: ActorContext, action: string, objectId: string, before: unknown, after: unknown, objectType = 'customer', reason?: string | null): void {
  writeAuditEvent(db, { actor, action, objectType, objectId, outcome: 'success', reason: reason ?? undefined, before: auditSnapshot(before), after: auditSnapshot(after) });
}
function one(db: DatabaseSync, sql: string, ...params: unknown[]): Row {
  const row = db.prepare(sql).get(...params as never[]) as Row | undefined;
  if (!row) throw new Error('customer not found');
  return row;
}
function defaultTier(db: DatabaseSync): Row {
  const row = db.prepare('SELECT * FROM customer_tiers WHERE is_default = 1 AND active = 1').get() as Row | undefined;
  if (!row) throw new Error('default customer tier missing');
  return row;
}
function typeId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM customer_types WHERE key = ? AND active = 1').get(key) as { id: string } | undefined;
  if (!row) throw new TypeError('customer type invalid');
  return row.id;
}
function tierRow(db: DatabaseSync, code: string): Row {
  const row = db.prepare('SELECT * FROM customer_tiers WHERE code = ? COLLATE NOCASE AND active = 1').get(code) as Row | undefined;
  if (!row) throw new TypeError('customer tier invalid');
  return row;
}
function dimensionsFromRow(row: Row): DimensionLevels {
  const out: Record<string, unknown> = {};
  for (const dim of DIMS) {
    const amount = dim === 'max_outstanding_amount';
    const short = dim === 'max_outstanding_amount' ? 'max_outstanding' : dim === 'max_open_document_count' ? 'max_open_document' : 'max_overdue';
    out[dim] = {
      limit: { mode: row[`${dim}_mode`], value: row[amount ? `${dim}_minor` : dim] ?? null },
      action: row[`${short}_action`],
    };
  }
  return out as DimensionLevels;
}
function policyView(row: Row): CustomerCreditPolicyView {
  return {
    creditEnabled: Number(row.credit_enabled) === 1,
    defaultDueDays: row.default_due_days === null ? null : Number(row.default_due_days),
    dimensions: dimensionsFromRow(row),
    creditNotes: row.credit_notes as string | null,
    holdActive: Number(row.hold_active) === 1,
    holdMode: row.hold_mode,
    holdReason: row.hold_reason as string | null,
    holdValidUntil: row.hold_valid_until as string | null,
    version: Number(row.version),
  };
}
function customerView(db: DatabaseSync, row: Row): CustomerView {
  const type = db.prepare('SELECT key FROM customer_types WHERE id = ?').get(row.customer_type_id as string) as { key: string };
  const tier = row.customer_tier_id === null ? null : db.prepare('SELECT code FROM customer_tiers WHERE id = ?').get(row.customer_tier_id as string) as { code: string } | undefined;
  const policy = db.prepare(`${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`).get(row.id as string) as Row;
  return {
    id: String(row.id), code: String(row.code), displayName: String(row.display_name), legalName: row.legal_name as string | null,
    typeKey: type.key, tierCode: tier?.code ?? null, status: String(row.status), phone: row.phone as string | null,
    email: row.email as string | null, address: row.address as string | null, city: row.city as string | null, region: row.region as string | null,
    notes: row.notes as string | null, source: String(row.source), verificationStatus: String(row.verification_status),
    externalReference: row.external_reference as string | null, creditPolicy: policyView(policy),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
function insertPolicy(db: DatabaseSync, customerId: string, creditEnabled: boolean, actor: ActorContext): void {
  db.prepare('INSERT INTO customer_credit_policies(customer_id, credit_enabled, updated_by_user_id) VALUES (?, ?, ?)').run(customerId, creditEnabled ? 1 : 0, actor.userId);
}

export function createCustomer(db: DatabaseSync, actor: ActorContext, input: Record<string, unknown>): CustomerView {
  const inline = input.inline === true;
  if (inline) assertAnyCapability(db, actor, ['customer.inline_create', 'customer.write']);
  else assertCapability(db, actor, 'customer.write');
  if (inline) {
    const forbidden = ['tierCode', 'status', 'verificationStatus', 'creditEnabled', 'source', 'taxNpwp', 'taxNik', 'taxNitku', 'externalReference'].filter((key) => input[key] !== undefined);
    if (forbidden.length > 0) throw new TypeError(`inline customer cannot set privileged fields: ${forbidden.join(',')}`);
  }
  return transacted(db, () => {
    const displayName = text(input.displayName, 'displayName');
    const typeKey = inline || input.typeKey === undefined ? 'individual' : text(input.typeKey, 'typeKey', 80).toLowerCase();
    const tier = input.tierCode === undefined || inline ? defaultTier(db) : tierRow(db, text(input.tierCode, 'tierCode', 80));
    const source = inline ? 'cashier_inline' : optionalText(input.source, 'source', 40) ?? 'admin';
    if (!['admin', 'cashier_inline', 'migration_import'].includes(source)) throw new TypeError('customer source invalid');
    const id = randomUUID();
    const code = optionalText(input.code, 'code', 80) ?? `CUST-${id.slice(0, 8).toUpperCase()}`;
    db.prepare(`INSERT INTO customers(id, code, display_name, legal_name, customer_type_id, customer_tier_id, phone, email, address, city, region, notes, source, verification_status, external_reference, created_by_user_id, created_session_id, created_device_id, created_location_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', ?, ?, ?, ?, ?)`).run(
      id, code, displayName, optionalText(input.legalName, 'legalName'), typeId(db, typeKey), tier.id as string,
      optionalText(input.phone, 'phone', 80), optionalText(input.email, 'email', 200), optionalText(input.address, 'address'),
      optionalText(input.city, 'city', 120), optionalText(input.region, 'region', 120), optionalText(input.notes, 'notes', 1000),
      source, optionalText(input.externalReference, 'externalReference'), actor.userId, actor.sessionId, actor.deviceId, actor.locationId,
    );
    const globalRow = db.prepare(`${GLOBAL_POLICY_SELECT} WHERE id = 1`).get() as Row;
    const tierPolicy = db.prepare(`${TIER_POLICY_SELECT} WHERE tier_id = ?`).get(tier.id as string) as Row | undefined;
    const enabled = inline ? false : resolveDefaultCreditEnabled(globalPolicyFromRow(globalRow), tierPolicy ? tierPolicyFromRow(tierPolicy) : null);
    insertPolicy(db, id, enabled, actor);
    const row = one(db, 'SELECT * FROM customers WHERE id = ?', id);
    const view = { ...customerView(db, row), duplicateWarnings: findDuplicateWarnings(db, id, displayName, optionalText(input.phone, 'phone', 80)) };
    audit(db, actor, 'customer.create', id, null, view);
    return view;
  });
}

export function updateCustomer(db: DatabaseSync, actor: ActorContext, customerId: string, patch: Record<string, unknown>): CustomerView {
  assertCapability(db, actor, 'customer.write');
  return transacted(db, () => {
    const beforeRow = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
    if (beforeRow.status === 'merged') throw new Error('merged customer is terminal');
    const before = customerView(db, beforeRow);
    const fields: string[] = [];
    const values: unknown[] = [];
    const simple = ['displayName', 'legalName', 'phone', 'email', 'address', 'city', 'region', 'notes', 'externalReference', 'taxNpwp', 'taxNik', 'taxNitku', 'taxAddress'] as const;
    const column: Record<string, string> = { displayName: 'display_name', legalName: 'legal_name', externalReference: 'external_reference', taxNpwp: 'tax_npwp', taxNik: 'tax_nik', taxNitku: 'tax_nitku', taxAddress: 'tax_address' };
    for (const key of simple) if (patch[key] !== undefined) {
      fields.push(`${column[key] ?? key} = ?`);
      values.push(key === 'displayName' ? text(patch[key], key) : optionalText(patch[key], key, key === 'notes' ? 1000 : 500));
    }
    if (patch.typeKey !== undefined) { fields.push('customer_type_id = ?'); values.push(typeId(db, text(patch.typeKey, 'typeKey').toLowerCase())); }
    if (patch.tierCode !== undefined) { fields.push('customer_tier_id = ?'); values.push(patch.tierCode === null ? null : tierRow(db, text(patch.tierCode, 'tierCode')).id); }
    if (patch.status !== undefined) {
      const status = text(patch.status, 'status', 30);
      if (!['active', 'inactive', 'archived'].includes(status)) throw new TypeError('customer status invalid');
      fields.push('status = ?'); values.push(status);
    }
    if (patch.verificationStatus !== undefined) {
      const status = text(patch.verificationStatus, 'verificationStatus', 30);
      if (!['unverified', 'verified'].includes(status)) throw new TypeError('verification status invalid');
      fields.push('verification_status = ?'); values.push(status);
    }
    if (fields.length === 0) return before;
    db.prepare(`UPDATE customers SET ${fields.join(', ')}, updated_by_user_id = ?, updated_session_id = ?, updated_device_id = ?, updated_location_id = ?, updated_at = ? WHERE id = ?`)
      .run(...values as never[], actor.userId, actor.sessionId, actor.deviceId, actor.locationId, nowIso(), customerId);
    const afterBase = customerView(db, one(db, 'SELECT * FROM customers WHERE id = ?', customerId));
    const after = { ...afterBase, duplicateWarnings: findDuplicateWarnings(db, customerId, afterBase.displayName, afterBase.phone) };
    audit(db, actor, 'customer.update', customerId, before, after);
    return after;
  });
}

export function saveContactPerson(db: DatabaseSync, actor: ActorContext, customerId: string, input: Record<string, unknown>): ContactView {
  assertCapability(db, actor, 'customer.write');
  return transacted(db, () => {
    one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
    const id = optionalText(input.id, 'id', 100) ?? randomUUID();
    const existing = db.prepare('SELECT * FROM customer_contact_persons WHERE id = ? AND customer_id = ?').get(id, customerId) as Row | undefined;
    const before = existing ? { ...existing } : null;
    const primary = boolInt(input.isPrimary === undefined ? Boolean(existing?.is_primary) : input.isPrimary, 'isPrimary');
    if (primary) db.prepare('UPDATE customer_contact_persons SET is_primary = 0, updated_by_user_id = ?, updated_at = ? WHERE customer_id = ? AND id <> ?').run(actor.userId, nowIso(), customerId, id);
    if (existing) {
      db.prepare('UPDATE customer_contact_persons SET name = ?, role_title = ?, phone = ?, email = ?, is_primary = ?, active = ?, notes = ?, updated_by_user_id = ?, updated_at = ? WHERE id = ?')
        .run(
          input.name === undefined ? text(String(existing.name), 'name') : text(input.name, 'name'),
          input.roleTitle === undefined ? existing.role_title as string | null : optionalText(input.roleTitle, 'roleTitle'),
          input.phone === undefined ? existing.phone as string | null : optionalText(input.phone, 'phone'),
          input.email === undefined ? existing.email as string | null : optionalText(input.email, 'email'),
          primary,
          input.active === undefined ? Number(existing.active) : boolInt(input.active, 'active'),
          input.notes === undefined ? existing.notes as string | null : optionalText(input.notes, 'notes', 1000),
          actor.userId, nowIso(), id,
        );
    } else {
      db.prepare('INSERT INTO customer_contact_persons(id, customer_id, name, role_title, phone, email, is_primary, active, notes, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, customerId, text(input.name, 'name'), optionalText(input.roleTitle, 'roleTitle'), optionalText(input.phone, 'phone'), optionalText(input.email, 'email'), primary, input.active === undefined ? 1 : boolInt(input.active, 'active'), optionalText(input.notes, 'notes', 1000), actor.userId);
    }
    const row = db.prepare('SELECT * FROM customer_contact_persons WHERE id = ?').get(id) as Row;
    const after = { id: row.id, customerId: row.customer_id, name: row.name, roleTitle: row.role_title ?? null, phone: row.phone ?? null, email: row.email ?? null, isPrimary: Number(row.is_primary) === 1, active: Number(row.active) === 1, notes: row.notes ?? null };
    audit(db, actor, existing ? 'customer.contact.update' : 'customer.contact.create', customerId, before, after);
    return after;
  });
}

function globalPolicyFromRow(row: Row): GlobalCreditPolicy {
  return {
    defaultDueDays: Number(row.default_due_days), defaultCreditEnabled: Number(row.default_credit_enabled) === 1,
    dimensions: {
      max_outstanding_amount: { value: row.max_outstanding_amount_minor as string | null, action: row.max_outstanding_action as never },
      max_open_document_count: { value: row.max_open_document_count === null ? null : Number(row.max_open_document_count), action: row.max_open_document_action as never },
      max_overdue_days: { value: row.max_overdue_days === null ? null : Number(row.max_overdue_days), action: row.max_overdue_action as never },
    }, version: Number(row.version),
  };
}
function tierPolicyFromRow(row: Row): TierPolicyLevel {
  return { tierId: String(row.tier_id), defaultDueDays: row.default_due_days === null ? null : Number(row.default_due_days), defaultCreditEnabled: row.default_credit_enabled as never, dimensions: dimensionsFromRow(row), version: Number(row.version) };
}
function customerPolicyFromRow(customer: Row, policy: Row): CustomerPolicyLevel {
  return {
    customerId: String(customer.id), status: customer.status as never, creditEnabled: Number(policy.credit_enabled) === 1,
    defaultDueDays: policy.default_due_days === null ? null : Number(policy.default_due_days), dimensions: dimensionsFromRow(policy),
    manualHold: { active: Number(policy.hold_active) === 1, mode: 'block', reason: policy.hold_reason as string | null, validUntil: policy.hold_valid_until as string | null }, version: Number(policy.version),
  };
}
function normalizeDimensions(input: unknown): DimensionLevels {
  if (typeof input !== 'object' || input === null) throw new TypeError('dimensions must be object');
  const source = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const dim of DIMS) {
    const raw = source[dim] as Record<string, unknown> | undefined;
    if (!raw) throw new TypeError(`${dim} required`);
    const limit = raw.limit as Record<string, unknown>;
    if (!limit || !['inherit', 'unlimited', 'value'].includes(String(limit.mode))) throw new TypeError(`${dim} limit mode invalid`);
    const action = raw.action;
    if (!['inherit', 'allow', 'warn', 'block'].includes(String(action))) throw new TypeError(`${dim} action invalid`);
    const mode = limit.mode as string;
    const value = mode === 'value' ? (dim === 'max_outstanding_amount' ? minor(limit.value, `${dim} value`) : nonNegative(limit.value, `${dim} value`)) : null;
    if (mode === 'value' && value === null) throw new TypeError(`${dim} value required`);
    out[dim] = { limit: { mode, value }, action };
  }
  return out as DimensionLevels;
}

export function updateCreditPolicy(db: DatabaseSync, actor: ActorContext, customerId: string, patch: Record<string, unknown>): CustomerCreditPolicyView {
  assertCapability(db, actor, 'customer.credit_policy.write');
  return transacted(db, () => {
    one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
    const row = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
    const before = policyView(row);
    const creditEnabled = patch.creditEnabled === undefined ? before.creditEnabled : Boolean(patch.creditEnabled);
    if (patch.creditEnabled !== undefined && typeof patch.creditEnabled !== 'boolean') throw new TypeError('creditEnabled must be boolean');
    const reason = optionalText(patch.reason, 'reason', 500);
    if (creditEnabled !== before.creditEnabled && reason === null) throw new TypeError('reason required when changing creditEnabled');
    const due = patch.defaultDueDays === undefined ? before.defaultDueDays : patch.defaultDueDays === null ? null : Number(patch.defaultDueDays);
    if (due !== null && (!Number.isSafeInteger(due) || due <= 0 || due > 3650)) throw new TypeError('defaultDueDays invalid');
    const dims = patch.dimensions === undefined ? before.dimensions : normalizeDimensions(patch.dimensions);
    const notes = patch.creditNotes === undefined ? before.creditNotes : optionalText(patch.creditNotes, 'creditNotes', 1000);
    db.prepare(`UPDATE customer_credit_policies SET credit_enabled=?, default_due_days=?, max_outstanding_amount_mode=?, max_outstanding_amount_minor=?, max_outstanding_action=?, max_open_document_count_mode=?, max_open_document_count=?, max_open_document_action=?, max_overdue_days_mode=?, max_overdue_days=?, max_overdue_action=?, credit_notes=?, version=version+1, updated_by_user_id=?, updated_at=? WHERE customer_id=?`)
      .run(creditEnabled ? 1 : 0, due,
        dims.max_outstanding_amount.limit.mode, creditMoneyDbValue(db, dims.max_outstanding_amount.limit.value), dims.max_outstanding_amount.action,
        dims.max_open_document_count.limit.mode, dims.max_open_document_count.limit.value, dims.max_open_document_count.action,
        dims.max_overdue_days.limit.mode, dims.max_overdue_days.limit.value, dims.max_overdue_days.action,
        notes, actor.userId, nowIso(), customerId);
    const after = policyView(one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId));
    audit(db, actor, 'customer.credit_policy.update', customerId, before, after, 'customer', reason);
    return after;
  });
}

export const MANUAL_HOLD_ACTION_TYPE = 'customer.credit_hold.write';
const MANUAL_HOLD_PAYLOAD_VERSION = 'customer-credit-hold-v1';

export class ManualHoldApprovalRequiredError extends Error {
  readonly approvalPayload: Record<string, unknown>;

  constructor(approvalPayload: Record<string, unknown>) {
    super('approval required');
    this.name = 'ManualHoldApprovalRequiredError';
    this.approvalPayload = approvalPayload;
  }
}

interface NormalizedManualHoldInput {
  active: boolean;
  reason: string;
  validUntil: string | null;
}

function normalizeManualHoldInput(input: Record<string, unknown>): NormalizedManualHoldInput {
  for (const key of Object.keys(input)) {
    if (!['active', 'reason', 'validUntil', 'approval'].includes(key)) throw new TypeError(`manual hold input contains unknown field ${key}`);
  }
  const active = boolInt(input.active, 'active') === 1;
  const reason = text(input.reason, 'reason', 500);
  const validUntil = businessDate(input.validUntil, 'validUntil');
  return { active, reason, validUntil: active ? validUntil : null };
}

function manualHoldApprovalEvidence(value: unknown): { approvalId: string; code: string } | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError('approval must be an object');
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!['approvalId', 'code'].includes(key)) throw new TypeError(`approval contains unknown field ${key}`);
  }
  return { approvalId: text(record.approvalId, 'approvalId', 128), code: text(record.code, 'approval code', 32) };
}

function manualHoldPayloadFromRow(customerId: string, row: Row, input: NormalizedManualHoldInput, locationId: number): Record<string, unknown> {
  return {
    actionType: MANUAL_HOLD_ACTION_TYPE,
    version: MANUAL_HOLD_PAYLOAD_VERSION,
    customerId,
    policyVersion: Number(row.version),
    locationId,
    active: input.active,
    reason: input.reason,
    validUntil: input.validUntil,
  };
}

/** Builds the exact transaction-bound payload an approver must see for a manual hold mutation. */
export function buildManualHoldApprovalPayload(db: DatabaseSync, customerId: string, input: Record<string, unknown>, locationId: number): Record<string, unknown> {
  if (!Number.isSafeInteger(locationId) || locationId <= 0) throw new Error('manual hold approval requires a location-bound device');
  const normalized = normalizeManualHoldInput(input);
  const row = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
  return manualHoldPayloadFromRow(customerId, row, normalized, locationId);
}

function assertManualHoldPolicy(db: DatabaseSync, actor: ActorContext): void {
  const decision = evaluateActionPolicy(db, actor, MANUAL_HOLD_ACTION_TYPE, { locationId: Number(actor.locationId) });
  if (decision.decision === 'deny') throw new Error('manual hold policy denied');
}

export function setManualHold(db: DatabaseSync, actor: ActorContext, customerId: string, input: Record<string, unknown>): CustomerCreditPolicyView {
  assertCapability(db, actor, 'customer.credit_hold.write');
  const normalized = normalizeManualHoldInput(input);
  const approval = manualHoldApprovalEvidence(input.approval);
  const preflightCustomer = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
  if (preflightCustomer.status === 'merged') throw new Error('merged customer is terminal');
  if (!Number.isSafeInteger(actor.locationId) || Number(actor.locationId) <= 0) throw new Error('manual hold approval requires a location-bound device');
  const preflightPayload = buildManualHoldApprovalPayload(db, customerId, input, Number(actor.locationId));
  assertManualHoldPolicy(db, actor);
  if (approval === undefined) throw new ManualHoldApprovalRequiredError(preflightPayload);
  const consumeInput = {
    approvalId: approval.approvalId,
    code: approval.code,
    actionType: MANUAL_HOLD_ACTION_TYPE,
    payload: preflightPayload,
    actor,
    idempotencyKey: approval.approvalId,
  };
  validateApprovalForConsumption(db, consumeInput);
  return transacted(db, () => {
    const customer = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
    if (customer.status === 'merged') throw new Error('merged customer is terminal');
    const row = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
    const before = policyView(row);
    const currentPayload = manualHoldPayloadFromRow(customerId, row, normalized, Number(actor.locationId));
    if (canonicalPayloadHash(currentPayload) !== canonicalPayloadHash(preflightPayload)) throw new Error('approval payload mismatch');
    assertManualHoldPolicy(db, actor);
    const { active, reason, validUntil } = normalized;
    if (active === before.holdActive && reason === before.holdReason && validUntil === before.holdValidUntil) return before;
    consumeApproval(db, consumeInput);
    const eventType = active ? (before.holdActive ? 'change' : 'set') : 'cleared';
    db.prepare('UPDATE customer_credit_policies SET hold_active=?, hold_mode=?, hold_reason=?, hold_valid_until=?, hold_set_by_user_id=CASE WHEN ?=1 AND hold_active=0 THEN ? ELSE hold_set_by_user_id END, hold_set_at=CASE WHEN ?=1 AND hold_active=0 THEN ? ELSE hold_set_at END, hold_updated_by_user_id=?, hold_updated_at=?, version=version+1, updated_by_user_id=?, updated_at=? WHERE customer_id=?')
      .run(active ? 1 : 0, 'block', active ? reason : null, active ? validUntil : null, active ? 1 : 0, actor.userId, active ? 1 : 0, nowIso(), actor.userId, nowIso(), actor.userId, nowIso(), customerId);
    db.prepare('INSERT INTO customer_manual_hold_events(id, customer_id, event_type, mode, active_before, active_after, reason_before, reason_after, valid_until_before, valid_until_after, actor_user_id, actor_session_id, actor_device_id, actor_location_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), customerId, eventType, 'block', before.holdActive ? 1 : 0, active ? 1 : 0, before.holdReason, reason, before.holdValidUntil, validUntil, actor.userId, actor.sessionId, actor.deviceId, actor.locationId);
    const after = policyView(one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId));
    audit(db, actor, 'customer.credit_hold.update', customerId, before, after);
    return after;
  });
}

function readResolvedCreditPolicy(db: DatabaseSync, customerId: string): ResolvedCreditPolicy {
  const customer = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
  const policyRow = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
  const globalRow = one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`);
  const tierPolicyRow = customer.customer_tier_id === null ? undefined : db.prepare(`${TIER_POLICY_SELECT} WHERE tier_id = ?`).get(customer.customer_tier_id as string) as Row | undefined;
  return resolveCreditPolicy({
    global: globalPolicyFromRow(globalRow),
    tier: tierPolicyRow ? tierPolicyFromRow(tierPolicyRow) : null,
    customer: customerPolicyFromRow(customer, policyRow),
  });
}

function addUtcDays(businessDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(businessDate);
  if (!match) throw new TypeError('transaction date must be ISO business date');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return date.toISOString().slice(0, 10);
}

/** Internal read-only due-date resolution used to build a credit approval payload before the posting transaction. It performs no writes and grants no credit decision. */
export function resolveCustomerCreditDueDateForPosting(db: DatabaseSync, customerId: string, transactionDate: string, dueDate?: string): { dueDate: string; dueDateSource: 'transaction_override' | 'customer' | 'tier' | 'global' } {
  const resolved = readResolvedCreditPolicy(db, customerId);
  const defaultDueDate = addUtcDays(transactionDate, resolved.defaultDueDays.value);
  return {
    dueDate: dueDate ?? defaultDueDate,
    dueDateSource: dueDate === undefined || dueDate === defaultDueDate ? resolved.defaultDueDays.source : 'transaction_override',
  };
}

export interface PostingCreditEvaluationInput {
  proposedFinancedAmountMinor: string;
  transactionDate: string;
  dueDate?: string;
  sourceDocumentHash: string;
}

export type PostingCreditEvaluationResult = ReturnType<typeof evaluateProjectedCredit> & {
  evaluationId: string;
  dueDate: string;
  dueDateSource: 'transaction_override' | 'customer' | 'tier' | 'global';
  resolvedPolicy: ResolvedCreditPolicy;
};

/**
 * Transaction-bound posting seam for receivables. Unlike the manual evaluation
 * endpoint helper, open exposure is mandatory and caller-supplied through the
 * receivables adapter inside the caller's outer BEGIN IMMEDIATE transaction;
 * callers can therefore never silently evaluate credit against fake zero
 * exposure. Due-date lineage is resolved in the same snapshot as enforcement.
 * The authorization anchor is the posting capability, not the public manual
 * evaluation endpoint capability; callers must already authorize the exact
 * credit sale through `sale.credit_create`.
 */
export function evaluateCustomerCreditForPosting(
  db: DatabaseSync,
  actor: ActorContext,
  customerId: string,
  input: PostingCreditEvaluationInput,
  exposureAdapter: () => readonly OpenReceivableDocumentInput[],
): PostingCreditEvaluationResult {
  assertCapability(db, actor, 'sale.credit_create');
  if (typeof exposureAdapter !== 'function') throw new TypeError('open receivable exposure adapter is required');
  return transacted(db, () => {
    const resolved = readResolvedCreditPolicy(db, customerId);
    const defaultDueDate = addUtcDays(input.transactionDate, resolved.defaultDueDays.value);
    const dueDate = input.dueDate ?? defaultDueDate;
    const dueDateSource = input.dueDate === undefined || input.dueDate === defaultDueDate
      ? resolved.defaultDueDays.source
      : 'transaction_override' as const;
    const effectiveInput: ProjectedCreditEvaluationInput = {
      proposedFinancedAmountMinor: input.proposedFinancedAmountMinor,
      transactionDate: input.transactionDate,
      dueDate,
      sourceDocumentHash: input.sourceDocumentHash,
      openDocuments: exposureAdapter(),
    };
    const result = evaluateProjectedCredit(resolved, effectiveInput);
    const evaluationId = randomUUID();
    db.prepare(`INSERT INTO customer_credit_evaluations(id, customer_id, decision, proposed_financed_amount_minor, transaction_date, due_date, projected_outstanding_amount_minor, projected_open_document_count, current_max_overdue_days, input_hash, policy_hash, source_document_hash, input_json, output_json, actor_user_id, actor_session_id, actor_device_id, actor_location_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      evaluationId, customerId, result.decision, creditMoneyDbValue(db, effectiveInput.proposedFinancedAmountMinor), effectiveInput.transactionDate, effectiveInput.dueDate,
      creditMoneyDbValue(db, result.projectedOutstandingAmountMinor), result.projectedOpenDocumentCount, result.currentMaxOverdueDays,
      result.inputHash, result.policyHash, effectiveInput.sourceDocumentHash, JSON.stringify(effectiveInput), JSON.stringify(result),
      actor.userId, actor.sessionId, actor.deviceId, actor.locationId,
    );
    audit(db, actor, 'customer.credit_evaluation.create', customerId, null, { decision: result.decision, inputHash: result.inputHash, policyHash: result.policyHash });
    return { ...result, evaluationId, dueDate, dueDateSource, resolvedPolicy: resolved };
  });
}

export type ManualCreditEvaluationInput = Omit<ProjectedCreditEvaluationInput, 'openDocuments'>;

export function evaluateCustomerCredit(db: DatabaseSync, actor: ActorContext, customerId: string, input: ManualCreditEvaluationInput, exposureAdapter?: () => readonly OpenReceivableDocumentInput[] | null) {
  assertCapability(db, actor, 'customer.credit_evaluation.create');
  if ((input as Record<string, unknown>).openDocuments !== undefined) throw new TypeError('openDocuments must be supplied by server-side exposure adapter');
  if (typeof exposureAdapter !== 'function') throw new Error('receivables exposure provider unavailable');
  return transacted(db, () => {
    const customer = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
    const policyRow = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
    const globalRow = one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`);
    const tierPolicyRow = customer.customer_tier_id === null ? undefined : db.prepare(`${TIER_POLICY_SELECT} WHERE tier_id = ?`).get(customer.customer_tier_id as string) as Row | undefined;
    const resolved = resolveCreditPolicy({
      global: globalPolicyFromRow(globalRow),
      tier: tierPolicyRow ? tierPolicyFromRow(tierPolicyRow) : null,
      customer: customerPolicyFromRow(customer, policyRow),
    });
    const openDocuments = exposureAdapter();
    if (!Array.isArray(openDocuments)) throw new Error('receivables exposure provider unavailable');
    const effectiveInput: ProjectedCreditEvaluationInput = { ...input, openDocuments };
    const result = evaluateProjectedCredit(resolved, effectiveInput);
    const evaluationId = randomUUID();
    db.prepare(`INSERT INTO customer_credit_evaluations(id, customer_id, decision, proposed_financed_amount_minor, transaction_date, due_date, projected_outstanding_amount_minor, projected_open_document_count, current_max_overdue_days, input_hash, policy_hash, source_document_hash, input_json, output_json, actor_user_id, actor_session_id, actor_device_id, actor_location_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      evaluationId, customerId, result.decision, creditMoneyDbValue(db, effectiveInput.proposedFinancedAmountMinor), effectiveInput.transactionDate, effectiveInput.dueDate,
      creditMoneyDbValue(db, result.projectedOutstandingAmountMinor), result.projectedOpenDocumentCount, result.currentMaxOverdueDays,
      result.inputHash, result.policyHash, effectiveInput.sourceDocumentHash, JSON.stringify(effectiveInput), JSON.stringify(result),
      actor.userId, actor.sessionId, actor.deviceId, actor.locationId,
    );
    audit(db, actor, 'customer.credit_evaluation.create', customerId, null, { decision: result.decision, inputHash: result.inputHash, policyHash: result.policyHash });
    return { ...result, evaluationId };
  });
}

export function getEffectiveCreditPolicy(db: DatabaseSync, actor: ActorContext, customerId: string) {
  assertCapability(db, actor, 'customer.read');
  const customer = one(db, 'SELECT * FROM customers WHERE id = ?', customerId);
  const policyRow = one(db, `${CUSTOMER_POLICY_SELECT} WHERE customer_id = ?`, customerId);
  const globalRow = one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`);
  const tierPolicyRow = customer.customer_tier_id === null ? undefined : db.prepare(`${TIER_POLICY_SELECT} WHERE tier_id = ?`).get(customer.customer_tier_id as string) as Row | undefined;
  return resolveCreditPolicy({
    global: globalPolicyFromRow(globalRow),
    tier: tierPolicyRow ? tierPolicyFromRow(tierPolicyRow) : null,
    customer: customerPolicyFromRow(customer, policyRow),
  });
}

function optionalQueryText(query: Record<string, unknown>, key: string): string | null {
  const value = query[key];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${key} filter invalid`);
  return value.trim();
}

export function listCustomers(db: DatabaseSync, actor: ActorContext, query: Record<string, unknown> = {}): Array<Omit<CustomerView, 'creditPolicy'> & { creditEnabled: boolean; holdActive: boolean }> {
  assertCapability(db, actor, 'customer.read');
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const tier = optionalQueryText(query, 'tier');
  const status = optionalQueryText(query, 'status');
  const hold = optionalQueryText(query, 'hold');
  const credit = optionalQueryText(query, 'credit');
  const verification = optionalQueryText(query, 'verification');
  if (status !== null && !['active', 'inactive', 'archived', 'merged'].includes(status)) throw new TypeError('status filter invalid');
  if (hold !== null && !['active', 'inactive'].includes(hold)) throw new TypeError('hold filter invalid');
  if (credit !== null && !['enabled', 'disabled'].includes(credit)) throw new TypeError('credit filter invalid');
  if (verification !== null && !['unverified', 'verified'].includes(verification)) throw new TypeError('verification filter invalid');

  const where: string[] = [];
  const params: unknown[] = [];
  if (q !== '') {
    where.push('(c.display_name LIKE ? COLLATE NOCASE OR c.code LIKE ? COLLATE NOCASE OR c.phone LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (tier !== null) { where.push('ct.code = ? COLLATE NOCASE'); params.push(tier); }
  if (status !== null) { where.push('c.status = ?'); params.push(status); }
  if (hold !== null) { where.push('cp.hold_active = ?'); params.push(hold === 'active' ? 1 : 0); }
  if (credit !== null) { where.push('cp.credit_enabled = ?'); params.push(credit === 'enabled' ? 1 : 0); }
  if (verification !== null) { where.push('c.verification_status = ?'); params.push(verification); }
  const rows = db.prepare(`
    SELECT c.* FROM customers c
    LEFT JOIN customer_tiers ct ON ct.id = c.customer_tier_id
    LEFT JOIN customer_credit_policies cp ON cp.customer_id = c.id
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY c.display_name COLLATE NOCASE, c.id
    LIMIT 200
  `).all(...params as never[]) as Row[];
  return rows.map((row) => {
    const view = customerView(db, row);
    const { creditPolicy, ...base } = view;
    return { ...base, creditEnabled: creditPolicy.creditEnabled, holdActive: creditPolicy.holdActive };
  });
}

export function getCustomerDetail(db: DatabaseSync, actor: ActorContext, customerId: string) {
  assertCapability(db, actor, 'customer.read');
  const customer = customerView(db, one(db, 'SELECT * FROM customers WHERE id = ?', customerId));
  const contacts = (db.prepare('SELECT * FROM customer_contact_persons WHERE customer_id = ? ORDER BY is_primary DESC, name COLLATE NOCASE').all(customerId) as Row[])
    .map((row) => ({ id: row.id, customerId: row.customer_id, name: row.name, roleTitle: row.role_title ?? null, phone: row.phone ?? null, email: row.email ?? null, isPrimary: Number(row.is_primary) === 1, active: Number(row.active) === 1, notes: row.notes ?? null }));
  return { ...customer, contacts };
}


function normalizeGlobalDimensions(input: unknown): GlobalCreditPolicy['dimensions'] {
  if (typeof input !== 'object' || input === null) throw new TypeError('dimensions must be object');
  const source = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const dim of DIMS) {
    const raw = source[dim] as Record<string, unknown> | undefined;
    if (!raw) throw new TypeError(`${dim} required`);
    if (!['allow', 'warn', 'block'].includes(String(raw.action))) throw new TypeError(`${dim} action invalid`);
    const value = raw.value === null ? null : dim === 'max_outstanding_amount' ? minor(raw.value, `${dim} value`) : nonNegative(raw.value, `${dim} value`);
    out[dim] = { value, action: raw.action };
  }
  return out as GlobalCreditPolicy['dimensions'];
}


export function getGlobalCreditPolicy(db: DatabaseSync, actor: ActorContext): GlobalCreditPolicy {
  assertCapability(db, actor, 'customer.read');
  return globalPolicyFromRow(one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`));
}

export function listCustomerTiers(db: DatabaseSync, actor: ActorContext): Array<Record<string, unknown>> {
  assertCapability(db, actor, 'customer.read');
  const rows = db.prepare('SELECT * FROM customer_tiers ORDER BY sort_order, code').all() as Row[];
  return rows.map((row) => {
    const policy = db.prepare(`${TIER_POLICY_SELECT} WHERE tier_id = ?`).get(row.id as string) as Row | undefined;
    return {
      id: row.id, code: row.code, name: row.name, description: row.description, active: Number(row.active) === 1,
      sortOrder: Number(row.sort_order), isDefault: Number(row.is_default) === 1, system: Number(row.system) === 1,
      creditPolicy: policy ? tierPolicyFromRow(policy) : null,
    };
  });
}

export function listCustomerTypes(db: DatabaseSync, actor: ActorContext): Array<Record<string, unknown>> {
  assertCapability(db, actor, 'customer.read');
  const rows = db.prepare('SELECT * FROM customer_types ORDER BY sort_order, key').all() as Row[];
  return rows.map((row) => ({ id: row.id, key: row.key, name: row.name, description: row.description, active: Number(row.active) === 1, sortOrder: Number(row.sort_order), system: Number(row.system) === 1 }));
}

export interface CustomerTypeView { id: string; key: string; name: string; description: string | null; active: boolean; sortOrder: number; system: boolean }
function customerTypeView(row: Row): CustomerTypeView {
  return { id: String(row.id), key: String(row.key), name: String(row.name), description: row.description === null ? null : String(row.description), active: Number(row.active) === 1, sortOrder: Number(row.sort_order), system: Number(row.system) === 1 };
}

function metadataSortOrder(value: unknown, fallback: unknown): number {
  if (value === undefined) return Number(fallback);
  if (!Number.isSafeInteger(value) || Number(value) < 0 || Number(value) > 100000) throw new TypeError('sortOrder must be zero or positive integer');
  return Number(value);
}

export function saveCustomerType(db: DatabaseSync, actor: ActorContext, input: Record<string, unknown>): CustomerTypeView {
  assertCapability(db, actor, 'customer.write');
  return transacted(db, () => {
    const key = text(input.key, 'key', 80).toLowerCase();
    if (!/^[a-z][a-z0-9_-]*$/.test(key)) throw new TypeError('customer type key invalid');
    const name = text(input.name, 'name', 160);
    if (db.prepare('SELECT id FROM customer_types WHERE key = ? COLLATE NOCASE').get(key)) throw new Error('customer type key already exists');
    const id = randomUUID();
    db.prepare('INSERT INTO customer_types(id, key, name, description, active, sort_order, system) VALUES (?, ?, ?, ?, ?, ?, 0)')
      .run(id, key, name, optionalText(input.description, 'description', 500) ?? '', input.active === undefined ? 1 : boolInt(input.active, 'active'), metadataSortOrder(input.sortOrder, 100));
    const row = db.prepare('SELECT * FROM customer_types WHERE id = ?').get(id) as Row;
    audit(db, actor, 'customer.type.write', id, null, row, 'customer_type');
    return customerTypeView(row);
  });
}

export function updateCustomerType(db: DatabaseSync, actor: ActorContext, typeIdValue: string, patch: Record<string, unknown>): CustomerTypeView {
  assertCapability(db, actor, 'customer.write');
  return transacted(db, () => {
    const row = db.prepare('SELECT * FROM customer_types WHERE id = ?').get(text(typeIdValue, 'typeId', 100)) as Row | undefined;
    if (!row) throw new Error('customer not found');
    if (patch.key !== undefined) throw new TypeError('customer type key immutable');
    const reason = text(patch.reason, 'reason', 500);
    const before = { ...row };
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.name !== undefined) { fields.push('name = ?'); values.push(text(patch.name, 'name', 160)); }
    if (patch.description !== undefined) { fields.push('description = ?'); values.push(optionalText(patch.description, 'description', 500) ?? ''); }
    if (patch.active !== undefined) {
      const active = boolInt(patch.active, 'active');
      if (active === 0 && Number(row.system) === 1) throw new Error('customer type system seed cannot be deactivated');
      fields.push('active = ?'); values.push(active);
    }
    if (patch.sortOrder !== undefined) { fields.push('sort_order = ?'); values.push(metadataSortOrder(patch.sortOrder, row.sort_order)); }
    if (fields.length > 0) {
      db.prepare(`UPDATE customer_types SET ${fields.join(', ')}, updated_at = ? WHERE id = ?`).run(...values as never[], nowIso(), row.id as string);
    }
    const after = db.prepare('SELECT * FROM customer_types WHERE id = ?').get(row.id as string) as Row;
    if (fields.length > 0) audit(db, actor, 'customer.type.write', String(row.id), before, after, 'customer_type', reason);
    return customerTypeView(after);
  });
}

export function updateGlobalCreditPolicy(db: DatabaseSync, actor: ActorContext, patch: Record<string, unknown>): GlobalCreditPolicy {
  assertCapability(db, actor, 'customer.credit_global_policy.write');
  return transacted(db, () => {
    const row = one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`);
    const before = globalPolicyFromRow(row);
    const due = patch.defaultDueDays === undefined ? before.defaultDueDays : Number(patch.defaultDueDays);
    if (!Number.isSafeInteger(due) || due <= 0 || due > 3650) throw new TypeError('defaultDueDays invalid');
    const enabled = patch.defaultCreditEnabled === undefined ? before.defaultCreditEnabled : patch.defaultCreditEnabled;
    if (typeof enabled !== 'boolean') throw new TypeError('defaultCreditEnabled must be boolean');
    const reason = optionalText(patch.reason, 'reason', 500);
    if (enabled !== before.defaultCreditEnabled && reason === null) throw new TypeError('reason required when changing defaultCreditEnabled');
    const dims = patch.dimensions === undefined ? before.dimensions : normalizeGlobalDimensions(patch.dimensions);
    db.prepare(`UPDATE customer_credit_global_policy SET default_due_days=?, default_credit_enabled=?, max_outstanding_amount_minor=?, max_outstanding_action=?, max_open_document_count=?, max_open_document_action=?, max_overdue_days=?, max_overdue_action=?, version=version+1, updated_by_user_id=?, updated_at=? WHERE id=1`)
      .run(due, enabled ? 1 : 0, creditMoneyDbValue(db, dims.max_outstanding_amount.value), dims.max_outstanding_amount.action, dims.max_open_document_count.value, dims.max_open_document_count.action, dims.max_overdue_days.value, dims.max_overdue_days.action, actor.userId, nowIso());
    const after = globalPolicyFromRow(one(db, `${GLOBAL_POLICY_SELECT} WHERE id = 1`));
    audit(db, actor, 'customer.credit_global_policy.update', 'global', before, after, 'customer_credit_policy', reason);
    return after;
  });
}

export function saveCustomerTier(db: DatabaseSync, actor: ActorContext, input: Record<string, unknown>): Row {
  assertCapability(db, actor, 'customer.write');
  return transacted(db, () => {
    const code = text(input.code, 'code', 80).toLowerCase();
    const name = text(input.name, 'name', 160);
    const existing = db.prepare('SELECT * FROM customer_tiers WHERE code = ? COLLATE NOCASE').get(code) as Row | undefined;
    const before = existing ? { ...existing } : null;
    const id = existing ? String(existing.id) : randomUUID();
    if (existing) {
      const active = input.active === undefined ? Number(existing.active) : boolInt(input.active, 'active');
      if (active === 0 && (Number(existing.system) === 1 || Number(existing.is_default) === 1)) throw new Error('system default customer tier cannot be deactivated');
      db.prepare('UPDATE customer_tiers SET name=?, description=?, active=?, sort_order=?, updated_at=? WHERE id=?')
        .run(name, optionalText(input.description, 'description', 500) ?? '', active, Number.isSafeInteger(input.sortOrder) ? Number(input.sortOrder) : Number(existing.sort_order), nowIso(), id);
    } else {
      db.prepare('INSERT INTO customer_tiers(id, code, name, description, active, sort_order, is_default, system) VALUES (?, ?, ?, ?, ?, ?, 0, 0)')
        .run(id, code, name, optionalText(input.description, 'description', 500) ?? '', input.active === undefined ? 1 : boolInt(input.active, 'active'), Number.isSafeInteger(input.sortOrder) ? Number(input.sortOrder) : 100);
      db.prepare('INSERT INTO customer_credit_tier_policies(tier_id, updated_by_user_id) VALUES (?, ?)').run(id, actor.userId);
    }
    const after = db.prepare('SELECT * FROM customer_tiers WHERE id = ?').get(id) as Row;
    audit(db, actor, 'customer.tier.write', id, before, after, 'customer_tier');
    return { ...after, id };
  });
}

export function updateTierCreditPolicy(db: DatabaseSync, actor: ActorContext, tierId: string, patch: Record<string, unknown>): TierPolicyLevel {
  assertCapability(db, actor, 'customer.credit_policy.write');
  return transacted(db, () => {
    one(db, 'SELECT * FROM customer_tiers WHERE id = ?', tierId);
    const row = one(db, `${TIER_POLICY_SELECT} WHERE tier_id = ?`, tierId);
    const before = tierPolicyFromRow(row);
    const due = patch.defaultDueDays === undefined ? before.defaultDueDays : patch.defaultDueDays === null ? null : Number(patch.defaultDueDays);
    if (due !== null && (!Number.isSafeInteger(due) || due <= 0 || due > 3650)) throw new TypeError('defaultDueDays invalid');
    const defaultCreditEnabled = patch.defaultCreditEnabled === undefined ? before.defaultCreditEnabled : String(patch.defaultCreditEnabled);
    if (!['inherit', 'enabled', 'disabled'].includes(defaultCreditEnabled)) throw new TypeError('defaultCreditEnabled invalid');
    const reason = optionalText(patch.reason, 'reason', 500);
    if (defaultCreditEnabled !== before.defaultCreditEnabled && reason === null) throw new TypeError('reason required when changing defaultCreditEnabled');
    const dims = patch.dimensions === undefined ? before.dimensions : normalizeDimensions(patch.dimensions);
    db.prepare(`UPDATE customer_credit_tier_policies SET default_due_days=?, default_credit_enabled=?, max_outstanding_amount_mode=?, max_outstanding_amount_minor=?, max_outstanding_action=?, max_open_document_count_mode=?, max_open_document_count=?, max_open_document_action=?, max_overdue_days_mode=?, max_overdue_days=?, max_overdue_action=?, version=version+1, updated_by_user_id=?, updated_at=? WHERE tier_id=?`)
      .run(due, defaultCreditEnabled,
        dims.max_outstanding_amount.limit.mode, creditMoneyDbValue(db, dims.max_outstanding_amount.limit.value), dims.max_outstanding_amount.action,
        dims.max_open_document_count.limit.mode, dims.max_open_document_count.limit.value, dims.max_open_document_count.action,
        dims.max_overdue_days.limit.mode, dims.max_overdue_days.limit.value, dims.max_overdue_days.action,
        actor.userId, nowIso(), tierId);
    const after = tierPolicyFromRow(one(db, `${TIER_POLICY_SELECT} WHERE tier_id = ?`, tierId));
    audit(db, actor, 'customer.credit_tier_policy.update', tierId, before, after, 'customer_tier', reason);
    return after;
  });
}
