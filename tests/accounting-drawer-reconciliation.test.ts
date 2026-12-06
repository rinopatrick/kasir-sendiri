import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import { decideDrawerVariance, listDrawerVarianceExceptions } from '../src/accounting/drawer-reconciliation.ts';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import type { ActorContext } from '../src/identity/types.ts';

function fixture(difference = -12.34): { db: DatabaseSync; owner: ActorContext; cashier: ActorContext } {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  db.prepare(`INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key, closed_at, expected_cash, counted_cash, difference, closed_by, close_idempotency_key)
    VALUES (1, 1, 'cashier-1', 100, 'cashier-1-device', 'open-1', '2026-01-01T10:00:00.000Z', 100, ?, ?, 'cashier-1', 'close-1')`)
    .run(100 + difference, difference);
  return { db, owner, cashier };
}

test('closed drawer variance is listed exactly once until an active decision exists', () => {
  const { db, owner } = fixture();
  assert.equal(listDrawerVarianceExceptions(db, owner, {}).length, 1);
  const decided = decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'cash count evidence recount mismatch', idempotencyKey: 'dvd-1' });
  assert.ok(decided.journalId);
  assert.equal(listDrawerVarianceExceptions(db, owner, {}).length, 0);
});

test('short accepted posts exact Dr 5300 Cr 1000 and over accepted inverse', () => {
  const { db, owner } = fixture(-12.34);
  const short = decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'short evidence documented', idempotencyKey: 'dvd-short' });
  const entry = readJournalEntry(db, owner, short.journalId!);
  assert.equal(entry.totalDebitMinor, 1234n);
  assert.equal(entry.lines.find((line) => line.accountCode === '5300')?.debitMinor, 1234n);
  assert.equal(entry.lines.find((line) => line.accountCode === '1000')?.creditMinor, 1234n);

  const overFixture = fixture(12.34);
  const over = decideDrawerVariance(overFixture.db, overFixture.owner, { cashSessionId: 1, decision: 'accept_over', reason: 'over evidence documented', idempotencyKey: 'dvd-over' });
  const overEntry = readJournalEntry(overFixture.db, overFixture.owner, over.journalId!);
  assert.equal(overEntry.lines.find((line) => line.accountCode === '1000')?.debitMinor, 1234n);
  assert.equal(overEntry.lines.find((line) => line.accountCode === '5300')?.creditMinor, 1234n);
});

test('sign validation exact and no variance posts no journal', () => {
  const { db, owner } = fixture(-12.34);
  assert.throws(() => decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_over', reason: 'wrong sign', idempotencyKey: 'bad-sign' }), /sign|incompatible/i);
  const zero = fixture(0);
  const result = decideDrawerVariance(zero.db, zero.owner, { cashSessionId: 1, decision: 'no_variance', reason: 'counted exactly', idempotencyKey: 'dvd-zero' });
  assert.equal(result.journalId, null);
  assert.equal(zero.db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get()?.count, 0);
});

test('active decision second rejected, immutable, and replay returns same decision', () => {
  const { db, owner } = fixture();
  const first = decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'first documented decision', idempotencyKey: 'dvd-first' });
  const replay = decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'first documented decision', idempotencyKey: 'dvd-first' });
  assert.equal(replay.decisionId, first.decisionId);
  assert.equal(replay.journalId, first.journalId);
  assert.throws(() => decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'second active decision', idempotencyKey: 'dvd-second' }), /active decision/i);
  assert.throws(() => db.prepare('UPDATE accounting_drawer_variance_decisions SET reason = ? WHERE id = ?').run('edit', first.decisionId), /only transition active to superseded/);
  assert.throws(() => db.prepare('DELETE FROM accounting_drawer_variance_decisions WHERE id = ?').run(first.decisionId), /immutable/);
});

test('superseding corrective decision reverses old journal and posts correction atomically', () => {
  const { db, owner } = fixture(-12.34);
  const first = decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: 'initial count decision', idempotencyKey: 'dvd-original' });
  const corrective = decideDrawerVariance(db, owner, {
    cashSessionId: 1,
    decision: 'accept_short',
    reason: 'corrective evidence recount shows half variance',
    idempotencyKey: 'dvd-corrective',
    supersedesDecisionId: first.decisionId,
  });
  const oldRow = db.prepare('SELECT status FROM accounting_drawer_variance_decisions WHERE id = ?').get(first.decisionId) as { status: string };
  assert.equal(oldRow.status, 'superseded');
  const reversal = db.prepare('SELECT id FROM accounting_journal_entries WHERE reversal_of = ?').get(first.journalId) as { id: string } | undefined;
  assert.ok(reversal);
  const correctionEntry = readJournalEntry(db, owner, corrective.journalId!);
  assert.equal(correctionEntry.totalDebitMinor, 1234n);
  assert.equal(correctionEntry.correctionOf, first.journalId);
});

test('missing reason and missing permission are rejected before side effects', () => {
  const { db, owner, cashier } = fixture();
  assert.throws(() => decideDrawerVariance(db, owner, { cashSessionId: 1, decision: 'accept_short', reason: ' ', idempotencyKey: 'bad-reason' }), /reason/i);
  assert.throws(() => decideDrawerVariance(db, cashier, { cashSessionId: 1, decision: 'accept_short', reason: 'cashier attempt', idempotencyKey: 'denied' }), /access denied/i);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions').get()?.count, 0);
});
