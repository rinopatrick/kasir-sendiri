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
