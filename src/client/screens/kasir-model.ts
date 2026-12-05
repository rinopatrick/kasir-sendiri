import type { ItemRow } from '../types';
export interface SaleLine { item: ItemRow; qty: number; unitPrice: number; discountPercent: number }
export function lineSubtotal(line: SaleLine): number {
  return line.qty * line.unitPrice * (1 - line.discountPercent / 100);
}
export function saleTotal(lines: SaleLine[]): number {
  return lines.reduce((sum, line) => sum + lineSubtotal(line), 0);
}
export interface PaymentAllocationInput { channelCode: string; amount: number; bankId?: number }
export function paymentTotal(payments: PaymentAllocationInput[]): number {
  return payments.reduce((sum, payment) => sum + payment.amount, 0);
}
export function paymentSettlement(total: number, payments: PaymentAllocationInput[]): { totalPaid: number; shortage: number; change: number } {
  const totalPaid = paymentTotal(payments);
  return { totalPaid, shortage: Math.max(0, total - totalPaid), change: Math.max(0, totalPaid - total) };
}

/**
 * Drawer panel render decision. A null working location means the actor has
 * no operable location at all, and it dominates every other input: no
 * permission or open-session coincidence may re-arm drawer actions, because
 * every drawer payload would target a fabricated location — the honest
 * answer is the empty state. Only with a real working location do open and
 * close permissions decide between the operative form and the read-only
 * explanation.
 */
export type DrawerPanelState =
  | { kind: 'no-operable-location' }
  | { kind: 'close-form' }
  | { kind: 'session-readonly' }
  | { kind: 'open-form' }
  | { kind: 'open-forbidden' };

export function drawerPanelState(input: {
  activeLocationId: number | null;
  hasOpenSession: boolean;
  canOpenDrawer: boolean;
  canCloseDrawer: boolean;
}): DrawerPanelState {
  if (input.activeLocationId === null) return { kind: 'no-operable-location' };
  if (input.hasOpenSession) return input.canCloseDrawer ? { kind: 'close-form' } : { kind: 'session-readonly' };
  return input.canOpenDrawer ? { kind: 'open-form' } : { kind: 'open-forbidden' };
}
