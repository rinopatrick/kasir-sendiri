export const CUSTOMER_CREDIT_MONEY_CONTRACT = Object.freeze({
  wireFormat: 'canonical-decimal-integer-string',
  scale: 'owner-gate-unresolved',
  scaleStatus: 'provisional',
  arithmetic: 'bigint-exact-integer',
  storage: 'sqlite-canonical-integer-text',
  jsonNumber: 'forbidden',
  conversion: 'none-in-customer-credit-policy',
  unitConsistency: 'all-limits-and-exposure-must-share-the-same-external-integer-unit',
  storageStatus: 'provisional-exact-safe-not-final-canonical-type',
});

const CANONICAL_INTEGER_TEXT = /^(0|[1-9][0-9]*)$/;

export function assertCreditMoneyText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !CANONICAL_INTEGER_TEXT.test(value)) {
    throw new TypeError(`${label} must be canonical minor-unit integer text`);
  }
  return value;
}

export function parseCreditMoneyText(value: unknown, label: string, positive = false): bigint {
  const canonical = assertCreditMoneyText(value, label);
  const parsed = BigInt(canonical);
  if (positive && parsed <= 0n) throw new TypeError(`${label} must be positive minor units`);
  return parsed;
}
