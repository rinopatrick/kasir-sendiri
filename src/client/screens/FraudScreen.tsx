import { useCallback, useEffect, useRef, useState } from 'react';
import { actorScopeKey, hasPermission, humanizeApiError } from '../auth.ts';
import { fetchFraudFindings, fetchFraudHealth, postFraudScan, type FraudFinding, type FraudHealth } from '../fraud-api.ts';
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
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const selectedRowButtonRef = useRef<HTMLButtonElement | null>(null);
  const canScan = hasPermission(me, 'fraud.scan');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextHealth, nextFindings] = await Promise.all([fetchFraudHealth(), fetchFraudFindings()]);
      setHealth(nextHealth);
      setFindings(nextFindings);
      setSelectedFindingId((current) => current !== null && nextFindings.some((finding) => finding.id === current) ? current : null);
      setError(null);
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal memuat permukaan fraud.'));
    } finally {
      setLoading(false);
    }
  }, []);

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
      await load();
    } catch (err) {
      setError(humanizeApiError(err, 'Scan manual fraud gagal.'));
    } finally {
      setScanning(false);
    }
  }

  function selectFinding(findingId: number): void {
    setSelectedFindingId(findingId);
    window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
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
            <td>{finding.latestReview === null ? 'Belum direview' : finding.latestReview.disposition}</td>
            <td><button
              ref={finding.id === selectedFindingId ? selectedRowButtonRef : undefined}
              type="button"
              aria-label={`Buka detail temuan fraud ${finding.id}`}
              onClick={() => selectFinding(finding.id)}
            >Detail</button></td>
          </tr>)}</tbody>
        </table></TableScrollRegion>}
        {!loading && findings.length === 0 && !error && <p className="empty-state">Tidak ada temuan fraud pada scope akun ini.</p>}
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
            <ul>{selectedFinding.sources.slice(0, 12).map((source) => <li key={`${source.sourceType}-${source.sourceId}-${source.sourceRole}`}>
              <code>{source.sourceType}</code> <code>{source.sourceId}</code> — {source.sourceRole}
            </li>)}</ul>
            {selectedFinding.sources.length > 12 && <p className="field-help">{selectedFinding.sources.length - 12} source tambahan tidak ditampilkan ringkas.</p>}
          </section>
          <section className="admin-subpanel" aria-labelledby="fraud-review-title">
            <h3 id="fraud-review-title">Review terakhir</h3>
            {selectedFinding.latestReview === null ? <p className="empty-state">Belum direview.</p> : <dl className="admin-summary">
              <div><dt>Disposition</dt><dd>{selectedFinding.latestReview.disposition}</dd></div>
              <div><dt>Reviewer</dt><dd>{selectedFinding.latestReview.reviewerUserId}</dd></div>
              <div><dt>Waktu</dt><dd>{formatDateTime(selectedFinding.latestReview.reviewedAt)}</dd></div>
              <div><dt>Alasan</dt><dd>{selectedFinding.latestReview.reason}</dd></div>
            </dl>}
          </section>
        </>}
      </aside>
    </div>
  </section>;
}
