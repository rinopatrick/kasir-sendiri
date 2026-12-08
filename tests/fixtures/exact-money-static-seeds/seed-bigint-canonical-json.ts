// Seeded violation fixture for the exact-money static guard. Never executed.
import { canonicalJson, canonicalPayloadHash } from '../../../src/lib/canonical-json.ts';

export function sealPayloadDirectBigint(): string {
  return canonicalPayloadHash({ amountMinor: 1200000n });
}

export function sealPayloadExactUnits(quantity: { units: bigint }): string {
  return canonicalJson({ qtyExact: quantity.units });
}
