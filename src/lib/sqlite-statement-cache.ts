import type { DatabaseSync, StatementSync } from 'node:sqlite';

const statementCache = new WeakMap<DatabaseSync, Map<string, StatementSync>>();

export function prepareCachedStatement(db: DatabaseSync, sql: string, options: { readBigInts?: boolean } = {}): StatementSync {
  const readBigInts = options.readBigInts === true;
  const key = `${readBigInts ? 'bigint' : 'number'}:${sql}`;
  let statements = statementCache.get(db);
  if (statements === undefined) {
    statements = new Map();
    statementCache.set(db, statements);
  }
  const cached = statements.get(key);
  if (cached !== undefined) return cached;
  const statement = db.prepare(sql);
  if (readBigInts) statement.setReadBigInts(true);
  statements.set(key, statement);
  return statement;
}
