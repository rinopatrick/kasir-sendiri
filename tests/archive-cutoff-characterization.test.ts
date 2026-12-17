import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { rowEvidenceHash, sha256Canonical } from '../src/db/exact-money-conversion.ts';
import { postPurchase, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { listOpenReceivableItems } from '../src/receivables/read-models.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner-cutoff' });
const seller: Actor = testActor(['sale.create'], { id: 'kasir-cutoff' });
const postingPolicy: PostingPolicy = { allowNegativeStock: false };

function openPostingDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'TYP-001', 'item fast-moving typical', 12000)");
  return db;
}

function postPurchaseRow(db: DatabaseSync, key: string, qty: number, unitCost: number): void {
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty,
    unitCost,
    actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-cutoff',
    idempotencyKey: key,
  });
}

function postSaleRow(db: DatabaseSync, key: string, qty: number): void {
  postSale(db, {
    itemId: 1,
    locationId: 1,
    qty,
    unitPrice: 12000,
    actor: seller,
    deviceId: 'dev-cutoff',
    idempotencyKey: key,
  }, postingPolicy);
}

function postDeterministicMovementSequence(db: DatabaseSync): void {
  postPurchaseRow(db, 'cutoff-buy-1', 20, 8000);
  postSaleRow(db, 'cutoff-sale-1', 8);
  postPurchaseRow(db, 'cutoff-buy-2', 8, 8200);
  postSaleRow(db, 'cutoff-sale-2', 8);
  postPurchaseRow(db, 'cutoff-buy-3', 8, 8100);
  postSaleRow(db, 'cutoff-sale-3', 8);
}

function movementCostEvidence(db: DatabaseSync): {
  quantities: number[];
  unitCosts: number[];
  stockQty: number;
  costedQty: number;
  costSum: number;
  movingAverage: number;
} {
  const rows = db.prepare('SELECT qty, unit_cost FROM movements WHERE item_id = 1 ORDER BY id').all() as Array<{ qty: number; unit_cost: number | null }>;
  const costedRows = rows.filter((row) => row.unit_cost !== null);
  const stockQty = rows.reduce((sum, row) => sum + row.qty, 0);
  const costedQty = costedRows.reduce((sum, row) => sum + row.qty, 0);
  const costSum = costedRows.reduce((sum, row) => sum + row.qty * row.unit_cost!, 0);
  return {
    quantities: rows.map((row) => row.qty),
    unitCosts: costedRows.map((row) => row.unit_cost!),
    stockQty,
    costedQty,
    costSum,
    movingAverage: costSum / costedQty,
  };
}

test('archive-cutoff characterization: moving-average posting is deterministic and full-history authoritative', () => {
  const left = openPostingDb();
  const right = openPostingDb();
  try {
    postDeterministicMovementSequence(left);
    postDeterministicMovementSequence(right);
    assert.deepEqual(movementCostEvidence(left), movementCostEvidence(right));
    assert.deepEqual(movementCostEvidence(left), {
      quantities: [20, -8, 8, -8, 8, -8],
      unitCosts: [8000, 8000, 8200, 8080, 8100, 8088],
      stockQty: 12,
      costedQty: 12,
      costSum: 97056,
      movingAverage: 8088,
    });
  } finally {
    left.close();
    right.close();
  }
});

interface RationalCostState {
  qtyUnits: bigint;
  valueNumerator: bigint;
  valueDenominator: bigint;
}

function rationalState(qtyUnits: bigint, unitCostRupiah: bigint): RationalCostState {
  return { qtyUnits, valueNumerator: qtyUnits * unitCostRupiah, valueDenominator: 1n };
}

function applyRationalPurchase(state: RationalCostState, qtyUnits: bigint, unitCostRupiah: bigint): RationalCostState {
  return {
    qtyUnits: state.qtyUnits + qtyUnits,
    valueNumerator: state.valueNumerator + qtyUnits * unitCostRupiah * state.valueDenominator,
    valueDenominator: state.valueDenominator,
  };
}

function applyRationalSale(state: RationalCostState, qtyUnits: bigint): RationalCostState {
  const remainingQty = state.qtyUnits - qtyUnits;
  if (remainingQty < 0n) throw new Error('test fixture cannot sell below zero');
  if (remainingQty === 0n) return { qtyUnits: 0n, valueNumerator: 0n, valueDenominator: 1n };
  return {
    qtyUnits: remainingQty,
    valueNumerator: state.valueNumerator * remainingQty,
    valueDenominator: state.valueDenominator * state.qtyUnits,
  };
}

function averageCostEquals(state: RationalCostState, unitCostRupiah: bigint): boolean {
  return state.qtyUnits !== 0n && state.valueNumerator === unitCostRupiah * state.valueDenominator * state.qtyUnits;
}

function averageCostWithinRupiah(state: RationalCostState, targetCostRupiah: bigint, thresholdRupiah: bigint): boolean {
  if (state.qtyUnits === 0n) return false;
  const targetScaled = targetCostRupiah * state.valueDenominator * state.qtyUnits;
  const difference = state.valueNumerator > targetScaled ? state.valueNumerator - targetScaled : targetScaled - state.valueNumerator;
  return difference < thresholdRupiah * state.valueDenominator * state.qtyUnits;
}

function averageCostDifferenceWithinRupiah(left: RationalCostState, right: RationalCostState, thresholdRupiah: bigint): boolean {
  if (left.qtyUnits === 0n || right.qtyUnits === 0n) return false;
  const leftScaled = left.valueNumerator * right.valueDenominator * right.qtyUnits;
  const rightScaled = right.valueNumerator * left.valueDenominator * left.qtyUnits;
  const difference = leftScaled > rightScaled ? leftScaled - rightScaled : rightScaled - leftScaled;
  const denominator = left.valueDenominator * right.valueDenominator * left.qtyUnits * right.qtyUnits;
  return difference < thresholdRupiah * denominator;
}

test('archive-cutoff characterization: moving-average convergence is fixture-dependent, not a guaranteed movement horizon', () => {
  const db = openPostingDb();
  try {
    postPurchaseRow(db, 'convergence-buy-opening', 20, 8000);
    const deltas: number[] = [];
    for (let movement = 1; movement <= 40; movement += 1) {
      if (movement % 2 === 1) {
        postSaleRow(db, `convergence-sale-${movement}`, 8);
      } else {
        postPurchaseRow(db, `convergence-buy-${movement}`, 8, 9000);
      }
      deltas.push(Math.abs(movementCostEvidence(db).movingAverage - 9000));
    }
    const roundedDeltaAt = (movement: number): number => Number(deltas[movement - 1].toFixed(6));
    const firstMovementBelowOneRupiah = deltas.findIndex((delta) => delta < 1) + 1;
    assert.equal(firstMovementBelowOneRupiah, 28);
    assert.deepEqual(deltas.slice(0, 8).map((delta) => Number(delta.toFixed(6))), [1000, 600, 600, 360, 360, 216, 216, 129.6]);
    assert.equal(roundedDeltaAt(26), 1.306069);
    assert.equal(roundedDeltaAt(27), 1.306069);
    assert.equal(roundedDeltaAt(28), 0.783642);
  } finally {
    db.close();
  }

  let exactBaseline = rationalState(20n, 8000n);
  let erroneousBaseline = rationalState(20n, 8500n);
  const baselineErrorTrace: boolean[] = [];
  for (let movement = 1; movement <= 40; movement += 1) {
    if (movement % 2 === 1) {
      exactBaseline = applyRationalSale(exactBaseline, 8n);
      erroneousBaseline = applyRationalSale(erroneousBaseline, 8n);
    } else {
      exactBaseline = applyRationalPurchase(exactBaseline, 8n, 8000n);
      erroneousBaseline = applyRationalPurchase(erroneousBaseline, 8n, 8000n);
    }
    baselineErrorTrace.push(averageCostDifferenceWithinRupiah(erroneousBaseline, exactBaseline, 1n));
  }
  assert.equal(baselineErrorTrace.findIndex((within) => within) + 1, 26);
  assert.equal(baselineErrorTrace[24], false);
  assert.equal(baselineErrorTrace[25], true);

  let salesOnly = rationalState(20n, 8000n);
  for (let movement = 1; movement <= 19; movement += 1) salesOnly = applyRationalSale(salesOnly, 1n);
  assert.equal(salesOnly.qtyUnits, 1n);
  assert.equal(averageCostEquals(salesOnly, 8000n), true);
  assert.equal(averageCostWithinRupiah(salesOnly, 9000n, 1n), false);
});

interface CostedMovement {
  readonly id: number;
  readonly qtyUnits: bigint;
  readonly unitCostMinorUnits: bigint;
}

interface InventoryCostBaseline {
  readonly qtyUnits: bigint;
  readonly costedQtyUnits: bigint;
  readonly costSumMinorUnits: bigint;
}

function emptyInventoryCostBaseline(): InventoryCostBaseline {
  return { qtyUnits: 0n, costedQtyUnits: 0n, costSumMinorUnits: 0n };
}

function applyCostedMovement(state: InventoryCostBaseline, movement: CostedMovement): InventoryCostBaseline {
  return {
    qtyUnits: state.qtyUnits + movement.qtyUnits,
    costedQtyUnits: state.costedQtyUnits + movement.qtyUnits,
    costSumMinorUnits: state.costSumMinorUnits + movement.qtyUnits * movement.unitCostMinorUnits,
  };
}

function deriveInventoryCostBaseline(movements: readonly CostedMovement[]): InventoryCostBaseline {
  return movements.reduce(applyCostedMovement, emptyInventoryCostBaseline());
}

test('archive-cutoff characterization: opening baseline at T equals full-history cost state at T and rounded unit cost is insufficient', () => {
  const movements: readonly CostedMovement[] = [
    { id: 1, qtyUnits: 3n, unitCostMinorUnits: 1_000_000n },
    { id: 2, qtyUnits: -1n, unitCostMinorUnits: 1_000_000n },
    { id: 3, qtyUnits: 1n, unitCostMinorUnits: 1_000_100n },
    { id: 4, qtyUnits: -1n, unitCostMinorUnits: 1_000_033n },
    { id: 5, qtyUnits: 2n, unitCostMinorUnits: 1_100_000n },
  ];
  const highwaterId = 3;
  const preCutoff = movements.filter((movement) => movement.id <= highwaterId);
  const postCutoff = movements.filter((movement) => movement.id > highwaterId);
  const baselineAtT = deriveInventoryCostBaseline(preCutoff);
  const fullAtT = deriveInventoryCostBaseline(movements.slice(0, 3));
  assert.deepEqual(baselineAtT, fullAtT);
  assert.deepEqual(baselineAtT, { qtyUnits: 3n, costedQtyUnits: 3n, costSumMinorUnits: 3_000_100n });

  const continuedFromBaseline = postCutoff.reduce(applyCostedMovement, baselineAtT);
  const fullHistoryFinal = deriveInventoryCostBaseline(movements);
  assert.deepEqual(continuedFromBaseline, fullHistoryFinal);
  assert.deepEqual(fullHistoryFinal, { qtyUnits: 4n, costedQtyUnits: 4n, costSumMinorUnits: 4_200_067n });

  const roundedUnitCostBaseline: InventoryCostBaseline = {
    qtyUnits: baselineAtT.qtyUnits,
    costedQtyUnits: baselineAtT.costedQtyUnits,
    costSumMinorUnits: baselineAtT.qtyUnits * 1_000_033n,
  };
  const continuedFromRoundedUnitCost = postCutoff.reduce(applyCostedMovement, roundedUnitCostBaseline);
  assert.equal(fullHistoryFinal.costSumMinorUnits - continuedFromRoundedUnitCost.costSumMinorUnits, 1n);
});

function openReceivableDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id,name,code) VALUES (1,'Utama','UTM');
    INSERT INTO auth_users(id,username,display_name,status,password_verifier) VALUES ('u-cutoff','owner','Owner','active','v');
    INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id) VALUES ('c-cutoff','C-CUT','Customer Cutoff','ctype-individual','ctier-umum','admin','u-cutoff');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,'u-cutoff',0,'dev-cutoff','open-cutoff');
  `);
  return db;
}

function insertReceivableJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key)
    VALUES (?,?,'test',?,1,'2026-12-01','rules-sale-v2',?,'u-cutoff','dev-cutoff',?)
  `).run(id, `JRN-${id}`, id, `hash-${id}`, `journal-key-${id}`);
}

function insertBoundaryReceivable(db: DatabaseSync, invoiceId: string, documentDate: string, dueDate: string, amountMinor: number): void {
  db.prepare(`
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id)
    VALUES (?,?,1,1,0,0,0,'u-cutoff','dev-cutoff')
  `).run(`sale-${invoiceId}`, `sale-key-${invoiceId}`);
  insertReceivableJournal(db, `journal-${invoiceId}`);
  db.prepare(`
    INSERT INTO receivable_documents(id,document_no,customer_id,source_type,sale_ref,document_date,due_date,original_amount_minor,initial_outstanding_minor,origin_location_id,due_date_source,journal_id,actor_user_id,actor_device_id,actor_location_id,idempotency_key)
    VALUES (?,?,'c-cutoff','sale',?,?,?,?,?,1,'customer',?,'u-cutoff','dev-cutoff',1,?)
  `).run(invoiceId, `AR-${invoiceId}`, `sale-${invoiceId}`, documentDate, dueDate, amountMinor, amountMinor, `journal-${invoiceId}`, `invoice-key-${invoiceId}`);
}

function insertReceivablePayment(db: DatabaseSync, paymentId: string, invoiceId: string, amountMinor: number): void {
  insertReceivableJournal(db, `journal-${paymentId}`);
  db.prepare(`
    INSERT INTO receivable_payment_documents(id,payment_no,customer_id,document_kind,collection_context,received_at,location_id,device_id,cash_session_id,overpayment_outcome,total_tendered_minor,cash_change_minor,total_allocated_minor,journal_id,actor_user_id,actor_device_id,idempotency_key)
    VALUES (?,?,'c-cutoff','payment','counter','2026-12-10T10:00:00.000Z',1,'dev-cutoff',1,'none',?,?,?,?,'u-cutoff','dev-cutoff',?)
  `).run(paymentId, `PTG-${paymentId}`, amountMinor, 0, amountMinor, `journal-${paymentId}`, `payment-key-${paymentId}`);
  db.prepare(`
    INSERT INTO receivable_payment_tenders(id,payment_document_id,line_no,channel_code,custody,gross_minor,change_minor,idempotency_key)
    VALUES (?,?,1,'cash','cash_drawer',?,0,?)
  `).run(`tender-${paymentId}`, paymentId, amountMinor, `tender-key-${paymentId}`);
  db.prepare(`
    INSERT INTO receivable_payment_allocations(id,payment_document_id,line_no,receivable_id,allocation_type,amount_minor,origin_location_id,idempotency_key)
    VALUES (?,?,1,?,'payment',?,1,?)
  `).run(`alloc-${paymentId}`, paymentId, invoiceId, amountMinor, `alloc-key-${paymentId}`);
}

function seedPiutangBoundaryFixture(db: DatabaseSync): void {
  insertBoundaryReceivable(db, 'inv-ancient-open', '2021-01-01', '2021-01-11', 11_000);
  insertBoundaryReceivable(db, 'inv-due-yesterday', '2026-11-30', '2026-12-14', 33_000);
  insertBoundaryReceivable(db, 'inv-due-today', '2026-12-01', '2026-12-15', 22_000);
  insertBoundaryReceivable(db, 'inv-after-cutoff', '2026-12-02', '2026-12-20', 44_000);
  insertBoundaryReceivable(db, 'inv-paid-before-cutoff', '2026-11-20', '2026-12-10', 55_000);
  insertBoundaryReceivable(db, 'inv-cancelled-before-cutoff', '2026-11-21', '2026-12-10', 66_000);
  insertReceivablePayment(db, 'pay-partial-today', 'inv-due-today', 11_000);
  insertReceivablePayment(db, 'pay-full-before', 'inv-paid-before-cutoff', 55_000);
  insertReceivableJournal(db, 'journal-cancel-before');
  db.prepare(`
    INSERT INTO receivable_document_cancellations(id,receivable_id,source_reversal_type,source_reversal_id,cancelled_amount_minor,reason,journal_id,actor_user_id,actor_device_id,idempotency_key)
    VALUES ('cancel-before','inv-cancelled-before-cutoff','sale_reversal','sale-reversal-before',66000,'sale cancelled','journal-cancel-before','u-cutoff','dev-cutoff','cancel-key-before')
  `).run();
}

test('archive-cutoff characterization: piutang completeness is state-based and aging boundary is exact calendar-day arithmetic', () => {
  const db = openReceivableDb();
  try {
    seedPiutangBoundaryFixture(db);
    const openRows = listOpenReceivableItems(db, { asOfDate: '2026-12-15' });
    assert.deepEqual(openRows.map((row) => row.invoiceId), [
      'inv-ancient-open',
      'inv-due-yesterday',
      'inv-due-today',
      'inv-after-cutoff',
    ]);
    assert.deepEqual(openRows.map((row) => row.daysOverdue), [2164, 1, 0, 0]);
    assert.deepEqual(openRows.map((row) => row.status), ['open', 'open', 'partial', 'open']);
    assert.deepEqual(openRows.map((row) => row.outstandingAmountMinor), ['11000', '33000', '11000', '44000']);

    const dueOnOrBeforeBoundary = listOpenReceivableItems(db, { asOfDate: '2026-12-15', dueBefore: '2026-12-15' });
    assert.deepEqual(dueOnOrBeforeBoundary.map((row) => row.invoiceId), [
      'inv-ancient-open',
      'inv-due-yesterday',
      'inv-due-today',
    ]);

    const allRows = listOpenReceivableItems(db, { asOfDate: '2026-12-15', includePaid: true });
    assert.equal(allRows.find((row) => row.invoiceId === 'inv-paid-before-cutoff')?.status, 'paid');
    assert.equal(allRows.find((row) => row.invoiceId === 'inv-cancelled-before-cutoff')?.status, 'cancelled');
  } finally {
    db.close();
  }
});

interface FederationSaleRow {
  readonly rowId: number;
  readonly businessDate: string;
  readonly quantityUnits: bigint;
  readonly unitPriceMinorUnits: bigint;
  readonly unitCostMinorUnits: bigint;
}

interface FederationAggregate {
  readonly quantityUnits: bigint;
  readonly revenueMinorUnits: bigint;
  readonly cogsMinorUnits: bigint;
  readonly grossProfitMinorUnits: bigint;
}

function inBusinessRange(row: FederationSaleRow, from: string, to: string): boolean {
  return row.businessDate >= from && row.businessDate <= to;
}

function aggregateSalesRows(rows: readonly FederationSaleRow[]): FederationAggregate {
  const quantityUnits = rows.reduce((sum, row) => sum + row.quantityUnits, 0n);
  const revenueMinorUnits = rows.reduce((sum, row) => sum + row.quantityUnits * row.unitPriceMinorUnits, 0n);
  const cogsMinorUnits = rows.reduce((sum, row) => sum + row.quantityUnits * row.unitCostMinorUnits, 0n);
  return {
    quantityUnits,
    revenueMinorUnits,
    cogsMinorUnits,
    grossProfitMinorUnits: revenueMinorUnits - cogsMinorUnits,
  };
}

function rowIdentityDiff(expectedRowIds: readonly number[], actualRowIds: readonly number[]): {
  missingRowIds: number[];
  unexpectedRowIds: number[];
  duplicateRowIds: number[];
} {
  const expected = new Set(expectedRowIds);
  const actual = new Set(actualRowIds);
  const duplicateRowIds = [...new Set(actualRowIds.filter((rowId, index) => actualRowIds.indexOf(rowId) !== index))].sort((left, right) => left - right);
  return {
    missingRowIds: [...expected].filter((rowId) => !actual.has(rowId)).sort((left, right) => left - right),
    unexpectedRowIds: [...actual].filter((rowId) => !expected.has(rowId)).sort((left, right) => left - right),
    duplicateRowIds,
  };
}

const federationFixture: readonly FederationSaleRow[] = [
  { rowId: 1, businessDate: '2026-11-20', quantityUnits: 2n, unitPriceMinorUnits: 1_200_000n, unitCostMinorUnits: 800_000n },
  { rowId: 2, businessDate: '2026-11-28', quantityUnits: 1n, unitPriceMinorUnits: 1_200_000n, unitCostMinorUnits: 800_000n },
  { rowId: 3, businessDate: '2026-11-30', quantityUnits: 2n, unitPriceMinorUnits: 1_200_000n, unitCostMinorUnits: 800_000n },
  { rowId: 4, businessDate: '2026-12-02', quantityUnits: 3n, unitPriceMinorUnits: 1_200_000n, unitCostMinorUnits: 810_000n },
  { rowId: 5, businessDate: '2026-11-29', quantityUnits: 1n, unitPriceMinorUnits: 1_200_000n, unitCostMinorUnits: 810_000n },
];

test('archive-cutoff characterization: federation oracle equals full report only when physical row identity partitions exactly once', () => {
  const highwaterId = 3;
  const from = '2026-11-25';
  const to = '2026-12-03';
  const fullRows = federationFixture.filter((row) => inBusinessRange(row, from, to));
  const fullReport = aggregateSalesRows(fullRows);
  assert.deepEqual(fullReport, {
    quantityUnits: 7n,
    revenueMinorUnits: 8_400_000n,
    cogsMinorUnits: 5_640_000n,
    grossProfitMinorUnits: 2_760_000n,
  });

  const archiveRows = federationFixture.filter((row) => row.rowId <= highwaterId);
  const exactRows = federationFixture.filter((row) => row.rowId > highwaterId);
  const federatedRows = [
    ...archiveRows.map((row) => ({ ...row, sourceBoundary: 'archive' as const })),
    ...exactRows.map((row) => ({ ...row, sourceBoundary: 'exact' as const })),
  ].filter((row) => inBusinessRange(row, from, to));
  const federatedReport = aggregateSalesRows(federatedRows);
  assert.deepEqual(federatedReport, fullReport);
  assert.deepEqual(federatedRows.map((row) => `${row.rowId}:${row.sourceBoundary}`), [
    '2:archive',
    '3:archive',
    '4:exact',
    '5:exact',
  ]);
  assert.deepEqual(rowIdentityDiff(fullRows.map((row) => row.rowId), federatedRows.map((row) => row.rowId)), {
    missingRowIds: [],
    unexpectedRowIds: [],
    duplicateRowIds: [],
  });

  const cutoffBusinessDate = '2026-12-01';
  const naiveTimestampLegRows = [
    ...archiveRows.filter((row) => row.businessDate < cutoffBusinessDate),
    ...exactRows.filter((row) => row.businessDate >= cutoffBusinessDate),
  ].filter((row) => inBusinessRange(row, from, to));
  assert.deepEqual(aggregateSalesRows(naiveTimestampLegRows), {
    quantityUnits: 6n,
    revenueMinorUnits: 7_200_000n,
    cogsMinorUnits: 4_830_000n,
    grossProfitMinorUnits: 2_370_000n,
  });
  assert.deepEqual(rowIdentityDiff(fullRows.map((row) => row.rowId), naiveTimestampLegRows.map((row) => row.rowId)), {
    missingRowIds: [5],
    unexpectedRowIds: [],
    duplicateRowIds: [],
  });

  const overlappingHighwaterRows = [
    ...archiveRows,
    ...federationFixture.filter((row) => row.rowId >= highwaterId),
  ].filter((row) => inBusinessRange(row, from, to));
  assert.deepEqual(rowIdentityDiff(fullRows.map((row) => row.rowId), overlappingHighwaterRows.map((row) => row.rowId)), {
    missingRowIds: [],
    unexpectedRowIds: [],
    duplicateRowIds: [3],
  });
});

type EvidenceRow = Record<string, unknown>;

interface EvidenceChainShape {
  readonly recomputedArchiveTerminalDigest: string;
  readonly genesis: {
    readonly predecessorEvidenceDigest: string;
    readonly cutoffUtc: string;
    readonly ingestionHighwaterId: number;
    readonly selectionPredicate: string;
  };
  readonly manifest: {
    readonly archiveTerminalEvidenceDigest: string;
    readonly exactGenesisDigest: string;
  };
  readonly firstPostCutoverEvent: {
    readonly predecessorEvidenceDigest: string;
    readonly boundaryManifestDigest: string;
  };
}

function evidenceChainProblems(input: EvidenceChainShape): string[] {
  const problems: string[] = [];
  const genesisDigest = sha256Canonical(input.genesis);
  const manifestDigest = sha256Canonical(input.manifest);
  if (input.genesis.predecessorEvidenceDigest !== input.recomputedArchiveTerminalDigest) problems.push('genesis predecessor does not match recomputed archive terminal digest');
  if (input.manifest.archiveTerminalEvidenceDigest !== input.recomputedArchiveTerminalDigest) problems.push('manifest does not match recomputed archive terminal digest');
  if (input.manifest.exactGenesisDigest !== genesisDigest) problems.push('manifest does not commit exact genesis digest');
  if (input.firstPostCutoverEvent.predecessorEvidenceDigest !== genesisDigest) problems.push('first post-cutover event does not reference exact genesis digest');
  if (input.firstPostCutoverEvent.boundaryManifestDigest !== manifestDigest) problems.push('first post-cutover event does not reference boundary manifest digest');
  return problems;
}

test('archive-cutoff characterization: boundary evidence links archive terminal digest through exact genesis manifest and first post-cutover event', () => {
  const archiveRows: EvidenceRow[] = [
    { id: 1, type: 'purchase', qty: 10, created_at: '2026-11-20T10:00:00.000Z', unit_cost: 8000 },
    { id: 2, type: 'sale', qty: -4, created_at: '2026-11-25T10:00:00.000Z', unit_cost: 8000 },
    { id: 3, type: 'purchase', qty: 6, created_at: '2026-11-30T10:00:00.000Z', unit_cost: 10000 },
  ];
  const archiveTerminalDigest = sha256Canonical(archiveRows.map((row) => rowEvidenceHash(row)));
  assert.equal(archiveTerminalDigest, 'edceb08fe94e721236854d57daebfe3af8bb1a604404bbd8e32a5027d60bc0fc');

  const genesis = {
    eventKind: 'archive_cutoff_exact_genesis',
    schemaVersion: 1,
    predecessorEvidenceDigest: archiveTerminalDigest,
    cutoffUtc: '2026-12-01T00:00:00.000Z',
    ingestionHighwaterId: 3,
    selectionPredicate: 'movements.id <= ingestionHighwaterId(3); business timestamp is classification evidence, not physical completeness evidence',
  } as const;
  const genesisDigest = sha256Canonical(genesis);
  assert.equal(genesisDigest, 'd0084d41cc8b14f1d8e61b2d5912e43e0285d0a4b1f514a5f74eb7c0be479d53');

  const manifest = {
    formatVersion: 1,
    cutoffUtc: genesis.cutoffUtc,
    businessDateInterpretation: 'Asia/Jakarta business dates; UTC cutoff is inclusive-exact and boundary rows are fail-closed anomalies',
    selectionPredicate: genesis.selectionPredicate,
    archiveTerminalEvidenceDigest: archiveTerminalDigest,
    exactGenesisDigest: genesisDigest,
    baselineInputHash: archiveTerminalDigest,
  } as const;
  const manifestDigest = sha256Canonical(manifest);
  assert.equal(manifestDigest, '77ebd14706943c150f589761fa72a7ff7718611264f8c7c840618d1c28442bde');

  const firstPostCutoverRow: EvidenceRow = { id: 4, type: 'sale', qty: -2, created_at: '2026-12-02T10:00:00.000Z', unit_cost: 9000 };
  const firstPostCutoverEvent = {
    eventKind: 'exact_post_cutover_audit_event',
    sequence: 1,
    predecessorEvidenceDigest: genesisDigest,
    boundaryManifestDigest: manifestDigest,
    rowHash: rowEvidenceHash(firstPostCutoverRow),
  } as const;

  assert.deepEqual(evidenceChainProblems({
    recomputedArchiveTerminalDigest: archiveTerminalDigest,
    genesis,
    manifest,
    firstPostCutoverEvent,
  }), []);

  const tamperedRows = archiveRows.map((row) => row.id === 2 ? { ...row, qty: -5 } : row);
  const tamperedTerminalDigest = sha256Canonical(tamperedRows.map((row) => rowEvidenceHash(row)));
  assert.notEqual(tamperedTerminalDigest, archiveTerminalDigest);
  assert.deepEqual(evidenceChainProblems({
    recomputedArchiveTerminalDigest: tamperedTerminalDigest,
    genesis,
    manifest,
    firstPostCutoverEvent,
  }), [
    'genesis predecessor does not match recomputed archive terminal digest',
    'manifest does not match recomputed archive terminal digest',
  ]);

  const detachedFirstEvent = { ...firstPostCutoverEvent, predecessorEvidenceDigest: '0'.repeat(64) };
  assert.ok(evidenceChainProblems({
    recomputedArchiveTerminalDigest: archiveTerminalDigest,
    genesis,
    manifest,
    firstPostCutoverEvent: detachedFirstEvent,
  }).includes('first post-cutover event does not reference exact genesis digest'));
});
