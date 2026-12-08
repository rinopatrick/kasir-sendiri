// Seeded structural-bypass fixture for the exact-money static guard. Never executed.
const toNumber = Number;

export function structuralBypass(amountMinor: string, price: number, round: (value: string) => number): number {
  const aliased = toNumber(amountMinor);
  const nested = Number(round(amountMinor));
  const centsPerRupiah = 10 * 10;
  const nonLiteralFactor = price * centsPerRupiah;
  const scientificFactor = price * 1e2;
  return aliased + nested + nonLiteralFactor + scientificFactor;
}

export function hoistedAliasBypass(amountMinor: string): number {
  return laterNumber(amountMinor);
}
const laterNumber = Number;
