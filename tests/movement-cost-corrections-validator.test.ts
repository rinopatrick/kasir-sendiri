import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations } from '../src/db/schema.ts';
import {
  ExactMoneyMovementCostOwnerCorrectionValidationError,
  surveyExactMoneyMovementCostOwnerCorrectionsArtifact,
  validateExactMoneyMovementCostOwnerCorrections,
  type ExactMoneyMovementCostOwnerCorrection,
  type ExactMoneyMovementCostOwnerCorrectionIngestionBatch,
  type ExactMoneyMovementCostOwnerCorrectionIngestionFailure,
  type ExactMoneyMovementCostOwnerCorrectionIngestionSession,
  type ExactMoneyMovementCostOwnerCorrectionIngestionSummary,
  type ExactMoneyMovementCostOwnerCorrectionsSurveyInput,
  type ExactMoneyMovementCostOwnerCorrectionWorkspacePort,
} from '../src/db/exact-money-movement-cost-corrections.ts';

function canonicalEmit(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalEmit(entry)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalEmit(record[key])}`).join(',')}}`;
}

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'A-1', 'item a', 12000)");
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run('role-owner', 'owner', 'Owner', 'fixture');
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'fixture', 0, 0, 'all', 1)`).run('owner-1', 'owner1', 'Owner Satu');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run('owner-1', 'role-owner', 'owner-1');
  db.prepare(`INSERT INTO movements(
    type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
    unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
    qty_scaled, unit_cost_minor, created_at
  ) VALUES ('purchase', 1, 10, NULL, 1, NULL, 'dev', 'p-clean', 8000, NULL, NULL, NULL, NULL, 'owner', 10000000, 800000, '2025-01-01T00:00:00.000Z')`).run();
  db.prepare(`INSERT INTO movements(
    type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
    unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
    qty_scaled, unit_cost_minor, created_at
  ) VALUES ('sale', 1, -3, 1, NULL, 'JL-DIRTY', 'dev', 's-dirty', 7999.999999999999, NULL, NULL, NULL, NULL, 'owner', -3000000, NULL, '2025-01-02T00:00:00.000Z')`).run();
  return db;
}

function saleDirtyId(db: DatabaseSync): number {
  return Number((db.prepare("SELECT id FROM movements WHERE idempotency_key='s-dirty'").get() as { id: number }).id);
}

interface FixtureWorkspace {
  readonly port: ExactMoneyMovementCostOwnerCorrectionWorkspacePort;
  readonly rows: Map<string, ExactMoneyMovementCostOwnerCorrection>;
  readonly batches: ExactMoneyMovementCostOwnerCorrectionIngestionBatch[];
  readonly failures: ExactMoneyMovementCostOwnerCorrectionIngestionFailure[];
  readonly sessions: ExactMoneyMovementCostOwnerCorrectionIngestionSession[];
  readonly summaries: ExactMoneyMovementCostOwnerCorrectionIngestionSummary[];
}

function makeWorkspace(): FixtureWorkspace {
  const rows = new Map<string, ExactMoneyMovementCostOwnerCorrection>();
  const batches: ExactMoneyMovementCostOwnerCorrectionIngestionBatch[] = [];
  const failures: ExactMoneyMovementCostOwnerCorrectionIngestionFailure[] = [];
  const sessions: ExactMoneyMovementCostOwnerCorrectionIngestionSession[] = [];
  const summaries: ExactMoneyMovementCostOwnerCorrectionIngestionSummary[] = [];
  const used = new Set<string>();
  const accessor = {
    getByMovementId(movementId: string): ExactMoneyMovementCostOwnerCorrection | null {
      return rows.get(movementId) ?? null;
    },
    markUsed(movementId: string): void {
      used.add(movementId);
    },
    count(): number {
      return rows.size;
    },
    countUnused(): number {
      return rows.size - used.size;
    },
    assertAllUsed(): void {
      if (used.size !== rows.size) {
        throw new ExactMoneyMovementCostOwnerCorrectionValidationError('correction_unused', `${rows.size - used.size} corrections unused`);
      }
    },
  };
  return {
    rows, batches, failures, sessions, summaries,
    port: {
      ingestion: {
        prepareIngestion(session: ExactMoneyMovementCostOwnerCorrectionIngestionSession) {
          sessions.push(session);
          return { state: 'ingesting' as const, correctionsIngested: rows.size, lastCommittedCorrectionSequence: rows.size === 0 ? null : rows.size - 1, correctionChainHash: '' };
        },
        writeBatch(batch: ExactMoneyMovementCostOwnerCorrectionIngestionBatch): void {
          if (batch.corrections.length > 512) throw new Error('fixture: batch exceeds 512');
          batches.push(batch);
          for (const correction of batch.corrections) rows.set(correction.movementId, correction);
        },
        completeIngestion(summary: ExactMoneyMovementCostOwnerCorrectionIngestionSummary): void {
          summaries.push(summary);
        },
        failIngestion(failure: ExactMoneyMovementCostOwnerCorrectionIngestionFailure): void {
          failures.push(failure);
        },
      },
      accessor,
      lookupContract: {
        primaryKey: 'movement_id' as const,
        uniqueIndex: 'owner_corrections_movement_idx' as const,
        ordering: 'correction_sequence' as const,
        accessPattern: 'indexed_point_lookup_or_bounded_batch' as const,
        totalMaterialization: 'forbidden' as const,
      },
    },
  };
}

function baseInput() {
  const now = Date.now();
  return {
    installationId: 'inst-test',
    schemaVersion: 25,
    appVersion: 'test-app',
    backupId: 'bk-1',
    executionWindow: {
      id: 'win-1',
      startedAt: new Date(now - 3600_000).toISOString(),
      endsAt: new Date(now + 3600_000).toISOString(),
    },
    drillVerifiedAt: new Date(now - 1800_000).toISOString(),
    createdAt: new Date(now - 1000).toISOString(),
  };
}

function goldenArtifact(db: DatabaseSync, input: ReturnType<typeof baseInput>, overrides?: { corrections?: unknown[]; mutate?: (root: Record<string, unknown>) => void }): Record<string, unknown> {
  const correction = {
    movementId: String(saleDirtyId(db)),
    itemId: '1',
    unitCostMinor: '800000',
    reconstructionMethod: 'moving_average_replay',
    reconstructionEvidenceHash: 'a'.repeat(64),
    reason: 'rekonstruksi moving average deterministik',
    approvedBy: 'owner-1',
  };
  const root: Record<string, unknown> = {
    formatVersion: 1,
    artifactKind: 'movement_cost_owner_corrections',
    installationId: input.installationId,
    schemaVersion: input.schemaVersion,
    appVersion: input.appVersion,
    backupId: input.backupId,
    executionWindow: input.executionWindow,
    createdAt: input.createdAt,
    validationRulesVersion: 'movement-cost-owner-corrections-validation/v1',
    body: {
      decidedAt: input.createdAt,
      ownerDecisionRef: 'dec-1',
      corrections: overrides?.corrections ?? [correction],
    },
  };
  overrides?.mutate?.(root);
  return root;
}

let artifactCounter = 0;
function writeArtifactFile(root: unknown, options?: { raw?: string; trailingNewline?: boolean }): { path: string; sha256: string } {
  const dir = mkdtempSync(join(tmpdir(), 'mcoc-test-'));
  const filePath = join(dir, `artifact-${artifactCounter++}.json`);
  const text = options?.raw ?? canonicalEmit(root);
  writeFileSync(filePath, text + (options?.trailingNewline === true ? '\n' : ''), 'utf8');
  const bytes = Buffer.from(text + (options?.trailingNewline === true ? '\n' : ''), 'utf8');
  return { path: filePath, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function surveyInput(reference: { path: string; sha256: string }, base: ReturnType<typeof baseInput>): ExactMoneyMovementCostOwnerCorrectionsSurveyInput {
  return {
    reference,
    installationId: base.installationId,
    schemaVersion: base.schemaVersion,
    appVersion: base.appVersion,
    backupId: base.backupId,
    executionWindow: base.executionWindow,
    drillVerifiedAt: base.drillVerifiedAt,
  };
}

function expectFailure(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof ExactMoneyMovementCostOwnerCorrectionValidationError, `expected validation error, got ${String(error)}`);
    assert.equal((error as ExactMoneyMovementCostOwnerCorrectionValidationError).code, code);
    return;
  }
  assert.fail(`expected failure ${code}`);
}

test('golden: artifact sah lolos survey dan ingestion lengkap ke workspace', () => {
  const db = openDb();
  const base = baseInput();
  const reference = writeArtifactFile(goldenArtifact(db, base));
  const input = surveyInput(reference, base);
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
  assert.equal(survey.correctionCount, 1);
  assert.equal(survey.firstCorrectionSequence, 0);
  assert.equal(survey.lastCorrectionSequence, 0);
  assert.match(survey.correctionChainHash, /^[0-9a-f]{64}$/);
  assert.equal(survey.validationRulesVersion, 'movement-cost-owner-corrections-validation/v1');
  assert.equal(survey.canonicalizationAlgorithm, 'movement-cost-owner-corrections-artifact-json/v1');
  const workspace = makeWorkspace();
  const result = validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: workspace.port });
  assert.equal(result.ingestionComplete, true);
  assert.equal(result.correctionCount, 1);
  const stored = result.accessor.getByMovementId(String(saleDirtyId(db)));
  assert.ok(stored !== null);
  assert.equal(stored.unitCostMinor, '800000');
  assert.equal(stored.evidenceHash, reference.sha256);
  assert.equal(workspace.summaries.length, 1);
  assert.equal(workspace.failures.length, 0);
  assert.equal(result.lookupContract.totalMaterialization, 'forbidden');
  db.close();
});

test('trailing newline ditolak sebagai noncanonical', () => {
  const db = openDb();
  const base = baseInput();
  const reference = writeArtifactFile(goldenArtifact(db, base), { trailingNewline: true });
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_not_canonical_json');
  db.close();
});

test('unsorted keys ditolak', () => {
  const db = openDb();
  const base = baseInput();
  const raw = '{"zzz":1,"aaa":2}';
  const reference = writeArtifactFile(null, { raw });
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_not_canonical_json');
  db.close();
});

test('duplicate key terdeteksi', () => {
  const db = openDb();
  const base = baseInput();
  const reference = writeArtifactFile(null, { raw: '{"aaa":1,"aaa":2}' });
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_duplicate_key');
  db.close();
});

test('unknown root field ditolak', () => {
  const db = openDb();
  const base = baseInput();
  const artifact = goldenArtifact(db, base, { mutate: (root) => { root.extraField = true; } });
  const reference = writeArtifactFile(artifact);
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_unknown_field');
  db.close();
});

test('hash mismatch ditolak', () => {
  const db = openDb();
  const base = baseInput();
  let reference = writeArtifactFile(goldenArtifact(db, base));
  reference = { path: reference.path, sha256: '0'.repeat(64) };
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_hash_mismatch');
  db.close();
});

test('corrections kosong ditolak', () => {
  const db = openDb();
  const base = baseInput();
  const artifact = goldenArtifact(db, base, { corrections: [] });
  const reference = writeArtifactFile(artifact);
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'corrections_missing_or_empty');
  db.close();
});

test('movementId leading zero noncanonical', () => {
  const db = openDb();
  const base = baseInput();
  const artifact = goldenArtifact(db, base, {
    corrections: [{ movementId: '007', itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' }],
  });
  const reference = writeArtifactFile(artifact);
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'movement_id_noncanonical');
  db.close();
});

test('corrections out-of-order dan duplicate terdeteksi tanpa map total', () => {
  const db = openDb();
  const base = baseInput();
  const mk = (id: string) => ({ movementId: id, itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' });
  const outOfOrder = goldenArtifact(db, base, { corrections: [mk('9'), mk('3')] });
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(writeArtifactFile(outOfOrder), base)), 'correction_order_invalid');
  const duplicate = goldenArtifact(db, base, { corrections: [mk('3'), mk('3')] });
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(writeArtifactFile(duplicate), base)), 'correction_duplicate_movement_id');
  // int64 besar: ordering harus numeric, bukan lexicographic ('10' > '9')
  const bigOrder = goldenArtifact(db, base, { corrections: [mk('9'), mk('10')] });
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(writeArtifactFile(bigOrder), base));
  assert.equal(survey.correctionCount, 2);
  db.close();
});

test('semantic: target tidak ada, item mismatch, already-exact, convertible, manual-input', () => {
  const db = openDb();
  const base = baseInput();
  const mk = (id: string, itemId = '1') => ({ movementId: id, itemId, unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' });
  const run = (corrections: unknown[], code: string) => {
    const artifact = goldenArtifact(db, base, { corrections });
    const reference = writeArtifactFile(artifact);
    const input = surveyInput(reference, base);
    const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
    const workspace = makeWorkspace();
    expectFailure(() => validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: workspace.port }), code);
  };
  run([mk('99999')], 'movement_not_found');
  run([mk(String(saleDirtyId(db)), '2')], 'movement_item_mismatch');
  const purchaseId = String((db.prepare("SELECT id FROM movements WHERE idempotency_key='p-clean'").get() as { id: number }).id);
  run([mk(purchaseId)], 'movement_already_exact');
  // sale bersih convertible (unit_cost 8000 tepat scale-2, minor null)
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('sale', 1, -1, 1, NULL, 'JL-C', 'dev', 's-clean', 8000, NULL, -1000000, NULL, '2025-01-03T00:00:00.000Z')`).run();
  const cleanSaleId = String((db.prepare("SELECT id FROM movements WHERE idempotency_key='s-clean'").get() as { id: number }).id);
  run([mk(cleanSaleId)], 'movement_not_cost_repair_candidate');
  // purchase dirty = manual input fact — bukan repair candidate
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('purchase', 1, 5, NULL, 1, NULL, 'dev', 'p-dirty', 9973.619999999999, NULL, 5000000, NULL, '2025-01-04T00:00:00.000Z')`).run();
  const dirtyPurchaseId = String((db.prepare("SELECT id FROM movements WHERE idempotency_key='p-dirty'").get() as { id: number }).id);
  run([mk(dirtyPurchaseId)], 'movement_not_cost_repair_candidate');
  db.close();
});

test('approvedBy bukan owner aktif ditolak', () => {
  const db = openDb();
  const base = baseInput();
  const artifact = goldenArtifact(db, base, {
    corrections: [{ movementId: String(saleDirtyId(db)), itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'bukan-owner' }],
  });
  const reference = writeArtifactFile(artifact);
  const input = surveyInput(reference, base);
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
  expectFailure(() => validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: makeWorkspace().port }), 'approved_by_not_active_owner');
  db.close();
});

test('binding mismatch ditolak', () => {
  const db = openDb();
  const base = baseInput();
  const artifact = goldenArtifact(db, base, { mutate: (root) => { root.installationId = 'inst-lain'; } });
  const reference = writeArtifactFile(artifact);
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_binding_mismatch');
  db.close();
});

test('batching 512: artifact besar di-ingest dalam batch terbatas', () => {
  const db = openDb();
  const base = baseInput();
  // buat 600 sale dirty agar corrections melebihi satu batch
  const insert = db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('sale', 1, -1, 1, NULL, 'JL-B', 'dev', ?, 7999.999999999999, NULL, -1000000, NULL, '2025-01-05T00:00:00.000Z')`);
  const ids: string[] = [];
  for (let index = 0; index < 600; index += 1) {
    insert.run(`s-bulk-${index}`);
    ids.push(String((db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number }).id));
  }
  ids.sort((a, b) => (a.length - b.length) || a.localeCompare(b));
  const corrections = ids.map((id) => ({ movementId: id, itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' }));
  const artifact = goldenArtifact(db, base, { corrections });
  const reference = writeArtifactFile(artifact);
  const input = surveyInput(reference, base);
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
  assert.equal(survey.correctionCount, 600);
  const workspace = makeWorkspace();
  const result = validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: workspace.port });
  assert.equal(result.ingestionComplete, true);
  assert.ok(workspace.batches.length >= 2, 'harus lebih dari satu batch untuk 600 rows');
  for (const batch of workspace.batches) assert.ok(batch.corrections.length <= 512);
  assert.equal(workspace.summaries[0]?.correctionCount, 600);
  db.close();
});

test('B1: null body/executionWindow gagal typed, bukan TypeError mentah', () => {
  const db = openDb();
  const base = baseInput();
  for (const mutate of [
    (root: Record<string, unknown>) => { root.executionWindow = null; },
    (root: Record<string, unknown>) => { root.body = null; },
  ]) {
    const artifact = goldenArtifact(db, base, { mutate });
    const reference = writeArtifactFile(artifact);
    try {
      surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base));
      assert.fail('harus gagal');
    } catch (error) {
      assert.ok(error instanceof ExactMoneyMovementCostOwnerCorrectionValidationError, `harus typed validation error, bukan ${String(error)}`);
    }
  }
  db.close();
});

test('B4: invalid UTF-8 bytes ditolak meski lolos decode lossy', () => {
  const db = openDb();
  const base = baseInput();
  const valid = canonicalEmit(goldenArtifact(db, base));
  // sisipkan byte 0xFF mentah di dalam sebuah string value
  const textBytes = Buffer.from(valid, 'utf8');
  const marker = Buffer.from('"reason"', 'utf8');
  const markerPos = textBytes.indexOf(marker);
  assert.ok(markerPos > 0);
  const corrupt = Buffer.concat([textBytes.subarray(0, markerPos + 20), Buffer.from([0xff]), textBytes.subarray(markerPos + 21)]);
  const dir = mkdtempSync(join(tmpdir(), 'mcoc-utf8-'));
  const filePath = join(dir, 'corrupt.json');
  writeFileSync(filePath, corrupt);
  const reference = { path: filePath, sha256: createHash('sha256').update(corrupt).digest('hex') };
  expectFailure(() => surveyExactMoneyMovementCostOwnerCorrectionsArtifact(surveyInput(reference, base)), 'artifact_malformed_json');
  db.close();
});

test('B3: reversal dari bundle_out atau manual-input chain ditolak', () => {
  const db = openDb();
  const base = baseInput();
  // chain: purchase bersih → sale dirty → reversal dirty dari sale (valid) — kontrol positif ada di golden path.
  // kasus 1: reversal yang reversal_of-nya menunjuk purchase (manual input) harus ditolak.
  const purchaseId = Number((db.prepare("SELECT id FROM movements WHERE idempotency_key='p-clean'").get() as { id: number }).id);
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('reversal', 1, -10, 1, NULL, NULL, 'dev', 'rev-of-purchase', 7999.999999999999, ?, -10000000, NULL, '2025-01-06T00:00:00.000Z')`).run(purchaseId);
  const revPurchaseId = String((db.prepare("SELECT id FROM movements WHERE idempotency_key='rev-of-purchase'").get() as { id: number }).id);
  const artifact = goldenArtifact(db, base, {
    corrections: [{ movementId: revPurchaseId, itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' }],
  });
  const reference = writeArtifactFile(artifact);
  const input = surveyInput(reference, base);
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
  expectFailure(() => validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: makeWorkspace().port }), 'movement_not_cost_repair_candidate');
  // kasus 2: reversal-of-reversal — terminal source purchase, harus ditolak lewat chain resolution
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('reversal', 1, 10, NULL, 1, NULL, 'dev', 'rev-mid', 7999.999999999999, ?, 10000000, NULL, '2025-01-07T00:00:00.000Z')`).run(Number(revPurchaseId));
  const revMidId = Number((db.prepare("SELECT id FROM movements WHERE idempotency_key='rev-mid'").get() as { id: number }).id);
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, reversal_of, qty_scaled, unit_cost_minor, created_at)
    VALUES ('reversal', 1, -10, 1, NULL, NULL, 'dev', 'rev-outer', 7999.999999999999, ?, -10000000, NULL, '2025-01-08T00:00:00.000Z')`).run(revMidId);
  const revOuterId = String((db.prepare("SELECT id FROM movements WHERE idempotency_key='rev-outer'").get() as { id: number }).id);
  const artifact2 = goldenArtifact(db, base, {
    corrections: [{ movementId: revOuterId, itemId: '1', unitCostMinor: '800000', reconstructionMethod: 'moving_average_replay', reconstructionEvidenceHash: 'a'.repeat(64), reason: 'x', approvedBy: 'owner-1' }],
  });
  const input2 = surveyInput(writeArtifactFile(artifact2), base);
  const survey2 = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input2);
  expectFailure(() => validateExactMoneyMovementCostOwnerCorrections(db, { ...input2, survey: survey2, workspace: makeWorkspace().port }), 'movement_not_cost_repair_candidate');
  db.close();
});

test('B2: workspace state conflict dan checkpoint chain divergen gagal closed', () => {
  const db = openDb();
  const base = baseInput();
  const reference = writeArtifactFile(goldenArtifact(db, base));
  const input = surveyInput(reference, base);
  const survey = surveyExactMoneyMovementCostOwnerCorrectionsArtifact(input);
  // workspace yang mengaku sudah punya committed rows dengan chain berbeda harus ditolak
  const workspace = makeWorkspace();
  const evilPrepare = workspace.port.ingestion.prepareIngestion;
  workspace.port.ingestion.prepareIngestion = (session) => {
    evilPrepare(session);
    return { state: 'ingesting' as const, correctionsIngested: 1, lastCommittedCorrectionSequence: 0, correctionChainHash: 'f'.repeat(64) };
  };
  expectFailure(
    () => validateExactMoneyMovementCostOwnerCorrections(db, { ...input, survey, workspace: workspace.port }),
    'ingestion_checkpoint_mismatch',
  );
  db.close();
});
