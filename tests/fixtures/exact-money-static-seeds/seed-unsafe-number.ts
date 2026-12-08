// Seeded violation fixture for the exact-money static guard. Never executed.
export function readExactMinor(row: { amount_minor: unknown }): number {
  return Number(row.amount_minor);
}
