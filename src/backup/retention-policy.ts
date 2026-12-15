import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { withSqliteBusyRetry } from '../db/durability.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { assertBackupCapability } from './capability-matrix.ts';
import { backupCustodyLifecycleState } from './custody.ts';
import { evaluateBackupPackageRetention, retireBackupPackage } from './retention.ts';
import { BackupError } from './service.ts';

export interface BackupRetentionPolicy {
  intervalHours: number;
  daily: number;
  weekly: number;
  monthly: number;
}

export const DEFAULT_BACKUP_RETENTION_POLICY: BackupRetentionPolicy = Object.freeze({
  intervalHours: 48,
  daily: 7,
  weekly: 4,
  monthly: 12,
});

export type BackupRetentionCoverageClass =
  | 'interval'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'pre_update'
  | 'pre_restore'
  | 'drill_evidence'
  | 'investigation_hold'
  | 'outside_policy';

export interface BackupRetentionPolicyCandidate {
  copyPackageId: string | null;
  backupId: string;
  coverageClass: BackupRetentionCoverageClass;
  coverageClasses: readonly ('interval' | 'daily' | 'weekly' | 'monthly')[];
  action: 'retain' | 'recommend_retire';
  reason: string;
}

export interface RetentionRotationPlan {
  planId: string;
  generatedAt: string;
  dryRun: true;
  policy: BackupRetentionPolicy;
  candidates: readonly BackupRetentionPolicyCandidate[];
}

interface BackupInventoryRetentionRow {
  id: string;
  installation_id: string;
  backup_sequence: number;
  created_at: string;
  kind: string;
  status: string;
  authenticity_status: string;
  snapshot_path: string;
  manifest_path: string;
  investigation_hold: number;
  protected_verification_pass: number;
  payload_path: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const ROTATION_KINDS: ReadonlySet<string> = new Set(['manual', 'scheduled']);

function timestampMs(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function utcMonthKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

function isoWeekKey(ms: number): string {
  const date = new Date(ms);
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - ((firstThursday.getUTCDay() + 6) % 7));
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / WEEK_MS);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function compareRows(left: BackupInventoryRetentionRow, right: BackupInventoryRetentionRow): number {
  if (left.backup_sequence !== right.backup_sequence) return left.backup_sequence - right.backup_sequence;
  const leftTime = timestampMs(left.created_at) ?? 0;
  const rightTime = timestampMs(right.created_at) ?? 0;
  if (leftTime !== rightTime) return leftTime - rightTime;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function isVerifiedRotationBackup(row: BackupInventoryRetentionRow): boolean {
  return ROTATION_KINDS.has(row.kind)
    && (row.status === 'created' || row.status === 'verified')
    && row.authenticity_status === 'verified'
    && row.protected_verification_pass === 1;
}

function selectBucketRepresentatives(
  rows: readonly BackupInventoryRetentionRow[],
  keyFor: (ms: number) => string,
  count: number,
): Set<string> {
  const representatives = new Map<string, BackupInventoryRetentionRow>();
  for (const row of rows) {
    const ms = timestampMs(row.created_at);
    if (ms === null) continue;
    representatives.set(keyFor(ms), row);
  }
  const selectedKeys = [...representatives.keys()].sort((left, right) => right.localeCompare(left)).slice(0, count);
  return new Set(selectedKeys.map((key) => representatives.get(key)!.id));
}

function primaryCoverageClass(classes: readonly ('interval' | 'daily' | 'weekly' | 'monthly')[]): BackupRetentionCoverageClass {
  if (classes.includes('monthly')) return 'monthly';
  if (classes.includes('weekly')) return 'weekly';
  if (classes.includes('daily')) return 'daily';
  if (classes.includes('interval')) return 'interval';
  return 'outside_policy';
}

function planIdFor(generatedAt: string, candidates: readonly BackupRetentionPolicyCandidate[]): string {
  const hash = createHash('sha256');
  hash.update(generatedAt);
  hash.update('\0');
  hash.update(JSON.stringify(DEFAULT_BACKUP_RETENTION_POLICY));
  for (const candidate of candidates) {
    hash.update('\0');
    hash.update(candidate.backupId);
    hash.update('|');
    hash.update(candidate.action);
    hash.update('|');
    hash.update(candidate.coverageClass);
    hash.update('|');
    hash.update(candidate.coverageClasses.join(','));
    hash.update('|');
    hash.update(candidate.reason);
  }
  return `rrp_${hash.digest('hex')}`;
}

export function planBackupRetentionRotation(db: DatabaseSync, now: Date): RetentionRotationPlan {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error('retention rotation planning requires a valid Date');
  }
  const generatedAt = now.toISOString();
  const rows = db.prepare(`SELECT
      b.id,b.installation_id,b.backup_sequence,b.created_at,b.kind,b.status,b.authenticity_status,b.snapshot_path,b.manifest_path,b.investigation_hold,
      EXISTS(
        SELECT 1 FROM backup_protected_verifications v
        WHERE v.backup_id=b.id AND v.verification_kind='catalog_anchor' AND v.result='pass'
      ) AS protected_verification_pass,
      p.payload_path
    FROM backup_inventory b
    LEFT JOIN backup_payload_protection p ON p.backup_id=b.id
    ORDER BY b.installation_id ASC,b.backup_sequence ASC,b.created_at ASC,b.id ASC`).all() as unknown as BackupInventoryRetentionRow[];

  const candidates: BackupRetentionPolicyCandidate[] = [];
  const byInstallation = new Map<string, BackupInventoryRetentionRow[]>();
  for (const row of rows) {
    const installationRows = byInstallation.get(row.installation_id) ?? [];
    installationRows.push(row);
    byInstallation.set(row.installation_id, installationRows);
  }

  for (const installationRows of byInstallation.values()) {
    installationRows.sort(compareRows);
    const rotationRows = installationRows.filter((row) => {
      if (!ROTATION_KINDS.has(row.kind)) return false;
      const ms = timestampMs(row.created_at);
      return ms !== null && ms <= now.getTime();
    });
    const verifiedRotationRows = rotationRows.filter(isVerifiedRotationBackup);
    const newestVerified = verifiedRotationRows.length === 0 ? null : verifiedRotationRows[verifiedRotationRows.length - 1];
    const daily = selectBucketRepresentatives(verifiedRotationRows, utcDayKey, DEFAULT_BACKUP_RETENTION_POLICY.daily);
    const weekly = selectBucketRepresentatives(verifiedRotationRows, isoWeekKey, DEFAULT_BACKUP_RETENTION_POLICY.weekly);
    const monthly = selectBucketRepresentatives(verifiedRotationRows, utcMonthKey, DEFAULT_BACKUP_RETENTION_POLICY.monthly);
    const intervalCutoff = now.getTime() - DEFAULT_BACKUP_RETENTION_POLICY.intervalHours * 60 * 60 * 1000;

    for (const row of installationRows) {
      const ms = timestampMs(row.created_at);
      const coverageClasses: ('interval' | 'daily' | 'weekly' | 'monthly')[] = [];
      if (ROTATION_KINDS.has(row.kind) && ms !== null && ms >= intervalCutoff && ms <= now.getTime()) coverageClasses.push('interval');
      if (daily.has(row.id)) coverageClasses.push('daily');
      if (weekly.has(row.id)) coverageClasses.push('weekly');
      if (monthly.has(row.id)) coverageClasses.push('monthly');

      const lifecycle = backupCustodyLifecycleState(db, row.id);
      const holdActive = row.investigation_hold === 1 || lifecycle.holdActive;
      const evidenceClass = row.kind === 'pre_update'
        ? 'pre_update'
        : row.kind === 'pre_restore'
          ? 'pre_restore'
          : row.kind === 'drill'
            ? 'drill_evidence'
            : null;
      let coverageClass = primaryCoverageClass(coverageClasses);
      let action: BackupRetentionPolicyCandidate['action'] = 'retain';
      let reason: string;

      if (row.status === 'superseded' || lifecycle.retirementExecuted) {
        coverageClass = 'outside_policy';
        reason = 'backup package is already retired; retirement is terminal evidence';
      } else if (evidenceClass !== null) {
        coverageClass = evidenceClass;
        reason = `backup kind ${row.kind} is retained evidence and is never deleted by backup retention`;
      } else if (holdActive) {
        coverageClass = 'investigation_hold';
        reason = 'an investigation hold or custody retention hold is active and is never deleted by automatic backup retention';
      } else if (ms === null) {
        coverageClass = 'outside_policy';
        reason = 'backup creation timestamp is invalid; fail-closed investigation is required before any deletion';
      } else if (ms > now.getTime()) {
        coverageClass = 'outside_policy';
        reason = 'backup creation timestamp is in the future; fail-closed investigation is required before any deletion';
      } else if (!ROTATION_KINDS.has(row.kind)) {
        reason = `backup kind ${row.kind} is outside the rotation kinds and is retained fail-closed`;
      } else if (!isVerifiedRotationBackup(row)) {
        reason = 'backup is not verified as authentic; retention pruning requires verified candidate evidence before deletion';
      } else if (newestVerified !== null && row.id === newestVerified.id) {
        reason = 'newest verified backup package is never pruned';
      } else if (!verifiedRotationRows.some((candidate) => compareRows(candidate, row) > 0)) {
        reason = 'no newer verified successor exists; local package cannot be pruned';
      } else if (coverageClasses.length > 0) {
        reason = `retained by ${coverageClass} coverage policy`;
      } else {
        action = 'recommend_retire';
        reason = 'outside retention policy; a newer verified successor exists';
      }

      candidates.push({
        copyPackageId: null,
        backupId: row.id,
        coverageClass,
        coverageClasses,
        action,
        reason,
      });
    }
  }

  candidates.sort((left, right) => left.backupId < right.backupId ? -1 : left.backupId > right.backupId ? 1 : 0);
  return {
    planId: planIdFor(generatedAt, candidates),
    generatedAt,
    dryRun: true,
    policy: DEFAULT_BACKUP_RETENTION_POLICY,
    candidates,
  };
}


export interface RetentionRotationItemResult {
  backupId: string;
  action: 'dry_run' | 'retired' | 'blocked';
  reason: string;
  custodyEventId: number | null;
  removedBytes: number | null;
}

export interface RetentionRotationResult {
  planId: string;
  executed: boolean;
  retiredCount: number;
  blockedCount: number;
  custodyEventIds: number[];
  results: readonly RetentionRotationItemResult[];
}

function loadRotationRows(db: DatabaseSync): BackupInventoryRetentionRow[] {
  return db.prepare(`SELECT
      b.id,b.installation_id,b.backup_sequence,b.created_at,b.kind,b.status,b.authenticity_status,b.snapshot_path,b.manifest_path,b.investigation_hold,
      EXISTS(
        SELECT 1 FROM backup_protected_verifications v
        WHERE v.backup_id=b.id AND v.verification_kind='catalog_anchor' AND v.result='pass'
      ) AS protected_verification_pass,
      p.payload_path
    FROM backup_inventory b
    LEFT JOIN backup_payload_protection p ON p.backup_id=b.id
    ORDER BY b.installation_id ASC,b.backup_sequence ASC,b.created_at ASC,b.id ASC`).all() as unknown as BackupInventoryRetentionRow[];
}

function protectedPackageMembersPresent(row: BackupInventoryRetentionRow): boolean {
  if (row.payload_path === null) return false;
  return existsSync(row.snapshot_path)
    && existsSync(row.manifest_path)
    && existsSync(row.payload_path)
    && existsSync(join(dirname(row.payload_path), `${row.id}.sig`));
}

function timestampUsableForExecution(row: BackupInventoryRetentionRow, nowMs: number): boolean {
  const ms = timestampMs(row.created_at);
  return ms !== null && ms <= nowMs;
}

function protectedPackageBytesConsistent(db: DatabaseSync, row: BackupInventoryRetentionRow, consistencyCache: Map<string, boolean>): boolean {
  const cached = consistencyCache.get(row.id);
  if (cached !== undefined) return cached;
  const consistent = protectedPackageMembersPresent(row)
    && evaluateBackupPackageRetention(db, row.id).metadataConsistent;
  consistencyCache.set(row.id, consistent);
  return consistent;
}

function currentPruneSafety(db: DatabaseSync, backupId: string, consistencyCache: Map<string, boolean>): { eligible: true; successorBackupId: string } | { eligible: false; reason: string } {
  const rows = loadRotationRows(db);
  const row = rows.find((candidate) => candidate.id === backupId);
  if (!row) return { eligible: false, reason: 'backup package no longer exists in inventory' };
  if (!isVerifiedRotationBackup(row)) {
    return { eligible: false, reason: 'backup is not currently verified as authentic; pruning is refused' };
  }
  if (!protectedPackageMembersPresent(row)) {
    return { eligible: false, reason: 'backup package members are missing; pruning is fail-closed pending investigation' };
  }
  const nowMs = Date.now();
  if (!timestampUsableForExecution(row, nowMs)) {
    return { eligible: false, reason: 'backup creation timestamp is invalid or in the future; pruning is fail-closed pending investigation' };
  }
  const installationRows = rows.filter((candidate) => candidate.installation_id === row.installation_id).sort(compareRows);
  const verifiedRows = installationRows.filter((candidate) => isVerifiedRotationBackup(candidate) && timestampUsableForExecution(candidate, nowMs));
  const newestVerified = verifiedRows.length === 0 ? null : verifiedRows[verifiedRows.length - 1];
  if (newestVerified !== null && newestVerified.id === row.id) {
    return { eligible: false, reason: 'newest verified backup package is never pruned' };
  }
  const successor = verifiedRows.find((candidate) => compareRows(candidate, row) > 0 && protectedPackageBytesConsistent(db, candidate, consistencyCache));
  if (!successor) {
    return { eligible: false, reason: 'no newer verified successor with consistent package members exists; local package cannot be pruned' };
  }
  return { eligible: true, successorBackupId: successor.id };
}

function writeRotationAudit(db: DatabaseSync, event: Parameters<typeof writeAuditEvent>[1]): void {
  if (db.isTransaction) writeAuditEvent(db, event);
  else withSqliteBusyRetry(() => writeAuditEvent(db, event));
}

function assertRotationReason(reason: unknown): string {
  if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 500 || /[\u0000-\u001f\u007f]/.test(reason)) {
    throw new BackupError('invalid_retirement_reason', 'a non-empty bounded owner retirement reason is required');
  }
  return reason.trim();
}

function assertRotationPlan(plan: RetentionRotationPlan): void {
  if (!plan || typeof plan !== 'object' || plan.dryRun !== true || typeof plan.planId !== 'string' || plan.planId.length === 0 || !Array.isArray(plan.candidates)) {
    throw new BackupError('invalid_retention_plan', 'a dry-run retention rotation plan with bounded candidates is required');
  }
  if (typeof plan.generatedAt !== 'string' || Number.isNaN(Date.parse(plan.generatedAt))) {
    throw new BackupError('invalid_retention_plan', 'retention rotation plan generatedAt must be a valid timestamp');
  }
  for (const candidate of plan.candidates) {
    if (!candidate || typeof candidate.backupId !== 'string' || candidate.backupId.length === 0
      || (candidate.action !== 'retain' && candidate.action !== 'recommend_retire')) {
      throw new BackupError('invalid_retention_plan', 'retention rotation plan contains a malformed candidate');
    }
  }
}

export function executeBackupRetentionRotation(db: DatabaseSync, actor: ActorContext, plan: RetentionRotationPlan, input: {
  execute: false | true;
  reason: string;
  verifyBackup?: (backupId: string) => { result: string; reason?: string | null };
}): RetentionRotationResult {
  assertRotationPlan(plan);
  const reason = assertRotationReason(input?.reason);
  const execute = input?.execute === true;
  try {
    assertBackupCapability(db, actor, 'retire_package');
  } catch (error) {
    writeRotationAudit(db, {
      actor,
      action: 'backup.package_retired',
      objectType: 'backup',
      outcome: 'denied',
      reason: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  const results: RetentionRotationItemResult[] = [];
  const custodyEventIds: number[] = [];
  const successorConsistencyCache = new Map<string, boolean>();
  for (const candidate of plan.candidates) {
    if (candidate.action !== 'recommend_retire') continue;
    const safety = currentPruneSafety(db, candidate.backupId, successorConsistencyCache);
    if (!safety.eligible) {
      results.push({ backupId: candidate.backupId, action: 'blocked', reason: safety.reason, custodyEventId: null, removedBytes: null });
      continue;
    }

    if (!execute) {
      const dryRun = retireBackupPackage(db, actor, candidate.backupId, { execute: false, reason });
      const eligible = dryRun.evaluation.action === 'eligible_for_retirement';
      results.push({
        backupId: candidate.backupId,
        action: eligible ? 'dry_run' : 'blocked',
        reason: eligible ? 'dry-run only; package is eligible but no bytes or evidence were deleted' : `dry-run would be blocked: ${dryRun.evaluation.blockingReasons.join('; ')}`,
        custodyEventId: null,
        removedBytes: null,
      });
      continue;
    }

    if (input.verifyBackup !== undefined) {
      const successorVerification = input.verifyBackup(safety.successorBackupId);
      const candidateVerification = successorVerification.result === 'pass'
        ? input.verifyBackup(candidate.backupId)
        : successorVerification;
      if (successorVerification.result !== 'pass' || candidateVerification.result !== 'pass') {
        const failed = successorVerification.result !== 'pass' ? successorVerification : candidateVerification;
        results.push({
          backupId: candidate.backupId,
          action: 'blocked',
          reason: `fresh verification before pruning did not pass: ${failed.reason ?? failed.result}`,
          custodyEventId: null,
          removedBytes: null,
        });
        continue;
      }
      const refreshedSafety = currentPruneSafety(db, candidate.backupId, successorConsistencyCache);
      if (!refreshedSafety.eligible) {
        results.push({ backupId: candidate.backupId, action: 'blocked', reason: refreshedSafety.reason, custodyEventId: null, removedBytes: null });
        continue;
      }
    }

    try {
      const retired = retireBackupPackage(db, actor, candidate.backupId, { execute: true, reason });
      custodyEventIds.push(retired.custodyEventId!);
      results.push({
        backupId: candidate.backupId,
        action: 'retired',
        reason: 'package retired through evidence-first owner-approved rotation',
        custodyEventId: retired.custodyEventId,
        removedBytes: retired.removedBytes,
      });
    } catch (error) {
      if (error instanceof BackupError && (error.code === 'backup_retention_blocked' || error.code === 'backup_already_retired')) {
        results.push({ backupId: candidate.backupId, action: 'blocked', reason: error.message, custodyEventId: null, removedBytes: null });
        continue;
      }
      throw error;
    }
  }

  return {
    planId: plan.planId,
    executed: execute,
    retiredCount: results.filter((result) => result.action === 'retired').length,
    blockedCount: results.filter((result) => result.action === 'blocked').length,
    custodyEventIds,
    results,
  };
}
