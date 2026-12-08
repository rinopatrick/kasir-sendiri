export const SQLITE_INT64_MAX = 9223372036854775807n;
export const SQLITE_INT64_MIN = -9223372036854775808n;

export function exactSqliteBigInt(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  throw new TypeError(`${label} must be read with bigint read mode`);
}

export function assertSqliteInt64Range(value: bigint, label: string): bigint {
  if (typeof value !== 'bigint') throw new TypeError(`${label} sqlite int64 units must be bigint`);
  if (value > SQLITE_INT64_MAX || value < SQLITE_INT64_MIN) {
    throw new Error(`${label} exceeds sqlite int64 range`);
  }
  return value;
}
