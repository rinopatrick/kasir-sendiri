import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { closeDrawerSession, expectedDrawerCashMinor, listOpenDrawerSessions, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { createSalesReturn } from '../src/sales-returns/service.ts';
import { reverseSalesReturn } from '../src/sales-returns/reversal.ts';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import type { ActorContext } from '../src/identity/types.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function countRows(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  return Number((db.prepare(sql).get(...params) as { count: number }).count);
}

function stockAt(db: DatabaseSync, itemId: number, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = ? AND location_id = ?').get(itemId, locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

function salesReturnFixture() {
  const db = openIdentityTestDb();
  db.exec(`
    INSERT INTO items(id, sku, name, price, unit) VALUES
      (1, 'R2-A', 'return item A', 12000, 'pcs'),
      (2, 'R2-B', 'return item B', 6000, 'pcs')
  `);
  const owner: Actor = testActor(['inventory.purchase.create', 'sale.create'], { id: 'r2-owner', deviceId: 'dev-r2', sessionId: 'ses-r2' });
  const ownerContext = postingActorContext(db, owner, 1);
  for (const [itemId, unitCost] of [[1, 8000], [2, 4000]] as const) {
    postPurchase(db, {
      itemId,
      locationId: 1,
      qty: 10,
      unitCost,
      actor: owner,
      actorContext: ownerContext,
      settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: owner.deviceId ?? 'dev-r2',
      idempotencyKey: `r2-purchase-${itemId}`,
    });
  }
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: owner.id,
    openingFloat: 100000,
    deviceId: owner.deviceId ?? 'dev-r2',
    idempotencyKey: 'r2-return-drawer-open',
  });
  const sale = postSaleDocument(db, {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor: owner,
    actorContext: ownerContext,
    deviceId: owner.deviceId ?? 'dev-r2',
    idempotencyKey: 'r2-original-sale',
    lines: [
      { itemId: 1, qty: 2, unitPrice: 12000 },
      { itemId: 2, qty: 2, unitPrice: 6000 },
    ],
    payments: [{ channelCode: 'cash', amount: 36000 }],
  }, policy);
  const cashAllocation = db.prepare("SELECT id FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'cash'").get(sale.refId) as { id: number };
  return { db, owner, ownerContext, drawer, sale, cashAllocationId: Number(cashAllocation.id) };
}

test('multi-line sales return reversal is atomic when one restocked item is no longer available', () => {
  const { db, owner, ownerContext, drawer, sale, cashAllocationId } = salesReturnFixture();
  const [firstMovementId, secondMovementId] = sale.movementIds;
  const created = createSalesReturn(db, {
    idempotencyKey: 'r2-return-multiline',
    receiptMode: 'anchored',
    referenceSaleRef: sale.refId,
    locationId: 1,
    cashSessionId: drawer.sessionId,
    reasonCategory: 'customer_changed_mind',
    reasonNote: 'retur dua item',
    lines: [
      { originalMovementId: firstMovementId, qty: '1.000000', condition: 'sellable' },
      { originalMovementId: secondMovementId, qty: '1.000000', condition: 'sellable' },
    ],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, policy, ownerContext);
  assert.equal(created.lines.length, 2);
  assert.equal(stockAt(db, 1, 1), 9);
  assert.equal(stockAt(db, 2, 1), 9);

  postSaleDocument(db, {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor: owner,
    actorContext: ownerContext,
    deviceId: owner.deviceId ?? 'dev-r2',
    idempotencyKey: 'r2-consume-returned-item',
    lines: [{ itemId: 2, qty: 9, unitPrice: 6000 }],
    payments: [{ channelCode: 'cash', amount: 54000 }],
  }, policy);
  assert.equal(stockAt(db, 2, 1), 0);

  const before = {
    reversalRows: countRows(db, 'SELECT COUNT(*) AS count FROM sales_return_reversals'),
    reversalMovements: countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'"),
    reversalJournals: countRows(db, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sales_return' AND source_event_version = 2"),
    reversalAudits: countRows(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sales_return.reversed'"),
    drawerCash: expectedDrawerCashMinor(db, drawer.sessionId),
  };
  const reversalInput = { idempotencyKey: 'r2-return-reversal-atomic', reason: 'salah input retur' };
  assert.throws(() => reverseSalesReturn(db, created.returnId, reversalInput, policy, ownerContext), /negative stock would result/);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM sales_return_reversals'), before.reversalRows, 'failed second line must roll back the reversal fact');
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'"), before.reversalMovements, 'first line inverse movement must not remain committed');
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sales_return' AND source_event_version = 2"), before.reversalJournals, 'inverse journal must roll back with the business facts');
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sales_return.reversed'"), before.reversalAudits);
  assert.equal(stockAt(db, 1, 1), 9);
  assert.equal(stockAt(db, 2, 1), 0);
  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), before.drawerCash);

  postPurchase(db, {
    itemId: 2,
    locationId: 1,
    qty: 1,
    unitCost: 4000,
    actor: owner,
    actorContext: ownerContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: owner.deviceId ?? 'dev-r2',
    idempotencyKey: 'r2-replenish-returned-item',
  });
  const reversed = reverseSalesReturn(db, created.returnId, reversalInput, policy, ownerContext);
  assert.equal(reversed.idempotentReplay, false, 'the failed first attempt must not consume the idempotency key');
  assert.equal(reversed.inventoryReversalMovementIds.length, 2);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM sales_return_reversals'), before.reversalRows + 1);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'"), before.reversalMovements + 2);
  assert.equal(stockAt(db, 1, 1), 8);
  assert.equal(stockAt(db, 2, 1), 0);
  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), before.drawerCash + 1_800_000n, 'cash reversal returns the exact refund amount to the still-open drawer');
  db.close();
});

test('drawer reopen after close keeps expected cash snapshots scoped to their own session', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'R2-DRAWER', 'drawer item', 1000, 'pcs')");
  const actor: Actor = testActor(['inventory.purchase.create', 'sale.create', 'sale.price_override', 'drawer.close'], { id: 'r2-drawer-cashier', deviceId: 'dev-r2-drawer', sessionId: 'ses-r2-drawer' });
  const actorContext = postingActorContext(db, actor, 1);
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 10,
    unitCost: 10,
    actor,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: actor.deviceId ?? 'dev-r2-drawer',
    idempotencyKey: 'r2-drawer-purchase',
  });

  const first = openDrawerSession(db, { locationId: 1, cashierId: actor.id, openingFloat: 1000, deviceId: actor.deviceId ?? 'dev-r2-drawer', idempotencyKey: 'r2-drawer-open-1' });
  postSaleDocument(db, {
    locationId: 1,
    cashSessionId: first.sessionId,
    actor,
    actorContext,
    deviceId: actor.deviceId ?? 'dev-r2-drawer',
    idempotencyKey: 'r2-drawer-sale-1',
    lines: [{ itemId: 1, qty: 1, unitPrice: 250 }],
    payments: [{ channelCode: 'cash', amount: 250 }],
  }, policy);
  const firstClose = closeDrawerSession(db, { sessionId: first.sessionId, countedCash: 1250, actor, deviceId: actor.deviceId ?? 'dev-r2-drawer', idempotencyKey: 'r2-drawer-close-1' });
  assert.equal(firstClose.difference, 0);

  const second = openDrawerSession(db, { locationId: 1, cashierId: actor.id, openingFloat: 500, deviceId: actor.deviceId ?? 'dev-r2-drawer', idempotencyKey: 'r2-drawer-open-2' });
  assert.notEqual(second.sessionId, first.sessionId);
  assert.deepEqual(listOpenDrawerSessions(db, actor.deviceId ?? 'dev-r2-drawer', [1]).map((session) => session.sessionId), [second.sessionId]);
  postSaleDocument(db, {
    locationId: 1,
    cashSessionId: second.sessionId,
    actor,
    actorContext,
    deviceId: actor.deviceId ?? 'dev-r2-drawer',
    idempotencyKey: 'r2-drawer-sale-2',
    lines: [{ itemId: 1, qty: 1, unitPrice: 100 }],
    payments: [{ channelCode: 'cash', amount: 100 }],
  }, policy);
  assert.equal(expectedDrawerCashMinor(db, first.sessionId), 125_000n, 'first closed session expected cash remains frozen');
  assert.equal(expectedDrawerCashMinor(db, second.sessionId), 60_000n, 'second session starts from its own opening float rather than inheriting first-session cash');
  const secondClose = closeDrawerSession(db, { sessionId: second.sessionId, countedCash: 595, actor, deviceId: actor.deviceId ?? 'dev-r2-drawer', idempotencyKey: 'r2-drawer-close-2' });
  assert.equal(secondClose.expectedCash, 600);
  assert.equal(secondClose.difference, -5);
  const firstStored = db.prepare('SELECT expected_cash, counted_cash, difference FROM cash_sessions WHERE id = ?').get(first.sessionId) as { expected_cash: number; counted_cash: number; difference: number };
  assert.equal(firstStored.expected_cash, 1250);
  assert.equal(firstStored.counted_cash, 1250);
  assert.equal(firstStored.difference, 0);
  db.close();
});

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runChild(script: string, args: string[]): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function parseChildRows(result: ChildResult): Array<Record<string, unknown>> {
  return result.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}

function fileBackedFixture(prefix: string): { directory: string; dbPath: string; setup: DatabaseSync } {
  const directory = mkdtempSync(path.join(tmpdir(), prefix));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
  setup.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'R2-MP', 'multiprocess item', 1000, 'pcs')");
  return { directory, dbPath, setup };
}

function seedPurchase(setup: DatabaseSync, qty: number, actor: Actor, actorContext: ActorContext, key: string): void {
  postPurchase(setup, {
    itemId: 1,
    locationId: 1,
    qty,
    unitCost: 500,
    actor,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: actor.deviceId ?? 'dev-r2-mp',
    idempotencyKey: key,
  });
}

test('two writer processes cannot oversubscribe transfer stock from the same source bucket', async () => {
  const { directory, dbPath, setup } = fileBackedFixture('kasir-r2-transfer-race-');
  try {
    const actor = testActor(['inventory.purchase.create'], { id: 'r2-transfer-owner', deviceId: 'dev-r2-transfer', sessionId: 'ses-r2-transfer' });
    const actorContext = postingActorContext(setup, actor, 1);
    seedPurchase(setup, 5, actor, actorContext, 'r2-transfer-initial-purchase');
    setup.close();

    const actorContextJson = JSON.stringify(actorContext);
    const [first, second] = await Promise.all([
      runChild('tests/helpers/edge-r2-transfer-child.ts', [dbPath, '1', actorContextJson]),
      runChild('tests/helpers/edge-r2-transfer-child.ts', [dbPath, '2', actorContextJson]),
    ]);
    assert.equal(first.code, 0, `first transfer child stderr: ${first.stderr}`);
    assert.equal(second.code, 0, `second transfer child stderr: ${second.stderr}`);
    const rows = [...parseChildRows(first), ...parseChildRows(second)];
    assert.equal(rows.length, 2);
    assert.equal(rows.filter((row) => row.ok === true).length, 1, `expected exactly one winner, got ${JSON.stringify(rows)}`);
    const loser = rows.find((row) => row.ok !== true);
    assert.match(String(loser?.error), /insufficient stock/);

    const verify = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(stockAt(verify, 1, 1), 2);
    assert.equal(stockAt(verify, 1, 2), 3);
    const transferRows = verify.prepare("SELECT qty, ref_id AS refId FROM movements WHERE type = 'transfer' ORDER BY qty").all() as Array<{ qty: number; refId: string }>;
    assert.deepEqual(transferRows.map((row) => row.qty), [-3, 3]);
    assert.equal(new Set(transferRows.map((row) => row.refId)).size, 1);
    const committedKeys = verify.prepare("SELECT idempotency_key AS key FROM posting_requests WHERE idempotency_key LIKE 'r2-transfer-race-%'").all() as Array<{ key: string }>;
    assert.equal(committedKeys.length, 1, 'losing transfer must not leave a posting request or partial movement pair');
    verify.close();
  } finally {
    try { setup.close(); } catch { /* already closed after setup */ }
    rmSync(directory, { recursive: true, force: true });
  }
});

test('concurrent sale and drawer close serialize to either pre-close rejection or an exact close variance, never partial state', async () => {
  const { directory, dbPath, setup } = fileBackedFixture('kasir-r2-drawer-race-');
  try {
    const actor = testActor(['inventory.purchase.create'], { id: 'r2-drawer-owner', deviceId: 'dev-r2-drawer-race', sessionId: 'ses-r2-drawer-race' });
    const actorContext = postingActorContext(setup, actor, 1);
    seedPurchase(setup, 10, actor, actorContext, 'r2-drawer-race-purchase');
    const drawer = openDrawerSession(setup, {
      locationId: 1,
      cashierId: actor.id,
      openingFloat: 100000,
      deviceId: actor.deviceId ?? 'dev-r2-drawer-race',
      idempotencyKey: 'r2-drawer-race-open',
    });
    setup.close();

    const actorContextJson = JSON.stringify(actorContext);
    const [saleResult, closeResult] = await Promise.all([
      runChild('tests/helpers/edge-r2-drawer-race-child.ts', [dbPath, '1', 'sale', actorContextJson, String(drawer.sessionId)]),
      runChild('tests/helpers/edge-r2-drawer-race-child.ts', [dbPath, '2', 'close', actorContextJson, String(drawer.sessionId)]),
    ]);
    assert.equal(saleResult.code, 0, `sale child stderr: ${saleResult.stderr}`);
    assert.equal(closeResult.code, 0, `close child stderr: ${closeResult.stderr}`);
    const saleRow = parseChildRows(saleResult)[0];
    const closeRow = parseChildRows(closeResult)[0];
    assert.equal(closeRow.ok, true, `close must remain valid in either serialization order: ${JSON.stringify(closeRow)}`);

    const verify = new DatabaseSync(dbPath, { readOnly: true });
    const saleCommitted = countRows(verify, "SELECT COUNT(*) AS count FROM sale_documents WHERE idempotency_key = 'r2-drawer-race-sale'") === 1;
    const session = verify.prepare('SELECT expected_cash AS expectedCash, counted_cash AS countedCash, difference, closed_at AS closedAt FROM cash_sessions WHERE id = ?').get(drawer.sessionId) as { expectedCash: number; countedCash: number; difference: number; closedAt: string | null };
    assert.ok(session.closedAt !== null);
    if (saleCommitted) {
      assert.equal(saleRow.ok, true, `close committed after the sale, so the sale row must have succeeded: ${JSON.stringify(saleRow)}`);
      assert.equal(session.expectedCash, 101000);
      assert.equal(session.countedCash, 100000);
      assert.equal(session.difference, -1000);
      assert.equal(closeRow.difference, -1000);
      assert.equal(stockAt(verify, 1, 1), 9);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'"), 1);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM payment_allocations WHERE idempotency_key = 'r2-drawer-race-sale:payment:0'"), 1);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'"), 1);
    } else {
      assert.equal(saleRow.ok, false);
      assert.match(String(saleRow.error), /open drawer session required/);
      assert.equal(session.expectedCash, 100000);
      assert.equal(session.countedCash, 100000);
      assert.equal(session.difference, 0);
      assert.equal(closeRow.difference, 0);
      assert.equal(stockAt(verify, 1, 1), 10);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'"), 0);
      assert.equal(countRows(verify, 'SELECT COUNT(*) AS count FROM payment_allocations'), 0);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'"), 0);
    }
    verify.close();
  } finally {
    try { setup.close(); } catch { /* already closed after setup */ }
    rmSync(directory, { recursive: true, force: true });
  }
});
