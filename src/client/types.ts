export interface LocationRow { id: number; name: string }
export interface ItemRow { id: number; sku: string; name: string; price: number; unit: string }
export interface StockSummaryRow extends ItemRow { quantities: Record<string, number>; total: number }
export interface TransferRecord {
  refId: string; itemId: number; qty: number; fromLoc: number; toLoc: number;
  createdAt: string; actorId: string; note: string | null;
}
export interface MovementRow {
  id: number; type: string; qty: number; fromLocationName: string | null; toLocationName: string | null;
  refId: string | null; createdAt: string; actorId: string; unitCost: number | null; unitPrice: number | null;
  discountPercent: number | null; reversalOf: number | null; note: string | null;
}
export interface StockCardRow extends MovementRow { masuk: number; keluar: number; saldo: number }
export interface StockCard { saldoAwal: number; saldoAkhir: number; totalMasuk: number; totalKeluar: number; rows: StockCardRow[] }
export interface Bootstrap { locations: LocationRow[]; items: ItemRow[]; stock: StockSummaryRow[]; transfers: TransferRecord[] }
