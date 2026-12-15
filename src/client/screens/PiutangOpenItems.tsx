import { useEffect, useRef, useState } from 'react';
import { fetchPiutangDocument, fetchPiutangOpenItems, type PiutangDocumentDetail, type PiutangOpenItem } from '../piutang-api.ts';
import { humanizeApiError } from '../auth.ts';
import { formatDateId, formatDateTime, rupiahAccountingMinor } from '../format.ts';
import type { LocationRow } from '../types.ts';
import { TableScrollRegion } from '../TableScrollRegion.tsx';
import { appendUniqueOpenItems, receivableOriginalAmountText } from './piutang-model.ts';

export const OPEN_ITEMS_PAGE_SIZE = 25;

function statusLabel(status: PiutangOpenItem['status']): string {
  if (status === 'open') return 'Belum lunas';
  if (status === 'partial') return 'Sebagian';
  if (status === 'paid') return 'Lunas';
  return 'Dibatalkan';
}

function sourceLabel(sourceType: PiutangOpenItem['sourceType']): string {
  return sourceType === 'opening_balance' ? 'Saldo awal' : 'Penjualan';
}

function locationLabel(locations: readonly LocationRow[], locationId: number): string {
  return locations.find((location) => location.id === locationId)?.name ?? `Lokasi ${locationId}`;
}

export function PiutangOpenItems({ locationId, locations }: { locationId: number | null; locations: readonly LocationRow[] }) {
  const [items, setItems] = useState<PiutangOpenItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [asOfDate, setAsOfDate] = useState<string | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PiutangDocumentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRequest = useRef(0);
  const listVersion = useRef(0);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    listVersion.current += 1;
    const requestedLocationId = locationId;
    if (requestedLocationId === null) {
      setItems([]); setNextCursor(null); setAsOfDate(null); setError(null);
      setSelectedInvoiceId(null); setDetail(null); setDetailError(null); setDetailLoading(false);
      return;
    }
    let cancelled = false;
    async function loadFirstPage(pageLocationId: number): Promise<void> {
      detailRequest.current += 1;
      setLoadingPage(true); setError(null);
      setItems([]); setNextCursor(null); setAsOfDate(null);
      setSelectedInvoiceId(null); setDetail(null); setDetailError(null); setDetailLoading(false);
      try {
        const page = await fetchPiutangOpenItems({ originLocationId: pageLocationId, limit: OPEN_ITEMS_PAGE_SIZE });
        if (cancelled) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setAsOfDate(page.asOfDate);
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat open items piutang.'));
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }
    void loadFirstPage(requestedLocationId);
    return () => {
      cancelled = true;
      detailRequest.current += 1;
    };
  }, [locationId]);

  useEffect(() => {
    if (detail !== null) detailHeadingRef.current?.focus();
  }, [detail]);

  async function loadNextPage(): Promise<void> {
    if (locationId === null || nextCursor === null || loadingPage) return;
    const requestVersion = listVersion.current;
    const isCurrentRequest = () => listVersion.current === requestVersion;
    setLoadingPage(true); setError(null);
    try {
      const page = await fetchPiutangOpenItems({ originLocationId: locationId, limit: OPEN_ITEMS_PAGE_SIZE, cursor: nextCursor });
      if (listVersion.current !== requestVersion) return;
      setItems((current) => appendUniqueOpenItems(current, page.items));
      setNextCursor(page.nextCursor);
      setAsOfDate(page.asOfDate);
    } catch (err) {
      if (isCurrentRequest()) setError(humanizeApiError(err, 'Gagal memuat halaman open items berikutnya.'));
    } finally {
      if (isCurrentRequest()) setLoadingPage(false);
    }
  }

  async function openDetail(invoiceId: string): Promise<void> {
    const request = ++detailRequest.current;
    setSelectedInvoiceId(invoiceId);
    setDetail(null); setDetailError(null); setDetailLoading(true);
    try {
      const documentDetail = await fetchPiutangDocument(invoiceId);
      if (detailRequest.current === request) setDetail(documentDetail);
    } catch (err) {
      if (detailRequest.current === request) setDetailError(humanizeApiError(err, 'Gagal memuat detail invoice piutang.'));
    } finally {
      if (detailRequest.current === request) setDetailLoading(false);
    }
  }

  if (locationId === null) return null;

  return <section className="admin-subpanel piutang-open-items" aria-labelledby="open-items-title">
    <div className="open-items-heading">
      <div>
        <h2 id="open-items-title">Open items piutang</h2>
        <p className="field-help">Daftar dokumen open/partial per {asOfDate === null ? 'tanggal berjalan' : formatDateId(asOfDate)}. Nominal memakai minor exact. Daftar ini read-only dan tidak menawarkan aksi pembayaran baru.</p>
      </div>
      <p className="field-help">{items.length} dokumen dimuat</p>
    </div>

    {error && <p className="error-banner" role="alert">{error}</p>}
    {loadingPage && items.length === 0 && <p className="loading" role="status">Memuat open items piutang…</p>}
    {!loadingPage && error === null && items.length === 0 && <p className="empty-state">Tidak ada open items piutang pada lokasi ini.</p>}

    {items.length > 0 && <div className="open-items-grid">
      <div className="open-items-list">
        <TableScrollRegion label="Open items piutang">
          <table className="dense-table open-items-table">
            <thead><tr><th>Invoice</th><th>Pelanggan</th><th>Jatuh tempo</th><th className="num">Overdue</th><th className="num">Sisa piutang</th><th>Lokasi asal</th><th>Status</th><th>Pembayaran terakhir</th></tr></thead>
            <tbody>{items.map((item) => <tr key={item.invoiceId} data-open-item-row>
              <td className="strong" data-label="Invoice"><button type="button" className="qty-link" aria-label={`Lihat detail invoice ${item.documentNo}`} onClick={() => { void openDetail(item.invoiceId); }}>{item.documentNo}</button></td>
              <td data-label="Pelanggan">{item.customerName}</td>
              <td data-label="Jatuh tempo">{formatDateId(item.dueDate)}</td>
              <td className="num" data-label="Overdue">{item.daysOverdue} hari</td>
              <td className="num" data-label="Sisa piutang">{rupiahAccountingMinor(item.outstandingAmountMinor)}</td>
              <td data-label="Lokasi asal">{locationLabel(locations, item.originLocationId)}</td>
              <td data-label="Status">{statusLabel(item.status)}{item.manualHold.active ? ' · hold pelanggan' : ''}</td>
              <td data-label="Pembayaran terakhir">{item.lastPaymentDate === null ? 'Belum ada' : formatDateId(item.lastPaymentDate)}</td>
            </tr>)}</tbody>
          </table>
        </TableScrollRegion>
        <div className="open-items-pagination">
          {nextCursor !== null
            ? <button type="button" className="secondary-action" disabled={loadingPage} onClick={() => { void loadNextPage(); }}>{loadingPage ? 'Memuat halaman…' : 'Muat open items berikutnya'}</button>
            : <p className="field-help" role="status">Semua open items sudah dimuat.</p>}
        </div>
      </div>

      <aside className="admin-detail-panel open-items-detail" aria-labelledby="open-item-detail-title">
        <h2 id="open-item-detail-title" ref={detailHeadingRef} tabIndex={-1}>Detail invoice</h2>
        {selectedInvoiceId === null && <p className="empty-state">Pilih nomor invoice untuk melihat dokumen, nominal asli, dan alokasi pembayaran.</p>}
        {detailLoading && <p className="loading" role="status">Memuat detail invoice…</p>}
        {detailError !== null && <p className="error-banner" role="alert">{detailError}</p>}
        {detail !== null && !detailLoading && <>
          <dl className="open-items-facts">
            <div><dt>Invoice</dt><dd>{detail.documentNo}<br /><code>{detail.invoiceId}</code></dd></div>
            <div><dt>Pelanggan</dt><dd>{detail.customerName}</dd></div>
            <div><dt>Sumber</dt><dd>{sourceLabel(detail.sourceType)}{detail.saleRef !== null ? <><br /><code>{detail.saleRef}</code></> : null}{detail.openingBalanceBatchId !== null ? <><br /><code>{detail.openingBalanceBatchId} / baris {detail.openingBalanceLineNo ?? '—'}</code></> : null}</dd></div>
            <div><dt>Tanggal dokumen</dt><dd>{formatDateId(detail.documentDate)}</dd></div>
            <div><dt>Jatuh tempo</dt><dd>{formatDateId(detail.dueDate)} ({detail.daysOverdue} hari overdue)<br /><span className="muted">sumber: {detail.dueDateSource}</span></dd></div>
            <div><dt>Nominal asli</dt><dd>{receivableOriginalAmountText(detail)}</dd></div>
            <div><dt>Outstanding awal</dt><dd>{rupiahAccountingMinor(detail.initialOutstandingMinor)}</dd></div>
            <div><dt>Sisa piutang</dt><dd><strong>{rupiahAccountingMinor(detail.outstandingAmountMinor)}</strong></dd></div>
            <div><dt>Status</dt><dd>{statusLabel(detail.status)}</dd></div>
            <div><dt>Lokasi asal</dt><dd>{locationLabel(locations, detail.originLocationId)}</dd></div>
            <div><dt>Journal</dt><dd><code>{detail.journalId}</code></dd></div>
            <div><dt>Actor/device</dt><dd><code>{detail.actor.userId}</code><br /><code>{detail.actor.deviceId}</code></dd></div>
          </dl>
          {detail.cancellation !== null && <p className="admin-warning" role="status">Dokumen dibatalkan sebesar {rupiahAccountingMinor(detail.cancellation.cancelledAmountMinor)} melalui reversal sumber. Alasan: {detail.cancellation.reason}</p>}
          <h3>Alokasi pembayaran</h3>
          {detail.allocations.length === 0 && <p className="empty-state">Belum ada pembayaran yang terealokasi.</p>}
          {detail.allocations.length > 0 && <TableScrollRegion label="Alokasi pembayaran invoice piutang">
            <table className="dense-table small"><thead><tr><th>Payment</th><th>Diterima</th><th className="num">Nominal</th><th>Jenis</th></tr></thead>
              <tbody>{detail.allocations.map((allocation) => <tr key={allocation.id}>
                <td className="strong">{allocation.paymentNo}<br /><code>{allocation.paymentDocumentId}</code></td>
                <td>{formatDateTime(allocation.receivedAt)}</td>
                <td className="num">{rupiahAccountingMinor(allocation.amountMinor)}</td>
                <td>{allocation.allocationType}</td>
              </tr>)}</tbody></table>
          </TableScrollRegion>}
        </>}
      </aside>
    </div>}
  </section>;
}
