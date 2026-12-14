import { useCallback, useEffect, useRef, useState } from 'react';
import { actorScopeKey, hasPermission, humanizeApiError } from '../auth.ts';
import { fetchFraudFindings, fetchFraudHealth, postFraudFindingReview, postFraudScan, type FraudFinding, type FraudHealth } from '../fraud-api.ts';
import { formatDateTime, rupiahAccountingMinor } from '../format.ts';
import { TableScrollRegion } from '../TableScrollRegion.tsx';
import type { AuthMe } from '../types.ts';

function valueText(value: string | null, kind: string | null): string {
  if (value === null) return '—';
  if (kind === 'money_minor') {
    try {
      return rupiahAccountingMinor(value);
    } catch {
      return `${value} minor`;
    }
  }
  if (kind === 'percent') return `${value}%`;
  if (kind === 'duration_ms') return `${value} ms`;
  return value;
}

function dispositionText(disposition: string): string {
  if (disposition === 'acknowledged' || disposition === 'reviewed') return 'reviewed';
  if (disposition === 'explained' || disposition === 'false-positive') return 'false-positive';
  return disposition;
}

function healthExplanation(health: FraudHealth | null): string {
  if (health === null) return 'Status scan belum dimuat.';
  if (health.state === 'never_run') return 'Belum ada scan fraud yang tercatat.';
  if (health.state === 'healthy') return 'Scan terakhir selesai dan coverage evidence terbaca.';
  if (health.state === 'failed') return 'Scan terakhir gagal; lihat ringkasan error sebelum memakai temuan.';
  return 'Scan terakhir sudah kedaluwarsa atau belum pernah berhasil; jalankan scan manual untuk evidence terbaru.';
}

export function FraudScreen({ me }: { me: AuthMe }) {
  const scopeKey = actorScopeKey(me);
  const [health, setHealth] = useState<FraudHealth | null>(null);
  const [findings, setFindings] = useState<FraudFinding[]>([]);
  const [selectedFindingId, setSelectedFindingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreFindings, setHasMoreFindings] = useState(false);
  const [unreviewedOnly, setUnreviewedOnly] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reviewDisposition, setReviewDisposition] = useState<'reviewed' | 'false-positive' | 'escalated'>('reviewed');
  const [reviewReason, setReviewReason] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const selectedRowButtonRef = useRef<HTMLButtonElement | null>(null);
  const canScan = hasPermission(me, 'fraud.scan');
  const canReview = hasPermission(me, 'fraud.review');

  const load = useCallback(async (targetCount = 100) => {
    setLoading(true);
    try {
      const [nextHealth, firstPage] = await Promise.all([fetchFraudHealth(), fetchFraudFindings({ limit: 100, unreviewed: unreviewedOnly })]);
      const accumulated = [...firstPage.findings];
      let cursor = firstPage.nextCursor;
      let hasMore = firstPage.hasMore;
      while (accumulated.length < targetCount && cursor !== null && hasMore) {
        const page = await fetchFraudFindings({ limit: 100, cursor, unreviewed: unreviewedOnly });
        const seen = new Set(accumulated.map((finding) => finding.id));
        accumulated.push(...page.findings.filter((finding) => !seen.has(finding.id)));
        cursor = page.nextCursor;
        hasMore = page.hasMore;
      }
      setHealth(nextHealth);
      setFindings(accumulated);
      setNextCursor(cursor);
      setHasMoreFindings(hasMore);
      setSelectedFindingId((current) => current !== null && accumulated.some((finding) => finding.id === current) ? current : null);
      setError(null);
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal memuat permukaan fraud.'));
    } finally {
      setLoading(false);
    }
  }, [unreviewedOnly]);

  useEffect(() => {
    void load();
  }, [scopeKey, load]);

  async function runScan(): Promise<void> {
    setScanning(true);
    setScanMessage(null);
    setError(null);
    try {
      const result = await postFraudScan(me.csrfToken);
      setScanMessage(`Scan manual selesai: coverage ${result.coverage}, ${result.insertedFindings} finding baru, ${result.duplicateFindings} duplicate terdedup.`);
      await load(findings.length);
    } catch (err) {
      setError(humanizeApiError(err, 'Scan manual fraud gagal.'));
    } finally {
      setScanning(false);
    }
  }

  async function loadMoreFindings(): Promise<void> {
    if (nextCursor === null) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await fetchFraudFindings({ limit: 100, cursor: nextCursor, unreviewed: unreviewedOnly });
      setFindings((current) => {
        const seen = new Set(current.map((finding) => finding.id));
        return [...current, ...page.findings.filter((finding) => !seen.has(finding.id))];
      });
      setNextCursor(page.nextCursor);
      setHasMoreFindings(page.hasMore);
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal memuat halaman temuan berikutnya.'));
    } finally {
      setLoadingMore(false);
    }
  }

  function selectFinding(findingId: number): void {
    setSelectedFindingId(findingId);
    setReviewDisposition('reviewed');
    setReviewReason('');
    setReviewMessage(null);
    window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
  }

  async function submitReview(): Promise<void> {
    if (selectedFinding === null) return;
    setReviewBusy(true);
    setReviewMessage(null);
    setError(null);
    try {
      const result = await postFraudFindingReview(me.csrfToken, selectedFinding.id, {
        expectedPreviousReviewId: selectedFinding.latestReview?.id ?? null,
        disposition: reviewDisposition,
        reason: reviewReason,
      });
      setReviewMessage(`Disposition ${result.disposition} tersimpan sebagai review immutable #${result.reviewId}; audit event #${result.auditEventId} tercatat.`);
      setReviewReason('');
      await load(findings.length);
    } catch (err) {
      setError(humanizeApiError(err, 'Review fraud gagal disimpan.'));
    } finally {
      setReviewBusy(false);
    }
  }

  const selectedFinding = findings.find((finding) => finding.id === selectedFindingId) ?? null;

  return <section className="module-screen admin-screen">
    <h1>Fraud</h1>
    <p className="admin-copy">Permukaan investigasi fraud membaca scan health dan finding immutable dari scanner anti-fraud. Scan manual diautentikasi; dokumen sumber tidak diubah dari layar ini.</p>

    <section className="admin-subpanel" aria-labelledby="fraud-health-title">
      <div className="admin-section-heading"><h2 id="fraud-health-title">Kesehatan scan</h2>{loading && <p className="loading" role="status">Memuat fraud…</p>}</div>
      {health !== null && <dl className="admin-summary">
        <div><dt>State</dt><dd><code>{health.state}</code></dd></div>
        <div><dt>Coverage</dt><dd><code>{health.coverage ?? '—'}</code></dd></div>
        <div><dt>Scan terakhir</dt><dd>{health.lastScanRunId === null ? '—' : `#${health.lastScanRunId}`}</dd></div>
        <div><dt>Status terakhir</dt><dd><code>{health.lastScanStatus ?? '—'}</code></dd></div>
        <div><dt>Mulai</dt><dd>{health.lastScanStartedAt === null ? '—' : formatDateTime(health.lastScanStartedAt)}</dd></div>
        <div><dt>Selesai</dt><dd>{health.lastScanCompletedAt === null ? '—' : formatDateTime(health.lastScanCompletedAt)}</dd></div>
      </dl>}
      <p className="field-help">{healthExplanation(health)}</p>
      {health?.errorSummary && <p className="error-banner" role="alert">{health.errorSummary}</p>}
      <div className="admin-button-row">
        <button type="button" disabled={!canScan || scanning || loading} onClick={() => void runScan()}>{scanning ? 'Menjalankan scan…' : 'Jalankan scan manual'}</button>
        <button type="button" className="secondary-action" disabled={loading || scanning} onClick={() => void load()}>Muat ulang</button>
      </div>
      {!canScan && <p className="field-help">Akun ini dapat membaca fraud tetapi tidak memiliki izin <code>fraud.scan</code> untuk scan manual.</p>}
      {scanMessage && <p className="success-banner" role="status">{scanMessage}</p>}
    </section>

    {error && <p className="error-banner" role="alert">{error}</p>}

    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading"><h2>Temuan fraud</h2>{loading && <p className="loading" role="status">Memuat temuan…</p>}</div>
        <label className="admin-check-inline"><input type="checkbox" checked={unreviewedOnly} disabled={loading || loadingMore} onChange={(event) => setUnreviewedOnly(event.target.checked)} /> Hanya belum direview</label>
        {findings.length > 0 && <TableScrollRegion label="Daftar temuan fraud"><table className="dense-table small">
          <thead><tr><th>ID</th><th>Severity</th><th>Rule</th><th>Nilai observasi</th><th>Threshold</th><th>Window</th><th>Sumber</th><th>Review</th><th>Aksi</th></tr></thead>
          <tbody>{findings.map((finding) => <tr key={finding.id} className={finding.id === selectedFindingId ? 'admin-row-selected' : undefined}>
            <td className="num">{finding.id}</td>
            <td><code>{finding.severity}</code></td>
            <td><code>{finding.ruleId}</code></td>
            <td>{valueText(finding.observedValue, finding.observedKind)}</td>
            <td>{valueText(finding.thresholdValue, finding.thresholdKind)}</td>
            <td>{formatDateTime(finding.windowStart)} → {formatDateTime(finding.windowEnd)}</td>
            <td className="num">{finding.sources.length}</td>
            <td>{finding.latestReview === null ? 'Belum direview' : dispositionText(finding.latestReview.disposition)}</td>
            <td><button
              ref={finding.id === selectedFindingId ? selectedRowButtonRef : undefined}
              type="button"
              aria-label={`Buka detail temuan fraud ${finding.id}`}
              onClick={() => selectFinding(finding.id)}
            >Detail</button></td>
          </tr>)}</tbody>
        </table></TableScrollRegion>}
        {!loading && findings.length === 0 && !error && <p className="empty-state">{unreviewedOnly ? 'Tidak ada temuan fraud yang belum direview pada scope akun ini.' : 'Tidak ada temuan fraud pada scope akun ini.'}</p>}
        {hasMoreFindings && <div className="admin-button-row"><button type="button" className="secondary-action" disabled={loadingMore || loading || nextCursor === null} onClick={() => void loadMoreFindings()}>{loadingMore ? 'Memuat halaman berikutnya…' : 'Muat 100 temuan berikutnya'}</button></div>}
        {!hasMoreFindings && findings.length > 0 && <p className="field-help">Seluruh temuan fraud dalam filter ini sudah terjangkau.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail temuan fraud">
        {selectedFinding === null ? <p className="empty-state">Pilih temuan fraud untuk melihat window, evidence source, dan review terakhir.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Temuan fraud #{selectedFinding.id}</h2>
          <div className="admin-button-row"><button type="button" className="secondary-action" onClick={() => selectedRowButtonRef.current?.focus()}>Kembali ke baris tabel</button></div>
          <dl className="admin-summary">
            <div><dt>Rule</dt><dd><code>{selectedFinding.ruleId}</code> v{selectedFinding.ruleVersion}</dd></div>
            <div><dt>Severity</dt><dd><code>{selectedFinding.severity}</code></dd></div>
            <div><dt>Coverage</dt><dd><code>{selectedFinding.coverage}</code></dd></div>
            <div><dt>Observed</dt><dd>{valueText(selectedFinding.observedValue, selectedFinding.observedKind)}</dd></div>
            <div><dt>Threshold</dt><dd>{valueText(selectedFinding.thresholdValue, selectedFinding.thresholdKind)}</dd></div>
            <div><dt>Window</dt><dd>{formatDateTime(selectedFinding.windowStart)} → {formatDateTime(selectedFinding.windowEnd)}</dd></div>
            <div><dt>Pertama diamati</dt><dd>{formatDateTime(selectedFinding.firstObservedAt)}</dd></div>
            <div><dt>Terdeteksi</dt><dd>{formatDateTime(selectedFinding.detectedAt)}</dd></div>
            <div><dt>Lokasi</dt><dd>{selectedFinding.scopeLocationId === null ? 'global' : `lokasi ID ${selectedFinding.scopeLocationId}`}</dd></div>
            <div><dt>Actor scope</dt><dd>{selectedFinding.scopeActorUserId ?? '—'}</dd></div>
          </dl>
          <section className="admin-subpanel" aria-labelledby="fraud-sources-title">
            <h3 id="fraud-sources-title">Evidence source</h3>
            <ul className="fraud-source-list">{selectedFinding.sources.slice(0, 12).map((source) => <li key={`${source.sourceType}-${source.sourceId}-${source.sourceRole}`}>
              <code>{source.sourceType}</code>
              <code>{source.sourceId}</code>
              <span>— {source.sourceRole}</span>
            </li>)}</ul>
            {selectedFinding.sources.length > 12 && <p className="field-help">{selectedFinding.sources.length - 12} source tambahan tidak ditampilkan ringkas.</p>}
          </section>
          <section className="admin-subpanel" aria-labelledby="fraud-review-title">
            <h3 id="fraud-review-title">Review terakhir</h3>
            {selectedFinding.latestReview === null ? <p className="empty-state">Belum direview.</p> : <dl className="admin-summary">
              <div><dt>Disposition</dt><dd>{dispositionText(selectedFinding.latestReview.disposition)}</dd></div>
              <div><dt>Reviewer</dt><dd>{selectedFinding.latestReview.reviewerUserId}</dd></div>
              <div><dt>Waktu</dt><dd>{formatDateTime(selectedFinding.latestReview.reviewedAt)}</dd></div>
              <div><dt>Alasan</dt><dd>{selectedFinding.latestReview.reason}</dd></div>
            </dl>}
            {canReview ? <form className="admin-form" onSubmit={(event) => { event.preventDefault(); void submitReview(); }}>
              <label>Disposition review
                <select aria-label="Disposition review" value={reviewDisposition} disabled={reviewBusy} onChange={(event) => setReviewDisposition(event.target.value as 'reviewed' | 'false-positive' | 'escalated')}>
                  <option value="reviewed">reviewed</option>
                  <option value="false-positive">false-positive</option>
                  <option value="escalated">escalated</option>
                </select>
              </label>
              <label>Alasan review
                <textarea aria-label="Alasan review" rows={3} maxLength={500} required value={reviewReason} disabled={reviewBusy} onChange={(event) => setReviewReason(event.target.value)} />
              </label>
              <div className="admin-button-row"><button type="submit" disabled={reviewBusy || reviewReason.trim() === ''}>{reviewBusy ? 'Menyimpan review…' : 'Simpan disposition'}</button></div>
              <p className="field-help">Review ditambahkan sebagai event immutable dengan optimistic concurrency terhadap review terakhir; temuan sumber tidak dimutasi.</p>
            </form> : <p className="field-help">Akun ini tidak memiliki izin <code>fraud.review</code>.</p>}
            {reviewMessage && <p className="success-banner" role="status">{reviewMessage}</p>}
          </section>
        </>}
      </aside>
    </div>
  </section>;
}
