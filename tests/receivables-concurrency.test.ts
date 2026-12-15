import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { openDrawerSession } from '../src/payments.ts';
import { postReceivablePayment } from '../src/receivables/receivable-service.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface PendingChild {
  result: Promise<ChildResult>;
  start: () => void;
}

function spawnChild(dbPath: string, worker: number, count: number, actorContextJson: string, cashSessionId: number, mode = 'pay', targetPaymentId = ''): PendingChild {
  const child = spawn(process.execPath, [
    'tests/helpers/receivables-concurrency-child.ts',
    dbPath,
    String(worker),
    String(count),
    actorContextJson,
    String(cashSessionId),
    mode,
    targetPaymentId,
  ], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin.on('error', () => {});
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const result = new Promise<ChildResult>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  return { result, start: () => child.stdin.end('start\n') };
}

test('two real Node processes cannot allocate more than invoice outstanding', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-receivables-mp-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  seedIdentityRoles(setup);
  const actorContext = seedIdentityActor(setup, {
    userId: 'user-counter',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    sessionId: 'ses-counter',
  });
  setup.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-counter');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-1', 'customer', 'Customer One', 1, 'user-counter');
  `);
  const drawer = openDrawerSession(setup, {
    locationId: 1,
    cashierId: actorContext.userId,
    openingFloat: 0,
    deviceId: actorContext.deviceId,
    idempotencyKey: 'mp-receivable-drawer-open',
  });
  setup.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('journal-inv-mp', 'JRN-TEST-INV-MP', 'test', 'journal-inv-mp', 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', 'journal-key-inv-mp')
  `).run();
  setup.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-inv-mp', 'sale-key-inv-mp', 1, ?, 0, 0, 0, 'user-counter', 'dev-counter')
  `).run(drawer.sessionId);
  setup.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('inv-mp', 'AR-INV-MP', 'customer-1', 'sale', 'sale-inv-mp', '2026-01-01', '2026-01-11', 100000, 100000, 1, 'customer', 'journal-inv-mp', 'user-counter', 'dev-counter', 'invoice-key-inv-mp')
  `).run();
  setup.close();

  const operationsPerProcess = 3;
  const actorContextJson = JSON.stringify(actorContext);
  const firstChild = spawnChild(dbPath, 1, operationsPerProcess, actorContextJson, drawer.sessionId);
  const secondChild = spawnChild(dbPath, 2, operationsPerProcess, actorContextJson, drawer.sessionId);
  firstChild.start();
  secondChild.start();
  const [first, second] = await Promise.all([firstChild.result, secondChild.result]);
  assert.equal(first.code, 0, `first child stderr: ${first.stderr}`);
  assert.equal(second.code, 0, `second child stderr: ${second.stderr}`);
  assert.equal(first.stderr.includes('SQLITE_BUSY'), false, first.stderr);
  assert.equal(second.stderr.includes('SQLITE_BUSY'), false, second.stderr);
  const rows = [...first.stdout.trim().split('\n'), ...second.stdout.trim().split('\n')].filter(Boolean).map((line) => JSON.parse(line) as { ok: boolean; error?: string });
  assert.equal(rows.length, operationsPerProcess * 2);
  assert.equal(rows.filter((row) => row.ok).length, 1);
  assert.equal(rows.filter((row) => !row.ok).length, operationsPerProcess * 2 - 1);
  for (const row of rows.filter((row) => !row.ok)) {
    assert.match(row.error ?? '', /not open for payment|over-allocation|exceeds outstanding/);
    assert.doesNotMatch(row.error ?? '', /SQLITE_BUSY/);
  }

  const verify = new DatabaseSync(dbPath, { readOnly: true });
  const payments = verify.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number };
  const allocations = verify.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(amount_minor), 0) AS total FROM receivable_payment_allocations WHERE allocation_type = 'payment'").get() as { count: number; total: number | bigint };
  const outstanding = verify.prepare('SELECT outstanding_minor, derived_status FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-mp') as { outstanding_minor: number; derived_status: string };
  const journals = verify.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'receivable_payment'").get() as { count: number };
  assert.equal(payments.count, 1);
  assert.equal(allocations.count, 1);
  assert.equal(Number(allocations.total), 100_000);
  assert.equal(Number(outstanding.outstanding_minor), 0);
  assert.equal(outstanding.derived_status, 'paid');
  assert.equal(journals.count, 1);
  const unbalanced = verify.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT e.id FROM accounting_journal_entries e
      JOIN accounting_journal_lines l ON l.journal_id = e.id
      WHERE e.source_type = 'receivable_payment'
      GROUP BY e.id
      HAVING COALESCE(SUM(l.debit_minor), 0) <> COALESCE(SUM(l.credit_minor), 0)
    )
  `).get() as { count: number };
  assert.equal(unbalanced.count, 0);
  verify.close();

  const winningPaymentId = (rows.find((row) => row.ok) as { paymentId?: string }).paymentId;
  assert.equal(typeof winningPaymentId, 'string');
  const write = new DatabaseSync(dbPath);
  write.exec('PRAGMA busy_timeout = 5000');
  write.prepare('UPDATE cash_sessions SET closed_at = ?, expected_cash = 1000, counted_cash = 1000, difference = 0, closed_by = ? WHERE id = ?').run(new Date().toISOString(), actorContext.userId, drawer.sessionId);
  const reversalDrawer = openDrawerSession(write, {
    locationId: 1,
    cashierId: actorContext.userId,
    openingFloat: 0,
    deviceId: actorContext.deviceId,
    idempotencyKey: 'mp-reversal-drawer-open',
  });
  write.close();
  const reverseFirstChild = spawnChild(dbPath, 1, 1, actorContextJson, reversalDrawer.sessionId, 'reverse', winningPaymentId!);
  const reverseSecondChild = spawnChild(dbPath, 2, 1, actorContextJson, reversalDrawer.sessionId, 'reverse', winningPaymentId!);
  reverseFirstChild.start();
  reverseSecondChild.start();
  const [reverseFirst, reverseSecond] = await Promise.all([reverseFirstChild.result, reverseSecondChild.result]);
  assert.equal(reverseFirst.code, 0, reverseFirst.stderr);
  assert.equal(reverseSecond.code, 0, reverseSecond.stderr);
  const reversalRows = [...reverseFirst.stdout.trim().split(String.fromCharCode(10)), ...reverseSecond.stdout.trim().split(String.fromCharCode(10))].filter(Boolean).map((line) => JSON.parse(line) as { ok: boolean; error?: string });
  assert.equal(reversalRows.length, 2);
  assert.equal(reversalRows.filter((row) => row.ok).length, 1);
  assert.equal(reversalRows.filter((row) => !row.ok).length, 1);
  assert.match(reversalRows.find((row) => !row.ok)?.error ?? '', /already reversed/);

  const writeAgain = new DatabaseSync(dbPath);
  writeAgain.exec('PRAGMA busy_timeout = 5000');
  const secondPayment = postReceivablePayment(writeAgain, {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId: actorContext.deviceId,
    cashSessionId: reversalDrawer.sessionId,
    idempotencyKey: 'mp-second-payment-for-race',
    tenders: [{ channelCode: 'cash', grossMinor: 40_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-mp', amountMinor: 40_000n }],
  }, actorContext);
  writeAgain.close();
  const raceReverseChild = spawnChild(dbPath, 1, 1, actorContextJson, reversalDrawer.sessionId, 'reverse', secondPayment.paymentId);
  const racePaymentChild = spawnChild(dbPath, 2, 1, actorContextJson, reversalDrawer.sessionId, 'pay-small');
  raceReverseChild.start();
  racePaymentChild.start();
  const [raceReverse, racePayment] = await Promise.all([raceReverseChild.result, racePaymentChild.result]);
  assert.equal(raceReverse.code, 0, raceReverse.stderr);
  assert.equal(racePayment.code, 0, racePayment.stderr);
  const mixedRows = [...raceReverse.stdout.trim().split(String.fromCharCode(10)), ...racePayment.stdout.trim().split(String.fromCharCode(10))].filter(Boolean).map((line) => JSON.parse(line) as { ok: boolean; error?: string });
  assert.equal(mixedRows.length, 2);
  assert.equal(mixedRows.filter((row) => row.ok).length, 2, JSON.stringify(mixedRows));

  const finalVerify = new DatabaseSync(dbPath, { readOnly: true });
  const finalOutstanding = finalVerify.prepare('SELECT outstanding_minor, derived_status FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-mp') as { outstanding_minor: number; derived_status: string };
  assert.equal(Number(finalOutstanding.outstanding_minor), 70_000);
  assert.equal(finalOutstanding.derived_status, 'partial');
  const reversalFacts = finalVerify.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(amount_minor),0) AS total FROM receivable_payment_allocations WHERE allocation_type='reversal'").get() as { count: number; total: number | bigint };
  assert.equal(reversalFacts.count, 2);
  assert.equal(Number(reversalFacts.total), 140_000);
  const unbalancedReversal = finalVerify.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT e.id FROM accounting_journal_entries e
      JOIN accounting_journal_lines l ON l.journal_id = e.id
      WHERE e.source_type = 'receivable_payment_reversal'
      GROUP BY e.id
      HAVING COALESCE(SUM(l.debit_minor), 0) <> COALESCE(SUM(l.credit_minor), 0)
    )
  `).get() as { count: number };
  assert.equal(unbalancedReversal.count, 0);
  finalVerify.close();
  rmSync(directory, { recursive: true, force: true });
});
