import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { canonicalJson } from '../lib/canonical-json.ts';
import { buildExactMoneySemanticSnapshot } from '../lib/exact-money-semantic-snapshot.ts';
import { sha256Canonical } from './exact-money-conversion.ts';
import {
  validateExactMoneyMovementCostOwnerCorrections,
  type ExactMoneyMovementCostOwnerCorrectionsSurveyResult,
  type ExactMoneyMovementCostOwnerCorrectionsValidationResult,
  type ExactMoneyMovementCostOwnerCorrectionWorkspacePort,
} from './exact-money-movement-cost-corrections.ts';
import { exactMoneyDatabaseFileInstance, type ExactMoneyDatabaseFileInstance } from './exact-money-database-file-instance.ts';

export interface ExactMoneyArtifactReference { readonly path: string; readonly sha256: string }
export interface ExactMoneyExecutionWindow { readonly id: string; readonly startedAt: string; readonly endsAt: string }
export interface ExactMoneyOwnerSplitCorrection {
  readonly saleRef: string; readonly totalTenderedMinor: string; readonly totalFinancedMinor: string; readonly changeMinor: string;
  readonly reason: string; readonly approvedBy: string; readonly evidenceHash: string;
}
export interface ValidatedExactMoneyExecutionArtifacts {
  readonly preconditionEvidenceHash: string;
  readonly ownerSplitCorrections: ReadonlyMap<string, ExactMoneyOwnerSplitCorrection>;
}

type Row = Record<string, unknown>;
type Kind = 'semantic_snapshot'|'maintenance_window_attestation'|'stopped_process_list'|'two_process_writer_rehearsal'|'continuity_procedure'|'owner_downtime_acceptance'|'serial_integration_lock'|'sale_split_owner_corrections';
const MAX_ARTIFACT_BYTES = 1024 * 1024;
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
export const EXACT_MONEY_EVIDENCE_CONSUMPTION_ACTION = 'exact-money.evidence_artifact.consume' as const;
export const EXACT_MONEY_EVIDENCE_CONSUMPTION_OBJECT_TYPE = 'exact_money_evidence_artifact' as const;

function bad(message: string): never { throw new Error(`EM-7 precondition evidence failed: ${message}`); }
function obj(value: unknown, label: string): Row {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) bad(`${label} must be an object`);
  return value as Row;
}
function str(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) bad(`${label} must be a non-empty string`);
  return value;
}
function hex(value: unknown, label: string): string {
  const out = str(value, label);
  if (!/^[a-f0-9]{64}$/.test(out)) bad(`${label} must be lowercase sha256 hex`);
  return out;
}
function time(value: unknown, label: string): number {
  const out = Date.parse(str(value, label));
  if (!Number.isFinite(out)) bad(`${label} must be a valid ISO timestamp`);
  return out;
}
function inside(ms: number, w: {start:number;end:number}, label: string): void {
  if (ms < w.start || ms > w.end) bad(`${label} is outside the approved execution window`);
}
function sameWindow(value: unknown, expected: ExactMoneyExecutionWindow, label: string): void {
  const row = obj(value, label);
  if (row.id !== expected.id || row.startedAt !== expected.startedAt || row.endsAt !== expected.endsAt) bad(`${label} does not match the approved execution window exactly`);
}

function assertActiveOwner(db: DatabaseSync, userId: string, label: string): void {
  const row = db.prepare(`SELECT 1 AS found FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id
    WHERE u.id=? AND u.status='active' AND r.key='owner' AND r.active=1`).get(userId);
  if (row === undefined) bad(`${label} is not an active owner in this installation`);
}

function minor(value: unknown, label: string): string {
  const out = str(value, label);
  if (!/^(0|[1-9][0-9]*)$/.test(out)) bad(`${label} must be a canonical non-negative integer string`);
  return out;
}

interface Binding {
  installationId:string; schemaVersion:number; appVersion:string; backupId:string; executionWindow:ExactMoneyExecutionWindow;
  start:number; end:number; drillMs:number; nowMs:number;
}

function currentDatabaseFileInstance(db: DatabaseSync): ExactMoneyDatabaseFileInstance | null {
  const row = db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as { file?: string } | undefined;
  if (typeof row?.file !== 'string' || row.file.length === 0) return null;
  return exactMoneyDatabaseFileInstance(resolve(row.file));
}

function artifactConsumptionManifest(artifacts: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, value] of Object.entries(obj(artifacts, 'artifact consumption manifest'))) {
    if (value === undefined) continue;
    const reference = obj(value, `artifact ${field} consumption reference`);
    const sha256 = reference.sha256;
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) bad(`artifact ${field} consumption reference hash must be lowercase sha256 hex`);
    out[field] = sha256;
  }
  return out;
}

function consumeExactMoneyArtifactEvidence(db: DatabaseSync, input: {
  readonly actor: string;
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly backupId: string;
  readonly artifacts: unknown;
}): void {
  const artifactHashes = artifactConsumptionManifest(input.artifacts);
  const databaseFileInstance = currentDatabaseFileInstance(db);
  const consumptionKey = sha256Canonical({
    formatVersion: 1,
    installationId: input.installationId,
    schemaVersion: input.schemaVersion,
    backupId: input.backupId,
    artifactHashes,
  });
  const rows = db.prepare(`SELECT id, after_json FROM audit_events
    WHERE action=? AND object_type=? AND object_id=? AND outcome='success' ORDER BY id ASC LIMIT 2`).all(
    EXACT_MONEY_EVIDENCE_CONSUMPTION_ACTION,
    EXACT_MONEY_EVIDENCE_CONSUMPTION_OBJECT_TYPE,
    consumptionKey,
  ) as Array<{ id: number; after_json: string | null }>;
  if (rows.length > 1) bad('multiple artifact consumption markers exist for the same evidence artifact');
  if (rows.length === 1) {
    let payload: unknown;
    try { payload = JSON.parse(rows[0]!.after_json ?? ''); } catch { bad('artifact evidence consumption marker is malformed; refusing artifact reuse'); }
    const marker = obj(payload, 'artifact evidence consumption marker payload');
    if (marker.formatVersion !== 1 || marker.consumptionKey !== consumptionKey || marker.installationId !== input.installationId || !('databaseFileInstance' in marker)) {
      bad('artifact evidence consumption marker conflicts with this installation or evidence artifact');
    }
    if (canonicalJson(marker.databaseFileInstance) !== canonicalJson(databaseFileInstance)) {
      bad('artifact evidence has already been consumed by a different database file instance');
    }
    bad('artifact evidence has already been consumed as single-use evidence');
  }
  if (!db.isTransaction) bad('artifact consumption must be atomic with the migration transaction');
  writeAuditEvent(db, {
    actor: { userId: input.actor },
    action: EXACT_MONEY_EVIDENCE_CONSUMPTION_ACTION,
    objectType: EXACT_MONEY_EVIDENCE_CONSUMPTION_OBJECT_TYPE,
    objectId: consumptionKey,
    outcome: 'success',
    after: {
      formatVersion: 1,
      consumptionKey,
      installationId: input.installationId,
      schemaVersion: input.schemaVersion,
      backupId: input.backupId,
      databaseFileInstance,
    },
  });
}

function artifact(reference: ExactMoneyArtifactReference|undefined, kind: Kind, b: Binding): {hash:string;body:Row} {
  if (reference === undefined) bad(`artifact ${kind} is required`);
  if (!isAbsolute(reference.path)) bad(`artifact ${kind} path must be absolute`);
  const expected = hex(reference.sha256, `artifact ${kind} reference hash`);
  let bytes: Buffer;
  try {
    const stat = statSync(reference.path);
    if (!stat.isFile() || stat.size > MAX_ARTIFACT_BYTES) bad(`artifact ${kind} must be a regular file within the size budget`);
    bytes = readFileSync(reference.path);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('EM-7 precondition evidence failed:')) throw error;
    bad(`artifact ${kind} cannot be read`);
  }
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) bad(`artifact ${kind} byte hash does not match its reference hash`);
  let parsed: unknown;
  try { parsed = JSON.parse(bytes.toString('utf8')); } catch { bad(`artifact ${kind} is not valid JSON`); }
  const a = obj(parsed, `artifact ${kind}`);
  if (a.formatVersion !== 1 || a.artifactKind !== kind) bad(`artifact ${kind} has invalid format or kind`);
  if (a.installationId !== b.installationId) bad(`artifact ${kind} is not installation-bound`);
  if (a.schemaVersion !== b.schemaVersion || a.appVersion !== b.appVersion) bad(`artifact ${kind} is not schema/app-bound`);
  if (a.backupId !== b.backupId) bad(`artifact ${kind} is not backup-bound`);
  sameWindow(a.executionWindow, b.executionWindow, `artifact ${kind} executionWindow`);
  const created = time(a.createdAt, `artifact ${kind}.createdAt`);
  inside(created, b, `artifact ${kind}.createdAt`);
  if (created < b.drillMs) bad(`artifact ${kind} was not sealed after the restore drill`);
  if (created > b.nowMs) bad(`artifact ${kind} was sealed in the future`);
  return {hash:actual, body:obj(a.body, `artifact ${kind}.body`)};
}

export function validateExactMoneyExecutionArtifacts(db: DatabaseSync, input: {
  readonly actor:string; readonly process:string; readonly installationId:string; readonly schemaVersion:number; readonly appVersion:string;
  readonly backupId:string; readonly backupCreatedAt:string; readonly restoreDrillVerificationId:number; readonly drillVerifiedAt:string;
  readonly executionWindow:ExactMoneyExecutionWindow;
  readonly artifacts:{
    readonly semanticSnapshot?:ExactMoneyArtifactReference; readonly maintenanceWindowAttestation?:ExactMoneyArtifactReference;
    readonly stoppedProcessList?:ExactMoneyArtifactReference; readonly twoProcessWriterRehearsal?:ExactMoneyArtifactReference;
    readonly continuityProcedure?:ExactMoneyArtifactReference; readonly ownerDowntimeAcceptance?:ExactMoneyArtifactReference;
    readonly serialIntegrationLock?:ExactMoneyArtifactReference; readonly saleSplitOwnerCorrections?:ExactMoneyArtifactReference;
    readonly movementCostOwnerCorrections?:ExactMoneyArtifactReference;
  };
  readonly movementCostOwnerCorrectionsSurvey?: ExactMoneyMovementCostOwnerCorrectionsSurveyResult;
  readonly movementCostOwnerCorrectionWorkspace?: ExactMoneyMovementCostOwnerCorrectionWorkspacePort;
  readonly em6ReportHash?:string;
  readonly consumeArtifact?:boolean;
}): ValidatedExactMoneyExecutionArtifacts {
  if (!input.executionWindow?.id?.trim()) bad('executionWindow.id is required');
  const start = time(input.executionWindow.startedAt, 'executionWindow.startedAt');
  const end = time(input.executionWindow.endsAt, 'executionWindow.endsAt');
  if (end <= start || end - start > MAX_WINDOW_MS) bad('executionWindow must be positive and no longer than 24 hours');
  const w = {start,end};
  const nowMs = Date.now();
  inside(nowMs, w, 'migration invocation time');
  const backupMs = time(input.backupCreatedAt, 'backup created_at');
  const drillMs = time(input.drillVerifiedAt, 'restore drill verified_at');
  inside(backupMs, w, 'fresh backup created_at');
  inside(drillMs, w, 'restore drill verified_at');
  if (drillMs < backupMs) bad('restore drill is not fresh for the verified backup');
  assertActiveOwner(db, input.actor, 'migration actor');
  if (input.consumeArtifact === true) consumeExactMoneyArtifactEvidence(db, input);
  const b: Binding = {...input, start, end, drillMs, nowMs};
  const semantic = artifact(input.artifacts?.semanticSnapshot, 'semantic_snapshot', b);
  const maintenance = artifact(input.artifacts?.maintenanceWindowAttestation, 'maintenance_window_attestation', b);
  const stopped = artifact(input.artifacts?.stoppedProcessList, 'stopped_process_list', b);
  const rehearsal = artifact(input.artifacts?.twoProcessWriterRehearsal, 'two_process_writer_rehearsal', b);
  const continuity = artifact(input.artifacts?.continuityProcedure, 'continuity_procedure', b);
  const owner = artifact(input.artifacts?.ownerDowntimeAcceptance, 'owner_downtime_acceptance', b);
  const lock = artifact(input.artifacts?.serialIntegrationLock, 'serial_integration_lock', b);

  const stopEnd = time(stopped.body.finalObservedAt, 'stopped process finalObservedAt');
  inside(stopEnd, w, 'stopped process finalObservedAt');
  if (time(stopped.body.firstObservedAt, 'stopped process firstObservedAt') > stopEnd) bad('stopped process observation ordering is invalid');
  if (typeof stopped.body.idleObservationSeconds !== 'number' || stopped.body.idleObservationSeconds < 120) bad('stopped process evidence lacks a repeated idle observation of at least 120 seconds');
  if (stopped.body.writerInventoryComplete !== true || stopped.body.remainingWriterCount !== 0 || !Array.isArray(stopped.body.remainingWriters) || stopped.body.remainingWriters.length !== 0) bad('stopped process evidence does not prove a quiet writer inventory');
  if (stopEnd > backupMs) bad('writers were not stopped before the fresh backup');
  const captured = time(semantic.body.capturedAt, 'semantic snapshot capturedAt');
  inside(captured, w, 'semantic snapshot capturedAt');
  if (captured < stopEnd || captured > backupMs) bad('semantic snapshot is not ordered with writer stop and backup freshness');
  if (canonicalJson(semantic.body.snapshot) !== canonicalJson(buildExactMoneySemanticSnapshot(db))) bad('semantic snapshot artifact does not match the live pre-rebuild database exactly');
  if (rehearsal.body.result !== 'pass' || rehearsal.body.singleWriterEnforced !== true || rehearsal.body.secondWriterDenied !== true) bad('two-process writer rehearsal does not prove one-writer enforcement');
  inside(time(rehearsal.body.rehearsalCompletedAt, 'two-process rehearsal completedAt'), w, 'two-process rehearsal completedAt');
  sameWindow(maintenance.body.window, input.executionWindow, 'maintenance window attestation window');
  if (maintenance.body.ownerApproved !== true || maintenance.body.writerScopeComplete !== true) bad('maintenance window attestation is not owner-approved and writer-scope complete');
  inside(time(maintenance.body.finalizedAt, 'maintenance attestation finalizedAt'), w, 'maintenance attestation finalizedAt');
  const maintenanceApprovedBy = str(maintenance.body.approvedBy, 'maintenance window attestation approvedBy');
  assertActiveOwner(db, maintenanceApprovedBy, 'maintenance window attestation approvedBy');
  const maintenanceDecisionRef = str(maintenance.body.ownerDecisionRef, 'maintenance window attestation ownerDecisionRef');
  const lockId = str(maintenance.body.serialIntegrationLockId, 'maintenance serial integration lock id');
  if (continuity.body.restoreOnlyRollback !== true || continuity.body.reverseSqlRollback !== false || continuity.body.continuityReplayRequired !== true) bad('continuity procedure does not prove restore-only rollback and replay posture');
  inside(time(continuity.body.finalizedAt, 'continuity procedure finalizedAt'), w, 'continuity procedure finalizedAt');
  sameWindow(owner.body.window, input.executionWindow, 'owner downtime acceptance window');
  if (owner.body.ownerAccepted !== true) bad('owner downtime acceptance is not affirmative');
  const acceptedBy = str(owner.body.acceptedBy, 'owner downtime acceptance acceptedBy');
  assertActiveOwner(db, acceptedBy, 'owner downtime acceptance acceptedBy');
  if (acceptedBy !== maintenanceApprovedBy) bad('owner downtime acceptance owner does not match the maintenance window approver');
  if (str(owner.body.decisionRef, 'owner downtime acceptance decisionRef') !== maintenanceDecisionRef) {
    bad('owner downtime acceptance decision reference does not match the maintenance window attestation');
  }
  inside(time(owner.body.acceptedAt, 'owner downtime acceptedAt'), w, 'owner downtime acceptedAt');
  if (lock.body.migrationActor !== input.actor) bad('serial integration lock is not owned by this owner actor');
  if (typeof lock.body.lockOwnerProcess !== 'string' || lock.body.lockOwnerProcess.trim().length === 0) bad('serial integration lock does not identify its evidence acquisition process');
  if (lock.body.singleWriter !== true || lock.body.windowId !== input.executionWindow.id || lock.body.lockId !== lockId) bad('serial integration lock binding is incomplete');
  inside(time(lock.body.acquiredAt, 'serial integration lock acquiredAt'), w, 'serial integration lock acquiredAt');

  const artifactHashes: Record<string,string> = {
    semantic_snapshot:semantic.hash, maintenance_window_attestation:maintenance.hash, stopped_process_list:stopped.hash,
    two_process_writer_rehearsal:rehearsal.hash, continuity_procedure:continuity.hash, owner_downtime_acceptance:owner.hash, serial_integration_lock:lock.hash,
  };
  const ownerSplitCorrections = new Map<string, ExactMoneyOwnerSplitCorrection>();
  if (input.artifacts?.saleSplitOwnerCorrections !== undefined) {
    const a = artifact(input.artifacts.saleSplitOwnerCorrections, 'sale_split_owner_corrections', b);
    inside(time(a.body.decidedAt, 'sale split owner correction decidedAt'), w, 'sale split owner correction decidedAt');
    if (!Array.isArray(a.body.corrections) || a.body.corrections.length === 0) bad('sale split owner-correction artifact must contain corrections');
    for (const [index, value] of a.body.corrections.entries()) {
      const row = obj(value, `sale split owner correction ${index}`);
      const saleRef = str(row.saleRef, `sale split owner correction ${index}.saleRef`);
      if (ownerSplitCorrections.has(saleRef)) bad(`duplicate sale split owner correction for ${saleRef}`);
      ownerSplitCorrections.set(saleRef, {
        saleRef,
        totalTenderedMinor:minor(row.totalTenderedMinor, `sale split correction ${saleRef}.totalTenderedMinor`),
        totalFinancedMinor:minor(row.totalFinancedMinor, `sale split correction ${saleRef}.totalFinancedMinor`),
        changeMinor:minor(row.changeMinor, `sale split correction ${saleRef}.changeMinor`),
        reason:str(row.reason, `sale split correction ${saleRef}.reason`),
        approvedBy:str(row.approvedBy, `sale split correction ${saleRef}.approvedBy`),
        evidenceHash:a.hash,
      });
    }
    artifactHashes.sale_split_owner_corrections = a.hash;
  }
  // movement_cost_owner_corrections: streaming two-pass contract (kontrak r1 3.5).
  // Survey+workspace wajib ada bila artifact ada; sebaliknya programmer error.
  // Result tidak mengekspos ReadonlyMap — konsumen production memakai accessor.
  let movementCostResult: ExactMoneyMovementCostOwnerCorrectionsValidationResult | undefined;
  if (input.artifacts?.movementCostOwnerCorrections !== undefined) {
    if (input.movementCostOwnerCorrectionsSurvey === undefined || input.movementCostOwnerCorrectionWorkspace === undefined) {
      throw new Error('programmer error: movement-cost owner corrections artifact requires survey and workspace port');
    }
    movementCostResult = validateExactMoneyMovementCostOwnerCorrections(db, {
      reference: input.artifacts.movementCostOwnerCorrections,
      installationId: input.installationId,
      schemaVersion: input.schemaVersion,
      appVersion: input.appVersion,
      backupId: input.backupId,
      executionWindow: input.executionWindow,
      drillVerifiedAt: input.drillVerifiedAt,
      survey: input.movementCostOwnerCorrectionsSurvey,
      workspace: input.movementCostOwnerCorrectionWorkspace,
    });
    artifactHashes.movement_cost_owner_corrections = movementCostResult.artifactContentHash;
  } else if (input.movementCostOwnerCorrectionsSurvey !== undefined || input.movementCostOwnerCorrectionWorkspace !== undefined) {
    throw new Error('programmer error: movement-cost survey/workspace provided without artifact reference');
  }
  return {
    ...(movementCostResult === undefined ? {} : { movementCostOwnerCorrections: movementCostResult }),
    preconditionEvidenceHash: sha256Canonical({
      formatVersion:1, installationId:input.installationId, schemaVersion:input.schemaVersion, appVersion:input.appVersion,
      executionWindow:input.executionWindow, verifiedBackupId:input.backupId, backupCreatedAt:input.backupCreatedAt,
      restoreDrillVerificationId:input.restoreDrillVerificationId, drillVerifiedAt:input.drillVerifiedAt, artifactHashes,
      ...(input.em6ReportHash === undefined ? {} : { em6ReportHash:input.em6ReportHash }),
    }),
    ownerSplitCorrections,
  };
}
