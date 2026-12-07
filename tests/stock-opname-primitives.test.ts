import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { quantityFromUnits, moneyMinorFromUnits, formatQuantityString, formatMoneyMinorString } from '../src/lib/exact-values.ts';
import {
  OpnameDomainError,
  adjustmentAmountMinor,
  allocateInventoryDocumentNumber,
  classifyCanonicalMutation,
  executeCanonicalMutation,
  opnameTransitionIdempotencyKey,
  parseOpnameCountQuantity,
  parseSignedAdjustmentQuantity,
} from '../src/opname/primitives.ts';
import { transacted } from '../src/posting.ts';

function db(): DatabaseSync {
  const opened = new DatabaseSync(':memory:');
  applyMigrations(opened);
  opened.exec("INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM')");
  return opened;
}

test('exact quantity parsers accept only canonical scale-6 decimal text', () => {
  const one = parseOpnameCountQuantity('1');
  assert.equal(formatQuantityString(one), '1');
  assert.equal(formatQuantityString(parseOpnameCountQuantity('0.000001')), '0.000001');
  assert.equal(formatQuantityString(parseOpnameCountQuantity('0')), '0');
  for (const invalid of ['-1', '+1', '1e3', '1,000', '1.0000001', '01', '00.1', '1.', '.1', '', ' 1']) {
    assert.throws(() => parseOpnameCountQuantity(invalid), OpnameDomainError, invalid);
  }
  assert.throws(() => parseOpnameCountQuantity(1), OpnameDomainError);
  assert.equal(formatQuantityString(parseSignedAdjustmentQuantity('-2.5')), '-2.5');
  for (const invalid of ['0', '0.000000', '-0', '-0.000001'.replace('000001', '000000'), '+1', '01']) {
    assert.throws(() => parseSignedAdjustmentQuantity(invalid), OpnameDomainError, invalid);
  }
});

test('adjustment amount uses absolute exact quantity times cost with half-up minor rounding', () => {
  const amount = adjustmentAmountMinor(quantityFromUnits(-2_500_000n), moneyMinorFromUnits(1n));
  assert.equal(amount.units, 3n);
  assert.equal(formatMoneyMinorString(amount), '3');
  const positive = adjustmentAmountMinor(quantityFromUnits(1_000_000n), moneyMinorFromUnits(125n));
  assert.equal(positive.units, 125n);
  assert.throws(() => adjustmentAmountMinor(quantityFromUnits(0n), moneyMinorFromUnits(1n)), OpnameDomainError);
});

test('canonical mutation replay returns cached result and conflicting payload fails closed', () => {
  const database = db();
  const payload = { sessionId: 'ops_1', itemIds: [1, 2], actorUserId: 'user-1' };
  const first = executeCanonicalMutation(database, 'opname:v1:test:1', payload, () => ({ ok: true, quantity: '1.5' }));
  assert.deepEqual(first, { ok: true, quantity: '1.5' });
  assert.equal(classifyCanonicalMutation(database, 'opname:v1:test:1', payload), 'replay');
  const second = executeCanonicalMutation(database, 'opname:v1:test:1', { itemIds: [2, 1].sort(), actorUserId: 'user-1', sessionId: 'ops_1' }, () => ({ ok: false }));
  assert.deepEqual(second, first);
  assert.equal(classifyCanonicalMutation(database, 'opname:v1:test:1', { ...payload, itemIds: [1] }), 'conflict');
  assert.throws(() => executeCanonicalMutation(database, 'opname:v1:test:1', { ...payload, itemIds: [1] }, () => ({ ok: false })), /idempotency key conflict/);
  database.close();
});

test('canonical mutation crash rolls back result and business writes together', () => {
  const database = db();
  assert.throws(() => executeCanonicalMutation(database, 'opname:v1:test:crash', { a: 1 }, () => {
    database.exec("INSERT INTO banks(name) VALUES ('Rollback Probe')");
    throw new Error('boom');
  }), /boom/);
  assert.equal((database.prepare('SELECT COUNT(*) AS count FROM banks').get() as { count: number }).count, 0);
  assert.equal((database.prepare('SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = ?').get('opname:v1:test:crash') as { count: number }).count, 0);
  database.close();
});

test('transition idempotency keys bind action session version actor and payload', () => {
  const first = opnameTransitionIdempotencyKey({ action: 'activate', sessionId: 'ops_1', expectedSessionVersion: 1, actorUserId: 'u1', payload: { reason: null } });
  assert.match(first, /^opname:v1:transition:activate:ops_1:/);
  assert.notEqual(first, opnameTransitionIdempotencyKey({ action: 'activate', sessionId: 'ops_1', expectedSessionVersion: 2, actorUserId: 'u1', payload: { reason: null } }));
  assert.notEqual(first, opnameTransitionIdempotencyKey({ action: 'activate', sessionId: 'ops_1', expectedSessionVersion: 1, actorUserId: 'u2', payload: { reason: null } }));
  assert.notEqual(first, opnameTransitionIdempotencyKey({ action: 'activate', sessionId: 'ops_1', expectedSessionVersion: 1, actorUserId: 'u1', payload: { reason: 'x' } }));
});

test('document numbers allocate transactionally by kind location period and hex suffix', () => {
  const database = db();
  const first = transacted(database, () => allocateInventoryDocumentNumber(database, { documentKind: 'OPN', locationId: 1, domainId: 'ops_0123456789abcdef0123456789abcdef' }));
  const second = transacted(database, () => allocateInventoryDocumentNumber(database, { documentKind: 'OPN', locationId: 1, domainId: 'ops_abcdefabcdefabcdefabcdefabcdefab' }));
  assert.match(first, /^OPN\/\d{8}\/UTM\/000001\/0123456789abcdef$/);
  assert.match(second, /^OPN\/\d{8}\/UTM\/000002\/abcdefabcdefabcd$/);
  assert.throws(() => transacted(database, () => allocateInventoryDocumentNumber(database, { documentKind: 'OPN', locationId: 99, domainId: 'ops_0123456789abcdef0123456789abcdef' })), OpnameDomainError);
  database.close();
});
