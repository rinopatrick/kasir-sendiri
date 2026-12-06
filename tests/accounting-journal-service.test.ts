import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import {
  correctJournal,
  postBusinessDocument,
  readJournalEntry,
  reverseJournal,
  type BusinessDocumentJournalInput,
} from '../src/accounting/journal-service.ts';
import { buildAdjustmentJournalLines, buildSaleJournalLines } from '../src/accounting/posting-rules.ts';
import type { JournalLineInput } from '../src/accounting/types.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { createPostingRuleSet } from '../src/accounting/coa.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import type { ActorContext } from '../src/identity/types.ts';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function fixture(): { db: DatabaseSync; owner: ActorContext; cashier: ActorContext } {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  db.prepare("INSERT INTO items(id, sku, name, price) VALUES (11, 'SKU11', 'Item 11', 1000)").run();
  db.prepare("INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1, 1, 'cashier-1', 0, 'cashier-1-device', 'open-1')").run();
  return { db, owner, cashier };
}

function saleLines(): JournalLineInput[] {
  return buildSaleJournalLines({
    locationId: 1,
    cashSessionId: 1,
    taxMode: 'none',
    lines: [{ itemId: 11, sourceLineId: 'line-1', amountMinor: 100000n, discountMinor: 10000n, costMinor: 60000n, taxRateBasisPoints: 0 }],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 100000n, changeMinor: 10000n }],
  });
}

function adjustmentLines(amount = 5000n): JournalLineInput[] {
  return buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: amount, direction: 'negative', sourceLineId: 'adj-1' });
}

function input(actor: ActorContext, overrides: Partial<BusinessDocumentJournalInput> = {}): BusinessDocumentJournalInput {
  return {
    sourceType: 'adjustment',
    sourceId: 'adj-doc-1',
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: 'caller-1',
    actor,
    payload: { document: 'adj-doc-1' },
    lines: adjustmentLines(),
    ...overrides,
  };
}

test('balanced journal inserts header and immutable line snapshots', () => {
  const { db, owner } = fixture();
  const result = postBusinessDocument(db, input(owner));
  assert.equal(result.replay, false);
  assert.match(result.journalNo, /^JRN\/\d{8}\/000001$/);
  const entry = readJournalEntry(db, owner, result.journalId);
  assert.equal(entry.lines.length, 2);
  assert.equal(entry.totalDebitMinor, 5000n);
  assert.equal(entry.totalCreditMinor, 5000n);
  assert.equal(entry.lines[0].accountCode, '5100');
  assert.equal(entry.lines[0].accountName.length > 0, true);
});

test('unbalanced journal missing mapping and missing required dimensions are rejected atomically', () => {
  const { db, owner } = fixture();
  const unbalanced = input(owner, { idempotencyKey: 'bad-balance', lines: [adjustmentLines()[0]] });
  assert.throws(() => postBusinessDocument(db, unbalanced), /balanced/i);
  const missingMapping = input(owner, {
    idempotencyKey: 'bad-slot',
    lines: [{ accountSlot: 'unknown.slot', debitMinor: 1n, dimensions: { locationId: 1 } }, { accountSlot: 'inventory.adjustment', creditMinor: 1n, dimensions: { itemId: 11, locationId: 1, sourceLineId: 'x' } }],
  });
  assert.throws(() => postBusinessDocument(db, missingMapping), /mapping/i);
  const missingDimension = input(owner, {
    idempotencyKey: 'bad-dimension',
    lines: adjustmentLines().map((line) => ({ ...line, dimensions: { locationId: 1 } })),
  });
  assert.throws(() => postBusinessDocument(db, missingDimension), /dimension/i);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get()?.count, 0);
});

test('same idempotency key and payload replays without inserting or rerunning business write', () => {
  const { db, owner } = fixture();
  let writes = 0;
  const first = postBusinessDocument(db, input(owner, { businessWrite: () => { writes += 1; } }));
  const second = postBusinessDocument(db, input(owner, { businessWrite: () => { writes += 1; } }));
  assert.equal(second.replay, true);
  assert.equal(second.journalId, first.journalId);
  assert.equal(writes, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get()?.count, 1);
});

test('same idempotency key with different payload conflicts before side effects', () => {
  const { db, owner } = fixture();
  postBusinessDocument(db, input(owner));
  assert.throws(() => postBusinessDocument(db, input(owner, { payload: { document: 'different' } })), /idempotency key conflict/i);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get()?.count, 1);
});

test('business write failure rolls back journal and audit atomically', () => {
  const { db, owner } = fixture();
  const beforeAudit = Number((db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number }).count);
  assert.throws(() => postBusinessDocument(db, input(owner, {
    businessWrite: () => { throw new Error('forced business failure'); },
  })), /forced business failure/);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get()?.count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_lines').get()?.count, 0);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number }).count), beforeAudit);
});


test('journal rows remain immutable after service insertion', () => {
  const { db, owner } = fixture();
  const result = postBusinessDocument(db, input(owner));
  assert.throws(() => db.prepare('UPDATE accounting_journal_entries SET memo = ? WHERE id = ?').run('x', result.journalId), /journal immutable/);
  assert.throws(() => db.prepare('DELETE FROM accounting_journal_lines WHERE journal_id = ?').run(result.journalId), /journal immutable/);
});

test('reversal exact inverse preserves dimensions and full reversal is unique', () => {
  const { db, owner } = fixture();
  const original = postBusinessDocument(db, input(owner));
  const reversal = reverseJournal(db, owner, original.journalId, { reason: 'correct evidence mistake', idempotencyKey: 'reverse-1' });
  const originalEntry = readJournalEntry(db, owner, original.journalId);
  const reversedEntry = readJournalEntry(db, owner, reversal.journalId);
  assert.equal(reversedEntry.reversalOf, original.journalId);
  assert.equal(reversedEntry.lines.length, originalEntry.lines.length);
  for (let index = 0; index < originalEntry.lines.length; index += 1) {
    assert.equal(reversedEntry.lines[index].debitMinor, originalEntry.lines[index].creditMinor);
    assert.equal(reversedEntry.lines[index].creditMinor, originalEntry.lines[index].debitMinor);
    assert.deepEqual(reversedEntry.lines[index].dimensions, originalEntry.lines[index].dimensions);
  }
  assert.throws(() => reverseJournal(db, owner, original.journalId, { reason: 'second reversal', idempotencyKey: 'reverse-2' }), /already reversed|unique/i);
});

test('cashier cannot reverse or correct journal without accounting capability', () => {
  const { db, owner, cashier } = fixture();
  const original = postBusinessDocument(db, input(owner));
  assert.throws(() => reverseJournal(db, cashier, original.journalId, { reason: 'not allowed', idempotencyKey: 'reverse-denied' }), /access denied/i);
  assert.throws(() => correctJournal(db, cashier, original.journalId, {
    reason: 'not allowed',
    idempotencyKey: 'correct-denied',
    correctionLines: adjustmentLines(1000n),
  }), /access denied/i);
});

test('journal audit keeps money string shaped and does not redact required accounting keys', () => {
  const { db, owner } = fixture();
  const result = postBusinessDocument(db, input(owner));
  const row = db.prepare("SELECT after_json FROM audit_events WHERE action = 'accounting.journal.posted' AND object_id = ?").get(result.journalId) as { after_json: string };
  const after = JSON.parse(row.after_json) as Record<string, unknown>;
  assert.equal(after.journalId, result.journalId);
  assert.equal(after.journalNo, result.journalNo);
  assert.equal(after.totalDebitMinor, '5000');
  assert.equal(after.totalCreditMinor, '5000');
  assert.equal(Object.values(after).includes('[redacted]'), false);
});

test('large minor-unit bigint round trips exactly beyond max safe integer', () => {
  const { db, owner } = fixture();
  const large = 9_000_000_000_000_000n;
  const result = postBusinessDocument(db, input(owner, {
    idempotencyKey: 'large-1',
    lines: buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: large, direction: 'negative', sourceLineId: 'large' }),
  }));
  const entry = readJournalEntry(db, owner, result.journalId);
  assert.equal(entry.totalDebitMinor, large);
  assert.equal(typeof entry.lines[0].debitMinor, 'bigint');
  assert.equal(entry.lines[0].debitMinor, large);
});

test('correction posts balanced linked entry and rejects unbalanced correction', () => {
  const { db, owner } = fixture();
  const original = postBusinessDocument(db, input(owner));
  assert.throws(() => correctJournal(db, owner, original.journalId, {
    reason: 'bad correction',
    idempotencyKey: 'correct-unbalanced',
    correctionLines: [adjustmentLines(100n)[0]],
  }), /balanced/i);
  const correction = correctJournal(db, owner, original.journalId, {
    reason: 'partial classification correction',
    idempotencyKey: 'correct-1',
    correctionLines: adjustmentLines(1000n),
  });
  const entry = readJournalEntry(db, owner, correction.journalId);
  assert.equal(entry.correctionOf, original.journalId);
  assert.equal(entry.totalDebitMinor, 1000n);
});

test('operational backdate rejects while opening balance is allowed', () => {
  const { db, owner } = fixture();
  assert.throws(() => postBusinessDocument(db, input(owner, { documentDate: '2000-01-01', idempotencyKey: 'backdate-1' })), /backdat/i);
  const opening = postBusinessDocument(db, input(owner, {
    sourceType: 'opening_balance',
    documentDate: '2000-01-01',
    idempotencyKey: 'opening-1',
    lines: [
      { accountSlot: 'opening.offset', debitMinor: 1000n },
      { accountSlot: 'opening.offset', creditMinor: 1000n },
    ],
  }));
  assert.equal(opening.replay, false);
});

test('sale source posts through seeded sale rule mappings', () => {
  const { db, owner } = fixture();
  const result = postBusinessDocument(db, input(owner, {
    sourceType: 'sale',
    sourceId: 'sale-1',
    idempotencyKey: 'sale-caller-1',
    payload: { document: 'sale-1' },
    lines: saleLines(),
  }));
  const entry = readJournalEntry(db, owner, result.journalId);
  assert.equal(entry.lines.some((line) => line.accountCode === '4000'), true);
  assert.equal(entry.lines.some((line) => line.accountCode === '1200'), true);
});


test('approval-backed cashier reversal consumes approval exactly once and replay does not require it again', () => {
  const { db, owner, cashier } = fixture();
  const approver = seedIdentityActor(db, { userId: 'owner-2', roleKey: 'owner', locationId: 1 });
  const original = postBusinessDocument(db, input(owner));
  const originalEntry = readJournalEntry(db, owner, original.journalId);
  const payload = {
    actionType: 'accounting.journal.reverse',
    journalId: original.journalId,
    journalNo: original.journalNo,
    locationId: 1,
    locationIds: [1],
    totalDebitMinor: originalEntry.totalDebitMinor.toString(10),
    reason: 'correct evidence mistake',
  };
  const approval = requestApproval(db, cashier, {
    actionType: 'accounting.journal.reverse',
    payload,
    reason: 'correct evidence mistake',
  });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'approved');
  assert.equal(typeof decision.code, 'string');
  const reversed = reverseJournal(db, cashier, original.journalId, {
    reason: 'correct evidence mistake',
    idempotencyKey: 'cashier-reverse-1',
    approval: { approvalId: approval.id, code: decision.code! },
  });
  assert.equal(reversed.replay, false);
  const replay = reverseJournal(db, cashier, original.journalId, {
    reason: 'correct evidence mistake',
    idempotencyKey: 'cashier-reverse-1',
    approval: { approvalId: approval.id, code: decision.code! },
  });
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, reversed.journalId);
  const approvalRow = db.prepare('SELECT status, consumed_at FROM approvals WHERE id = ?').get(approval.id) as { status: string; consumed_at: string | null };
  assert.equal(approvalRow.status, 'consumed');
  assert.notEqual(approvalRow.consumed_at, null);
});

test('accounting journal approval canonical payload rejects incomplete location scope', () => {
  const { db, cashier } = fixture();
  assert.throws(() => requestApproval(db, cashier, {
    actionType: 'accounting.journal.reverse',
    payload: {
      actionType: 'accounting.journal.reverse',
      journalId: 'jrn_x',
      journalNo: 'JRN/20260101/000001',
      locationId: 1,
      locationIds: [2],
      totalDebitMinor: '5000',
      reason: 'bad scope',
    },
    reason: 'bad scope',
  }), /locationId/i);
});

test('idempotent replay remains valid after posting rule set supersession', () => {
  const { db, owner } = fixture();
  const first = postBusinessDocument(db, input(owner));
  createPostingRuleSet(db, owner, {
    sourceType: 'adjustment',
    reason: 'mapping refinement',
    lines: [
      { slot: 'inventory.asset', accountCode: '1200', requiredDimensions: ['itemId', 'locationId', 'sourceLineId'] },
      { slot: 'inventory.adjustment', accountCode: '5100', requiredDimensions: ['itemId', 'locationId', 'sourceLineId'] },
    ],
  });
  const replay = postBusinessDocument(db, input(owner));
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, first.journalId);
});

test('large minor-unit replay re-reads stored totals exactly beyond max safe integer', () => {
  const { db, owner } = fixture();
  const large = 9_007_199_254_740_993n;
  const largeInput = input(owner, {
    idempotencyKey: 'large-replay-1',
    lines: buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: large, direction: 'negative', sourceLineId: 'large-replay' }),
  });
  const first = postBusinessDocument(db, largeInput);
  const replay = postBusinessDocument(db, largeInput);
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, first.journalId);
  assert.equal(replay.totalDebitMinor, large);
  assert.equal(replay.totalCreditMinor, large);
});


test('conflicting reversal idempotency key fails closed and never consumes fresh approval', () => {
  const { db, owner, cashier } = fixture();
  const approver = seedIdentityActor(db, { userId: 'owner-approval-conflict', roleKey: 'owner', locationId: 1 });
  const original = postBusinessDocument(db, input(owner));
  const first = reverseJournal(db, owner, original.journalId, {
    reason: 'first documented correction',
    idempotencyKey: 'conflicting-reverse-key',
  });
  assert.equal(first.replay, false);

  const originalEntry = readJournalEntry(db, owner, original.journalId);
  const conflictingReason = 'different correction evidence';
  const approval = requestApproval(db, cashier, {
    actionType: 'accounting.journal.reverse',
    payload: {
      actionType: 'accounting.journal.reverse',
      journalId: original.journalId,
      journalNo: original.journalNo,
      locationId: 1,
      locationIds: [1],
      totalDebitMinor: originalEntry.totalDebitMinor.toString(10),
      reason: conflictingReason,
    },
    reason: conflictingReason,
  });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'approved');
  assert.throws(() => reverseJournal(db, cashier, original.journalId, {
    reason: conflictingReason,
    idempotencyKey: 'conflicting-reverse-key',
    approval: { approvalId: approval.id, code: decision.code! },
  }), /idempotency key conflict/i);
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(approval.id) as { status: string }).status, 'approved');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 2);
});


test('conflicting correction idempotency key fails closed before side effects', () => {
  const { db, owner } = fixture();
  const original = postBusinessDocument(db, input(owner));
  const first = correctJournal(db, owner, original.journalId, {
    reason: 'first partial correction',
    idempotencyKey: 'conflicting-correct-key',
    correctionLines: adjustmentLines(1000n),
  });
  assert.equal(first.replay, false);
  assert.throws(() => correctJournal(db, owner, original.journalId, {
    reason: 'different partial correction',
    idempotencyKey: 'conflicting-correct-key',
    correctionLines: adjustmentLines(2000n),
  }), /idempotency key conflict/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 2);
});
