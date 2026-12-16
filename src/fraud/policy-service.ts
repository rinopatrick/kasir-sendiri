import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalJson } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { validateFraudPolicyRules, validatedFraudPolicyFromCanonicalJson, type ValidatedFraudPolicy } from './policy.ts';

const DENIED = 'fraud permission denied';
function assertCapability(db: DatabaseSync, actor: ActorContext, key: string): void {
  const access = requireCapability(db, actor, key);
  if (!access.allowed) throw new Error(DENIED);
}
function assertReason(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 500) throw new Error('reason must be non-empty and at most 500 characters');
}
function nowIso(): string { return new Date().toISOString(); }
function locationIds(db: DatabaseSync): number[] {
  return (db.prepare('SELECT id FROM locations ORDER BY id').all() as Array<{ id: number }>).map((row) => Number(row.id));
}

export interface CreatedFraudPolicyVersion {
  policyVersionId: number;
  version: number;
  status: string;
  rulesHash: string;
}

export function createFraudPolicyVersion(db: DatabaseSync, input: { actorContext: ActorContext; input: unknown; reason: string; effectiveAt?: string }): CreatedFraudPolicyVersion {
  assertCapability(db, input.actorContext, 'fraud.policy.manage');
  assertReason(input.reason);
  const validated = validateFraudPolicyRules(input.input, { validLocationIds: locationIds(db) });
  return transacted(db, () => {
    const version = Number((db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS next FROM fraud_policy_versions').get() as { next: number }).next);
    const result = db.prepare(`INSERT INTO fraud_policy_versions(
      version, status, effective_at, author_user_id, reason, rules_json, rules_hash
    ) VALUES (?, 'preview', ?, ?, ?, ?, ?)`).run(
      version, input.effectiveAt ?? nowIso(), input.actorContext.userId, input.reason.trim(), canonicalJson(validated.canonicalRulesJson), validated.rulesHash,
    );
    return { policyVersionId: Number(result.lastInsertRowid), version, status: 'preview', rulesHash: validated.rulesHash };
  });
}

export interface ActivatedFraudPolicyVersion {
  activePolicyVersionId: number;
  previousActivePolicyVersionId: number | null;
  activationAuditId: number;
}


interface ActivePolicyRow {
  id: number;
  version: number;
  rules_json: string;
  rules_hash: string;
  status: string;
  version_audit_id: number | null;
  active_audit_id: number | null;
  activated_by_user_id: string;
}

function activationLineageViolation(db: DatabaseSync, row: ActivePolicyRow): string | null {
  if (row.active_audit_id === null || row.version_audit_id === null) return 'missing activation audit reference';
  if (row.active_audit_id !== row.version_audit_id) return 'active pointer and version reference different activation events';
  if (row.status !== 'active') return 'active pointer references a non-active policy version';
  const audit = db.prepare('SELECT action, object_type, object_id, outcome, actor_user_id, after_json FROM audit_events WHERE id = ?').get(row.active_audit_id) as
    { action: string; object_type: string | null; object_id: string | null; outcome: string; actor_user_id: string | null; after_json: string | null } | undefined;
  if (audit === undefined) return 'activation audit event missing';
  if (audit.action !== 'fraud.policy.change' || audit.outcome !== 'success') return 'activation audit event is not a successful policy change';
  if (audit.object_type !== 'fraud_policy_version' || audit.object_id !== String(row.id)) return 'activation audit event does not reference the active version';
  if (audit.actor_user_id !== row.activated_by_user_id) return 'activation audit actor does not match the recorded activator';
  if (audit.after_json === null) return 'activation audit event lacks an after payload';
  let after: { activePolicyVersionId?: unknown; policyVersion?: unknown };
  try {
    after = JSON.parse(audit.after_json) as { activePolicyVersionId?: unknown; policyVersion?: unknown };
  } catch {
    return 'activation audit after payload is not valid JSON';
  }
  if (after.activePolicyVersionId !== row.id) return 'activation audit after payload references a different policy version id';
  if (after.policyVersion !== row.version) return 'activation audit after payload references a different policy version number';
  return null;
}

function alertLineageViolation(db: DatabaseSync, row: ActivePolicyRow, kind: string): void {
  const existing = db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'security.fraud_policy_lineage_violation' AND object_type = 'fraud_policy_version' AND object_id = ?").get(String(row.id)) as { count: number };
  if (existing.count > 0) return;
  writeAuditEvent(db, {
    actor: null,
    action: 'security.fraud_policy_lineage_violation',
    objectType: 'fraud_policy_version',
    objectId: String(row.id),
    outcome: 'error',
    after: { kind, policyVersionId: row.id, policyVersion: row.version },
  });
}

/** Reads the single active immutable policy version for manual scans. Fails closed when activation lineage is corrupted. */
export function readActiveFraudPolicy(db: DatabaseSync): {
  policyVersionId: number;
  version: number;
  rulesHash: string;
  policy: ValidatedFraudPolicy;
} | null {
  const row = db.prepare(`
    SELECT v.id, v.version, v.rules_json, v.rules_hash, v.status,
      v.activation_audit_id AS version_audit_id,
      a.activation_audit_id AS active_audit_id,
      a.activated_by_user_id
    FROM fraud_policy_versions v
    JOIN fraud_policy_active a ON a.policy_version_id = v.id
    WHERE a.id = 1
  `).get() as ActivePolicyRow | undefined;
  if (row === undefined) return null;
  const violation = activationLineageViolation(db, row);
  if (violation !== null) {
    alertLineageViolation(db, row, violation);
    throw new Error(`fraud policy lineage violation: fail closed (${violation})`);
  }
  const policy = validatedFraudPolicyFromCanonicalJson(JSON.parse(row.rules_json));
  if (policy.rulesHash !== row.rules_hash) throw new Error(`active fraud policy ${row.id} canonical hash mismatch`);
  return { policyVersionId: row.id, version: row.version, rulesHash: row.rules_hash, policy };
}

export function activateFraudPolicyVersion(db: DatabaseSync, input: { actorContext: ActorContext; policyVersionId: number; ownerDecisionRef: string }): ActivatedFraudPolicyVersion {
  assertCapability(db, input.actorContext, 'fraud.policy.manage');
  if (!Number.isSafeInteger(input.policyVersionId) || input.policyVersionId <= 0) throw new TypeError('policyVersionId invalid');
  if (typeof input.ownerDecisionRef !== 'string' || input.ownerDecisionRef.trim().length === 0) throw new Error('owner decision reference is required for production activation');
  return transacted(db, () => {
    const target = db.prepare('SELECT id, version, status FROM fraud_policy_versions WHERE id = ?').get(input.policyVersionId) as { id: number; version: number; status: string } | undefined;
    if (target === undefined) throw new Error('fraud policy version not found');
    if (!['draft', 'preview'].includes(target.status)) throw new Error('only draft or preview fraud policy versions can be activated');
    const previous = db.prepare('SELECT policy_version_id FROM fraud_policy_active WHERE id = 1').get() as { policy_version_id: number } | undefined;
    const previousId = previous === undefined ? null : Number(previous.policy_version_id);
    const auditId = writeAuditEvent(db, {
      actor: input.actorContext,
      action: 'fraud.policy.change',
      objectType: 'fraud_policy_version',
      objectId: String(target.id),
      outcome: 'success',
      before: previousId === null ? { activePolicyVersionId: null } : { activePolicyVersionId: previousId },
      after: { activePolicyVersionId: target.id, policyVersion: target.version, ownerDecisionRef: input.ownerDecisionRef.trim() },
    });
    if (previousId !== null) db.prepare("UPDATE fraud_policy_versions SET status = 'superseded' WHERE id = ? AND status = 'active'").run(previousId);
    db.prepare("UPDATE fraud_policy_versions SET status = 'active', activation_audit_id = ? WHERE id = ?").run(auditId, target.id);
    const existing = db.prepare('SELECT id FROM fraud_policy_active WHERE id = 1').get();
    if (existing === undefined) {
      db.prepare('INSERT INTO fraud_policy_active(id, policy_version_id, activated_at, activated_by_user_id, activation_audit_id) VALUES (1, ?, ?, ?, ?)')
        .run(target.id, nowIso(), input.actorContext.userId, auditId);
    } else {
      db.prepare('UPDATE fraud_policy_active SET policy_version_id = ?, activated_at = ?, activated_by_user_id = ?, activation_audit_id = ? WHERE id = 1')
        .run(target.id, nowIso(), input.actorContext.userId, auditId);
    }
    return { activePolicyVersionId: target.id, previousActivePolicyVersionId: previousId, activationAuditId: auditId };
  });
}
