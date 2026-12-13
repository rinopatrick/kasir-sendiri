import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { continuityReplayProofDigest, continuityReplayProofsEquivalent, verifyContinuityReplayMerge, type ContinuityReplayProof } from './continuity-replay.ts';

export class ContinuityError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ContinuityError';
    this.code = code;
  }
}

function fail(code: string, message: string): never {
  throw new ContinuityError(code, message);
}
function nowIso(): string {
  return new Date().toISOString();
}
function isOwner(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`SELECT 1 AS found FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.key='owner' AND r.active=1`).get(actor.userId) !== undefined;
}
function requireOwner(db: DatabaseSync, actor: ActorContext): void {
  if (!isOwner(db, actor)) fail('owner_required', 'continuity control is owner-only in V1');
}
function assertIncarnationId(value: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)) fail('invalid_incarnation', 'continuity incarnation id must be a UUID');
}
function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
function transacted<T>(db: DatabaseSync, work: () => T): T {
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

export function continuityOperationPrefix(incarnationId: string): string {
  assertIncarnationId(incarnationId);
  return `continuity:${incarnationId}:`;
}

const SENSITIVE_TABLES = [
  'banks', 'payment_channels', 'items', 'locations',
  'auth_users', 'auth_user_roles', 'auth_roles', 'auth_role_permissions', 'auth_devices', 'auth_device_enrollments', 'auth_policy_rules', 'approvals',
] as const;
const MARKED_WRITE_TABLES = [
  { table: 'sale_documents', keyColumn: 'idempotency_key' },
  { table: 'payment_allocations', keyColumn: 'idempotency_key' },
  { table: 'posting_requests', keyColumn: 'idempotency_key' },
] as const;

function triggerNames(incarnationId: string): string[] {
  const suffix = incarnationId.replaceAll('-', '_');
  return [
    ...SENSITIVE_TABLES.flatMap((table) => ['insert', 'update', 'delete'].map((op) => `continuity_sensitive_${table}_${op}_${suffix}`)),
    ...MARKED_WRITE_TABLES.map(({ table }) => `continuity_marked_${table}_insert_${suffix}`),
    `continuity_marked_movements_insert_${suffix}`,
    `continuity_journal_insert_${suffix}`,
  ];
}

export function dropContinuityEnforcement(db: DatabaseSync, incarnationId: string): void {
  assertIncarnationId(incarnationId);
  for (const name of triggerNames(incarnationId)) db.exec(`DROP TRIGGER IF EXISTS ${name}`);
}

export function installContinuityEnforcement(db: DatabaseSync, incarnationId: string): void {
  assertIncarnationId(incarnationId);
  dropContinuityEnforcement(db, incarnationId);
  const suffix = incarnationId.replaceAll('-', '_');
  const idSql = sqlString(incarnationId);
  const activeContinuity = `EXISTS (SELECT 1 FROM restore_continuity_states s JOIN continuity_markers m ON m.incarnation_id=s.incarnation_id WHERE s.incarnation_id=${idSql} AND m.marker_type='activation' AND m.state='pending')`;
  for (const table of SENSITIVE_TABLES) {
    for (const op of ['INSERT', 'UPDATE', 'DELETE'] as const) {
      db.exec(`CREATE TRIGGER continuity_sensitive_${table}_${op.toLowerCase()}_${suffix}
BEFORE ${op} ON ${table}
WHEN ${activeContinuity}
BEGIN
  SELECT RAISE(ABORT, 'continuity mode active: sensitive administration is blocked until owner release');
END`);
    }
  }
  const prefix = continuityOperationPrefix(incarnationId);
  const prefixSql = sqlString(prefix);
  const prefixLength = prefix.length;
  const markerRequired = `${activeContinuity} AND ((SELECT mode FROM restore_continuity_states WHERE incarnation_id=${idSql}) <> 'counter_sales_with_marker' OR substr(NEW.{key}, 1, ${prefixLength}) <> ${prefixSql})`;
  for (const { table, keyColumn } of MARKED_WRITE_TABLES) {
    db.exec(`CREATE TRIGGER continuity_marked_${table}_insert_${suffix}
BEFORE INSERT ON ${table}
WHEN ${markerRequired.replaceAll('{key}', keyColumn)}
BEGIN
  SELECT RAISE(ABORT, 'continuity marker required for counter sales writes until owner release');
END`);
  }
  db.exec(`CREATE TRIGGER continuity_marked_movements_insert_${suffix}
BEFORE INSERT ON movements
WHEN ${activeContinuity} AND ((SELECT mode FROM restore_continuity_states WHERE incarnation_id=${idSql}) <> 'counter_sales_with_marker' OR NEW.type <> 'sale' OR substr(NEW.idempotency_key, 1, ${prefixLength}) <> ${prefixSql})
BEGIN
  SELECT RAISE(ABORT, 'continuity marker required for counter sales writes until owner release');
END`);
  db.exec(`CREATE TRIGGER continuity_journal_insert_${suffix}
BEFORE INSERT ON accounting_journal_entries
WHEN ${activeContinuity} AND NEW.source_type <> 'sale'
BEGIN
  SELECT RAISE(ABORT, 'continuity mode active: non-sale journal administration is blocked until owner release');
END`);
}

export interface ContinuityActivationResult {
  readonly incarnationId: string;
  readonly incidentId: string;
  readonly mode: 'fail_closed' | 'full_freeze';
  readonly markerPrefix: string;
}

function armContinuityMode(db: DatabaseSync, actor: ActorContext, input: {
  readonly incarnationId: string;
  readonly incidentId: string;
  readonly mode: 'fail_closed' | 'full_freeze';
}): void {
  const createdAt = nowIso();
  db.prepare('INSERT INTO restore_continuity_states(incarnation_id,mode,incident_id,smoke_test_completed,full_freeze_reason,updated_at,updated_by_user_id) VALUES (?,?,?,?,?,?,?)')
    .run(input.incarnationId, input.mode, input.incidentId, 0, input.mode === 'full_freeze' ? 'suspicious restore requires full freeze' : null, createdAt, actor.userId);
  db.prepare(`INSERT INTO restore_security_evidence(id,incarnation_id,evidence_kind,status,evidence_json,created_at,created_by_user_id)
    VALUES (?,?,?,?,?,?,?)`).run(`rse_${randomUUID()}`, input.incarnationId, 'operator_smoke_test', 'pending', '{}', createdAt, actor.userId);
  installContinuityEnforcement(db, input.incarnationId);
  writeAuditEvent(db, {
    actor,
    action: 'backup.continuity_activate',
    objectType: 'restore_incarnation',
    objectId: input.incarnationId,
    outcome: 'success',
    after: { incidentId: input.incidentId, mode: input.mode, enforcement: 'database_trigger_fail_closed', preparationControlPlane: true },
  });
}

export function activatePreparedContinuityMode(db: DatabaseSync, actor: ActorContext, input: {
  readonly incarnationId: string;
  readonly incidentId: string;
  readonly suspicious?: boolean;
}): ContinuityActivationResult {
  requireOwner(db, actor);
  assertIncarnationId(input.incarnationId);
  if (typeof input.incidentId !== 'string' || input.incidentId.trim().length < 3) fail('incident_required', 'incident id is required');
  const existing = db.prepare(`SELECT s.incarnation_id AS id FROM restore_continuity_states s JOIN continuity_markers m ON m.incarnation_id=s.incarnation_id WHERE m.marker_type='activation' AND m.state='pending' LIMIT 1`).get() as { id: string } | undefined;
  if (existing) fail('continuity_already_active', `continuity mode is already active for incarnation ${existing.id}`);
  const incarnation = db.prepare('SELECT incident_id AS incidentId,status FROM restore_incarnations WHERE id=?').get(input.incarnationId) as { incidentId: string; status: string } | undefined;
  if (!incarnation) fail('incarnation_not_found', 'prepared restore incarnation is required before continuity activation');
  if (incarnation.status !== 'continuity_required') fail('incarnation_not_prepared', `restore incarnation status is ${incarnation.status}, not continuity_required`);
  if (incarnation.incidentId !== input.incidentId) fail('incident_mismatch', 'continuity activation incident does not match the prepared restore incarnation');
  const markers = db.prepare('SELECT marker_type AS type,state FROM continuity_markers WHERE incarnation_id=?').all(input.incarnationId) as Array<{ type: string; state: string }>;
  const requiredMarkers = ['activation', 'replay_suppression', 'restore_gate', 'security_reconciliation'];
  if (markers.length !== 4 || markers.some((row) => !requiredMarkers.includes(row.type) || row.state !== 'pending')) {
    fail('continuity_markers_not_prepared', 'all prepared continuity markers must exist and remain pending before activation');
  }
  const mode = input.suspicious === true ? 'full_freeze' as const : 'fail_closed' as const;
  transacted(db, () => armContinuityMode(db, actor, { incarnationId: input.incarnationId, incidentId: input.incidentId, mode }));
  return { incarnationId: input.incarnationId, incidentId: input.incidentId, mode, markerPrefix: continuityOperationPrefix(input.incarnationId) };
}

export function completeContinuitySmokeTest(db: DatabaseSync, actor: ActorContext, incarnationId: string, evidence: {
  readonly integrityCheck: string;
  readonly foreignKeyViolations: number;
  readonly semanticSmokePassed: boolean;
  readonly operator: string;
}): void {
  requireOwner(db, actor);
  assertIncarnationId(incarnationId);
  if (evidence.integrityCheck !== 'ok' || evidence.foreignKeyViolations !== 0 || evidence.semanticSmokePassed !== true) {
    fail('smoke_test_failed', 'continuity smoke test did not pass integrity, foreign-key, and semantic smoke checks');
  }
  const state = db.prepare('SELECT mode FROM restore_continuity_states WHERE incarnation_id=?').get(incarnationId) as { mode: string } | undefined;
  if (!state) fail('continuity_state_missing', 'continuity state is missing');
  const completedAt = nowIso();
  transacted(db, () => {
    db.prepare(`INSERT INTO restore_security_evidence(id,incarnation_id,evidence_kind,status,evidence_json,created_at,created_by_user_id,completed_at,completed_by_user_id)
      VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(incarnation_id,evidence_kind) DO UPDATE SET status='completed',evidence_json=excluded.evidence_json,completed_at=excluded.completed_at,completed_by_user_id=excluded.completed_by_user_id`)
      .run(`rse_${randomUUID()}`, incarnationId, 'operator_smoke_test', 'completed', JSON.stringify(evidence), completedAt, actor.userId, completedAt, actor.userId);
    const mode = state.mode === 'full_freeze' ? 'full_freeze' : 'counter_sales_with_marker';
    db.prepare('UPDATE restore_continuity_states SET mode=?,smoke_test_completed=1,updated_at=?,updated_by_user_id=? WHERE incarnation_id=?').run(mode, completedAt, actor.userId, incarnationId);
    db.prepare("UPDATE restore_incarnations SET status='active' WHERE id=?").run(incarnationId);
    writeAuditEvent(db, {
      actor,
      action: 'backup.continuity_smoke_test',
      objectType: 'restore_incarnation',
      objectId: incarnationId,
      outcome: 'success',
      after: { ...evidence, mode },
    });
  });
}

export function recordContinuityReplayMerge(db: DatabaseSync, actor: ActorContext, input: {
  readonly incarnationId: string;
  readonly journalPath: string;
}): ContinuityReplayProof {
  requireOwner(db, actor);
  assertIncarnationId(input.incarnationId);
  let proof: ContinuityReplayProof;
  try {
    proof = verifyContinuityReplayMerge(db, input);
  } catch (error) {
    fail('replay_merge_invalid', error instanceof Error ? error.message : 'continuity replay proof could not be verified');
  }
  writeAuditEvent(db, {
    actor,
    action: 'backup.continuity_replay_merge',
    objectType: 'restore_incarnation',
    objectId: input.incarnationId,
    outcome: 'success',
    after: {
      operationCount: proof.operationCount,
      semanticEqualityHash: proof.recoveredSemanticHash,
      replayedSaleRefs: [...proof.replayedSaleRefs],
      proofHash: proof.proofHash,
      proof,
    },
  });
  return proof;
}

function parseStoredReplayProof(value: string | null, incarnationId: string): ContinuityReplayProof | null {
  if (value === null) return null;
  try {
    const row = JSON.parse(value) as Record<string, unknown>;
    const proof = row.proof;
    if (proof === null || typeof proof !== 'object' || Array.isArray(proof)) return null;
    const candidate = proof as ContinuityReplayProof;
    if (candidate.kind !== 'continuity_replay_merge_proof' || candidate.version !== 1 || candidate.incarnationId !== incarnationId) return null;
    if (!/^[a-f0-9]{64}$/.test(candidate.proofHash)) return null;
    const { proofHash, ...core } = candidate;
    if (continuityReplayProofDigest(core) !== proofHash) return null;
    if (row.proofHash !== proofHash || row.semanticEqualityHash !== candidate.recoveredSemanticHash) return null;
    return candidate;
  } catch {
    return null;
  }
}

export function continuityActivationReleaseBlocker(db: DatabaseSync, incarnationId: string): string | null {
  if (!/^[0-9a-f-]{36}$/.test(incarnationId)) return 'continuity incarnation id is invalid';
  const state = db.prepare('SELECT mode,smoke_test_completed AS smoke FROM restore_continuity_states WHERE incarnation_id=?').get(incarnationId) as { mode: string; smoke: number } | undefined;
  if (!state) return 'continuity state is missing';
  if (Number(state.smoke) !== 1) return 'continuity smoke test is not complete';
  const pending = db.prepare("SELECT marker_type AS marker FROM continuity_markers WHERE incarnation_id=? AND marker_type<>'activation' AND state<>'released' ORDER BY marker_type LIMIT 1").get(incarnationId) as { marker: string } | undefined;
  if (pending) return `continuity marker ${pending.marker} is not released`;
  const activation = db.prepare("SELECT state FROM continuity_markers WHERE incarnation_id=? AND marker_type='activation'").get(incarnationId) as { state: string } | undefined;
  if (!activation) return 'continuity activation marker is missing';
  if (activation.state !== 'pending') return `continuity activation marker is ${activation.state}`;
  const merge = db.prepare("SELECT after_json AS afterJson FROM audit_events WHERE action='backup.continuity_replay_merge' AND object_type='restore_incarnation' AND object_id=? AND outcome='success' ORDER BY id DESC LIMIT 1").get(incarnationId) as { afterJson: string | null } | undefined;
  if (!merge) return 'continuity replay/merge proof is missing';
  const storedProof = parseStoredReplayProof(merge.afterJson, incarnationId);
  if (!storedProof) return 'continuity replay/merge audit does not contain a valid structured proof';
  try {
    const currentProof = verifyContinuityReplayMerge(db, { incarnationId, journalPath: storedProof.journalPath });
    if (!continuityReplayProofsEquivalent(storedProof, currentProof)) return 'continuity replay/merge proof no longer matches the journal and database state';
  } catch (error) {
    return error instanceof Error ? error.message.replace('continuity replay proof invalid:', 'continuity replay/merge proof invalid:') : 'continuity replay/merge proof could not be revalidated';
  }
  return null;
}

export function markContinuityActivationReleased(db: DatabaseSync, actor: ActorContext, incarnationId: string): void {
  assertIncarnationId(incarnationId);
  db.prepare("UPDATE restore_incarnations SET status='active' WHERE id=?").run(incarnationId);
  dropContinuityEnforcement(db, incarnationId);
  writeAuditEvent(db, {
    actor,
    action: 'backup.continuity_mode_released',
    objectType: 'restore_incarnation',
    objectId: incarnationId,
    outcome: 'success',
    after: { activationReleased: true },
  });
}
