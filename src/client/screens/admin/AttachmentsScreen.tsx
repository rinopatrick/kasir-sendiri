import { useCallback, useEffect, useRef, useState } from 'react';
import { attachmentBytesUrl, readPaymentEvidenceReport, reviewAttachment, tombstoneAttachment } from '../../api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime, rupiahAccountingMinor } from '../../format.ts';
import { TableScrollRegion } from '../../TableScrollRegion.tsx';
import type {
  AttachmentEvidenceReportItem,
  AttachmentPaymentEvidenceReport,
  AuthMe,
  LocationRow,
} from '../../types.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';
import { deviceReferenceLabel, locationReferenceLabel, useIdentityCatalogs, userReferenceLabel } from './useIdentityCatalogs.ts';
import {
  attachmentReviewStateLabel,
  duplicateWarningsByAttachment,
  evidenceTargetLabel,
  paymentEvidenceAmountState,
  paymentEvidenceReportCounts,
  validateReviewSubmission,
  validateTombstoneSubmission,
  type ReviewDecision,
  type ReviewState,
} from './attachment-admin-model.ts';
export {
  attachmentReviewStateLabel,
  duplicateWarningsByAttachment,
  evidenceTargetLabel,
  paymentEvidenceAmountState,
  paymentEvidenceReportCounts,
  validateReviewSubmission,
  validateTombstoneSubmission,
} from './attachment-admin-model.ts';

function evidenceAmount(input: { amountMinor: string | null; amountUnknown: boolean; legacyAmountDisplay: string | null }): string {
  const state = paymentEvidenceAmountState(input);
  if (state.kind === 'exact') return rupiahAccountingMinor(state.amountMinor);
  if (state.kind === 'legacy') return `Tidak exact — bukti legacy ${state.legacyAmountDisplay}`;
  return 'Nominal exact tidak diketahui';
}

function shortSha(sha256: string): string {
  return sha256.length > 16 ? `${sha256.slice(0, 12)}…` : sha256;
}

export function AttachmentsScreen({ me, locations }: { me: AuthMe; locations: readonly LocationRow[] }) {
  const scopeKey = actorScopeKey(me);
  const catalogs = useIdentityCatalogs(me);
  const [report, setReport] = useState<AttachmentPaymentEvidenceReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locationFilter, setLocationFilter] = useState<string>('');
  const generationRef = useRef(0);
  const selectedRowButtonRef = useRef<HTMLButtonElement | null>(null);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();

  const canReview = hasPermission(me, 'attachment.review');
  const canTombstone = hasPermission(me, 'attachment.tombstone');
  const showLocationFilter = me.locationId === null && locations.length > 0;

  const load = useCallback(async (): Promise<void> => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setLoading(true);
    setError(null);
    try {
      const parsed = locationFilter.trim() === '' ? undefined : Number(locationFilter);
      const data = await readPaymentEvidenceReport(parsed === undefined ? {} : { locationId: parsed });
      if (generationRef.current !== generation) return;
      setReport(data);
      setSelectedId((current) => current !== null && data.unreviewedEvidence.some((item) => item.attachmentId === current) ? current : null);
    } catch (err) {
      if (generationRef.current !== generation) return;
      setError(humanizeApiError(err, 'Gagal memuat laporan bukti pembayaran.'));
    } finally {
      if (generationRef.current === generation) setLoading(false);
    }
    // locationFilter is read at invocation time; reload identity comes from scope/filter effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, locationFilter]);

  useEffect(() => {
    void load();
    // scopeKey is the explicit invalidation boundary for actor/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, locationFilter, load]);

  function selectEvidence(attachmentId: string): void {
    setSelectedId(attachmentId);
    focusDetailSoon();
  }

  const queue = report?.unreviewedEvidence ?? [];
  const selected = queue.find((item) => item.attachmentId === selectedId) ?? null;
  const duplicateWarnings = report === null ? new Map<string, { sha256: string; targetCount: number }>() : duplicateWarningsByAttachment(report);
  const counts = report === null ? null : paymentEvidenceReportCounts(report);

  async function afterMutation(): Promise<void> {
    await load();
  }

  return <section className="module-screen admin-screen">
    <h1>Bukti pembayaran</h1>
    <p className="admin-copy">Evidence foto untuk klaim pembayaran non-tunai. Status review adalah status evidence internal — bukan konfirmasi settlement bank/e-money dan bukan penilaian fraud. Byte bukti hanya tersaji lewat endpoint berizin yang teraudit.</p>
    {catalogs.error && <p className="error-banner" role="alert">{catalogs.error}</p>}
    {catalogs.unavailableExplanation && <p className="field-help">{catalogs.unavailableExplanation}</p>}

    <div className="admin-form attachment-report-controls" role="group" aria-label="Kontrol laporan bukti">
      <div className="admin-button-row">
        {showLocationFilter && <label>Lokasi
          <select value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)}>
            <option value="">semua lokasi dalam scope</option>
            {locations.filter((location) => location.id !== 0).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>}
        <button type="button" className="secondary-action" disabled={loading} onClick={() => { void load(); }}>
          {loading ? 'Memuat…' : 'Muat ulang laporan'}
        </button>
        {counts !== null && <p className="attachment-count-line" role="status">
          Antrean review {counts.unreviewed} · bukti belum ada {counts.missing} · grup duplikat {counts.duplicates} · pengecualian integritas {counts.integrity}
        </p>}
      </div>
    </div>

    {error && <p className="error-banner" role="alert">{error}</p>}
    {report === null && loading && <p className="loading" role="status">Memuat laporan bukti pembayaran…</p>}

    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading"><h2>Antrean review</h2>{loading && report !== null && <p className="loading" role="status">Menyegarkan…</p>}</div>
        {queue.length > 0 && <TableScrollRegion label="Antrean review bukti pembayaran"><table className="dense-table small">
          <thead><tr><th>Upload</th><th>Target</th><th>Nominal</th><th>State</th><th>Aksi</th></tr></thead>
          <tbody>{queue.map((item) => <tr key={item.attachmentId} className={item.attachmentId === selectedId ? 'admin-row-selected' : undefined}>
            <td>{formatDateTime(item.uploadedAt)}<br /><span className="muted">{userReferenceLabel(item.uploadedBy, catalogs.users)}</span></td>
            <td><img className="attachment-queue-thumb" src={attachmentBytesUrl(item.attachmentId)} alt="" loading="lazy" />{evidenceTargetLabel(item.target)}{item.duplicateAcrossTargets && <><br /><strong className="attachment-duplicate-flag">duplikat lintas target</strong></>}</td>
            <td className="num">{evidenceAmount(item.target)}</td>
            <td><code>{attachmentReviewStateLabel(item.reviewState as ReviewState)}</code></td>
            <td><button
              ref={item.attachmentId === selectedId ? selectedRowButtonRef : undefined}
              type="button"
              aria-label={`Review bukti ${item.attachmentId}`}
              onClick={() => selectEvidence(item.attachmentId)}
            >Review</button></td>
          </tr>)}</tbody>
        </table></TableScrollRegion>}
        {!loading && queue.length === 0 && report !== null && <p className="empty-state">Tidak ada bukti menunggu review pada scope lokasi ini.</p>}

        <section className="admin-subpanel" aria-labelledby="missing-evidence-title">
          <h2 id="missing-evidence-title">Bukti belum terlampir</h2>
          <p className="field-help">Alokasi non-tunai tanpa attachment aktif. Ini pengecualian operasional untuk ditindaklanjuti — bukan indikasi fraud dan bukan kegagalan settlement.</p>
          {(report?.missingPaymentEvidence.length ?? 0) > 0 && <TableScrollRegion label="Daftar alokasi non-tunai tanpa bukti"><table className="dense-table small">
            <thead><tr><th>Waktu penjualan</th><th>Dokumen</th><th>Kanal</th><th>Nominal</th><th>Kasir</th><th>Lokasi</th></tr></thead>
            <tbody>{report?.missingPaymentEvidence.map((row) => <tr key={row.allocationId}>
              <td>{formatDateTime(row.saleCreatedAt)}</td>
              <td><code>{row.saleRef}</code><br /><span className="muted">alokasi {row.allocationId}</span></td>
              <td>{row.channelName ?? row.channelCode}</td>
              <td className="num">{evidenceAmount(row)}</td>
              <td>{userReferenceLabel(row.actorUserId, catalogs.users)}<br /><span className="muted">{deviceReferenceLabel(row.deviceId, catalogs.devices)}</span></td>
              <td>{locationReferenceLabel(row.locationId, locations)}</td>
            </tr>)}</tbody>
          </table></TableScrollRegion>}
          {report !== null && report.missingPaymentEvidence.length === 0 && <p className="empty-state">Semua alokasi non-tunai pada scope ini punya attachment aktif.</p>}
        </section>

        <section className="admin-subpanel" aria-labelledby="duplicate-blob-title">
          <h2 id="duplicate-blob-title">Penggunaan blob duplikat</h2>
          <p className="field-help">Byte identik terhubung ke lebih dari satu target. Sinyal investigasi saja — dokumen tidak diblokir dan tidak ada verdict otomatis.</p>
          {(report?.duplicateBlobUsage.length ?? 0) > 0 && <TableScrollRegion label="Daftar penggunaan blob duplikat"><table className="dense-table small">
            <thead><tr><th>SHA-256</th><th>Ukuran</th><th>Jumlah target</th><th>Attachment</th></tr></thead>
            <tbody>{report?.duplicateBlobUsage.map((group) => <tr key={group.sha256}>
              <td><code>{shortSha(group.sha256)}</code></td>
              <td className="num">{group.byteSize} B</td>
              <td className="num">{group.targetCount}</td>
              <td>{group.attachments.map((item) => <span key={item.attachmentId}><code>{item.attachmentId}</code>{queue.some((queued) => queued.attachmentId === item.attachmentId)
                ? <> <button type="button" className="secondary-action" aria-label={`Review attachment duplikat ${item.attachmentId}`} onClick={() => selectEvidence(item.attachmentId)}>review</button></>
                : null}<br /></span>)}</td>
            </tr>)}</tbody>
          </table></TableScrollRegion>}
          {report !== null && report.duplicateBlobUsage.length === 0 && <p className="empty-state">Tidak ada blob yang dipakai lintas target pada scope ini.</p>}
        </section>

        <section className="admin-subpanel" aria-labelledby="integrity-exception-title">
          <h2 id="integrity-exception-title">Pengecualian integritas penyimpanan</h2>
          <p className="field-help">Kegagalan verifikasi byte tercatat fail-closed. Daftar ini metadata saja — byte tidak diekspos lewat laporan.</p>
          {(report?.integrityExceptions.length ?? 0) > 0 && <TableScrollRegion label="Daftar pengecualian integritas penyimpanan"><table className="dense-table small">
            <thead><tr><th>Waktu</th><th>Event</th><th>Attachment</th><th>Alasan</th><th>Actor</th></tr></thead>
            <tbody>{report?.integrityExceptions.map((row) => <tr key={row.eventId}>
              <td>{formatDateTime(row.occurredAt)}</td>
              <td><code>{row.eventType}</code></td>
              <td><code>{row.attachmentId}</code><br /><span className="muted">{row.status} / {row.reviewState}</span></td>
              <td><code>{row.integrityReason}</code></td>
              <td>{row.actorUserId === null ? '—' : userReferenceLabel(row.actorUserId, catalogs.users)}</td>
            </tr>)}</tbody>
          </table></TableScrollRegion>}
          {report !== null && report.integrityExceptions.length === 0 && <p className="empty-state">Tidak ada pengecualian integritas tercatat pada scope ini.</p>}
        </section>
      </div>

      <aside className="admin-detail-panel" aria-label="Detail bukti pembayaran">
        {selected === null ? <p className="empty-state">Pilih bukti dari antrean review untuk melihat byte, target, dan tindakan review.</p> : <EvidenceDetail
          key={selected.attachmentId}
          item={selected}
          me={me}
          locations={locations}
          catalogs={catalogs}
          duplicateWarning={duplicateWarnings.get(selected.attachmentId) ?? null}
          canReview={canReview}
          canTombstone={canTombstone}
          headingRef={detailHeadingRef}
          onMutated={afterMutation}
          onBackToRow={() => selectedRowButtonRef.current?.focus()}
        />}
      </aside>
    </div>
  </section>;
}

function EvidenceDetail({ item, me, locations, catalogs, duplicateWarning, canReview, canTombstone, headingRef, onMutated, onBackToRow }: {
  item: AttachmentEvidenceReportItem;
  me: AuthMe;
  locations: readonly LocationRow[];
  catalogs: ReturnType<typeof useIdentityCatalogs>;
  duplicateWarning: { sha256: string; targetCount: number } | null;
  canReview: boolean;
  canTombstone: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onMutated: () => Promise<void>;
  onBackToRow: () => void;
}) {
  const [decision, setDecision] = useState<ReviewDecision>('accepted_as_evidence');
  const [reason, setReason] = useState('');
  const [tombstoneReason, setTombstoneReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [byteFailed, setByteFailed] = useState(false);

  async function submitReview(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const validation = validateReviewSubmission(decision, reason);
    if (!validation.ok) {
      setFormError(validation.error ?? 'Input review tidak valid.');
      return;
    }
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      await reviewAttachment(item.attachmentId, {
        idempotencyKey: crypto.randomUUID(),
        decision,
        ...(reason.trim() === '' ? {} : { reason: reason.trim() }),
      }, { csrfToken: me.csrfToken });
      setNotice(`Review tersimpan sebagai ${decision}. Status ini evidence internal, bukan konfirmasi settlement.`);
      await onMutated();
    } catch (err) {
      setFormError(humanizeApiError(err, 'Review gagal disimpan. Tidak ada perubahan yang diasumsikan.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitTombstone(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const validation = validateTombstoneSubmission(tombstoneReason);
    if (!validation.ok) {
      setFormError(validation.error ?? 'Input tombstone tidak valid.');
      return;
    }
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      await tombstoneAttachment(item.attachmentId, {
        idempotencyKey: crypto.randomUUID(),
        reason: tombstoneReason.trim(),
      }, { csrfToken: me.csrfToken });
      setNotice('Bukti sudah ditombstone. Byte tidak lagi tersaji untuk akses operasional biasa.');
      await onMutated();
    } catch (err) {
      setFormError(humanizeApiError(err, 'Tombstone gagal disimpan. Tidak ada perubahan yang diasumsikan.'));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h2 ref={headingRef} tabIndex={-1}>Bukti {item.attachmentId}</h2>
    <div className="admin-button-row"><button type="button" className="secondary-action" onClick={onBackToRow}>Kembali ke antrean</button></div>

    {duplicateWarning !== null && <p className="error-banner" role="alert">Byte identik juga terhubung ke {duplicateWarning.targetCount} target berbeda. Periksa kesesuaian evidence per target sebelum menerima; duplikat bukan verdict otomatis.</p>}

    <section className="admin-subpanel" aria-labelledby="evidence-bytes-title">
      <h3 id="evidence-bytes-title">Byte bukti</h3>
      {byteFailed
        ? <p className="error-banner" role="alert">Byte bukti tidak tersaji — blob mungkin hilang, rusak, atau dikarantina. Cek pengecualian integritas; jangan asumsikan isi bukti.</p>
        : <img
            className="attachment-evidence-image"
            src={attachmentBytesUrl(item.attachmentId)}
            alt={`Foto bukti pembayaran untuk ${evidenceTargetLabel(item.target)}`}
            onError={() => setByteFailed(true)}
          />}
      <p className="field-help">Disajikan lewat endpoint berizin dan teraudit. <a href={attachmentBytesUrl(item.attachmentId)} target="_blank" rel="noreferrer">Buka byte di tab baru</a></p>
    </section>

    <dl className="admin-summary">
      <div><dt>Target</dt><dd>{evidenceTargetLabel(item.target)}</dd></div>
      <div><dt>Nominal klaim</dt><dd>{evidenceAmount(item.target)}</dd></div>
      <div><dt>Review state</dt><dd><code>{attachmentReviewStateLabel(item.reviewState as ReviewState)}</code></dd></div>
      <div><dt>Diupload oleh</dt><dd>{userReferenceLabel(item.uploadedBy, catalogs.users)}</dd></div>
      <div><dt>Perangkat upload</dt><dd>{item.uploadedDeviceId === null ? '—' : deviceReferenceLabel(item.uploadedDeviceId, catalogs.devices)}</dd></div>
      <div><dt>Waktu upload</dt><dd>{formatDateTime(item.uploadedAt)}</dd></div>
      <div><dt>Lokasi</dt><dd>{locationReferenceLabel(item.locationId, locations)}</dd></div>
      <div><dt>Sumber capture</dt><dd><code>{item.captureSource}</code></dd></div>
      <div><dt>SHA-256</dt><dd><code>{shortSha(item.sha256)}</code></dd></div>
      <div><dt>Ukuran</dt><dd>{item.byteSize} B · {item.mimeType}</dd></div>
    </dl>

    {canReview && <form className="admin-form" onSubmit={submitReview} aria-labelledby="evidence-review-title">
      <h3 id="evidence-review-title">Keputusan review evidence</h3>
      <p className="field-help">State evidence internal saja. Penerimaan evidence bukan konfirmasi settlement bank/e-money dan bukan verifikasi pembayaran.</p>
      <div className="admin-field-grid">
        <label>Keputusan
          <select value={decision} onChange={(event) => setDecision(event.target.value as ReviewDecision)}>
            <option value="accepted_as_evidence">accepted_as_evidence</option>
            <option value="needs_replacement">needs_replacement</option>
            <option value="rejected">rejected</option>
          </select>
        </label>
        <label>Alasan / catatan
          <input value={reason} maxLength={500} autoComplete="off" onChange={(event) => setReason(event.target.value)} aria-describedby="evidence-reason-help" />
        </label>
      </div>
      <p className="field-help" id="evidence-reason-help">Wajib untuk needs_replacement dan rejected; opsional sebagai catatan untuk accepted_as_evidence.</p>
      <div className="admin-button-row">
        <button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan review'}</button>
      </div>
    </form>}
    {!canReview && <p className="field-help">Akun ini tidak punya <code>attachment.review</code>; keputusan review disembunyikan dan server tetap menolak tanpa izin exact.</p>}

    {canTombstone && <form className="admin-form" onSubmit={submitTombstone} aria-labelledby="evidence-tombstone-title">
      <h3 id="evidence-tombstone-title">Tombstone bukti</h3>
      <p className="field-help">Untuk penanganan data sensitif/keamanan. Byte berhenti tersaji untuk akses operasional biasa; baris dan jejak audit tetap ada. Wajib alasan investigasi.</p>
      <div className="admin-field-grid">
        <label>Alasan tombstone
          <input value={tombstoneReason} maxLength={500} autoComplete="off" onChange={(event) => setTombstoneReason(event.target.value)} />
        </label>
      </div>
      <div className="admin-button-row">
        <button type="submit" className="secondary-action" disabled={busy}>{busy ? 'Memproses…' : 'Tombstone bukti'}</button>
      </div>
    </form>}

    {formError && <p className="error-banner" role="alert">{formError}</p>}
    {notice && <p className="success-banner" role="status">{notice}</p>}
  </>;
}
