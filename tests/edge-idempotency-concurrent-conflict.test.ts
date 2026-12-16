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

function runChild(dbPath: string, worker: number, actorContextJson: string, cashSessionId: number): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      'tests/helpers/idempotency-conflict-child.ts',
      dbPath,
      String(worker),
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

test('concurrent same-key sale posts with slightly different payloads conflict without partial writes', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-idempotency-edge-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  setup.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'EDGE-MP-1', 'idempotency conflict item', 1000)");
  const purchaseActor = testActor(['inventory.purchase.create'], { id: 'edge-mp-owner', deviceId: 'dev-edge-mp', sessionId: 'ses-edge-mp' });
  const actorContext = postingActorContext(setup, purchaseActor, 1);
  postPurchase(setup, {
    itemId: 1,
    locationId: 1,
    qty: 100,
    unitCost: 500,
    actor: purchaseActor,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-edge-mp',
    idempotencyKey: 'edge-mp-initial-purchase',
  });
  const drawer = openDrawerSession(setup, {
    locationId: 1,
    cashierId: purchaseActor.id,
    openingFloat: 0,
    deviceId: 'dev-edge-mp',
    idempotencyKey: 'edge-mp-drawer-open',
  });
  setup.close();

  const actorContextJson = JSON.stringify(actorContext);
  const [first, second] = await Promise.all([
    runChild(dbPath, 1, actorContextJson, drawer.sessionId),
    runChild(dbPath, 2, actorContextJson, drawer.sessionId),
  ]);
  assert.equal(first.code, 0, `first child stderr: ${first.stderr}`);
  assert.equal(second.code, 0, `second child stderr: ${second.stderr}`);
  const rows = [first.stdout, second.stdout].flatMap((stdout) => stdout.trim().split('\n')).filter(Boolean)
    .map((line) => JSON.parse(line) as { worker: number; status: string; refId?: string; message?: string });
  assert.equal(rows.length, 2);
  const successes = rows.filter((row) => row.status === 'success');
  const errors = rows.filter((row) => row.status === 'error');
  assert.equal(successes.length, 1, JSON.stringify(rows));
  assert.equal(errors.length, 1, JSON.stringify(rows));
  assert.match(errors[0].message ?? '', /idempotency key conflict/);

  const verify = new DatabaseSync(dbPath, { readOnly: true });
  const outerRequests = verify.prepare("SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'edge-mp-conflict'").get() as { count: number };
  const saleDocuments = verify.prepare("SELECT ref_id FROM sale_documents WHERE idempotency_key = 'edge-mp-conflict'").all() as Array<{ ref_id: string }>;
  const saleMovements = verify.prepare("SELECT COUNT(*) AS count FROM movements WHERE idempotency_key = 'edge-mp-conflict:line:0'").get() as { count: number };
  const paymentAllocations = verify.prepare("SELECT COUNT(*) AS count FROM payment_allocations WHERE idempotency_key = 'edge-mp-conflict:payment:0'").get() as { count: number };
  const saleJournals = verify.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'").get() as { count: number };
  const stock = verify.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = 1').get() as { qty: number };
  assert.equal(outerRequests.count, 1);
  assert.equal(saleDocuments.length, 1);
  assert.equal(saleDocuments[0].ref_id, successes[0].refId);
  assert.equal(saleMovements.count, 1);
  assert.equal(paymentAllocations.count, 1);
  assert.equal(saleJournals.count, 1);
  assert.equal(stock.qty, 99);
  verify.close();
  rmSync(directory, { recursive: true, force: true });
});
