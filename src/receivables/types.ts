import {
  formatMoneyMinorString,
  parseMoneyMinorString,
  type MoneyMinor,
} from '../lib/exact-values.ts';

const SQLITE_INT64_MIN = -(2n ** 63n);
const SQLITE_INT64_MAX = 2n ** 63n - 1n;

export type ReceivableMoneyInput = MoneyMinor | string;

export function parseReceivableMoneyMinor(input: unknown, field: string): MoneyMinor {
  if (typeof input === 'number') throw new TypeError(`${field} exact money must not be a JSON number`);
  if (typeof input === 'bigint') throw new TypeError(`${field} exact money must use the versioned MoneyMinor object, not raw bigint`);
  let value: MoneyMinor;
  if (typeof input === 'string') {
    value = parseMoneyMinorString(input);
  } else {
    try {
      value = parseMoneyMinorString(formatMoneyMinorString(input as MoneyMinor));
    } catch (error) {
      if (error instanceof Error && /exact/.test(error.message)) throw new TypeError(`${field} must be exact money as MoneyMinor or canonical integer string`);
      throw error;
    }
  }
  if (value.units < SQLITE_INT64_MIN || value.units > SQLITE_INT64_MAX) throw new RangeError(`${field} is outside SQLite signed 64-bit range`);
  return value;
}

export function formatReceivableMoneyMinor(value: MoneyMinor): string {
  return formatMoneyMinorString(value);
}
