import { basename } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson } from '../lib/canonical-json.ts';
import type { ExactMoneyDatabaseFileInstance } from './exact-money-database-file-instance.ts';
import { sameExactMoneyDatabaseFileInstance } from './exact-money-database-file-instance.ts';
import type { ExactMoneyArtifactReference, ExactMoneyExecutionWindow } from './exact-money-precondition-artifacts.ts';

export const EXACT_MONEY_OPERATOR_AUDIT_ACTION = 'exact-money.operator_evidence.generate' as const;
export const EXACT_MONEY_OPERATOR_AUDIT_OBJECT_TYPE = 'exact_money_operator_evidence' as const;

export interface ExactMoneyEvidenceTrustAnchor {
  readonly auditEventId: number;
  readonly occurredAt: string;
  readonly migrationActor: string;
  readonly approvedBy: string;
  readonly decisionRef: string;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly databaseFileInstance: ExactMoneyDatabaseFileInstance;
  readonly artifactHashes: Readonly<Record<string, string>>;
}

function fail(message: string): never {
  throw new Error(`exact-money evidence trust anchor failed: ${message}`);
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) fail(`${label} must be a non-empty string`);
  return value;
}

function windowFrom(value: unknown): ExactMoneyExecutionWindow {
  const row = object(value, 'anchored execution window');
  return {
    id: text(row.id, 'anchored execution window id'),
    startedAt: text(row.startedAt, 'anchored execution window startedAt'),
    endsAt: text(row.endsAt, 'anchored execution window endsAt'),
  };
}

export function exactMoneyArtifactHashManifest(artifacts: Readonly<Record<string, ExactMoneyArtifactReference | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const reference of Object.values(artifacts)) {
    if (reference === undefined) continue;
    const file = basename(reference.path);
    if (out[file] !== undefined) fail(`artifact manifest contains duplicate file name ${file}`);
    if (!/^[a-f0-9]{64}$/.test(reference.sha256)) fail(`artifact manifest hash for ${file} is not sha256 hex`);
    out[file] = reference.sha256;
  }
  return out;
}

function sameWindow(left: ExactMoneyExecutionWindow, right: ExactMoneyExecutionWindow): boolean {
  return left.id === right.id && left.startedAt === right.startedAt && left.endsAt === right.endsAt;
}

function databaseFileInstanceFrom(value: unknown): ExactMoneyDatabaseFileInstance {
  const row = object(value, 'anchored database file instance');
  if (row.formatVersion !== 1) fail('anchored database file instance format is unsupported');
  const dev = text(row.dev, 'anchored database file instance device');
  const ino = text(row.ino, 'anchored database file instance inode');
  if (!/^[1-9][0-9]*$/.test(dev) || !/^[1-9][0-9]*$/.test(ino)) fail('anchored database file instance device/inode is malformed');
  return { formatVersion: 1, dev, ino };
}

export function assertExactMoneyEvidenceTrustAnchor(db: DatabaseSync, input: {
  readonly backupId: string;
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly restoreDrillVerificationId: number;
  readonly executionWindow: ExactMoneyExecutionWindow;
  readonly actor: string;
  readonly databaseFileInstance: ExactMoneyDatabaseFileInstance;
  readonly artifacts: Readonly<Record<string, ExactMoneyArtifactReference | undefined>>;
}): ExactMoneyEvidenceTrustAnchor {
  const rows = db.prepare(`SELECT id, occurred_at, actor_user_id, after_json FROM audit_events
    WHERE action=? AND object_type=? AND object_id=? AND outcome='success' ORDER BY id DESC LIMIT 2`).all(
    EXACT_MONEY_OPERATOR_AUDIT_ACTION,
    EXACT_MONEY_OPERATOR_AUDIT_OBJECT_TYPE,
    input.backupId,
  ) as Array<{ id: number; occurred_at: string; actor_user_id: string | null; after_json: string | null }>;
  if (rows.length === 0) fail('no database-durable operator evidence anchor exists for the artifact-bound backup');
  if (rows.length !== 1) fail('multiple operator evidence anchors exist for the same backup');
  const row = rows[0]!;
  if (row.actor_user_id !== input.actor) fail('operator evidence anchor actor does not match the migration actor');
  let parsed: unknown;
  try { parsed = JSON.parse(row.after_json ?? ''); } catch { fail('operator evidence anchor payload is not valid JSON'); }
  const payload = object(parsed, 'operator evidence anchor payload');
  if (payload.formatVersion !== 1) fail('operator evidence anchor payload format is unsupported');
  if (payload.installationId !== input.installationId) fail('operator evidence anchor is not installation-bound');
  if (payload.schemaVersion !== input.schemaVersion) fail('operator evidence anchor is not schema-bound');
  if (payload.backupId !== input.backupId) fail('operator evidence anchor does not bind the artifact backup');
  if (payload.restoreDrillVerificationId !== input.restoreDrillVerificationId) fail('operator evidence anchor does not bind the artifact restore drill');
  const migrationActor = text(payload.migrationActor, 'anchored migration actor');
  const approvedBy = text(payload.approvedBy, 'anchored owner approver');
  if (migrationActor !== input.actor) fail('anchored migration actor does not match the artifact-bound migration actor');
  const decisionRef = text(payload.decisionRef, 'anchored owner decision reference');
  const anchoredWindow = windowFrom(payload.executionWindow);
  if (!sameWindow(anchoredWindow, input.executionWindow)) fail('artifact execution window does not match the operator-recorded maintenance window');
  const anchoredDatabaseFileInstance = databaseFileInstanceFrom(payload.databaseFileInstance);
  if (!sameExactMoneyDatabaseFileInstance(anchoredDatabaseFileInstance, input.databaseFileInstance)) {
    fail('artifact database file instance does not match the database file that generated the operator evidence');
  }
  const occurredMs = Date.parse(row.occurred_at);
  const startMs = Date.parse(anchoredWindow.startedAt);
  const endMs = Date.parse(anchoredWindow.endsAt);
  if (!Number.isFinite(occurredMs) || !Number.isFinite(startMs) || !Number.isFinite(endMs) || occurredMs < startMs || occurredMs > endMs) {
    fail('operator evidence anchor was not recorded inside the approved maintenance window');
  }
  const actualHashes = object(payload.artifactHashes, 'anchored artifact hash manifest');
  for (const [file, hash] of Object.entries(actualHashes)) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) fail(`anchored artifact hash for ${file} is not sha256 hex`);
  }
  const expectedHashes = exactMoneyArtifactHashManifest(input.artifacts);
  if (canonicalJson(actualHashes) !== canonicalJson(expectedHashes)) {
    fail('artifact root bytes do not match the database-durable trusted manifest');
  }
  return {
    auditEventId: Number(row.id),
    occurredAt: row.occurred_at,
    migrationActor,
    approvedBy,
    decisionRef,
    executionWindow: anchoredWindow,
    databaseFileInstance: anchoredDatabaseFileInstance,
    artifactHashes: actualHashes as Readonly<Record<string, string>>,
  };
}
