import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { applyMigrations } from '../src/db/schema.ts';
import { openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function bigintValue(value: bigint | number): bigint {
  return typeof value === 'bigint' ? value : BigInt(value);
}

function exactStock(db: DatabaseSync, itemId: number, locationId: number): bigint {
  const statement = db.prepare('SELECT qty_scaled FROM movement_stock_exact WHERE item_id = ? AND location_id = ?');
  statement.setReadBigInts(true);
  const row = statement.get(itemId, locationId) as { qty_scaled: bigint | number | null } | undefined;
  return row?.qty_scaled == null ? 0n : bigintValue(row.qty_scaled);
}

function withFrozenNow<T>(isoInstant: string, work: () => T): T {
  const RealDate = Date;
  const frozenEpochMs = RealDate.parse(isoInstant);
  class FrozenDate extends RealDate {
    constructor() {
      super(frozenEpochMs);
    }
    static override now(): number {
      return frozenEpochMs;
    }
  }
  const originalDate = globalThis.Date;
  globalThis.Date = FrozenDate as unknown as DateConstructor;
  try {
    return work();
  } finally {
    globalThis.Date = originalDate;
  }
}

function saleFixture(input: { itemPrice?: number } = {}) {
  const db = openIdentityTestDb();
  db.prepare('INSERT INTO items(id, sku, name, price, unit) VALUES (1, ?, ?, ?, ?)').run('R4-EDGE', 'round-four edge item', input.itemPrice ?? 1000, 'pcs');
  const owner: Actor = testActor(['inventory.purchase.create'], { id: 'r4-owner', deviceId: 'dev-r4-owner', sessionId: 'ses-r4-owner' });
  const cashier: Actor = testActor(['sale.create', 'sale.price_override'], { id: 'r4-cashier', deviceId: 'dev-r4-cashier', sessionId: 'ses-r4-cashier' });
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 10,
    unitCost: 500,
    actor: owner,
    actorContext: postingActorContext(db, owner, 1),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: owner.deviceId ?? 'dev-r4-owner',
    idempotencyKey: `r4-purchase-${Math.random()}`,
    exactInput: { qty: '10.000000', unitCostMinor: '50000' },
  });
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: cashier.id,
    openingFloat: 0,
    deviceId: cashier.deviceId ?? 'dev-r4-cashier',
    idempotencyKey: `r4-drawer-${Math.random()}`,
  });
  return { db, cashier, drawer, cashierContext: postingActorContext(db, cashier, 1) };
}

function postExactSale(db: DatabaseSync, input: {
  cashier: Actor;
  cashierContext: ActorContext;
  cashSessionId: number;
  idempotencyKey: string;
  qty: number;
  qtyExact: string;
  unitPrice: number;
  unitPriceMinor: string;
  paymentAmount: number;
  paymentAmountMinor: string;
}) {
  return postSaleDocument(db, {
    locationId: 1,
    cashSessionId: input.cashSessionId,
    actor: input.cashier,
    actorContext: input.cashierContext,
    deviceId: input.cashier.deviceId ?? 'dev-r4-cashier',
    idempotencyKey: input.idempotencyKey,
    lines: [{ itemId: 1, qty: input.qty, unitPrice: input.unitPrice }],
    payments: [{ channelCode: 'cash', amount: input.paymentAmount }],
    exactInput: {
      lines: [{ itemId: 1, qty: input.qtyExact, unitPriceMinor: input.unitPriceMinor, discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: input.paymentAmountMinor }],
    },
  }, policy);
}

test('BD-01 characterization: frozen operational journal date remains UTC exactly at the WIB midnight boundary', () => {
  const { db, cashier, drawer, cashierContext } = saleFixture();
  const postSale = (key: string) => postExactSale(db, {
    cashier,
    cashierContext,
    cashSessionId: drawer.sessionId,
    idempotencyKey: key,
    qty: 1,
    qtyExact: '1.000000',
    unitPrice: 1000,
    unitPriceMinor: '100000',
    paymentAmount: 1000,
    paymentAmountMinor: '100000',
  });
  const before = withFrozenNow('2026-12-06T16:59:59.999Z', () => postSale('r4-wib-before-midnight'));
  const atBoundary = withFrozenNow('2026-12-06T17:00:00.000Z', () => postSale('r4-wib-at-midnight'));
  const beforeJournal = readJournalEntry(db, cashierContext, before.journalId);
  const boundaryJournal = readJournalEntry(db, cashierContext, atBoundary.journalId);
  assert.equal(beforeJournal.documentDate, '2026-12-06');
  assert.equal(boundaryJournal.documentDate, '2026-12-06', 'current frozen implementation uses UTC although Asia/Jakarta has entered 2026-12-07');
  assert.match(boundaryJournal.journalNo, /^JRN\/20261206\//);
  db.close();
});

test('hundreds-of-millions rupiah sale keeps half-up cent precision exactly through totals payments and journal', () => {
  const { db, cashier, drawer, cashierContext } = saleFixture({ itemPrice: 250000000.75 });
  const result = postExactSale(db, {
    cashier,
    cashierContext,
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'r4-large-rupiah-precision',
    qty: 2.5,
    qtyExact: '2.500000',
    unitPrice: 250000000.75,
    unitPriceMinor: '25000000075',
    paymentAmount: 625000002,
    paymentAmountMinor: '62500000200',
  });
  assert.equal(result.totalMinor, '62500000188', '250000000.75 x 2.5 = 625000001.875 rounds half-up to 625000001.88');
  assert.equal(result.totalTenderedMinor, '62500000200');
  assert.equal(result.changeMinor, '12');
  const movement = db.prepare('SELECT qty_scaled FROM movements WHERE id = ?').get(result.movementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(movement.qty_scaled as bigint | number), -2500000n);
  const lineEvidence = db.prepare('SELECT unit_price_minor FROM fraud_sale_line_evidence WHERE movement_id = ?').get(result.movementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(lineEvidence.unit_price_minor as bigint | number), 25000000075n);
  const journal = readJournalEntry(db, cashierContext, result.journalId);
  assert.equal(journal.totalDebitMinor, 62500125188n, 'net sale plus exact inventory cost of 125000 minor');
  assert.equal(journal.totalCreditMinor, 62500125188n);
  assert.equal(journal.lines.find((line) => line.accountSlot === 'sale.asset.cash')?.debitMinor, 62500000188n);
  assert.equal(journal.lines.find((line) => line.accountSlot === 'sale.revenue')?.creditMinor, 62500000188n);
  assert.equal(journal.lines.find((line) => line.accountSlot === 'sale.cogs')?.debitMinor, 125000n);
  assert.equal(journal.lines.find((line) => line.accountSlot === 'inventory.asset')?.creditMinor, 125000n);
  db.close();
});

interface RaceChildResult { code: number | null; stdout: string; stderr: string }
function runMicroSaleChild(dbPath: string, worker: number, actorContextJson: string, cashSessionId: number): Promise<RaceChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tests/helpers/edge-r4-micro-sale-race-child.ts', dbPath, String(worker), actorContextJson, String(cashSessionId)], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function microRaceFixture(prefix: string, initialQtyExact: '0.000005' | '0.000010') {
  const directory = mkdtempSync(path.join(tmpdir(), prefix));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  setup.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'R4-MICRO', 'micro quantity item', 12000, 'pcs')");
  const owner = testActor(['inventory.purchase.create'], { id: `${prefix}owner`, deviceId: `${prefix}dev-owner`, sessionId: `${prefix}ses-owner` });
  postPurchase(setup, {
    itemId: 1,
    locationId: 1,
    qty: Number(initialQtyExact),
    unitCost: 6000,
    actor: owner,
    actorContext: postingActorContext(setup, owner, 1),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: owner.deviceId ?? `${prefix}dev-owner`,
    idempotencyKey: `${prefix}initial-purchase`,
    exactInput: { qty: initialQtyExact, unitCostMinor: '600000' },
  });
  const cashierOne = testActor(['sale.create'], { id: `${prefix}cashier-1`, deviceId: `${prefix}dev-1`, sessionId: `${prefix}ses-1` });
  const cashierTwo = testActor(['sale.create'], { id: `${prefix}cashier-2`, deviceId: `${prefix}dev-2`, sessionId: `${prefix}ses-2` });
  const contextOne = postingActorContext(setup, cashierOne, 1);
  const contextTwo = postingActorContext(setup, cashierTwo, 1);
  const drawerOne = openDrawerSession(setup, { locationId: 1, cashierId: cashierOne.id, openingFloat: 0, deviceId: cashierOne.deviceId ?? `${prefix}dev-1`, idempotencyKey: `${prefix}drawer-1` });
  const drawerTwo = openDrawerSession(setup, { locationId: 1, cashierId: cashierTwo.id, openingFloat: 0, deviceId: cashierTwo.deviceId ?? `${prefix}dev-2`, idempotencyKey: `${prefix}drawer-2` });
  setup.close();
  return { directory, dbPath, contextOne, contextTwo, drawerOne, drawerTwo };
}

async function runMicroRace(prefix: string, initialQtyExact: '0.000005' | '0.000010') {
  const fixture = microRaceFixture(prefix, initialQtyExact);
  try {
    const results = await Promise.all([
      runMicroSaleChild(fixture.dbPath, 1, JSON.stringify(fixture.contextOne), fixture.drawerOne.sessionId),
      runMicroSaleChild(fixture.dbPath, 2, JSON.stringify(fixture.contextTwo), fixture.drawerTwo.sessionId),
    ]);
    const verify = new DatabaseSync(fixture.dbPath, { readOnly: true });
    const movementCount = Number((verify.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count);
    const postingCount = Number((verify.prepare("SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key IN ('r4-micro-sale-race-w1', 'r4-micro-sale-race-w2')").get() as { count: number }).count);
    const stock = exactStock(verify, 1, 1);
    verify.close();
    return { results, movementCount, postingCount, stock };
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
}

test('two writer processes can consume exactly the last scale-6 stock quantum together and end at zero', async () => {
  const outcome = await runMicroRace('kasir-r4-zero-race-', '0.000010');
  assert.equal(outcome.results.filter((result) => result.code === 0).length, 2, outcome.results.map((result) => result.stderr).join('|'));
  assert.equal(outcome.movementCount, 2);
  assert.equal(outcome.postingCount, 2);
  assert.equal(outcome.stock, 0n, 'combined demand exactly equals supply: final stock must be exact zero, not residual or negative');
});

test('two writer processes cannot race the final scale-6 stock quantum into negative inventory', async () => {
  const outcome = await runMicroRace('kasir-r4-negative-race-', '0.000005');
  const successes = outcome.results.filter((result) => result.code === 0);
  const failures = outcome.results.filter((result) => result.code !== 0);
  assert.equal(successes.length, 1, outcome.results.map((result) => `${result.stdout}|${result.stderr}`).join('|'));
  assert.equal(failures.length, 1);
  assert.match(failures[0].stderr, /insufficient stock|cost unknown/);
  assert.equal(outcome.movementCount, 1);
  assert.equal(outcome.postingCount, 1);
  assert.equal(outcome.stock, 0n, 'loser must roll back completely: final stock is zero and never negative');
});
