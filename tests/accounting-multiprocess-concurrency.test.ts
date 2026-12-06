import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { openDrawerSession } from '../src/payments.ts';
import { postPurchase } from '../src/posting.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runChild(dbPath: string, worker: number, count: number, actorContextJson: string, cashSessionId: number): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      'tests/helpers/accounting-concurrency-child.ts',
      dbPath,
      String(worker),
      String(count),
      actorContextJson,
      String(cashSessionId),
    ], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('two real Node processes concurrently post sales without lost journals duplicate idempotency effects or immutable-row mutation', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-accounting-mp-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  setup.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'MP-1', 'multi process item', 1000)");
  const purchaseActor = testActor(['inventory.purchase.create'], { id: 'mp-owner', deviceId: 'dev-mp', sessionId: 'ses-mp' });
  const actorContext = postingActorContext(setup, purchaseActor, 1);
  postPurchase(setup, {
    itemId: 1,
    locationId: 1,
    qty: 100,
    unitCost: 500,
    actor: purchaseActor,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-mp',
    idempotencyKey: 'mp-initial-purchase',
  });
  const drawer = openDrawerSession(setup, {
    locationId: 1,
    cashierId: purchaseActor.id,
    openingFloat: 0,
    deviceId: 'dev-mp',
    idempotencyKey: 'mp-drawer-open',
  });
  setup.close();

  const operationsPerProcess = 10;
  const actorContextJson = JSON.stringify(actorContext);
  const [first, second] = await Promise.all([
    runChild(dbPath, 1, operationsPerProcess, actorContextJson, drawer.sessionId),
    runChild(dbPath, 2, operationsPerProcess, actorContextJson, drawer.sessionId),
  ]);

  assert.equal(first.code, 0, `first child stderr: ${first.stderr}`);
  assert.equal(second.code, 0, `second child stderr: ${second.stderr}`);
  assert.equal(first.stderr.includes('SQLITE_BUSY'), false, first.stderr);
  assert.equal(second.stderr.includes('SQLITE_BUSY'), false, second.stderr);
  const rows = [...first.stdout.trim().split('\n'), ...second.stdout.trim().split('\n')].filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.equal(rows.length, operationsPerProcess * 2);

  const verify = new DatabaseSync(dbPath, { readOnly: true });
  const uniqueLogicalSales = operationsPerProcess * 2 - 1;
  const saleDocumentRequests = verify.prepare("SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key LIKE 'mp-sale%' AND idempotency_key NOT LIKE '%:line:%'").get() as { count: number };
  const saleLineRequests = verify.prepare("SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key LIKE 'mp-sale%:line:%'").get() as { count: number };
  const saleMovements = verify.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number };
  const sharedMovements = verify.prepare("SELECT COUNT(*) AS count FROM movements WHERE idempotency_key = 'mp-sale-shared:line:0'").get() as { count: number };
  const sharedSaleDocuments = verify.prepare("SELECT COUNT(*) AS count FROM sale_documents WHERE idempotency_key = 'mp-sale-shared'").get() as { count: number };
  const sharedPaymentAllocations = verify.prepare("SELECT COUNT(*) AS count FROM payment_allocations WHERE idempotency_key = 'mp-sale-shared:payment:0'").get() as { count: number };
  const saleJournals = verify.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'").get() as { count: number };
  assert.equal(saleDocumentRequests.count, uniqueLogicalSales, 'each unique cross-process sale document key commits exactly one outer posting request');
  assert.equal(saleLineRequests.count, uniqueLogicalSales, 'each unique sale has exactly one nested movement-line posting request');
  assert.equal(saleMovements.count, uniqueLogicalSales, 'the cross-process shared idempotency key produces one sale movement, not two');
  assert.equal(sharedMovements.count, 1);
  assert.equal(sharedSaleDocuments.count, 1);
  assert.equal(sharedPaymentAllocations.count, 1);
  assert.equal(saleJournals.count, uniqueLogicalSales, 'no concurrent sale journal is lost or duplicated');

  const unbalanced = verify.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT e.id
      FROM accounting_journal_entries e
      JOIN accounting_journal_lines l ON l.journal_id = e.id
      GROUP BY e.id
      HAVING COALESCE(SUM(l.debit_minor), 0) <> COALESCE(SUM(l.credit_minor), 0)
    )
  `).get() as { count: number };
  assert.equal(unbalanced.count, 0);
  const stock = verify.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = 1').get() as { qty: number };
  assert.equal(stock.qty, 100 - uniqueLogicalSales);
  verify.close();

  const mutable = new DatabaseSync(dbPath);
  assert.throws(() => mutable.exec("UPDATE accounting_journal_entries SET memo = 'tamper'"), /immutable/i);
  assert.throws(() => mutable.exec('DELETE FROM accounting_journal_lines'), /immutable/i);
  assert.throws(() => mutable.exec("UPDATE movements SET qty = 0"), /immutable/i);
  mutable.close();
  rmSync(directory, { recursive: true, force: true });
});
