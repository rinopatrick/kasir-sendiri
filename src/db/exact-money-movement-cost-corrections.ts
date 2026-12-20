/**
 * Streaming validator untuk artifact movement_cost_owner_corrections v1 —
 * kontrak exact di docs/reviews/ws01-streaming-contract-r1-2026-12.md section 2-4.
 *
 * Ownership WS-01: artifact schema, validator, failure semantics, golden vectors.
 * Workspace/sink SQLite konkret adalah territory WS-02; validator ini hanya
 * memakai interface sink/accessor dan tidak pernah materialisasi total Map
 * movementId di production path. Duplicate detection memakai adjacent
 * previous-id pada array yang wajib sorted (kontrak 4.3).
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { evaluateMovementBaselineColumn } from './exact-money-conversion.ts';
import {
  classifyMovementRowEvidence,
  isInputCostFactType,
  isSystemDerivedShape,
  type MovementRowEvidence,
} from './movement-cost-repair-classification.ts';

export const MOVEMENT_COST_OWNER_CORRECTIONS_ARTIFACT_KIND = 'movement_cost_owner_corrections' as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION = 'movement-cost-owner-corrections-validation/v1' as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_MAX_ARTIFACT_BYTES = 1048576 as const; // 1024 * 1024
export const MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE = 512 as const;
export const MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS = 1024 as const;

export type ExactMoneyMovementCostOwnerCorrectionValidationFailureCode =
  | 'artifact_reference_missing' | 'artifact_unreadable' | 'artifact_too_large' | 'artifact_hash_mismatch'
  | 'artifact_malformed_json' | 'artifact_not_canonical_json' | 'artifact_duplicate_key' | 'artifact_unknown_field'
  | 'artifact_kind_mismatch' | 'artifact_unknown_format_version' | 'validation_rules_version_mismatch'
  | 'artifact_binding_mismatch' | 'corrections_missing_or_empty' | 'correction_shape_invalid'
  | 'correction_order_invalid' | 'correction_duplicate_movement_id' | 'movement_id_noncanonical'
  | 'item_id_noncanonical' | 'unit_cost_minor_noncanonical' | 'reconstruction_method_unsupported'
  | 'reconstruction_hash_invalid' | 'approved_by_not_active_owner' | 'movement_not_found'
  | 'movement_item_mismatch' | 'movement_already_exact' | 'movement_not_cost_repair_candidate'
  | 'ingestion_workspace_missing' | 'ingestion_state_conflict' | 'ingestion_checkpoint_mismatch'
  | 'ingestion_count_mismatch' | 'ingestion_chain_mismatch' | 'fixture_map_budget_exceeded' | 'correction_unused';

export class ExactMoneyMovementCostOwnerCorrectionValidationError extends Error {
  readonly code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode;
  readonly correctionSequence?: number;
  readonly movementId?: string;
  constructor(
    code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode,
    message: string,
    options?: { readonly correctionSequence?: number; readonly movementId?: string; readonly cause?: unknown },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ExactMoneyMovementCostOwnerCorrectionValidationError';
    this.code = code;
    if (options?.correctionSequence !== undefined) this.correctionSequence = options.correctionSequence;
    if (options?.movementId !== undefined) this.movementId = options.movementId;
  }
}

function fail(code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode, message: string, options?: { correctionSequence?: number; movementId?: string }): never {
  throw new ExactMoneyMovementCostOwnerCorrectionValidationError(code, message, options);
}

export interface ExactMoneyMovementCostOwnerCorrection {
  readonly movementId: string;
  readonly itemId: string;
  readonly unitCostMinor: string;
  readonly reconstructionMethod: 'moving_average_replay';
  readonly reconstructionEvidenceHash: string;
  readonly reason: string;
  readonly approvedBy: string;
  readonly evidenceHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionLookupContract {
  readonly primaryKey: 'movement_id';
  readonly uniqueIndex: 'owner_corrections_movement_idx';
  readonly ordering: 'correction_sequence';
  readonly accessPattern: 'indexed_point_lookup_or_bounded_batch';
  readonly totalMaterialization: 'forbidden';
}

export type ExactMoneyMovementCostOwnerCorrectionIngestionState =
  | 'not_started' | 'ingesting' | 'validated' | 'validation_failed' | 'failed';

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSession {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionPosition {
  readonly state: ExactMoneyMovementCostOwnerCorrectionIngestionState;
  readonly correctionsIngested: number;
  readonly lastCommittedCorrectionSequence: number | null;
  readonly correctionChainHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionBatch {
  readonly ingestionBatchSequence: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly corrections: readonly ExactMoneyMovementCostOwnerCorrection[];
  readonly correctionsIngested: number;
  readonly correctionChainHash: string;
  readonly checkpointHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSummary {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly correctionCount: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionFailure {
  readonly failureClass: 'validation' | 'operational';
  readonly code: ExactMoneyMovementCostOwnerCorrectionValidationFailureCode;
  readonly message: string;
  readonly correctionSequence?: number;
  readonly movementId?: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionIngestionSink {
  prepareIngestion(session: ExactMoneyMovementCostOwnerCorrectionIngestionSession): ExactMoneyMovementCostOwnerCorrectionIngestionPosition;
  writeBatch(batch: ExactMoneyMovementCostOwnerCorrectionIngestionBatch): void;
  completeIngestion(summary: ExactMoneyMovementCostOwnerCorrectionIngestionSummary): void;
  failIngestion(failure: ExactMoneyMovementCostOwnerCorrectionIngestionFailure): void;
}

export interface ExactMoneyMovementCostOwnerCorrectionAccessor {
  getByMovementId(movementId: string): ExactMoneyMovementCostOwnerCorrection | null;
  markUsed(movementId: string, scanBatchSequence: number): void;
  count(): number;
  countUnused(): number;
  assertAllUsed(): void;
}

export interface ExactMoneyMovementCostOwnerCorrectionWorkspacePort {
  readonly ingestion: ExactMoneyMovementCostOwnerCorrectionIngestionSink;
  readonly accessor: ExactMoneyMovementCostOwnerCorrectionAccessor;
  readonly lookupContract: ExactMoneyMovementCostOwnerCorrectionLookupContract;
}

// ---------------------------------------------------------------------------
// Canonical byte verification (section 2.3): parser minimal yang mendeteksi
// duplicate key dan key-order violation saat parse; byte-equality re-emission
// menangkap whitespace/number-form/string-escaping/trailing bytes sekaligus.
// ---------------------------------------------------------------------------

interface JsonParserState { readonly text: string; pos: number }

function parseCanonicalJsonValue(state: JsonParserState): unknown {
  const ch = state.text[state.pos];
  if (ch === '{') return parseObject(state);
  if (ch === '[') return parseArray(state);
  if (ch === '"') return parseString(state);
  if (ch === 't' && state.text.startsWith('true', state.pos)) { state.pos += 4; return true; }
  if (ch === 'f' && state.text.startsWith('false', state.pos)) { state.pos += 5; return false; }
  if (ch === 'n' && state.text.startsWith('null', state.pos)) { state.pos += 4; return null; }
  return parseNumber(state);
}

function parseObject(state: JsonParserState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  state.pos += 1;
  let previousKey: string | null = null;
  if (state.text[state.pos] === '}') { state.pos += 1; return out; }
  for (;;) {
    if (state.text[state.pos] !== '"') fail('artifact_malformed_json', 'object key must be a string');
    const key = parseString(state);
    if (previousKey !== null) {
      if (key === previousKey) fail('artifact_duplicate_key', `duplicate object key: ${key}`);
      if (key < previousKey) fail('artifact_not_canonical_json', `object keys are not in canonical sorted order near: ${key}`);
    }
    previousKey = key;
    if (state.text[state.pos] !== ':') fail('artifact_malformed_json', 'expected colon after object key');
    state.pos += 1;
    out[key] = parseCanonicalJsonValue(state);
    const next = state.text[state.pos];
    if (next === ',') { state.pos += 1; continue; }
    if (next === '}') { state.pos += 1; return out; }
    fail('artifact_malformed_json', 'expected comma or closing brace in object');
  }
}

function parseArray(state: JsonParserState): unknown[] {
  const out: unknown[] = [];
  state.pos += 1;
  if (state.text[state.pos] === ']') { state.pos += 1; return out; }
  for (;;) {
    out.push(parseCanonicalJsonValue(state));
    const next = state.text[state.pos];
    if (next === ',') { state.pos += 1; continue; }
    if (next === ']') { state.pos += 1; return out; }
    fail('artifact_malformed_json', 'expected comma or closing bracket in array');
  }
}

function parseString(state: JsonParserState): string {
  let result = '';
  state.pos += 1;
  for (;;) {
    const ch = state.text[state.pos];
    if (ch === undefined) fail('artifact_malformed_json', 'unterminated string');
    if (ch === '"') { state.pos += 1; return result; }
    if (ch === '\\') {
      const esc = state.text[state.pos + 1];
      const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
      if (esc !== undefined && simple[esc] !== undefined) { result += simple[esc]; state.pos += 2; continue; }
      if (esc === 'u') {
        const hexDigits = state.text.slice(state.pos + 2, state.pos + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hexDigits)) fail('artifact_malformed_json', 'invalid unicode escape');
        result += String.fromCharCode(parseInt(hexDigits, 16));
        state.pos += 6;
        continue;
      }
      fail('artifact_malformed_json', 'invalid string escape');
    }
    result += ch;
    state.pos += 1;
  }
}

function parseNumber(state: JsonParserState): number {
  const match = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(state.text.slice(state.pos));
  if (match === null) fail('artifact_malformed_json', 'invalid number literal');
  state.pos += match[0].length;
  return JSON.parse(match[0]) as number;
}

function whitespaceFree(text: string): boolean {
  return !/[\s]/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, ''));
}

function canonicalEmit(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalEmit(entry)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalEmit(record[key])}`).join(',')}}`;
}

interface ParsedArtifact {
  readonly value: Record<string, unknown>;
  readonly bytes: Buffer;
  readonly contentHash: string;
}

const ROOT_FIELDS = new Set(['formatVersion', 'artifactKind', 'installationId', 'schemaVersion', 'appVersion', 'backupId', 'executionWindow', 'createdAt', 'validationRulesVersion', 'body']);
const WINDOW_FIELDS = new Set(['id', 'startedAt', 'endsAt']);
const BODY_FIELDS = new Set(['decidedAt', 'ownerDecisionRef', 'corrections']);
const CORRECTION_FIELDS = new Set(['movementId', 'itemId', 'unitCostMinor', 'reconstructionMethod', 'reconstructionEvidenceHash', 'reason', 'approvedBy']);

function readAndParseArtifact(reference: { readonly path: string; readonly sha256: string }): ParsedArtifact {
  if (!isAbsolute(reference.path)) fail('artifact_reference_missing', 'artifact path must be absolute');
  let bytes: Buffer;
  try {
    const stat = statSync(reference.path);
    if (!stat.isFile()) fail('artifact_unreadable', 'artifact is not a regular file');
    if (stat.size > MOVEMENT_COST_OWNER_CORRECTIONS_MAX_ARTIFACT_BYTES) fail('artifact_too_large', 'artifact exceeds the 1 MiB budget');
    bytes = readFileSync(reference.path);
  } catch (error) {
    if (error instanceof ExactMoneyMovementCostOwnerCorrectionValidationError) throw error;
    fail('artifact_unreadable', 'artifact cannot be read');
  }
  if (bytes.length > MOVEMENT_COST_OWNER_CORRECTIONS_MAX_ARTIFACT_BYTES) fail('artifact_too_large', 'artifact exceeds the 1 MiB budget');
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  if (!/^[a-f0-9]{64}$/.test(reference.sha256) || contentHash !== reference.sha256) {
    fail('artifact_hash_mismatch', 'artifact byte hash does not match its reference hash');
  }
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) fail('artifact_malformed_json', 'artifact is not valid UTF-8');
  if (text.charCodeAt(0) === 0xfeff) fail('artifact_not_canonical_json', 'artifact must be UTF-8 without BOM');
  const state: JsonParserState = { text, pos: 0 };
  const value = parseCanonicalJsonValue(state);
  if (state.pos !== text.length) fail('artifact_not_canonical_json', 'trailing bytes or whitespace after JSON text');
  if (!whitespaceFree(text)) fail('artifact_not_canonical_json', 'insignificant whitespace is not canonical');
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('artifact_malformed_json', 'artifact root must be an object');
  if (canonicalEmit(value) !== text) fail('artifact_not_canonical_json', 'artifact bytes are not the canonical emission of their content');
  return { value: value as Record<string, unknown>, bytes, contentHash };
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length === value.length && value.length > 0;
}

function canonicalPositiveInt(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]*$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function canonicalNonNegativeInt(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function compareCanonicalInts(a: string, b: string): number {
  return (a.length - b.length) || a.localeCompare(b);
}

export interface ExactMoneyMovementCostOwnerCorrectionsSurveyInput {
  readonly reference: { readonly path: string; readonly sha256: string };
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly backupId: string;
  readonly executionWindow: { readonly id: string; readonly startedAt: string; readonly endsAt: string };
  readonly drillVerifiedAt: string;
}

export interface ExactMoneyMovementCostOwnerCorrectionsSurveyResult {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly correctionCount: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1';
}

function sha256Hex(value: unknown): string {
  return createHash('sha256').update(canonicalEmit(value), 'utf8').digest('hex');
}

function validateEnvelopeAndShape(parsed: ParsedArtifact, input: ExactMoneyMovementCostOwnerCorrectionsSurveyInput): {
  readonly corrections: Array<Record<string, unknown>>;
  readonly chainHash: string;
} {
  const root = parsed.value;
  for (const key of Object.keys(root)) if (!ROOT_FIELDS.has(key)) fail('artifact_unknown_field', `unknown root field: ${key}`);
  if (root.artifactKind !== MOVEMENT_COST_OWNER_CORRECTIONS_ARTIFACT_KIND) fail('artifact_kind_mismatch', 'artifactKind is not movement_cost_owner_corrections');
  if (root.formatVersion !== 1) fail('artifact_unknown_format_version', 'formatVersion must be 1');
  if (root.validationRulesVersion !== MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION) {
    fail('validation_rules_version_mismatch', 'validationRulesVersion mismatch');
  }
  if (root.installationId !== input.installationId || root.schemaVersion !== input.schemaVersion || root.appVersion !== input.appVersion || root.backupId !== input.backupId) {
    fail('artifact_binding_mismatch', 'artifact is not bound to this installation/schema/app/backup exactly');
  }
  const window = root.executionWindow as Record<string, unknown> | undefined;
  if (window === undefined || window === null || typeof window !== 'object' || Array.isArray(window)) fail('artifact_binding_mismatch', 'executionWindow missing');
  for (const key of Object.keys(window)) if (!WINDOW_FIELDS.has(key)) fail('artifact_unknown_field', `unknown executionWindow field: ${key}`);
  if (window.id !== input.executionWindow.id || window.startedAt !== input.executionWindow.startedAt || window.endsAt !== input.executionWindow.endsAt) {
    fail('artifact_binding_mismatch', 'executionWindow does not match the approved window exactly');
  }
  const startMs = Date.parse(input.executionWindow.startedAt);
  const endMs = Date.parse(input.executionWindow.endsAt);
  const createdMs = Date.parse(root.createdAt as string);
  const drillMs = Date.parse(input.drillVerifiedAt);
  const RFC3339 = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;
  if (typeof root.createdAt !== 'string' || !RFC3339.test(root.createdAt) || !Number.isFinite(createdMs)) {
    fail('artifact_binding_mismatch', 'createdAt is not a valid RFC3339 timestamp');
  }
  if (!Number.isFinite(drillMs)) fail('artifact_binding_mismatch', 'drillVerifiedAt is not a valid timestamp');
  if (createdMs < startMs || createdMs > endMs) fail('artifact_binding_mismatch', 'createdAt is outside the execution window');
  if (createdMs < drillMs) fail('artifact_binding_mismatch', 'artifact was not sealed after the restore drill');
  if (createdMs > Date.now()) fail('artifact_binding_mismatch', 'artifact was sealed in the future');
  const body = root.body as Record<string, unknown> | undefined;
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) fail('correction_shape_invalid', 'body missing or not an object');
  for (const key of Object.keys(body)) if (!BODY_FIELDS.has(key)) fail('artifact_unknown_field', `unknown body field: ${key}`);
  if (!nonEmpty(body.ownerDecisionRef) || !nonEmpty(body.decidedAt)) fail('correction_shape_invalid', 'body.ownerDecisionRef/decidedAt must be non-empty');
  if (!Array.isArray(body.corrections) || body.corrections.length === 0) fail('corrections_missing_or_empty', 'corrections must be a non-empty array');
  let previousMovementId: string | null = null;
  const chainParts: string[] = [];
  body.corrections.forEach((row, sequence) => {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) fail('correction_shape_invalid', 'correction must be an object', { correctionSequence: sequence });
    const correction = row as Record<string, unknown>;
    for (const key of Object.keys(correction)) if (!CORRECTION_FIELDS.has(key)) fail('artifact_unknown_field', `unknown correction field: ${key}`, { correctionSequence: sequence });
    const movementId = correction.movementId;
    const itemId = correction.itemId;
    const unitCostMinor = correction.unitCostMinor;
    if (!canonicalPositiveInt(movementId)) fail('movement_id_noncanonical', 'movementId must be canonical positive integer string', { correctionSequence: sequence });
    if (!canonicalPositiveInt(itemId)) fail('item_id_noncanonical', 'itemId must be canonical positive integer string', { correctionSequence: sequence, movementId: movementId as string });
    if (!canonicalNonNegativeInt(unitCostMinor)) fail('unit_cost_minor_noncanonical', 'unitCostMinor must be canonical non-negative integer string', { correctionSequence: sequence, movementId: movementId as string });
    if (correction.reconstructionMethod !== 'moving_average_replay') fail('reconstruction_method_unsupported', 'reconstructionMethod unsupported', { correctionSequence: sequence, movementId: movementId as string });
    if (typeof correction.reconstructionEvidenceHash !== 'string' || !/^[a-f0-9]{64}$/.test(correction.reconstructionEvidenceHash)) {
      fail('reconstruction_hash_invalid', 'reconstructionEvidenceHash must be lowercase sha256 hex', { correctionSequence: sequence, movementId: movementId as string });
    }
    if (!nonEmpty(correction.reason) || !nonEmpty(correction.approvedBy)) fail('correction_shape_invalid', 'reason/approvedBy must be non-empty', { correctionSequence: sequence, movementId: movementId as string });
    if (previousMovementId !== null) {
      const order = compareCanonicalInts(movementId, previousMovementId);
      if (order === 0) fail('correction_duplicate_movement_id', 'duplicate movementId in corrections', { correctionSequence: sequence, movementId: movementId as string });
      if (order < 0) fail('correction_order_invalid', 'corrections must be numeric ascending by movementId', { correctionSequence: sequence, movementId: movementId as string });
    }
    previousMovementId = movementId;
    chainParts.push(createHash('sha256').update(canonicalEmit(correction), 'utf8').digest('hex'));
  });
  return {
    corrections: body.corrections as Array<Record<string, unknown>>,
    chainHash: createHash('sha256').update(chainParts.join(''), 'utf8').digest('hex'),
  };
}

export function surveyExactMoneyMovementCostOwnerCorrectionsArtifact(
  input: ExactMoneyMovementCostOwnerCorrectionsSurveyInput,
): ExactMoneyMovementCostOwnerCorrectionsSurveyResult {
  const parsed = readAndParseArtifact(input.reference);
  const { corrections, chainHash } = validateEnvelopeAndShape(parsed, input);
  return {
    artifactContentHash: parsed.contentHash,
    artifactByteCount: parsed.bytes.length,
    correctionCount: corrections.length,
    firstCorrectionSequence: 0,
    lastCorrectionSequence: corrections.length - 1,
    correctionChainHash: chainHash,
    validationRulesVersion: MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION,
    canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1',
  };
}

// ---------------------------------------------------------------------------
// Semantic validation per-row (kontrak 4.1 step 6 + precedence 4.2)
// ---------------------------------------------------------------------------

function readMovementRow(db: DatabaseSync, movementId: string): MovementRowEvidence | null {
  const statement = db.prepare('SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id FROM movements WHERE id = ?');
  statement.setReadBigInts(true);
  const raw = statement.get(BigInt(movementId)) as Record<string, unknown> | undefined;
  if (raw === undefined) return null;
  return {
    id: BigInt(raw.id as bigint),
    type: raw.type as string,
    itemId: BigInt(raw.item_id as bigint),
    qtyLegacy: raw.qty as number | bigint | null,
    fromLoc: raw.from_loc === null ? null : BigInt(raw.from_loc as bigint),
    toLoc: raw.to_loc === null ? null : BigInt(raw.to_loc as bigint),
    unitCostLegacy: raw.unit_cost as number | bigint | null,
    qtyScaled: raw.qty_scaled === null ? null : BigInt(raw.qty_scaled as bigint),
    unitCostMinor: raw.unit_cost_minor === null ? null : BigInt(raw.unit_cost_minor as bigint),
    reversalOf: raw.reversal_of === null ? null : BigInt(raw.reversal_of as bigint),
    refId: raw.ref_id as string | null,
  };
}

function assertActiveOwner(db: DatabaseSync, userId: string, sequence: number, movementId: string): void {
  const row = db.prepare(`SELECT 1 AS found FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id
    WHERE u.id=? AND u.status='active' AND r.key='owner' AND r.active=1`).get(userId);
  if (row === undefined) fail('approved_by_not_active_owner', 'approvedBy is not an active owner in this installation', { correctionSequence: sequence, movementId });
}

/**
 * Precedence exact kontrak 4.2: existence → item match → exact-presence guard
 * terminal → baseline-first classification → business eligibility termasuk
 * inheritance reversal dan pairing transfer via indexed point lookups.
 */
function validateCorrectionSemantics(
  db: DatabaseSync,
  correction: Record<string, unknown>,
  sequence: number,
  pairCostFor: (movementId: string) => string | null,
): void {
  const movementId = correction.movementId as string;
  const row = readMovementRow(db, movementId);
  if (row === null) fail('movement_not_found', 'target movement does not exist', { correctionSequence: sequence, movementId });
  if (row.itemId.toString(10) !== correction.itemId) fail('movement_item_mismatch', 'correction itemId does not match the target movement', { correctionSequence: sequence, movementId });
  if (row.unitCostMinor !== null) fail('movement_already_exact', 'target movement already has exact cost evidence and must never be overwritten', { correctionSequence: sequence, movementId });
  const classified = classifyMovementRowEvidence(row);
  if (classified.costClass !== 'scale_or_conflict_repair_candidate' || !classified.repairEligible) {
    fail('movement_not_cost_repair_candidate', `target movement is not an eligible repair candidate (${classified.costClass}; ${classified.ineligibilityReason ?? 'no reason'})`, { correctionSequence: sequence, movementId });
  }
  // inheritance reversal: chain resolution iteratif dengan cycle guard — terminal
  // source wajib system-derived eligible (sale/adjust negatif atau transfer);
  // bundle_out, purchase, positive adjust, dan manual-input-cost facts ditolak,
  // termasuk bila bersembunyi di balik reversal-of-reversal.
  if (row.type === 'reversal') {
    const visited = new Set<bigint>();
    let current: MovementRowEvidence = row;
    for (;;) {
      if (visited.size >= 64) fail('movement_not_cost_repair_candidate', 'reversal chain too deep or cyclic', { correctionSequence: sequence, movementId });
      if (visited.has(current.id)) fail('movement_not_cost_repair_candidate', 'reversal chain is cyclic', { correctionSequence: sequence, movementId });
      visited.add(current.id);
      if (current.reversalOf === null) fail('movement_not_cost_repair_candidate', 'reversal without valid reversal_of source', { correctionSequence: sequence, movementId });
      const source = readMovementRow(db, current.reversalOf.toString(10));
      if (source === null) fail('movement_not_cost_repair_candidate', 'reversal source movement missing', { correctionSequence: sequence, movementId });
      if (source.type !== 'reversal') {
        const terminal = classifyMovementRowEvidence(source);
        if (
          source.type === 'bundle_out'
          || isInputCostFactType(source.type, terminal.effectiveQtyUnits)
          || !isSystemDerivedShape(source.type, terminal.effectiveQtyUnits)
        ) {
          fail('movement_not_cost_repair_candidate', `reversal terminal source is not an eligible derived cost movement (type=${source.type})`, { correctionSequence: sequence, movementId });
        }
        break;
      }
      current = source;
    }
  }
  // pairing transfer: counterpart deterministic pada (item_id, ref_id) dengan
  // sign berlawanan wajib ada; cost evidence yang determinable harus konsisten.
  if (row.type === 'transfer') {
    if (row.refId === null) fail('movement_not_cost_repair_candidate', 'transfer without ref_id cannot be paired', { correctionSequence: sequence, movementId });
    const counterpartStatement = db.prepare("SELECT id, qty_scaled, unit_cost_minor, unit_cost FROM movements WHERE type='transfer' AND item_id = ? AND ref_id = ? AND id != ?");
    counterpartStatement.setReadBigInts(true);
    const counterparts = counterpartStatement.all(row.itemId, row.refId, row.id) as unknown as Array<Record<string, unknown>>;
    if (counterparts.length !== 1) fail('movement_not_cost_repair_candidate', 'transfer pair missing or ambiguous', { correctionSequence: sequence, movementId });
    const counterpart = counterparts[0];
    const counterpartQty = counterpart.qty_scaled === null ? null : BigInt(counterpart.qty_scaled as bigint);
    const rowQty = classified.effectiveQtyUnits;
    if (counterpartQty === null || rowQty === null || (counterpartQty < 0n) === (rowQty < 0n)) {
      fail('movement_not_cost_repair_candidate', 'transfer pair does not have opposite signs', { correctionSequence: sequence, movementId });
    }
    const correctionCost = BigInt(correction.unitCostMinor as string);
    if (counterpart.unit_cost_minor !== null) {
      if (BigInt(counterpart.unit_cost_minor as bigint) !== correctionCost) {
        fail('movement_not_cost_repair_candidate', 'transfer pair cost diverges from exact counterpart evidence', { correctionSequence: sequence, movementId });
      }
    } else {
      const counterpartBaseline = evaluateMovementBaselineColumn('unit_cost', counterpart.unit_cost, null);
      if (counterpartBaseline.outcome === 'converted' && counterpartBaseline.exactUnits !== null) {
        if (counterpartBaseline.exactUnits !== correctionCost) {
          fail('movement_not_cost_repair_candidate', 'transfer pair cost diverges from convertible counterpart evidence', { correctionSequence: sequence, movementId });
        }
      } else if (counterpartBaseline.outcome === 'rejected') {
        // counterpart juga dirty: wajib ada correction pair dalam artifact yang sama dengan cost sama.
        const pairCost = pairCostFor(BigInt(counterpart.id as bigint).toString(10));
        if (pairCost === null || pairCost !== correction.unitCostMinor) {
          fail('movement_not_cost_repair_candidate', 'dirty transfer pair lacks an equal-cost correction in the same artifact', { correctionSequence: sequence, movementId });
        }
      }
    }
  }
}

export interface ExactMoneyMovementCostOwnerCorrectionsValidationInput extends ExactMoneyMovementCostOwnerCorrectionsSurveyInput {
  readonly survey: ExactMoneyMovementCostOwnerCorrectionsSurveyResult;
  readonly workspace: ExactMoneyMovementCostOwnerCorrectionWorkspacePort;
}

export interface ExactMoneyMovementCostOwnerCorrectionsValidationResult {
  readonly artifactContentHash: string;
  readonly artifactByteCount: number;
  readonly correctionCount: number;
  readonly firstCorrectionSequence: number;
  readonly lastCorrectionSequence: number;
  readonly correctionChainHash: string;
  readonly validationRulesVersion: typeof MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION;
  readonly canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1';
  readonly ingestionComplete: true;
  readonly lookupContract: ExactMoneyMovementCostOwnerCorrectionLookupContract;
  readonly accessor: ExactMoneyMovementCostOwnerCorrectionAccessor;
}

/**
 * Pass kedua (kontrak 4.1): parse ulang byte-identical dengan survey, validasi
 * semantic per-row indexed terhadap database sumber memakai precedence 4.2,
 * ingestion ke workspace dalam batch maksimum 512. Validator TIDAK membungkus
 * sink dalam outer transaction — sink adalah transaction owner. Resume
 * semantics 4.4: sequence yang sudah committed tetap divalidasi shape/order/chain
 * tetapi tidak mengulang insert maupun semantic lookup.
 */
export function validateExactMoneyMovementCostOwnerCorrections(
  db: DatabaseSync,
  input: ExactMoneyMovementCostOwnerCorrectionsValidationInput,
): ExactMoneyMovementCostOwnerCorrectionsValidationResult {
  if (input.workspace === undefined || input.workspace === null) fail('ingestion_workspace_missing', 'workspace port is required');
  const parsed = readAndParseArtifact(input.reference);
  if (parsed.contentHash !== input.survey.artifactContentHash || parsed.bytes.length !== input.survey.artifactByteCount) {
    fail('artifact_hash_mismatch', 'validation pass is not byte-identical with the survey pass');
  }
  const { corrections, chainHash } = validateEnvelopeAndShape(parsed, input);
  if (corrections.length !== input.survey.correctionCount) {
    fail('ingestion_count_mismatch', 'validation pass count does not match the survey count');
  }
  if (chainHash !== input.survey.correctionChainHash) {
    fail('ingestion_chain_mismatch', 'validation pass chain does not match the survey chain');
  }
  const sink = input.workspace.ingestion;
  const session: ExactMoneyMovementCostOwnerCorrectionIngestionSession = {
    artifactContentHash: parsed.contentHash,
    artifactByteCount: parsed.bytes.length,
    validationRulesVersion: MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION,
  };
  try {
    const position = sink.prepareIngestion(session);
    // Kontrak 4.4/4.5: state terminal tidak bisa dilanjutkan; resume wajib
    // membuktikan prefix chain committed identik dengan checkpoint stored.
    if (position.state === 'validation_failed' || position.state === 'failed' || position.state === 'validated') {
      fail('ingestion_state_conflict', `workspace ingestion state '${position.state}' cannot be resumed`);
    }
    const committedThrough = position.lastCommittedCorrectionSequence ?? -1;
    if (committedThrough >= 0) {
      if (committedThrough >= corrections.length) {
        fail('ingestion_checkpoint_mismatch', 'committed sequence exceeds artifact correction count');
      }
      // chainParts tidak diekspos dari envelope pass; hitung ulang prefix dari rows.
      const prefixParts: string[] = [];
      for (let index = 0; index <= committedThrough; index += 1) {
        prefixParts.push(createHash('sha256').update(canonicalEmit(corrections[index]), 'utf8').digest('hex'));
      }
      const prefixChain = createHash('sha256').update(prefixParts.join(''), 'utf8').digest('hex');
      if (prefixChain !== position.correctionChainHash) {
        fail('ingestion_checkpoint_mismatch', 'committed prefix chain does not match the workspace checkpoint');
      }
    }
    let ingested = position.correctionsIngested;
    let batchSequence = 0;
    let pending: ExactMoneyMovementCostOwnerCorrection[] = [];
    let pendingFirst = -1;
    const flush = (): void => {
      if (pending.length === 0) return;
      sink.writeBatch({
        ingestionBatchSequence: batchSequence,
        firstCorrectionSequence: pendingFirst,
        lastCorrectionSequence: pendingFirst + pending.length - 1,
        corrections: pending,
        correctionsIngested: ingested,
        correctionChainHash: chainHash,
        checkpointHash: sha256Hex({ chainHash, ingested, batchSequence }),
      });
      pending = [];
      pendingFirst = -1;
      batchSequence += 1;
    };
    // Index pair dibangun lazy sekali jalan O(N) saat transfer pertama — memory
    // bounded oleh artifact byte cap konstan (1 MiB), bukan production scan rows.
    let pairIndex: Map<string, string> | null = null;
    const pairCostFor = (movementId: string): string | null => {
      if (pairIndex === null) {
        pairIndex = new Map();
        for (const candidate of corrections) pairIndex.set(candidate.movementId as string, candidate.unitCostMinor as string);
      }
      return pairIndex.get(movementId) ?? null;
    };
    corrections.forEach((row, sequence) => {
      if (sequence <= committedThrough) return; // resume: sudah committed — shape/order/chain sudah terbukti di envelope pass
      validateCorrectionSemantics(db, row, sequence, pairCostFor);
      assertActiveOwner(db, row.approvedBy as string, sequence, row.movementId as string);
      if (pendingFirst === -1) pendingFirst = sequence;
      pending.push({
        movementId: row.movementId as string,
        itemId: row.itemId as string,
        unitCostMinor: row.unitCostMinor as string,
        reconstructionMethod: 'moving_average_replay',
        reconstructionEvidenceHash: row.reconstructionEvidenceHash as string,
        reason: row.reason as string,
        approvedBy: row.approvedBy as string,
        evidenceHash: parsed.contentHash,
      });
      ingested += 1;
      if (pending.length >= MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE) flush();
    });
    flush();
    sink.completeIngestion({
      artifactContentHash: parsed.contentHash,
      artifactByteCount: parsed.bytes.length,
      validationRulesVersion: MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION,
      correctionCount: corrections.length,
      lastCorrectionSequence: corrections.length - 1,
      correctionChainHash: chainHash,
    });
  } catch (error) {
    if (error instanceof ExactMoneyMovementCostOwnerCorrectionValidationError) {
      try {
        sink.failIngestion({
          failureClass: 'validation',
          code: error.code,
          message: error.message,
          ...(error.correctionSequence === undefined ? {} : { correctionSequence: error.correctionSequence }),
          ...(error.movementId === undefined ? {} : { movementId: error.movementId }),
        });
      } catch { /* failIngestion failure tidak boleh menutupi error asli */ }
    }
    throw error;
  }
  return {
    artifactContentHash: parsed.contentHash,
    artifactByteCount: parsed.bytes.length,
    correctionCount: corrections.length,
    firstCorrectionSequence: 0,
    lastCorrectionSequence: corrections.length - 1,
    correctionChainHash: chainHash,
    validationRulesVersion: MOVEMENT_COST_OWNER_CORRECTIONS_VALIDATION_RULES_VERSION,
    canonicalizationAlgorithm: 'movement-cost-owner-corrections-artifact-json/v1',
    ingestionComplete: true,
    lookupContract: input.workspace.lookupContract,
    accessor: input.workspace.accessor,
  };
}

/**
 * Fixture workspace in-memory — HANYA untuk tests/golden vectors/rehearsal,
 * bukan production path. Memakai Map total yang dilarang production, dengan
 * budget keras MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS; misuse
 * gagal dengan fixture_map_budget_exceeded. Production workspace SQLite
 * konkret adalah territory WS-02.
 */
export function createMovementCostOwnerCorrectionsFixtureWorkspace(): ExactMoneyMovementCostOwnerCorrectionWorkspacePort & {
  readonly rows: ReadonlyMap<string, ExactMoneyMovementCostOwnerCorrection>;
  readonly batches: readonly ExactMoneyMovementCostOwnerCorrectionIngestionBatch[];
  readonly failures: readonly ExactMoneyMovementCostOwnerCorrectionIngestionFailure[];
  readonly summaries: readonly ExactMoneyMovementCostOwnerCorrectionIngestionSummary[];
} {
  const rows = new Map<string, ExactMoneyMovementCostOwnerCorrection>();
  const used = new Set<string>();
  const batches: ExactMoneyMovementCostOwnerCorrectionIngestionBatch[] = [];
  const failures: ExactMoneyMovementCostOwnerCorrectionIngestionFailure[] = [];
  const summaries: ExactMoneyMovementCostOwnerCorrectionIngestionSummary[] = [];
  let state: ExactMoneyMovementCostOwnerCorrectionIngestionState = 'not_started';
  const accessor: ExactMoneyMovementCostOwnerCorrectionAccessor = {
    getByMovementId(movementId: string): ExactMoneyMovementCostOwnerCorrection | null {
      if (!canonicalPositiveInt(movementId)) throw new Error('programmer error: getByMovementId requires canonical positive integer string');
      return rows.get(movementId) ?? null;
    },
    markUsed(movementId: string): void {
      if (!rows.has(movementId)) throw new Error('programmer error: markUsed for unknown correction');
      used.add(movementId);
    },
    count(): number {
      return rows.size;
    },
    countUnused(): number {
      let unused = 0;
      for (const key of rows.keys()) if (!used.has(key)) unused += 1;
      return unused;
    },
    assertAllUsed(): void {
      const unusedCount = accessor.countUnused();
      if (unusedCount > 0) {
        throw new ExactMoneyMovementCostOwnerCorrectionValidationError('correction_unused', `${unusedCount} owner corrections were not consumed by the scan`);
      }
    },
  };
  return {
    rows,
    batches,
    failures,
    summaries,
    accessor,
    lookupContract: {
      primaryKey: 'movement_id',
      uniqueIndex: 'owner_corrections_movement_idx',
      ordering: 'correction_sequence',
      accessPattern: 'indexed_point_lookup_or_bounded_batch',
      totalMaterialization: 'forbidden',
    },
    ingestion: {
      prepareIngestion(): ExactMoneyMovementCostOwnerCorrectionIngestionPosition {
        state = 'ingesting';
        return {
          state,
          correctionsIngested: rows.size,
          lastCommittedCorrectionSequence: rows.size === 0 ? null : rows.size - 1,
          correctionChainHash: '',
        };
      },
      writeBatch(batch: ExactMoneyMovementCostOwnerCorrectionIngestionBatch): void {
        if (batch.corrections.length > MOVEMENT_COST_OWNER_CORRECTIONS_INGEST_BATCH_SIZE) {
          throw new Error('fixture invariant: batch exceeds ingestion batch size');
        }
        if (rows.size + batch.corrections.length > MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS) {
          throw new ExactMoneyMovementCostOwnerCorrectionValidationError('fixture_map_budget_exceeded', `fixture workspace map exceeds ${MOVEMENT_COST_OWNER_CORRECTIONS_FIXTURE_MAP_MAX_ROWS} rows; use the production SQLite workspace`);
        }
        batches.push(batch);
        for (const correction of batch.corrections) rows.set(correction.movementId, correction);
      },
      completeIngestion(summary: ExactMoneyMovementCostOwnerCorrectionIngestionSummary): void {
        state = 'validated';
        summaries.push(summary);
      },
      failIngestion(failure: ExactMoneyMovementCostOwnerCorrectionIngestionFailure): void {
        state = failure.failureClass === 'validation' ? 'validation_failed' : 'failed';
        failures.push(failure);
      },
    },
  };
}
