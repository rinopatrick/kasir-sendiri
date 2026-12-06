export function exactSqliteBigInt(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  throw new TypeError(`${label} must be read with bigint read mode`);
}
