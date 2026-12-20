import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import {
  classifyMovementRowEvidence,
  planOwnerCorrections,
  scanMovementCostRepair,
  type MovementRowEvidence,
} from '../scripts/movement-cost-repair-lib.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'A-1', 'item a', 12000), (2, 'B-2', 'item b', 9000)");
  return db;
}

interface RawInsert {
  readonly type: 'sale' | 'purchase' | 'transfer' | 'adjust' | 'bundle_out';
  readonly itemId?: number;
  readonly qty: number;
  readonly fromLoc?: number | null;
  readonly toLoc?: number | null;
  readonly refId?: string;
  readonly key: string;
  readonly unitCost?: number | null;
  readonly qtyScaled?: number | null;
  readonly unitCostMinor?: number | null;
  readonly reversalOf?: number | null;
  readonly createdAt?: string;
}

function insertMovement(db: DatabaseSync, row: RawInsert): number {
  const result = db.prepare(`INSERT INTO movements(
    type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
    unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
    qty_scaled, unit_cost_minor, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, 'dev', ?, ?, NULL, NULL, ?, NULL, 'owner', ?, ?, ?)`).run(
    row.type, row.itemId ?? 1, row.qty, row.fromLoc ?? null, row.toLoc ?? null,
    row.refId ?? null, row.key, row.unitCost ?? null, row.reversalOf ?? null,
    row.qtyScaled ?? null, row.unitCostMinor ?? null, row.createdAt ?? '2025-01-01T00:00:00.000Z',
  );
  return Number(result.lastInsertRowid);
}

function readRow(db: DatabaseSync, id: number): MovementRowEvidence {
  const statement = db.prepare('SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id FROM movements WHERE id = ?');
  statement.setReadBigInts(true);
  const raw = statement.get(id) as Record<string, unknown>;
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

// Fixture inti: purchase bersih 10@8000 lalu sale -3 dengan cost floating artifact.
function seedDirtySaleChain(db: DatabaseSync): { purchaseId: number; saleId: number } {
  const purchaseId = insertMovement(db, {
    type: 'purchase', qty: 10, toLoc: 1, key: 'p-clean', unitCost: 8000,
    qtyScaled: 10000000, unitCostMinor: 800000,
  });
  const saleId = insertMovement(db, {
    type: 'sale', qty: -3, fromLoc: 1, key: 's-dirty', unitCost: 7999.999999999999,
    qtyScaled: -3000000, unitCostMinor: null, refId: 'JL-DIRTY-1',
  });
  return { purchaseId, saleId };
}

test('scan: row dengan exact cost existing tidak pernah jadi kandidat', () => {
  const db = openDb();
  const { purchaseId } = seedDirtySaleChain(db);
  const row = readRow(db, purchaseId);
  const classified = classifyMovementRowEvidence(row);
  assert.equal(classified.costClass, 'exact_existing_evidence_present');
  assert.equal(classified.repairEligible, false);
  db.close();
});

test('scan: sale dirty floating artifact adalah repair candidate eligible', () => {
  const db = openDb();
  const { saleId } = seedDirtySaleChain(db);
  const row = readRow(db, saleId);
  const classified = classifyMovementRowEvidence(row);
  assert.equal(classified.costClass, 'scale_or_conflict_repair_candidate');
  assert.equal(classified.repairEligible, true);
  assert.equal(classified.quantityState, 'quantity_exact_existing');
  assert.equal(classified.effectiveQtyUnits, -3000000n);
  db.close();
});

test('scan: purchase dirty adalah manual_owner_required — cost input caller tidak boleh dikarang', () => {
  const db = openDb();
  const purchaseId = insertMovement(db, {
    type: 'purchase', qty: 5, toLoc: 1, key: 'p-dirty', unitCost: 9973.619999999999,
    qtyScaled: 5000000, unitCostMinor: null,
  });
  const row = readRow(db, purchaseId);
  const classified = classifyMovementRowEvidence(row);
  assert.equal(classified.costClass, 'manual_owner_required');
  assert.equal(classified.repairEligible, false);
  db.close();
});

test('scan: sale bersih scale-2 adalah migration_convertible, bukan kandidat', () => {
  const db = openDb();
  const purchaseId = insertMovement(db, {
    type: 'purchase', qty: 10, toLoc: 1, key: 'p-c2', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000,
  });
  assert.ok(purchaseId > 0);
  const saleId = insertMovement(db, {
    type: 'sale', qty: -2, fromLoc: 1, key: 's-clean', unitCost: 8000, qtyScaled: -2000000, unitCostMinor: null,
  });
  const row = readRow(db, saleId);
  const classified = classifyMovementRowEvidence(row);
  assert.equal(classified.costClass, 'migration_convertible');
  assert.equal(classified.repairEligible, false);
  db.close();
});

test('scan: qty_scaled null dengan legacy qty convertible tetap usable (quantity_legacy_convertible)', () => {
  const db = openDb();
  insertMovement(db, {
    type: 'purchase', qty: 10, toLoc: 1, key: 'p-q', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000,
  });
  const saleId = insertMovement(db, {
    type: 'sale', qty: -1.5, fromLoc: 1, key: 's-qtylegacy', unitCost: 7999.999999999999,
    qtyScaled: null, unitCostMinor: null,
  });
  const row = readRow(db, saleId);
  const classified = classifyMovementRowEvidence(row);
  assert.equal(classified.quantityState, 'quantity_legacy_convertible');
  assert.equal(classified.effectiveQtyUnits, -1500000n);
  assert.equal(classified.repairEligible, true);
  db.close();
});

test('scan: positive adjust dirty tidak eligible (input fact); negative adjust dirty eligible', () => {
  const db = openDb();
  insertMovement(db, {
    type: 'purchase', qty: 10, toLoc: 1, key: 'p-adj', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000,
  });
  const posId = insertMovement(db, {
    type: 'adjust', qty: 2, toLoc: 1, key: 'adj-pos', unitCost: 7999.999999999999, qtyScaled: 2000000, unitCostMinor: null,
  });
  const negId = insertMovement(db, {
    type: 'adjust', qty: -2, fromLoc: 1, key: 'adj-neg', unitCost: 7999.999999999999, qtyScaled: -2000000, unitCostMinor: null,
  });
  assert.equal(classifyMovementRowEvidence(readRow(db, posId)).repairEligible, false);
  assert.equal(classifyMovementRowEvidence(readRow(db, posId)).costClass, 'manual_owner_required');
  assert.equal(classifyMovementRowEvidence(readRow(db, negId)).repairEligible, true);
  db.close();
});

test('plan: replay deterministik — sale dirty menerima moving average state sebelum row', () => {
  const db = openDb();
  seedDirtySaleChain(db);
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 1);
  const correction = plan.corrections[0];
  assert.equal(correction.unitCostMinor, '800000');
  assert.equal(correction.reconstructionMethod, 'moving_average_replay');
  assert.match(correction.reconstructionEvidenceHash, /^[0-9a-f]{64}$/);
  db.close();
});

test('plan: dua run pada snapshot sama menghasilkan plan hash identik (determinism proof)', () => {
  const db = openDb();
  seedDirtySaleChain(db);
  const first = planOwnerCorrections(db);
  const second = planOwnerCorrections(db);
  assert.equal(first.planHash, second.planHash);
  assert.equal(first.corrections[0].reconstructionEvidenceHash, second.corrections[0].reconstructionEvidenceHash);
  db.close();
});

test('plan: moving average berubah setelah purchase kedua dengan harga berbeda', () => {
  const db = openDb();
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, key: 'p1', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000 });
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, key: 'p2', unitCost: 9000, qtyScaled: 10000000, unitCostMinor: 900000, createdAt: '2025-01-02T00:00:00.000Z' });
  insertMovement(db, { type: 'sale', qty: -5, fromLoc: 1, key: 's-mid', unitCost: 8499.999999999999, qtyScaled: -5000000, unitCostMinor: null, refId: 'JL-MID', createdAt: '2025-01-03T00:00:00.000Z' });
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 1);
  // state sebelum sale: (10*800000 + 10*900000) / 20 = 850000 minor
  assert.equal(plan.corrections[0].unitCostMinor, '850000');
  db.close();
});

test('plan: transfer out/in pair menerima cost yang sama persis', () => {
  const db = openDb();
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, key: 'p-tr', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000 });
  insertMovement(db, { type: 'transfer', qty: -4, fromLoc: 1, toLoc: 2, key: 'tr-out', unitCost: 7999.999999999999, qtyScaled: -4000000, unitCostMinor: null, refId: 'TR-1', createdAt: '2025-01-02T00:00:00.000Z' });
  insertMovement(db, { type: 'transfer', qty: 4, fromLoc: 1, toLoc: 2, key: 'tr-in', unitCost: 7999.999999999999, qtyScaled: 4000000, unitCostMinor: null, refId: 'TR-1', createdAt: '2025-01-02T00:00:01.000Z' });
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 2);
  assert.equal(plan.corrections[0].unitCostMinor, plan.corrections[1].unitCostMinor);
  assert.equal(plan.corrections[0].unitCostMinor, '800000');
  db.close();
});

test('plan: kandidat tanpa state costed positif sebelumnya turun ke manual_owner_required', () => {
  const db = openDb();
  insertMovement(db, { type: 'sale', qty: -1, fromLoc: 1, key: 's-orphan', unitCost: 7999.999999999999, qtyScaled: -1000000, unitCostMinor: null, refId: 'JL-ORPHAN' });
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 0);
  assert.equal(plan.manualRequired.length, 1);
  db.close();
});

test('scan report: ringkasan klasifikasi konsisten dengan per-row detail', () => {
  const db = openDb();
  seedDirtySaleChain(db);
  const report = scanMovementCostRepair(db);
  assert.equal(report.rows.length, 2);
  const counts = new Map(report.rows.map((row) => [row.costClass, 1]));
  assert.equal(counts.get('exact_existing_evidence_present'), 1);
  assert.equal(counts.get('scale_or_conflict_repair_candidate'), 1);
  assert.match(report.scanHash, /^[0-9a-f]{64}$/);
  db.close();
});

test('plan: reversal dari source eligible mewarisi eligibility dan cost kandidat', () => {
  const db = openDb();
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, key: 'p-rev', unitCost: 8000, qtyScaled: 10000000, unitCostMinor: 800000 });
  const saleId = insertMovement(db, { type: 'sale', qty: -3, fromLoc: 1, key: 's-rev-src', unitCost: 7999.999999999999, qtyScaled: -3000000, unitCostMinor: null, refId: 'JL-R', createdAt: '2025-01-02T00:00:00.000Z' });
  const reversalId = insertMovement(db, { type: 'reversal' as never, qty: 3, toLoc: 1, key: 's-rev-inv', unitCost: 7999.999999999999, qtyScaled: 3000000, unitCostMinor: null, reversalOf: saleId, refId: 'JL-R-REV', createdAt: '2025-01-03T00:00:00.000Z' });
  assert.ok(reversalId > saleId);
  const scan = scanMovementCostRepair(db);
  const reversalRow = scan.rows.find((row) => row.movementId === String(reversalId));
  assert.ok(reversalRow !== undefined);
  assert.equal(reversalRow.costClass, 'scale_or_conflict_repair_candidate');
  assert.equal(reversalRow.repairEligible, true);
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 2);
  assert.equal(plan.corrections[0].unitCostMinor, plan.corrections[1].unitCostMinor);
  db.close();
});

test('scan: bundle_out tidak eligible di v1 meskipun dirty', () => {
  // bundle_out tidak bisa di-INSERT tanpa transformation evidence lengkap (trigger),
  // jadi klasifikasi diuji langsung terhadap row evidence sintetis.
  const synthetic: MovementRowEvidence = {
    id: 99n, type: 'bundle_out', itemId: 1n, qtyLegacy: -2, fromLoc: 1n, toLoc: null,
    unitCostLegacy: 7999.999999999999, qtyScaled: -2000000n, unitCostMinor: null, reversalOf: null, refId: null,
  };
  const classified = classifyMovementRowEvidence(synthetic);
  assert.equal(classified.repairEligible, false);
  assert.match(classified.ineligibilityReason ?? '', /bundle_out/);
});

test('plan: row downstream dari manual input dirty menjadi blocked, bukan kandidat', () => {
  const db = openDb();
  // purchase pertama dirty (input fact manual) lalu sale dirty — sale bergantung state yang tidak pasti.
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, key: 'p-block', unitCost: 9973.619999999999, qtyScaled: 10000000, unitCostMinor: null });
  insertMovement(db, { type: 'sale', qty: -2, fromLoc: 1, key: 's-block', unitCost: 9973.619999999999, qtyScaled: -2000000, unitCostMinor: null, refId: 'JL-BLK', createdAt: '2025-01-02T00:00:00.000Z' });
  const plan = planOwnerCorrections(db);
  assert.equal(plan.corrections.length, 0);
  assert.ok(plan.manualRequired.length >= 1);
  assert.ok(plan.blocked.length >= 1);
  db.close();
});
