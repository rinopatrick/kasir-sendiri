// Seeded violation fixture for the exact-money static guard. Never executed.
export function paymentCloseEnough(paid: number, total: number): boolean {
  return paid + 1e-9 >= total;
}
