import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { getCustomerDetail } from './service.ts';

type Row = Record<string, unknown>;
type DocumentImpact = { status: string; reason: string };
export interface CustomerMergeImpact {
  contactPersons: { canonical: number; mergedAwayTotal: number };
  creditEvaluations: { mergedAwayTotal: number; lineage: string };
  manualHoldEvents: { mergedAwayTotal: number; lineage: string };
  receivables: DocumentImpact;
  historicalDocuments: DocumentImpact;
  paymentHistory: DocumentImpact;
  futureReferences: DocumentImpact;
}
export interface CustomerMergePreview {
  canonicalCustomerId: string;
  mergedAwayCustomerIds: string[];
  impact: CustomerMergeImpact;
  policyConflicts: Array<Record<string, unknown>>;
  policyChoice: string;
}
export interface CustomerMergeCommit {
  id: unknown;
  status: unknown;
  canonicalCustomerId: string;
  mergedAwayCustomerIds: string[];
  impact: CustomerMergeImpact;
  policyConflicts: Array<Record<string, unknown>>;
  idempotentReplay: boolean;
}

function assertCapability(db: DatabaseSync, actor: ActorContext): void {
  if (!requireCapability(db, actor, 'customer.merge.write', { locationId: actor.locationId }).allowed) throw new Error('access denied');
}
function text(value: unknown, name: string, max = 300): string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
  return value.trim();
}
function nowIso(): string { return new Date().toISOString(); }
function one(db: DatabaseSync, sql: string, ...params: string[]): Row {
  const row = db.prepare(sql).get(...params as never[]) as Row | undefined;
  if (!row) throw new Error('customer not found');
  return row;
}
function count(db: DatabaseSync, sql: string, ...params: string[]): number {
  return Number((db.prepare(sql).get(...params as never[]) as { count: number }).count);
}
function auditSnapshot(value: unknown): unknown {
  return value === undefined || value === null ? null : JSON.parse(JSON.stringify(value));
}
function audit(db: DatabaseSync, actor: ActorContext, objectId: string, after: unknown): void {
  writeAuditEvent(db, { actor, action: 'customer.merge.commit', objectType: 'customer_merge', objectId, outcome: 'success', before: null, after: auditSnapshot(after) });
}

function mergeIds(input: Record<string, unknown>): { canonicalId: string; mergedAwayIds: string[] } {
  const canonicalId = text(input.canonicalCustomerId, 'canonicalCustomerId', 100);
  if (!Array.isArray(input.mergedAwayCustomerIds) || input.mergedAwayCustomerIds.length === 0 || input.mergedAwayCustomerIds.length > 20) throw new TypeError('mergedAwayCustomerIds must be non-empty array');
  const mergedAwayIds = [...new Set(input.mergedAwayCustomerIds.map((id) => text(id, 'mergedAwayCustomerIds[]', 100)))].sort();
  if (mergedAwayIds.length !== input.mergedAwayCustomerIds.length) throw new TypeError('mergedAwayCustomerIds must be unique');
  if (mergedAwayIds.includes(canonicalId)) throw new TypeError('canonical customer cannot be merged away');
  return { canonicalId, mergedAwayIds };
}
function mergeableCustomer(db: DatabaseSync, id: string): Row {
  const row = one(db, 'SELECT * FROM customers WHERE id = ?', id);
  if (row.status === 'merged') throw new Error('customer merge conflict: merged customer is terminal');
  return row;
}
function mergeImpact(db: DatabaseSync, canonicalId: string, mergedAwayIds: string[]): CustomerMergeImpact {
  const placeholders = mergedAwayIds.map(() => '?').join(',');
  const unavailable = { status: 'unavailable', reason: 'receivables-core, sales/payment history, and journal references are not implemented in this slice; no counts are fabricated' };
  return {
    contactPersons: {
      canonical: count(db, 'SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id = ?', canonicalId),
      mergedAwayTotal: count(db, `SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id IN (${placeholders})`, ...mergedAwayIds),
    },
    creditEvaluations: { mergedAwayTotal: count(db, `SELECT COUNT(*) AS count FROM customer_credit_evaluations WHERE customer_id IN (${placeholders})`, ...mergedAwayIds), lineage: 'immutable rows remain attached to original customer ids' },
    manualHoldEvents: { mergedAwayTotal: count(db, `SELECT COUNT(*) AS count FROM customer_manual_hold_events WHERE customer_id IN (${placeholders})`, ...mergedAwayIds), lineage: 'immutable rows remain attached to original customer ids' },
    receivables: unavailable,
    historicalDocuments: unavailable,
    paymentHistory: unavailable,
    futureReferences: unavailable,
  };
}
function policyConflicts(db: DatabaseSync, actor: ActorContext, canonicalId: string, mergedAwayIds: string[]): Array<Record<string, unknown>> {
  const canonical = getCustomerDetail(db, actor, canonicalId);
  const conflicts: Array<Record<string, unknown>> = [];
  for (const id of mergedAwayIds) {
    const duplicate = getCustomerDetail(db, actor, id);
    for (const field of ['creditEnabled', 'defaultDueDays'] as const) {
      if (JSON.stringify(canonical.creditPolicy[field]) !== JSON.stringify(duplicate.creditPolicy[field])) {
        conflicts.push({ customerId: id, field, canonicalValue: canonical.creditPolicy[field], mergedAwayValue: duplicate.creditPolicy[field], resolution: 'keep_canonical' });
      }
    }
    if (canonical.tierCode !== duplicate.tierCode) conflicts.push({ customerId: id, field: 'tierCode', canonicalValue: canonical.tierCode, mergedAwayValue: duplicate.tierCode, resolution: 'keep_canonical' });
    if (canonical.creditPolicy.holdActive !== duplicate.creditPolicy.holdActive) conflicts.push({ customerId: id, field: 'holdActive', canonicalValue: canonical.creditPolicy.holdActive, mergedAwayValue: duplicate.creditPolicy.holdActive, resolution: 'keep_canonical' });
    if (JSON.stringify(canonical.creditPolicy.dimensions) !== JSON.stringify(duplicate.creditPolicy.dimensions)) conflicts.push({ customerId: id, field: 'dimensions', canonicalValue: canonical.creditPolicy.dimensions, mergedAwayValue: duplicate.creditPolicy.dimensions, resolution: 'keep_canonical' });
  }
  return conflicts;
}
function previewRows(db: DatabaseSync, actor: ActorContext, canonicalId: string, mergedAwayIds: string[]): CustomerMergePreview {
  mergeableCustomer(db, canonicalId);
  for (const id of mergedAwayIds) mergeableCustomer(db, id);
  return {
    canonicalCustomerId: canonicalId,
    mergedAwayCustomerIds: mergedAwayIds,
    impact: mergeImpact(db, canonicalId, mergedAwayIds),
    policyConflicts: policyConflicts(db, actor, canonicalId, mergedAwayIds),
    policyChoice: 'keep_canonical',
  };
}

export function previewCustomerMerge(db: DatabaseSync, actor: ActorContext, input: Record<string, unknown>): CustomerMergePreview {
  assertCapability(db, actor);
  const ids = mergeIds(input);
  return previewRows(db, actor, ids.canonicalId, ids.mergedAwayIds);
}

export function commitCustomerMerge(db: DatabaseSync, actor: ActorContext, input: Record<string, unknown>): CustomerMergeCommit {
  assertCapability(db, actor);
  const { canonicalId, mergedAwayIds } = mergeIds(input);
  const reason = text(input.reason, 'reason', 500);
  const idempotencyKey = text(input.idempotencyKey, 'idempotencyKey', 160);
  const policyChoice = input.policyChoice === undefined ? 'keep_canonical' : text(input.policyChoice, 'policyChoice', 80);
  if (policyChoice !== 'keep_canonical') throw new TypeError('only keep_canonical policy choice is supported in conservative V1');
  const payloadHash = canonicalPayloadHash({ canonicalCustomerId: canonicalId, mergedAwayCustomerIds: mergedAwayIds, reason, policyChoice });
  const existing = db.prepare('SELECT * FROM customer_merge_plans WHERE idempotency_key = ?').get(idempotencyKey) as Row | undefined;
  if (existing) {
    if (existing.payload_hash !== payloadHash) throw new Error('idempotency key conflict');
    return { id: String(existing.id), status: String(existing.status), canonicalCustomerId: canonicalId, mergedAwayCustomerIds: mergedAwayIds, impact: JSON.parse(String(existing.impact_json)), policyConflicts: JSON.parse(String(existing.policy_conflicts_json)), idempotentReplay: true };
  }
  return transacted(db, () => {
    const preview = previewRows(db, actor, canonicalId, mergedAwayIds);
    const planId = randomUUID();
    const impact = preview.impact;
    const conflicts = preview.policyConflicts;
    db.prepare('INSERT INTO customer_merge_plans(id, idempotency_key, payload_hash, canonical_customer_id, status, reason, impact_json, policy_conflicts_json, created_by_user_id, created_session_id, created_device_id, created_location_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(planId, idempotencyKey, payloadHash, canonicalId, 'committed', reason, JSON.stringify(impact), JSON.stringify(conflicts), actor.userId, actor.sessionId, actor.deviceId, actor.locationId);
    db.prepare('INSERT INTO customer_merge_members(plan_id, customer_id, role) VALUES (?, ?, ?)').run(planId, canonicalId, 'canonical');
    for (const id of mergedAwayIds) db.prepare('INSERT INTO customer_merge_members(plan_id, customer_id, role) VALUES (?, ?, ?)').run(planId, id, 'merged_away');

    let canonicalHasPrimary = count(db, 'SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id = ? AND is_primary = 1 AND active = 1', canonicalId) > 0;
    let movedContacts = 0;
    const movedContactIds: string[] = [];
    for (const duplicateId of mergedAwayIds) {
      const contacts = db.prepare('SELECT id, is_primary FROM customer_contact_persons WHERE customer_id = ? ORDER BY is_primary DESC, id').all(duplicateId) as Row[];
      for (const contact of contacts) {
        const incomingPrimary = Number(contact.is_primary) === 1;
        const keepPrimary = incomingPrimary && !canonicalHasPrimary;
        db.prepare('UPDATE customer_contact_persons SET customer_id = ?, is_primary = ?, updated_by_user_id = ?, updated_at = ? WHERE id = ?')
          .run(canonicalId, keepPrimary ? 1 : 0, actor.userId, nowIso(), String(contact.id));
        if (keepPrimary) canonicalHasPrimary = true;
        movedContacts += 1;
        movedContactIds.push(String(contact.id));
      }
      db.prepare('UPDATE customers SET status = ?, merged_into = ?, merged_at = ?, merged_by = ?, merge_reason = ?, updated_by_user_id = ?, updated_session_id = ?, updated_device_id = ?, updated_location_id = ?, updated_at = ? WHERE id = ? AND status <> ?')
        .run('merged', canonicalId, nowIso(), actor.userId, reason, actor.userId, actor.sessionId, actor.deviceId, actor.locationId, nowIso(), duplicateId, 'merged');
      const verify = one(db, 'SELECT status, merged_into FROM customers WHERE id = ?', duplicateId);
      if (verify.status !== 'merged' || verify.merged_into !== canonicalId) throw new Error('customer merge conflict');
    }
    const after = { planId, canonicalCustomerId: canonicalId, mergedAwayCustomerIds: mergedAwayIds, reason, impact, movedContacts, movedContactIds, policyConflicts: conflicts, policyChoice };
    audit(db, actor, canonicalId, after);
    return { id: planId, status: 'committed', canonicalCustomerId: canonicalId, mergedAwayCustomerIds: mergedAwayIds, impact, policyConflicts: conflicts, idempotentReplay: false };
  });
}
