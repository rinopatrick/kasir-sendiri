import { useState } from 'react';
import { apiGet } from '../api';
import { rupiah, signedQty } from '../format';
import type { Bootstrap, ItemRow, LocationRow, MovementRow } from '../types';
import { locationColumns, movementDescription, movementTypeLabel } from './stock-model';

export function StockScreen({ bootstrap }: { bootstrap: Bootstrap }) {
  const columns = locationColumns(bootstrap.locations);
  const [selected, setSelected] = useState<{ item: ItemRow; location: LocationRow } | null>(null);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  async function drill(item: ItemRow, location: LocationRow): Promise<void> {
    setSelected({ item, location }); setState('loading');
    try { setMovements(await apiGet<MovementRow[]>(`/api/items/${item.id}/movements?locationId=${location.id}`)); setState('idle'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Gagal membaca movement'); setState('error'); }
  }
  return <section className="module-screen split-screen">
    <div>
      <h1>Stok</h1>
      <table className="dense-table"><thead><tr><th>Kode</th><th>Item</th>{columns.map((location) => <th className="num" key={location.id}>{location.name}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{bootstrap.stock.map((item) => <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td>{columns.map((location) => <td className="num" key={location.id}><button className="qty-link" aria-label={`Drill down ${item.sku} di ${location.name}`} onClick={() => void drill(item, location)}>{item.quantities[String(location.id)] ?? 0}</button></td>)}<td className="num strong">{item.total}</td></tr>)}</tbody></table>
    </div>
    <aside className="drill-panel">
      <h2>{selected ? `Movement ${selected.item.sku} · ${selected.location.name}` : 'Drill-down movement'}</h2>
      {state === 'loading' && <p>Memuat movement…</p>}
      {state === 'error' && <p className="error-banner">{error}</p>}
      {!selected && <p className="empty-state">Klik angka stok untuk membaca movement rows.</p>}
      {selected && state === 'idle' && movements.length > 0 && <table className="dense-table small"><thead><tr><th>Tanggal</th><th>Jenis</th><th className="num">Qty</th><th>Dari/Ke</th><th>Aktor</th><th>Ref</th><th className="num">Modal</th><th className="num">Harga</th><th>Catatan</th></tr></thead>
        <tbody>{movements.map((row) => <tr key={row.id} className={row.type === 'reversal' ? 'reversal-row' : ''}><td>{row.createdAt.slice(0, 19).replace('T', ' ')}</td><td>{movementTypeLabel(row.type)}{row.reversalOf ? ` #${row.reversalOf}` : ''}</td><td className="num">{signedQty(row.qty)}</td><td>{movementDescription(row)}</td><td>{row.actorId}</td><td>{row.refId ?? '—'}</td><td className="num">{row.unitCost === null ? '—' : rupiah(row.unitCost)}</td><td className="num">{row.unitPrice === null ? '—' : rupiah(row.unitPrice)}</td><td>{row.note ?? '—'}</td></tr>)}</tbody></table>}
      {selected && state === 'idle' && movements.length === 0 && <p className="empty-state">Belum ada movement pada lokasi ini.</p>}
    </aside>
  </section>;
}
