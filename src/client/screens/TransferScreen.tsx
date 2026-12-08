import { useState } from 'react';
import { apiPost } from '../api';
import { humanizeApiError } from '../auth.ts';
import { positiveQuantityInputToExactString } from '../exact-input.ts';
import { canonicalQuantityExactText, legacyQuantityProjectionText } from '../format.ts';
import { defaultTransferLocations, operableLocations, transferDestinationLocationId, workingLocationId } from '../locations.ts';
import type { AuthMe, Bootstrap, TransferRecord } from '../types';
import { transferLane, transferSubmissionPayload } from './transfer-model';
import { TableScrollRegion } from '../TableScrollRegion.tsx';

function transferQtyText(transfer: TransferRecord): string {
  if (transfer.qtyExact !== undefined && transfer.exactStatus?.qtyExact === 'exact') return canonicalQuantityExactText(transfer.qtyExact);
  return legacyQuantityProjectionText(transfer.qty);
}

export function TransferScreen({ bootstrap, onChanged, me }: { bootstrap: Bootstrap; onChanged: () => void; me: AuthMe }) {
  const physical = bootstrap.locations.filter((location) => location.id !== 0);
  const operable = operableLocations(bootstrap.locations, bootstrap.accessibleLocationIds);
  const [itemId, setItemId] = useState('');
  const [lanes] = useState(() => defaultTransferLocations(me, bootstrap.locations, bootstrap.accessibleLocationIds));
  const [fromLoc, setFromLoc] = useState(lanes.fromLoc === null ? '' : String(lanes.fromLoc));
  const [toLoc, setToLoc] = useState(lanes.toLoc === null ? '' : String(lanes.toLoc));
  const [qty, setQty] = useState('1'); const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const transfers = bootstrap.transfers ?? [];
  const canCreateTransfer = me.permissions.includes('inventory.transfer.create');
  // Lane picks are user preferences, never scope truth. A pick taken before a
  // user switch or scope change can name a source the current actor cannot
  // operate; the resolution honours picks exactly while they stay valid and
  // falls back to the scope-derived lane otherwise — honestly empty when no
  // real lane exists, so a forbidden source can never persist as a selected
  // or submitted value.
  const preferredFrom = fromLoc === '' ? null : Number(fromLoc);
  const effectiveFromLoc = workingLocationId(preferredFrom, me, bootstrap.locations, bootstrap.accessibleLocationIds);
  const preferredTo = toLoc === '' ? null : Number(toLoc);
  const effectiveToLoc = transferDestinationLocationId(preferredTo, effectiveFromLoc, bootstrap.locations);
  const fromValue = effectiveFromLoc === null ? '' : String(effectiveFromLoc);
  const toValue = effectiveToLoc === null ? '' : String(effectiveToLoc);
  async function createTransfer(event: React.FormEvent): Promise<void> {
    event.preventDefault(); setError(null);
    let qtyExact: string;
    try { qtyExact = positiveQuantityInputToExactString(qty); } catch { setError('Qty transfer harus exact desimal scale-6 dan lebih dari nol.'); return; }
    if (!itemId) { setError('Pilih item dulu.'); return; }
    if (effectiveFromLoc === null || effectiveToLoc === null) { setError('Pilih lokasi asal dan tujuan dulu.'); return; }
    setBusy(true);
    try {
      await apiPost('/api/transfers', transferSubmissionPayload({ itemId: Number(itemId), fromLoc: effectiveFromLoc, toLoc: effectiveToLoc, qtyExact, note: note || undefined, idempotencyKey: crypto.randomUUID() }), { csrfToken: me.csrfToken });
      setQty('1'); setNote(''); onChanged();
    } catch (err) { setError(humanizeApiError(err, 'Gagal mencatat transfer.')); }
    finally { setBusy(false); }
  }
  const itemName = (id: number) => bootstrap.items.find((item) => item.id === id)?.sku ?? `#${id}`;
  return <section className="module-screen"><h1>Transfer</h1>
    {canCreateTransfer ? <form className="scan-form transfer-form" onSubmit={createTransfer}>
      <label>Item<select value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Pilih item</option>{bootstrap.items.map((item) => <option key={item.id} value={item.id}>{item.sku} — {item.name}</option>)}</select></label>
      <label>Dari<select value={fromValue} onChange={(event) => setFromLoc(event.target.value)}>{fromValue === '' && <option value="" disabled>Pilih lokasi asal</option>}{operable.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Ke<select value={toValue} onChange={(event) => setToLoc(event.target.value)}>{toValue === '' && <option value="" disabled>Pilih lokasi tujuan</option>}{physical.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Qty<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
      <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <button disabled={busy} type="submit">Catat Transfer</button>
    </form> : <p className="empty-state">Akun ini tidak punya izin mencatat transfer.</p>}{error && <p className="error-banner" role="alert">{error}</p>}
    <TableScrollRegion label="Riwayat transfer"><table className="dense-table"><thead><tr><th>Ref</th><th>Item</th><th className="num">Qty</th><th>Lane</th><th>Tanggal</th><th>Aktor</th><th>Keterangan</th></tr></thead>
      <tbody>{transfers.map((transfer) => <tr key={transfer.refId}><td>{transfer.refId}</td><td>{itemName(transfer.itemId)}</td><td className="num">{transferQtyText(transfer)}</td><td>{transferLane(transfer, bootstrap.locations)}</td><td>{transfer.createdAt.slice(0, 16).replace('T', ' ')}</td><td>{transfer.actorId}</td><td>{transfer.note ?? '—'}</td></tr>)}</tbody></table></TableScrollRegion>
    {bootstrap.transfers === undefined && <p className="empty-state">Riwayat transfer tidak tersedia untuk hak akses akun ini.</p>}
    {bootstrap.transfers !== undefined && transfers.length === 0 && <p className="empty-state">Belum ada transfer. Catat transfer pertama.</p>}
  </section>;
}
