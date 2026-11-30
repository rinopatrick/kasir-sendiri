import { useState } from 'react';
import { apiPost } from '../api';
import type { Bootstrap } from '../types';
import { nextTransferAction, transferLane } from './transfer-model';

export function TransferScreen({ bootstrap, onChanged }: { bootstrap: Bootstrap; onChanged: () => void }) {
  const physical = bootstrap.locations.filter((location) => location.id !== 0);
  const [itemId, setItemId] = useState(''); const [fromLoc, setFromLoc] = useState('1'); const [toLoc, setToLoc] = useState('2'); const [qty, setQty] = useState('1'); const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function createDraft(event: React.FormEvent): Promise<void> {
    event.preventDefault(); setError(null);
    const quantity = Number(qty);
    if (!itemId) { setError('Pilih item dulu.'); return; }
    if (fromLoc === toLoc) { setError('Lokasi asal dan tujuan harus berbeda.'); return; }
    if (!Number.isFinite(quantity) || quantity <= 0) { setError('Qty transfer harus lebih dari nol.'); return; }
    setBusy(true);
    try { await apiPost('/api/transfers', { itemId: Number(itemId), fromLoc: Number(fromLoc), toLoc: Number(toLoc), qty: quantity, note: note || undefined }); setQty('1'); setNote(''); onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Gagal membuat transfer'); }
    finally { setBusy(false); }
  }
  async function act(id: number, action: 'send' | 'receive'): Promise<void> {
    setBusy(true); setError(null);
    try { await apiPost(`/api/transfers/${id}/${action}`, { idempotencyKey: crypto.randomUUID() }); onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Aksi transfer gagal'); }
    finally { setBusy(false); }
  }
  const itemName = (id: number) => bootstrap.items.find((item) => item.id === id)?.sku ?? `#${id}`;
  return <section className="module-screen"><h1>Transfer</h1>
    <form className="scan-form transfer-form" onSubmit={createDraft}>
      <label>Item<select value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Pilih item</option>{bootstrap.items.map((item) => <option key={item.id} value={item.id}>{item.sku} — {item.name}</option>)}</select></label>
      <label>Dari<select value={fromLoc} onChange={(event) => setFromLoc(event.target.value)}>{physical.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Ke<select value={toLoc} onChange={(event) => setToLoc(event.target.value)}>{physical.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Qty<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
      <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <button disabled={busy} type="submit">Buat Draft</button>
    </form>{error && <p className="error-banner">{error}</p>}
    <table className="dense-table"><thead><tr><th>Ref</th><th>Item</th><th className="num">Qty</th><th>Lane</th><th>Status</th><th>Dibuat</th><th>Dikirim</th><th>Diterima</th><th>Aksi</th></tr></thead>
      <tbody>{bootstrap.transfers.map((transfer) => { const action = nextTransferAction(transfer.status); return <tr key={transfer.id}><td>{transfer.refId}</td><td>{itemName(transfer.itemId)}</td><td className="num">{transfer.qty}</td><td>{transferLane(transfer, bootstrap.locations)}</td><td><span className={`status status-${transfer.status}`}>{transfer.status}</span></td><td>{transfer.createdAt.slice(0, 16).replace('T', ' ')}</td><td>{transfer.sentAt?.slice(0, 16).replace('T', ' ') ?? '—'}</td><td>{transfer.receivedAt?.slice(0, 16).replace('T', ' ') ?? '—'}</td><td>{action ? <button disabled={busy} onClick={() => void act(transfer.id, action)}>{action === 'send' ? 'Kirim' : 'Terima'}</button> : '—'}</td></tr>; })}</tbody></table>
    {bootstrap.transfers.length === 0 && <p className="empty-state">Belum ada transfer. Buat draft pertama.</p>}
  </section>;
}
