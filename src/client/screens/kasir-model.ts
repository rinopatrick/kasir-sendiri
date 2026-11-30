import type { ItemRow } from '../types';
export interface SaleLine { item: ItemRow; qty: number; unitPrice: number; discountPercent: number }
export function lineSubtotal(line: SaleLine): number {
  return line.qty * line.unitPrice * (1 - line.discountPercent / 100);
}
export function saleTotal(lines: SaleLine[]): number {
  return lines.reduce((sum, line) => sum + lineSubtotal(line), 0);
}
