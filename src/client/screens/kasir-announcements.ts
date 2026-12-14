import { rupiahExactMinor } from '../format.ts';

export function scanAddedAnnouncement(item: { sku: string }, totalMinor: string): string {
  return `Ditambahkan ${item.sku}. Total ${rupiahExactMinor(totalMinor)}.`;
}

export function paymentSettlementAnnouncement(settlement: { totalPaidMinor: string; shortageMinor: string; changeMinor: string }): string | null {
  if (settlement.totalPaidMinor === '0') return null;
  const totalPaid = rupiahExactMinor(settlement.totalPaidMinor);
  if (settlement.shortageMinor !== '0') return `Total bayar ${totalPaid}. Kurang ${rupiahExactMinor(settlement.shortageMinor)}.`;
  return `Total bayar ${totalPaid}. Kembali ${rupiahExactMinor(settlement.changeMinor)}.`;
}
