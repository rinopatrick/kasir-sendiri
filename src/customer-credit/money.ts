export const CUSTOMER_CREDIT_MONEY_CONTRACT = Object.freeze({
  wireFormat: 'canonical-decimal-integer-string',
  scale: 'scale-2-sen',
  scaleStatus: 'closed-owner-decision-d5',
  arithmetic: 'bigint-exact-integer',
  storage: 'sqlite-integer-after-em8;canonical-integer-text-before-em8',
  jsonNumber: 'forbidden',
  conversion: 'none-in-customer-credit-policy',
  unitConsistency: 'all-limits-and-exposure-must-share-the-same-external-integer-unit',
  storageStatus: 'em8-capability-built-production-execution-pending-owner-window',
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
