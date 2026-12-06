import test from 'node:test';
import assert from 'node:assert/strict';
import { generalLedger, listJournalEntries, trialBalance } from '../src/accounting/read-models.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function accountId(db: ReturnType<typeof openIdentityTestDb>, code: string): number {
  return Number((db.prepare('SELECT id FROM accounting_accounts WHERE code = ?').get(code) as { id: number }).id);
}

function seedBoundedJournals(db: ReturnType<typeof openIdentityTestDb>, count: number): { inventoryAccountId: number } {
  const inventory = accountId(db, '1200');
  const cogs = accountId(db, '5000');
  const cash = accountId(db, '1000');
  const payable = accountId(db, '2000');
  const entry = db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date, posted_at,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, actor_location_id, is_remote, idempotency_key
    ) VALUES (?, ?, 'purchase', ?, 1, '2026-12-01', ?, 'rules-purchase-v1', ?, 'perf-owner', 'perf-device', 1, 0, ?)
  `);
  const line = db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot, normal_balance_snapshot,
      debit_minor, credit_minor, location_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  db.exec('BEGIN');
  try {
    for (let index = 0; index < count; index += 1) {
      const journalId = `jrn_perf_${index}`;
      entry.run(journalId, `JRN/20261201/${String(index + 1).padStart(6, '0')}`, `purchase-${index}`, `2026-12-01T00:00:${String(index % 60).padStart(2, '0')}.000Z`, `hash-${index}`, `perf-key-${index}`);
      line.run(journalId, 1, inventory, 'purchase.inventory', '1200', 'Persediaan', 'debit', 100n, 0n);
      line.run(journalId, 2, cogs, 'sale.cogs', '5000', 'HPP', 'debit', 50n, 0n);
      line.run(journalId, 3, cash, 'purchase.cash', '1000', 'Kas', 'credit', 0n, 100n);
      line.run(journalId, 4, payable, 'purchase.payable', '2000', 'Utang', 'credit', 0n, 50n);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { inventoryAccountId: inventory };
}

function timed<T>(samples: number[], fn: () => T): T {
  const started = performance.now();
  const result = fn();
  samples.push(performance.now() - started);
  return result;
}

function percentile95(samples: number[]): number {
  return [...samples].sort((left, right) => left - right)[Math.ceil(samples.length * 0.95) - 1];
}

test('trial balance general ledger and journal list stay bounded on 1000 journals times four lines', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'perf-owner', roleKey: 'owner', locationId: 1 });
  const { inventoryAccountId } = seedBoundedJournals(db, 1000);
  const samples = { trial: [] as number[], gl: [] as number[], list: [] as number[] };
  for (let iteration = 0; iteration < 5; iteration += 1) {
    const trial = timed(samples.trial, () => trialBalance(db, owner, { locationId: 1 }));
    const totals = trial.totals as { debitMinor: string; creditMinor: string };
    assert.equal(totals.debitMinor, totals.creditMinor);
    const gl = timed(samples.gl, () => generalLedger(db, owner, { accountId: inventoryAccountId, locationId: 1 }));
    assert.equal((gl.rows as unknown[]).length, 1000);
    const list = timed(samples.list, () => listJournalEntries(db, owner, { locationId: 1 }));
    assert.equal(list.entries.length, 1000);
  }
  for (const [name, values] of Object.entries(samples)) {
    assert.ok(percentile95(values) < 250, `${name} p95 ${percentile95(values)}ms exceeds 250ms memory-db smoke bound`);
  }
});


test('scoped journal list visibility stays bounded without per-row location probes', () => {
  const db = openIdentityTestDb();
  seedBoundedJournals(db, 1000);
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run('role-scoped-performance', 'scoped-performance', 'scoped performance', 'performance test role');
  db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
    .run('role-scoped-performance', 'accounting.journal.read', 'allow');
  const scoped = seedIdentityActor(db, {
    userId: 'perf-scoped', roleKey: null, locationId: 1,
    locationScopeMode: 'selected', locationScopes: [1],
  });
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run('perf-scoped', 'role-scoped-performance', 'perf-scoped');
  const samples: number[] = [];
  for (let iteration = 0; iteration < 5; iteration += 1) {
    const list = timed(samples, () => listJournalEntries(db, scoped, { locationId: 1 }));
    assert.equal(list.entries.length, 1000);
  }
  assert.ok(percentile95(samples) < 250, `scoped list p95 ${percentile95(samples)}ms exceeds 250ms memory-db smoke bound`);
});
