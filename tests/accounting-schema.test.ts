import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

test('schema exposes accounting tables and next user version', () => {
  const db = openDb();
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, SCHEMA_VERSION);
  assert.equal(SCHEMA_VERSION, 10);
  for (const table of [
    'accounting_accounts',
    'accounting_journal_entries',
    'accounting_journal_lines',
    'accounting_posting_rule_sets',
    'accounting_posting_rule_lines',
    'accounting_counterparties',
    'accounting_channel_custody_versions',
    'accounting_settlement_evidence',
    'accounting_drawer_variance_decisions',
    'accounting_opening_balance_batches',
    'accounting_opening_balance_lines',
  ]) {
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table), table);
  }
});

test('seed COA contains required system accounts including opening balance equity', () => {
  const db = openDb();
  const rows = db.prepare('SELECT code, type, normal_balance, is_system, active FROM accounting_accounts ORDER BY code').all() as Array<Record<string, unknown>>;
  const byCode = new Map(rows.map((row) => [String(row.code), row]));
  for (const code of ['1000', '1010', '1020', '1030', '1100', '1200', '1300', '2000', '2100', '2200', '3000', '3900', '4000', '4100', '5000', '5100', '5200', '5300']) {
    assert.ok(byCode.has(code), `${code} missing`);
    assert.equal(Number(byCode.get(code)?.is_system), 1);
    assert.equal(Number(byCode.get(code)?.active), 1);
  }
  assert.equal(String(byCode.get('3900')?.type), 'equity');
});

test('posted journal rows reject update and delete', () => {
  const db = openDb();
  const account = db.prepare('SELECT id FROM accounting_accounts WHERE code = ?').get('1000') as { id: number };
  const ruleSet = db.prepare('SELECT id FROM accounting_posting_rule_sets LIMIT 1').get() as { id: string };
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('journal-1', 'JRN-1', 'test', 'source-1', 1, '2026-01-01', ?, 'hash', 'user-1', 'device-1', 'idem-1')
  `).run(ruleSet.id);
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor
    ) VALUES ('journal-1', 1, ?, '1000', 'Kas di Laci', 'debit', 1)
  `).run(account.id);
  assert.throws(() => db.prepare("UPDATE accounting_journal_entries SET memo = 'x' WHERE id = 'journal-1'").run(), /journal immutable/);
  assert.throws(() => db.prepare("DELETE FROM accounting_journal_entries WHERE id = 'journal-1'").run(), /journal immutable/);
  assert.throws(() => db.prepare("UPDATE accounting_journal_lines SET debit_minor = 2 WHERE journal_id = 'journal-1'").run(), /journal immutable/);
  assert.throws(() => db.prepare("DELETE FROM accounting_journal_lines WHERE journal_id = 'journal-1'").run(), /journal immutable/);
});
