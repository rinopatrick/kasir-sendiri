import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { openDrawerSession } from '../src/payments.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runChild(dbPath: string, worker: number, count: number, actorContextJson: string, cashSessionId: number): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      'tests/helpers/receivables-concurrency-child.ts',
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
  const [first, second] = await Promise.all([
    runChild(dbPath, 1, operationsPerProcess, actorContextJson, drawer.sessionId),
    runChild(dbPath, 2, operationsPerProcess, actorContextJson, drawer.sessionId),
  ]);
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
  rmSync(directory, { recursive: true, force: true });
});
