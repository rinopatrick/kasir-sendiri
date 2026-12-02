import { useState } from 'react';
import { apiPost } from '../api';
import { rupiah } from '../format';
import type { Bootstrap } from '../types';
import { lineSubtotal, saleTotal, type SaleLine } from './kasir-model';

export function KasirScreen({ bootstrap, onPosted }: { bootstrap: Bootstrap; onPosted: () => void }) {
  const [scan, setScan] = useState(''); const [qty, setQty] = useState('1');
  const [lines, setLines] = useState<SaleLine[]>([]); const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  function addLine(event: React.FormEvent): void {
    event.preventDefault(); setError(null);
    const needle = scan.trim().toLowerCase();
    const item = bootstrap.items.find((candidate) => candidate.sku.toLowerCase() === needle);
    const quantity = Number(qty);
    if (!item) { setError('Item tidak ditemukan. Scan/isi kode exact.'); return; }
    if (!Number.isFinite(quantity) || quantity <= 0) { setError('Qty harus lebih dari nol.'); return; }
    setLines((current) => [...current.filter((line) => line.item.id !== item.id), { item, qty: quantity, unitPrice: item.price, discountPercent: 0 }]);
    setScan(''); setQty('1');
  }
  async function submitSale(): Promise<void> {
    setPosting(true); setError(null);
    const submissionId = crypto.randomUUID();
    try {
      for (const line of lines) {
        await apiPost('/api/sales', { itemId: line.item.id, locationId: 1, qty: line.qty, unitPrice: line.unitPrice, discountPercent: line.discountPercent, idempotencyKey: `${submissionId}:${line.item.id}` });
      }
      setLines([]); setScan(''); onPosted();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan penjualan'); }
    finally { setPosting(false); }
  }
  return <section className="module-screen">
    <form className="scan-form" onSubmit={addLine}>
      <label>Scan / kode item<input autoFocus value={scan} onChange={(event) => setScan(event.target.value)} /></label>
      <label>Qty<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
      <button type="submit">Tambah</button>
    </form>
    {error && <p className="error-banner">{error}</p>}
    <table className="dense-table"><thead><tr><th>Kode</th><th>Item</th><th className="num">Qty</th><th className="num">Harga</th><th className="num">Diskon %</th><th className="num">Subtotal</th></tr></thead>
      <tbody>{lines.map((line) => <tr key={line.item.id}><td>{line.item.sku}</td><td>{line.item.name}</td><td className="num">{line.qty}</td><td className="num">{rupiah(line.unitPrice)}</td><td className="num">{line.discountPercent}</td><td className="num">{rupiah(lineSubtotal(line))}</td></tr>)}</tbody></table>
    {lines.length === 0 && <p className="empty-state">Scan item pertama untuk mulai transaksi.</p>}
    <footer className="total-bar"><span>Total</span><strong>{rupiah(saleTotal(lines))}</strong><button disabled={lines.length === 0 || posting} onClick={submitSale}>{posting ? 'Menyimpan…' : 'Simpan Penjualan'}</button></footer>
  </section>;
}
