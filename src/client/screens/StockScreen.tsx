import { useEffect, useState } from 'react';
import { apiGet } from '../api';
import { actorScopeKey, humanizeApiError } from '../auth.ts';
import { movementInOutQtyText, movementTypeLabel, locationColumns, stockDrillUsable } from './stock-model';
import { formatDateTime, legacyQuantityProjectionText } from '../format';
import type { AuthMe, Bootstrap, ItemRow, LocationRow, StockCard } from '../types';

const now = new Date();
export function StockScreen({ bootstrap, me }: { bootstrap: Bootstrap; me: AuthMe }) {
  const columns = locationColumns(bootstrap.locations, bootstrap.accessibleLocationIds);
  const canReadMovements = me.permissions.includes('inventory.movement.read');
  const [selected, setSelected] = useState<{ item: ItemRow; location: LocationRow } | null>(null);
  const [bulan, setBulan] = useState(now.getMonth() + 1); const [tahun, setTahun] = useState(now.getFullYear());
  const [card, setCard] = useState<StockCard | null>(null); const [error, setError] = useState('');
  const stockRows = bootstrap.stock ?? [];
  // A drill selection is valid exactly while its location remains inside the
  // actor's accessible scope. A user switch replaces the scope server-side,
  // so a selection or already-loaded card from the previous actor's scope
  // must drop out of view rather than persist as stale-scope residue; the
  // derivation self-corrects without touching the stored preference.
  const accessibleIds = new Set(bootstrap.accessibleLocationIds);
  const effectiveSelected = selected !== null && stockDrillUsable(canReadMovements, selected.location.id, bootstrap.accessibleLocationIds) ? selected : null;
  async function load(item = selected?.item, location = selected?.location, b = bulan, y = tahun) {
    if (!item || !location) return;
    const from = `${y}-${String(b).padStart(2, '0')}-01`; const to = `${y}-${String(b).padStart(2, '0')}-31`;
    try { setCard(await apiGet<StockCard>(`/api/items/${item.id}/movements?locationId=${location.id}&view=kartu-stok&from=${from}&to=${to}`)); setError(''); }
    catch (err) { setError(humanizeApiError(err, 'Gagal membaca kartu stok.')); }
  }
  useEffect(() => { void load(); }, [bulan, tahun]);
  // Movement selections/cards are scoped read results, not user drafts.
  // Unlike cashier input they must not survive an actor-scope transition:
  // preserving them would re-expose the prior actor's movement data after
  // the correctly draft-preserving hidden bootstrap refresh completes.
  useEffect(() => {
    setSelected(null);
    setCard(null);
    setError('');
  }, [actorScopeKey(me)]);
  function drill(item: ItemRow, location: LocationRow) {
    if (!stockDrillUsable(canReadMovements, location.id, bootstrap.accessibleLocationIds)) return;
    setSelected({ item, location });
    void load(item, location);
  }
  function exportStockCard(): void {
    if (!effectiveSelected) return;
    const from = `${tahun}-${String(bulan).padStart(2, '0')}-01`;
    const to = `${tahun}-${String(bulan).padStart(2, '0')}-31`;
    const params = new URLSearchParams();
    params.set('view', 'kartu-stok');
    params.set('locationId', String(effectiveSelected.location.id));
    params.set('from', from);
    params.set('to', to);
    window.location.assign(`/api/items/${effectiveSelected.item.id}/movements/export?${params.toString()}`);
  }
  return <section className="module-screen split-screen"><div className="print-hidden"><h1>Stok</h1>{bootstrap.stock === undefined && <p className="empty-state">Data stok tidak tersedia untuk hak akses akun ini.</p>}<table className="dense-table"><thead><tr><th>Kode</th><th>Item</th>{columns.map((l) => <th className="num" key={l.id}>{l.name}</th>)}<th className="num">Total</th></tr></thead><tbody>{stockRows.map((item) => <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td>{columns.map((l) => <td className="num" key={l.id}>{canReadMovements ? <button className="qty-link" aria-label={`${legacyQuantityProjectionText(item.quantities[String(l.id)] ?? 0)} — drill down ${item.sku} di ${l.name}`} onClick={() => drill(item, l)}>{legacyQuantityProjectionText(item.quantities[String(l.id)] ?? 0)}</button> : <span>{legacyQuantityProjectionText(item.quantities[String(l.id)] ?? 0)}</span>}</td>)}<td className="num strong">{legacyQuantityProjectionText(item.total)}</td></tr>)}</tbody></table></div>
  <aside className="drill-panel"><h2>{effectiveSelected ? `Kartu Stok ${effectiveSelected.item.sku} · ${effectiveSelected.location.name}` : 'Kartu Stok'}</h2>{effectiveSelected && <div className="admin-button-row print-hidden"><button type="button" className="secondary-action" onClick={exportStockCard}>Export CSV</button><button type="button" className="secondary-action" onClick={() => window.print()}>Print</button></div>}{!effectiveSelected && <p className="empty-state">Klik angka stok untuk membuka kartu stok.</p>}{effectiveSelected && <><form className="scan-form card-filter print-hidden"><label>Bulan<select value={bulan} onChange={(e) => setBulan(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label><label>Tahun<input value={tahun} onChange={(e) => setTahun(Number(e.target.value))} /></label><label>Gudang<input readOnly value={effectiveSelected.location.name} /></label></form>{error && <p className="error-banner" role="alert">{error}</p>}{card && <><div className="stock-summary"><span>Saldo Awal <strong>{legacyQuantityProjectionText(card.saldoAwal)}</strong></span><span>Masuk <strong>{legacyQuantityProjectionText(card.totalMasuk)}</strong></span><span>Keluar <strong>{legacyQuantityProjectionText(card.totalKeluar)}</strong></span><span>Saldo Akhir <strong>{legacyQuantityProjectionText(card.saldoAkhir)}</strong></span></div><table className="dense-table small"><thead><tr><th>Tanggal</th><th>Kantor</th><th>Jenis</th><th>No/Ref</th><th>Keterangan</th><th className="num">Masuk</th><th className="num">Keluar</th><th className="num">Saldo</th></tr></thead><tbody>{card.rows.map((row) => <tr key={row.id}><td>{formatDateTime(row.createdAt)}</td><td>{effectiveSelected.location.name}</td><td>{movementTypeLabel(row.type)}</td><td>{row.refId ?? '—'}</td><td>{row.note ?? '—'}</td><td className="num">{movementInOutQtyText(row).masukText}</td><td className="num">{movementInOutQtyText(row).keluarText}</td><td className="num strong">{legacyQuantityProjectionText(row.saldo)}</td></tr>)}</tbody></table><p className="empty-state">Rekonsiliasi: {legacyQuantityProjectionText(card.saldoAwal)} + {legacyQuantityProjectionText(card.totalMasuk)} - {legacyQuantityProjectionText(card.totalKeluar)} = {legacyQuantityProjectionText(card.saldoAkhir)}. Link buka detail transaksi: iterasi berikutnya.</p></>}</>}</aside></section>;
}
