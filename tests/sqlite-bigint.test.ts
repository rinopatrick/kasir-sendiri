import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { exactSqliteBigInt } from '../src/lib/sqlite-bigint.ts';

test('bigint helper round trips large sqlite integers only in explicit bigint read mode', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE bigint_probe(value INTEGER NOT NULL)');
  const large = 9_007_199_254_740_993n;
  db.prepare('INSERT INTO bigint_probe(value) VALUES (?)').run(1n);
  db.prepare('INSERT INTO bigint_probe(value) VALUES (?)').run(large);

  const unsafe = db.prepare('SELECT value FROM bigint_probe WHERE value = 1').get() as { value: number };
  assert.equal(typeof unsafe.value, 'number');
  assert.throws(() => exactSqliteBigInt(unsafe.value, 'bigint_probe.value'), /bigint read mode/i);
  assert.throws(() => db.prepare('SELECT value FROM bigint_probe WHERE value = ?').get(large), /too large/i);

  const statement = db.prepare('SELECT value FROM bigint_probe WHERE value = ?');
  statement.setReadBigInts(true);
  const safe = statement.get(large) as { value: bigint };
  assert.equal(exactSqliteBigInt(safe.value, 'bigint_probe.value'), large);
});
