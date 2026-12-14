import { statSync, type BigIntStats } from 'node:fs';

export interface ExactMoneyDatabaseFileInstance {
  readonly formatVersion: 1;
  readonly dev: string;
  readonly ino: string;
}

function unavailable(reason: string): never {
  throw new Error(`exact-money database file instance identity is unavailable: ${reason}`);
}

export function exactMoneyDatabaseFileInstance(path: string): ExactMoneyDatabaseFileInstance {
  let stat: BigIntStats;
  try {
    stat = statSync(path, { bigint: true });
  } catch {
    unavailable('database file cannot be inspected');
  }
  if (!stat.isFile()) unavailable('database path is not a regular file');
  if (stat.dev <= 0n || stat.ino <= 0n) unavailable('filesystem does not expose a positive device/inode pair');
  return {
    formatVersion: 1,
    dev: stat.dev.toString(10),
    ino: stat.ino.toString(10),
  };
}

export function sameExactMoneyDatabaseFileInstance(left: ExactMoneyDatabaseFileInstance, right: ExactMoneyDatabaseFileInstance): boolean {
  return left.formatVersion === right.formatVersion && left.dev === right.dev && left.ino === right.ino;
}
