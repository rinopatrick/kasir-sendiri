// Seeded violation fixture for the exact-money static guard. Never executed.
export function readWireQty(body: { qtyExact: unknown }): number {
  return parseFloat(body.qtyExact as string);
}
