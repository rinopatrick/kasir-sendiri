import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { prepareCachedStatement } from '../src/lib/sqlite-statement-cache.ts';

test('prepareCachedStatement reuses one statement per database and SQL text', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT)');
  db.prepare('INSERT INTO items(id, name) VALUES (?, ?)').run(1, 'first');
  db.prepare('INSERT INTO items(id, name) VALUES (?, ?)').run(2, 'second');

  const sql = 'SELECT name FROM items WHERE id = ?';
  const first = prepareCachedStatement(db, sql);
  const second = prepareCachedStatement(db, sql);

  assert.equal(first, second);
  assert.equal((first.get(1) as { name: string }).name, 'first');
  assert.equal((second.get(2) as { name: string }).name, 'second');
});

test('prepareCachedStatement does not share statements across databases', () => {
  const firstDb = new DatabaseSync(':memory:');
  const secondDb = new DatabaseSync(':memory:');
  firstDb.exec('CREATE TABLE items(id INTEGER PRIMARY KEY)');
  secondDb.exec('CREATE TABLE items(id INTEGER PRIMARY KEY)');
  const sql = 'SELECT COUNT(*) AS count FROM items';

  assert.notEqual(prepareCachedStatement(firstDb, sql), prepareCachedStatement(secondDb, sql));
});


test('prepareCachedStatement separates bigint and numeric reads for identical SQL', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE values_exact(value INTEGER)');
  db.prepare('INSERT INTO values_exact(value) VALUES (?)').run(42n);
  const sql = 'SELECT value FROM values_exact';

  const numericStatement = prepareCachedStatement(db, sql);
  const bigintStatement = prepareCachedStatement(db, sql, { readBigInts: true });

  assert.notEqual(numericStatement, bigintStatement);
  assert.equal(typeof (numericStatement.get() as { value: unknown }).value, 'number');
  assert.equal((bigintStatement.get() as { value: unknown }).value, 42n);
});
