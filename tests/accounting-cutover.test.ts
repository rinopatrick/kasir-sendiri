import assert from 'node:assert/strict';
import test from 'node:test';
import { approveOpeningBalanceBatch, createOpeningBalanceBatch, postOpeningBalanceBatch } from '../src/accounting/cutover.ts';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  db.prepare("INSERT INTO accounting_counterparties(id,type,display_name) VALUES('cust-1','customer','Customer 1')").run();
  return { db, owner, cashier };
}
const balanced = [
  { accountCode: '1100', debitMinor: 100000n, dimensions: { counterpartyType: 'customer', counterpartyId: 'cust-1', locationId: 1 }, evidenceRef: 'legacy-ar-ledger-page-1' },
  { accountCode: '3900', creditMinor: 100000n, evidenceRef: 'owner-signed-cutover-summary' },
];
test('unbalanced and missing evidence opening batches are rejected', () => {
  const { db, owner } = fixture();
  assert.throws(() => createOpeningBalanceBatch(db, owner, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: [balanced[0]] }), /balanced/i);
  assert.throws(() => createOpeningBalanceBatch(db, owner, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: [{ ...balanced[0], evidenceRef: ' ' }, balanced[1]] }), /evidence/i);
});
test('approved balanced batch posts one opening_balance journal and is idempotent/immutable', () => {
  const { db, owner } = fixture();
  const batch = createOpeningBalanceBatch(db, owner, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: balanced });
  assert.equal(batch.status, 'draft');
  approveOpeningBalanceBatch(db, owner, batch.id);
  const posted = postOpeningBalanceBatch(db, owner, batch.id, 'post-cutover-1');
  const replay = postOpeningBalanceBatch(db, owner, batch.id, 'post-cutover-1');
  assert.equal(replay.journalId, posted.journalId);
  const entry = readJournalEntry(db, owner, posted.journalId);
  assert.equal(entry.sourceType, 'opening_balance');
  assert.equal(entry.lines.some((line) => line.accountCode === '3900'), true);
  assert.equal(entry.totalDebitMinor, 100000n);
  assert.throws(() => db.prepare('UPDATE accounting_opening_balance_lines SET memo = ? WHERE batch_id = ?').run('edit', batch.id), /immutable/);
  assert.throws(() => db.prepare('DELETE FROM accounting_opening_balance_batches WHERE id = ?').run(batch.id), /immutable/);
});
test('cash bank and AR dimension/evidence contracts reject fabricated or incomplete evidence', () => {
  const { db, owner } = fixture();
  assert.throws(() => createOpeningBalanceBatch(db, owner, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: [
    { accountCode: '1000', debitMinor: 1n, dimensions: { locationId: 1 }, evidenceRef: 'unknown legacy settlement treated as cash' }, { accountCode: '3900', creditMinor: 1n, evidenceRef: 'summary' },
  ] }), /unknown settlement|cash\/bank/i);
  assert.throws(() => createOpeningBalanceBatch(db, owner, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: [
    { accountCode: '1100', debitMinor: 1n, dimensions: { locationId: 1 }, evidenceRef: 'ar evidence' }, { accountCode: '3900', creditMinor: 1n, evidenceRef: 'summary' },
  ] }), /counterparty/i);
});
test('permission is enforced', () => {
  const { db, cashier } = fixture();
  assert.throws(() => createOpeningBalanceBatch(db, cashier, { cutoverDate: '2026-01-01', source: 'legacy migration', evidenceSummary: 'owner workbook', lines: balanced }), /access denied/i);
});
