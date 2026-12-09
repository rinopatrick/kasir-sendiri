import { useEffect, useMemo, useState } from 'react';
import { addFraudFindingReview, activateFraudPolicyVersion, createFraudPolicyVersion, getFraudDigest, getFraudFinding, getFraudHealth, getFraudPolicy, listFraudFindings, runManualFraudScan, type FraudDigest, type FraudFindingDetail, type FraudFindingFilter, type FraudFindingListItem, type FraudHealth, type FraudPolicyResponse, type FraudReviewDisposition } from '../../fraud-api.ts';
import { formatDateTime, rupiahExactMinor } from '../../format.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import type { AuthMe, LocationRow } from '../../types.ts';
import { digestCoverageCopy, digestZeroStateCopy, emptyFraudFindingFilterDraft, fraudCoverageLabel, fraudExactValueLabel, fraudFilterDraftFromSearch, fraudFindingDetailViewModel, fraudHealthCopy, fraudPolicyActivationSubmission, fraudPolicyErrorCopy, fraudReviewDispositionLabel, fraudReviewErrorCopy, fraudReviewSubmission, fraudSeverityLabel, groupFraudFindings, serializeFraudFindingFilterDraft, type FraudFindingFilterDraft } from './fraud-model.ts';
import { deviceReferenceLabel, locationReferenceLabel, useIdentityCatalogs, userReferenceLabel } from './useIdentityCatalogs.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';

const POLL_MS = 60000;
const LIMIT = 50;
const focusId = (search: string) => {
  const raw = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('focus');
  return raw !== null && /^\d+$/u.test(raw) && Number(raw) > 0 ? Number(raw) : null;
};
const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const costRule = (ruleId: string) => ruleId === 'af02.low_margin' || ruleId === 'af02.margin_below_cost';
const costObserved = (ruleId: string, kind: string) => costRule(ruleId) || (ruleId === 'af03.adjustment_frequency_or_value' && kind === 'money_minor');
const criticalLabel = (response: { items: readonly unknown[]; nextCursor: string | null; summary?: { criticalOpen?: number } }) => typeof response.summary?.criticalOpen === 'number' ? `${response.summary.criticalOpen} kritis` : response.nextCursor !== null ? `≥${response.items.length} kritis` : `${response.items.length} kritis`;
const ruleLabel = (ruleId: string) => ({
  'af01.cash_variance': 'Selisih kas sesi', 'af01.repeated_cash_variance': 'Selisih kas berulang', 'af01.long_open_session': 'Sesi kas terbuka lama',
  'af02.line_reduction_percent': 'Penurunan harga baris', 'af02.margin_below_cost': 'Margin di bawah HPP', 'af02.low_margin': 'Margin rendah', 'af02.override_count_or_reduction': 'Override/pengurangan berulang',
  'af03.rapid_reversal': 'Reversal cepat', 'af03.after_close_reversal': 'Reversal setelah tutup sesi', 'af03.reversal_frequency': 'Frekuensi reversal', 'af03.adjustment_frequency_or_value': 'Frekuensi/nilai adjustment',
  'af04.sensitive_change': 'Perubahan sensitif', 'af04.login_failure_burst': 'Burst kegagalan login', 'af04.approval_denied_burst': 'Burst penolakan approval', 'af04.clock_rollback': 'Rollback jam sistem',
  'af06.missing_reversal_original': 'Original reversal hilang', 'af06.reversal_inverse_mismatch': 'Inverse reversal tidak cocok', 'af06.multiple_reversals': 'Reversal ganda', 'af06.audit_payload_hash_mismatch': 'Hash payload audit tidak cocok', 'af06.cash_session_closure_inconsistent': 'Penutupan sesi kas tidak konsisten',
} as Record<string, string>)[ruleId] ?? ruleId;

export function FraudScreen({ me, locations, routeSearch }: { me: AuthMe; locations: readonly LocationRow[]; routeSearch: string }) {
  const scopeKey = actorScopeKey(me);
  const catalogs = useIdentityCatalogs(me);
  const canRead = hasPermission(me, 'fraud.read');
  const canReview = hasPermission(me, 'fraud.review');
  const canCost = hasPermission(me, 'inventory.cost.read');
  const canAudit = hasPermission(me, 'audit.read');
  const canApprovals = hasPermission(me, 'approval.read');
  const [draft, setDraft] = useState<FraudFindingFilterDraft>(() => fraudFilterDraftFromSearch(routeSearch));
  const [filter, setFilter] = useState<FraudFindingFilter>(() => {
    const serialized = serializeFraudFindingFilterDraft(fraudFilterDraftFromSearch(routeSearch));
    return serialized.ok ? serialized.filter : {};
  });
  const [filterError, setFilterError] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [items, setItems] = useState<FraudFindingListItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(() => focusId(routeSearch));
  const [detailState, setDetailState] = useState<{ id: number; detail: FraudFindingDetail } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReload, setDetailReload] = useState(0);
  const [health, setHealth] = useState<FraudHealth | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [digestDate, setDigestDate] = useState(yesterday);
  const [activeDigestDate, setActiveDigestDate] = useState(yesterday);
  const [digest, setDigest] = useState<FraudDigest | null>(null);
  const [digestError, setDigestError] = useState<string | null>(null);
  const [criticalBadge, setCriticalBadge] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanFrom, setScanFrom] = useState('');
  const [scanTo, setScanTo] = useState('');
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();

  useEffect(() => {
    const nextDraft = fraudFilterDraftFromSearch(routeSearch);
    setDraft(nextDraft);
    const serialized = serializeFraudFindingFilterDraft(nextDraft);
    if (serialized.ok) setFilter(serialized.filter);
    const focus = focusId(routeSearch);
    if (focus !== null) setSelectedId(focus);
  }, [routeSearch]);

  useEffect(() => {
    if (!canRead) return;
    let cancelled = false;
    setQueueLoading(true);
    listFraudFindings({ ...filter, ...(cursor === null ? {} : { cursor }), limit: LIMIT }).then((response) => {
      if (cancelled) return;
      setItems(response.items); setNextCursor(response.nextCursor); setCriticalBadge(criticalLabel(response)); setQueueError(null);
      setSelectedId((current) => current ?? response.items[0]?.id ?? null);
    }).catch((error) => { if (!cancelled) setQueueError(humanizeApiError(error, 'Gagal memuat antrean temuan anti-fraud.')); })
      .finally(() => { if (!cancelled) setQueueLoading(false); });
    return () => { cancelled = true; };
    // scopeKey intentionally invalidates actor/permission state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canRead, filter, cursor, reload]);

  useEffect(() => {
    if (!canRead || selectedId === null) { setDetailState(null); setDetailError(null); return; }
    let cancelled = false;
    getFraudFinding(selectedId).then((detail) => { if (!cancelled) { setDetailState({ id: selectedId, detail }); setDetailError(null); } })
      .catch((error) => { if (!cancelled) setDetailError(humanizeApiError(error, 'Detail temuan tidak dapat dimuat; ID di luar scope tidak diekspos.')); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canRead, selectedId, detailReload]);

  useEffect(() => {
    if (!canRead) return;
    let cancelled = false;
    getFraudHealth().then((value) => { if (!cancelled) { setHealth(value); setHealthError(null); } })
      .catch((error) => { if (!cancelled) setHealthError(humanizeApiError(error, 'Health scanner anti-fraud tidak dapat dimuat.')); });
    getFraudDigest(activeDigestDate).then((value) => { if (!cancelled) { setDigest(value); setDigestError(null); } })
      .catch((error) => { if (!cancelled) setDigestError(humanizeApiError(error, 'Digest anti-fraud tidak dapat dimuat.')); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canRead, activeDigestDate, reload]);

  useEffect(() => {
    if (!canRead) return;
    let cancelled = false;
    const poll = () => listFraudFindings({ severity: 'critical', limit: 1 }).then((response) => { if (!cancelled) setCriticalBadge(criticalLabel(response)); }).catch(() => undefined);
    void poll();
    const interval = window.setInterval(() => { void poll(); }, POLL_MS);
    return () => { cancelled = true; window.clearInterval(interval); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canRead]);

  const groups = useMemo(() => groupFraudFindings(items), [items]);
  const detail = detailState?.id === selectedId ? detailState.detail : null;
  const view = detail === null ? null : fraudFindingDetailViewModel(detail, { canReadCost: canCost, canReadAudit: canAudit, canReadApprovals: canApprovals });
  const patchDraft = (patch: Partial<FraudFindingFilterDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const choose = (id: number) => { setSelectedId(id); setNotice(null); focusDetailSoon(); };

  function applyFilter() {
    const serialized = serializeFraudFindingFilterDraft(draft);
    if (!serialized.ok) { setFilterError(serialized.error); return; }
    setFilterError(null); setCursor(null); setCursorStack([]); setFilter(serialized.filter); setReload((n) => n + 1);
  }
  function resetFilter() {
    setDraft(emptyFraudFindingFilterDraft); setFilterError(null); setCursor(null); setCursorStack([]); setFilter({}); setReload((n) => n + 1);
  }
  function pageNext() { if (nextCursor !== null) { setCursorStack((stack) => [...stack, cursor ?? '']); setCursor(nextCursor); } }
  function pagePrevious() {
    setCursorStack((stack) => { const copy = [...stack]; const previous = copy.pop(); setCursor(previous === undefined || previous === '' ? null : previous); return copy; });
  }
  async function manualScan() {
    if ((scanFrom === '') !== (scanTo === '')) { setScanError('Tanggal awal dan akhir scan historis harus diisi bersamaan.'); return; }
    setScanBusy(true); setScanError(null);
    try {
      await runManualFraudScan(scanFrom === '' ? {} : { from: scanFrom, to: scanTo }, me.csrfToken);
      setNotice('Manual scan diterima server. Antrean, digest, dan health dimuat ulang; scan tetap bukan bukti final.'); setReload((n) => n + 1);
    } catch (error) { setScanError(humanizeApiError(error, 'Manual scan ditolak atau gagal dijalankan server.')); } finally { setScanBusy(false); }
  }

  if (!canRead) return <section className="module-screen admin-screen"><h1>Investigasi anti-fraud</h1><p className="admin-warning" role="alert">Akun ini tidak memiliki izin <code>fraud.read</code>. Data anti-fraud tidak diminta atau ditampilkan.</p></section>;

  return <section className="module-screen admin-screen fraud-screen">
    <div className="fraud-heading-row"><div><h1>Investigasi anti-fraud</h1><p className="admin-copy">Temuan anti-fraud adalah sinyal detektif untuk investigasi, bukan bukti final atau keputusan bersalah. Evidence append-only; review tidak mengubah dokumen sumber atau menghapus temuan.</p></div><output className="fraud-critical-badge" aria-live="polite" aria-label="Jumlah temuan kritis terbuka">{criticalBadge ?? 'kritis: memuat'}</output></div>
    {notice && <p className="success-banner" role="status">{notice}</p>}{queueError && <p className="error-banner" role="alert">{queueError}</p>}{filterError && <p className="error-banner" role="alert">{filterError}</p>}{catalogs.error && <p className="error-banner" role="alert">{catalogs.error}</p>}{catalogs.unavailableExplanation && <p className="field-help">{catalogs.unavailableExplanation}</p>}
    <section className="fraud-status-strip" aria-label="Status scanner anti-fraud"><div><h2>Health scanner</h2>{healthError && <p className="error-banner" role="alert">{healthError}</p>}{health && <><p className={health.healthy ? 'fraud-health-ok' : 'admin-warning'} role="status">{fraudHealthCopy(health.state)}</p><p className="muted">Scan terakhir #{health.lastScanRunId ?? '—'} · {health.lastScanStatus ?? '—'} · {health.lastScanCompletedAt === null ? 'belum selesai' : formatDateTime(health.lastScanCompletedAt)} · stale {health.staleAfterSeconds}s</p>{health.errorSummary && <p className="error-banner" role="alert">{health.errorSummary}</p>}</>}</div><form className="fraud-scan-form" onSubmit={(event) => { event.preventDefault(); void manualScan(); }}><label>Dari tanggal historis<input type="date" value={scanFrom} onChange={(event) => setScanFrom(event.target.value)} /></label><label>Sampai tanggal<input type="date" value={scanTo} onChange={(event) => setScanTo(event.target.value)} /></label><button type="submit" disabled={scanBusy}>{scanBusy ? 'Meminta scan…' : 'Jalankan scan manual'}</button>{scanError && <p className="error-banner" role="alert">{scanError}</p>}</form></section>
    <div className="fraud-layout"><div className="admin-list-panel">
      <section className="fraud-queue-panel" aria-labelledby="fraud-queue-title"><div className="admin-section-heading"><h2 id="fraud-queue-title">Inbox temuan</h2><button type="button" className="secondary-action" disabled={queueLoading} onClick={() => setReload((n) => n + 1)}>{queueLoading ? 'Memuat…' : 'Muat ulang'}</button></div>
        <form className="fraud-filter-form" onSubmit={(event) => { event.preventDefault(); applyFilter(); }}><label>Severity<select value={draft.severity} onChange={(event) => patchDraft({ severity: event.target.value })}><option value="">semua</option><option value="critical">critical</option><option value="warning">warning</option></select></label><label>Rule<input value={draft.ruleId} maxLength={500} autoComplete="off" onChange={(event) => patchDraft({ ruleId: event.target.value })} /></label><label>Actor user ID<input value={draft.actorUserId} maxLength={500} autoComplete="off" onChange={(event) => patchDraft({ actorUserId: event.target.value })} /></label><label>Lokasi<select value={draft.locationId} onChange={(event) => patchDraft({ locationId: event.target.value })}><option value="">semua dalam scope</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label><label>Device ID<input value={draft.deviceId} maxLength={500} autoComplete="off" onChange={(event) => patchDraft({ deviceId: event.target.value })} /></label><label>Tipe sumber<input value={draft.sourceType} maxLength={500} autoComplete="off" onChange={(event) => patchDraft({ sourceType: event.target.value })} /></label><label>ID sumber<input value={draft.sourceId} maxLength={500} autoComplete="off" onChange={(event) => patchDraft({ sourceId: event.target.value })} /></label><label>Tanggal<input type="date" value={draft.date} onChange={(event) => patchDraft({ date: event.target.value })} /></label><div className="admin-button-row"><button type="submit">Terapkan filter</button><button type="button" className="secondary-action" onClick={resetFilter}>Reset</button></div></form>
        {queueLoading && items.length === 0 && <p className="loading" role="status">Memuat inbox temuan anti-fraud…</p>}{!queueLoading && items.length === 0 && queueError === null && <p className="empty-state">Tidak ada temuan pada filter ini. Ini bukan klaim bebas fraud; periksa cakupan scanner dan digest.</p>}
        {groups.map((group) => <section key={group.key} className="fraud-group" aria-labelledby={`fraud-group-${group.key}`}><h3 id={`fraud-group-${group.key}`}>{group.day} · {fraudSeverityLabel(group.severity)} · {ruleLabel(group.ruleId)}</h3><div className="table-scroll" role="region" aria-label={`Temuan ${ruleLabel(group.ruleId)} ${group.day}`} tabIndex={0}><table className="dense-table small fraud-table"><thead><tr><th>Teramati</th><th>Actor/perangkat</th><th>Lokasi</th><th>Cakupan</th><th>Review</th><th>Aksi layar</th></tr></thead><tbody>{group.items.map((item) => <tr key={item.id} className={item.id === selectedId ? 'admin-row-selected' : undefined}><td><strong>{!canCost && costObserved(item.ruleId, item.observedKind) ? 'direndaksi — perlu inventory.cost.read' : fraudExactValueLabel(item.observedKind, item.observedValue)}</strong><br /><span className="muted">pertama {formatDateTime(item.firstObservedAt)}<br />terdeteksi {formatDateTime(item.detectedAt)}</span></td><td><code>{item.scopeActorUserId ?? '—'}</code><br /><code>{item.scopeDeviceId ?? '—'}</code></td><td>{locationReferenceLabel(item.scopeLocationId, locations)}</td><td>{fraudCoverageLabel(item.coverage)}</td><td>{item.latestReview == null ? 'open' : fraudReviewDispositionLabel(item.latestReview.disposition)}</td><td><button type="button" aria-label={`Buka detail temuan ${item.id}`} onClick={() => choose(item.id)}>Detail</button></td></tr>)}</tbody></table></div></section>)}
        <nav className="fraud-pagination" aria-label="Navigasi keyset inbox anti-fraud"><button type="button" className="secondary-action" disabled={cursorStack.length === 0 || queueLoading} onClick={pagePrevious}>Sebelumnya</button><button type="button" className="secondary-action" disabled={nextCursor === null || queueLoading} onClick={pageNext}>Kursor berikutnya</button><span className="muted">Pagination keyset; urutan stabil walau timestamp sama.</span></nav></section>
      <section className="fraud-digest-panel" aria-labelledby="fraud-digest-title"><div className="admin-section-heading"><h2 id="fraud-digest-title">Digest harian UTC</h2><form className="fraud-digest-date" onSubmit={(event) => { event.preventDefault(); setActiveDigestDate(digestDate); }}><label>Tanggal<input type="date" value={digestDate} onChange={(event) => setDigestDate(event.target.value)} /></label><button type="submit">Muat digest</button></form></div>{digestError && <p className="error-banner" role="alert">{digestError}</p>}{digest && <><p className={digest.completeness === 'complete' && digest.coverage === 'complete' ? 'fraud-health-ok' : 'admin-warning'} role="status">{digestCoverageCopy(digest)}</p><div className="fraud-digest-grid"><div><span>Total temuan</span><strong>{digest.totals.findings}</strong></div><div><span>Kritis</span><strong>{digest.totals.critical}</strong></div><div><span>Peringatan</span><strong>{digest.totals.warning}</strong></div><div><span>Klaim non-tunai</span><strong>{digest.nonCashClaims.rowCount}</strong><small>{rupiahExactMinor(digest.nonCashClaims.amountMinor)} · klaim eksternal belum terverifikasi</small></div></div>{digestZeroStateCopy(digest) !== null && <p className="empty-state">{digestZeroStateCopy(digest)}</p>}{digest.findings.length > 0 && <ol className="fraud-digest-list">{digest.findings.map((item) => <li key={item.id}><button type="button" onClick={() => choose(item.id)}>Temuan #{item.id}</button> <code>{item.ruleId}</code> · {fraudSeverityLabel(item.severity)} · pertama {formatDateTime(item.firstObservedAt)} · terdeteksi {formatDateTime(item.detectedAt)}</li>)}</ol>}</>}</section>
    </div>
    <aside className="admin-detail-panel fraud-detail-panel" aria-label="Detail temuan anti-fraud">{selectedId === null && <p className="empty-state">Pilih temuan untuk melihat evidence, cakupan, sumber, timeline audit, dan review append-only.</p>}{detailError && <p className="error-banner" role="alert">{detailError}</p>}{detail !== null && view !== null && <>
      <div className="admin-section-heading"><h2 ref={detailHeadingRef} tabIndex={-1}>Detail temuan #{detail.id}</h2><button type="button" className="secondary-action" onClick={() => setDetailReload((n) => n + 1)}>Muat ulang detail</button></div><p className="admin-warning">{view.detectiveCopy}</p><p className="field-help">{view.immutabilityCopy}</p>
      <dl className="admin-summary fraud-detail-summary"><div><dt>Rule</dt><dd>{ruleLabel(detail.ruleId)}<br /><code>{detail.ruleId} v{detail.ruleVersion}</code></dd></div><div><dt>Severity</dt><dd>{view.severityLabel}</dd></div><div><dt>Nilai teramati</dt><dd>{view.costEvidenceState === 'redacted' && costObserved(detail.ruleId, detail.observedKind) ? 'Direndaksi — memerlukan inventory.cost.read' : view.observedLabel}</dd></div><div><dt>Threshold exact</dt><dd>{view.costEvidenceState === 'redacted' && costObserved(detail.ruleId, detail.observedKind) ? 'Direndaksi — memerlukan inventory.cost.read' : view.thresholdLabel}</dd></div><div><dt>Window</dt><dd>{formatDateTime(detail.windowStart)} → {formatDateTime(detail.windowEnd)}</dd></div><div><dt>Cakupan</dt><dd>{view.coverageLabel}{detail.coverageReason != null && <><br />{detail.coverageReason}</>}</dd></div><div><dt>Policy</dt><dd>{view.policyVersionLabel}</dd></div><div><dt>Actor</dt><dd>{userReferenceLabel(detail.scopeActorUserId, catalogs.users)}</dd></div><div><dt>Perangkat</dt><dd>{deviceReferenceLabel(detail.scopeDeviceId, catalogs.devices)}</dd></div><div><dt>Lokasi</dt><dd>{locationReferenceLabel(detail.scopeLocationId, locations)}</dd></div><div><dt>Pertama teramati</dt><dd>{formatDateTime(detail.firstObservedAt)}</dd></div><div><dt>Terdeteksi</dt><dd>{formatDateTime(detail.detectedAt)}</dd></div><div><dt>Generation</dt><dd><code>{detail.generationId}</code></dd></div></dl>
      {view.costEvidenceState === 'redacted' && <p className="admin-warning">Evidence HPP/margin/estimated loss direndaksi karena akun tidak memiliki <code>inventory.cost.read</code> atau server menandai sumber cost sebagai redacted.</p>}
      <section className="admin-subpanel" aria-labelledby="fraud-evidence-title"><h3 id="fraud-evidence-title">Evidence sumber immutable</h3><ol className="fraud-evidence-list">{view.sources.map((source) => <li key={`${source.sourceType}-${source.sourceId}-${source.sourceRole}`}><code>{source.sourceType}</code> / <code>{source.sourceId}</code><br /><span className="muted">peran {source.sourceRole} · generation <code>{source.sourceGeneration}</code></span><br />{source.state === 'allowed' && source.href !== null ? <a href={source.href}>{source.linkLabel}</a> : source.state === 'allowed' ? <span>Detail sumber tidak punya route drilldown yang diizinkan untuk akun ini.</span> : <span className="fraud-redacted">{source.explanation}</span>}</li>)}</ol>{(detail.approvalRefs?.length ?? 0) > 0 && <ul className="fraud-evidence-list">{detail.approvalRefs?.map((approval) => <li key={approval.approvalId}>Approval <code>{approval.approvalId}</code> {approval.actionType && <code>{approval.actionType}</code>} · {approval.access === 'redacted' || !canApprovals ? 'direndaksi; approval.read diperlukan' : <a href={`#/approvals?focus=${encodeURIComponent(approval.approvalId)}`}>Buka approval</a>}</li>)}</ul>}</section>
      <section className="admin-subpanel" aria-labelledby="fraud-audit-title"><h3 id="fraud-audit-title">Timeline audit</h3>{view.auditAccessState === 'unavailable' && <p className="field-help">Raw audit drilldown tidak tersedia karena akun tidak memiliki <code>audit.read</code>.</p>}{view.auditAccessState === 'empty' && <p className="empty-state">Belum ada timeline audit yang dikembalikan server untuk temuan ini.</p>}{view.auditAccessState === 'visible' && <ol className="fraud-review-timeline">{detail.auditTimeline?.map((event) => <li key={event.id}><strong>{event.action}</strong> · {event.outcome} · {formatDateTime(event.occurredAt)} {event.actorUserId != null && <>· <code>{event.actorUserId}</code></>}</li>)}</ol>}{canAudit && <a href={`#/audit?objectType=${encodeURIComponent('fraud_finding')}&objectId=${encodeURIComponent(String(detail.id))}`}>Filter audit temuan ini</a>}</section>
      <section className="admin-subpanel" aria-labelledby="fraud-review-title"><h3 id="fraud-review-title">Review append-only</h3>{detail.reviews.length === 0 && <p className="empty-state">Belum ada review. Status temuan tetap open.</p>}{detail.reviews.length > 0 && <ol className="fraud-review-timeline">{detail.reviews.map((review) => <li key={review.id}><strong>#{review.id} · {fraudReviewDispositionLabel(review.disposition)}</strong><br />{review.reason}<br /><span className="muted">reviewer <code>{review.reviewerUserId}</code> · {formatDateTime(review.reviewedAt)} · previous review {review.previousReviewId ?? '—'}</span></li>)}</ol>}{canReview ? <ReviewForm key={`${detail.id}-${view.latestReviewId ?? 'none'}`} detail={detail} me={me} expectedPreviousReviewId={view.latestReviewId} onDone={() => { setNotice('Review tersimpan append-only. Temuan asli tetap terlihat historis dan tidak berubah.'); setDetailReload((n) => n + 1); setReload((n) => n + 1); }} /> : <p className="field-help">Anda dapat membaca temuan, tetapi review memerlukan izin <code>fraud.review</code>. Server tetap otoritas akhir.</p>}</section>
    </>}</aside></div>
    <PolicyPanel me={me} canManage={hasPermission(me, 'fraud.policy.manage')} />
  </section>;
}

function ReviewForm({ detail, me, expectedPreviousReviewId, onDone }: { detail: FraudFindingDetail; me: AuthMe; expectedPreviousReviewId: number | null; onDone: () => void }) {
  const [disposition, setDisposition] = useState<FraudReviewDisposition>('acknowledged');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    const submission = fraudReviewSubmission({ disposition, reason, expectedPreviousReviewId });
    if (!submission.ok) { setError(submission.error); return; }
    setBusy(true); setError(null);
    try { await addFraudFindingReview(detail.id, submission.body, me.csrfToken); setReason(''); onDone(); }
    catch (err) { setError(fraudReviewErrorCopy(err)); }
    finally { setBusy(false); }
  }
  return <form className="admin-form fraud-review-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}><h4>Tambah review baru</h4><p className="field-help">Review baru tidak menutup atau mengubah evidence. Reopen dilakukan sebagai review baru ber-reason. Jika server menolak, draft alasan tidak dihapus.</p>{me.isRemote && <p className="admin-warning">Anda sedang remote. Server dapat menolak <code>fraud.review</code> remote-restricted; penolakan server akan ditampilkan apa adanya.</p>}<label>Disposisi<select value={disposition} onChange={(event) => setDisposition(event.target.value as FraudReviewDisposition)}><option value="acknowledged">diakui</option><option value="investigating">dalam investigasi</option><option value="explained">terjelaskan</option><option value="escalated">dieskalasi</option></select></label><label>Alasan review<textarea value={reason} maxLength={500} rows={4} onChange={(event) => setReason(event.target.value)} aria-describedby="fraud-review-help" /></label><span id="fraud-review-help" className="field-help">Wajib, maksimal 500 karakter. CAS memakai previous review #{expectedPreviousReviewId ?? '—'}.</span>{error && <p className="error-banner" role="alert">{error}</p>}<button type="submit" disabled={busy}>{busy ? 'Menyimpan review…' : 'Simpan review append-only'}</button></form>;
}

function PolicyPanel({ me, canManage }: { me: AuthMe; canManage: boolean }) {
  const [policy, setPolicy] = useState<FraudPolicyResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [rulesJson, setRulesJson] = useState('{\n  "schema": "fraud-policy-v1",\n  "timezone": "UTC",\n  "rules": {}\n}');
  const [createReason, setCreateReason] = useState('');
  const [activationRef, setActivationRef] = useState('');
  const [activationVersionId, setActivationVersionId] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!canManage) return;
    let cancelled = false; setLoading(true);
    getFraudPolicy().then((value) => { if (!cancelled) { setPolicy(value); setError(null); } }).catch((err) => { if (!cancelled) setError(fraudPolicyErrorCopy(err)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [canManage, reload]);
  async function submitCreate() {
    setBusy(true); setError(null); setNotice(null);
    try {
      if (createReason.trim() === '') throw new Error('Alasan pembuatan policy wajib diisi.');
      let parsed: unknown;
      try { parsed = JSON.parse(rulesJson) as unknown; } catch { throw new Error('Rules JSON tidak valid. Perbaiki JSON sebelum mengirim preview policy.'); }
      await createFraudPolicyVersion({ input: parsed, reason: createReason.trim() }, me.csrfToken);
      setNotice('Versi policy preview tersimpan immutable. Aktivasi produksi tetap memerlukan referensi keputusan owner.'); setCreateReason(''); setReload((n) => n + 1);
    } catch (err) { setError(err instanceof Error && !('status' in err) ? err.message : fraudPolicyErrorCopy(err)); } finally { setBusy(false); }
  }
  async function submitActivation() {
    const submission = fraudPolicyActivationSubmission(activationRef);
    if (!submission.ok) { setError(submission.error); return; }
    const id = Number(activationVersionId);
    if (!Number.isSafeInteger(id) || id <= 0) { setError('Pilih versi policy preview/draft yang akan diaktifkan.'); return; }
    setBusy(true); setError(null); setNotice(null);
    try { await activateFraudPolicyVersion(id, submission.ownerDecisionRef, me.csrfToken); setNotice('Versi policy diaktifkan server. Versi lama tetap immutable sebagai superseded.'); setActivationRef(''); setReload((n) => n + 1); }
    catch (err) { setError(fraudPolicyErrorCopy(err)); } finally { setBusy(false); }
  }
  if (!canManage) return <section className="fraud-policy-panel" aria-labelledby="fraud-policy-title"><h2 id="fraud-policy-title">Policy detector</h2><p className="field-help">Versi policy hanya tersedia untuk izin <code>fraud.policy.manage</code>. UI tidak membuat request policy terlarang.</p></section>;
  const activatable = policy?.versions.filter((version) => version.status === 'preview' || version.status === 'draft') ?? [];
  return <section className="fraud-policy-panel" aria-labelledby="fraud-policy-title"><div className="admin-section-heading"><h2 id="fraud-policy-title">Policy detector</h2><button type="button" className="secondary-action" disabled={loading} onClick={() => setReload((n) => n + 1)}>{loading ? 'Memuat…' : 'Muat ulang policy'}</button></div><p className="field-help">Versi policy immutable. Preview/disabled tetap terlihat; aktivasi produksi memerlukan referensi keputusan owner dan penolakan server tidak disembunyikan.</p>{error && <p className="error-banner" role="alert">{error}</p>}{notice && <p className="success-banner" role="status">{notice}</p>}{loading && policy === null && <p className="loading" role="status">Memuat versi policy…</p>}{policy !== null && <div className="table-scroll" role="region" aria-label="Versi policy anti-fraud" tabIndex={0}><table className="dense-table small fraud-policy-table"><thead><tr><th>Versi</th><th>Status</th><th>Efektif</th><th>Author</th><th>Alasan</th><th>Hash rules</th></tr></thead><tbody>{policy.versions.map((version) => <tr key={version.id} className={version.id === policy.activePolicyVersionId ? 'admin-row-selected' : undefined}><td>v{version.version}<br /><code>#{version.id}</code></td><td>{version.status}{version.id === policy.activePolicyVersionId ? ' · aktif' : ''}</td><td>{formatDateTime(version.effectiveAt)}</td><td><code>{version.authorUserId}</code></td><td>{version.reason}</td><td><code>{version.rulesHash}</code></td></tr>)}</tbody></table></div>}{policy !== null && policy.versions.length === 0 && <p className="empty-state">Belum ada versi policy detector.</p>}<div className="fraud-policy-actions"><form className="admin-form" onSubmit={(event) => { event.preventDefault(); void submitCreate(); }}><h3>Buat versi preview</h3><label>Rules JSON<textarea value={rulesJson} rows={7} onChange={(event) => setRulesJson(event.target.value)} /></label><label>Alasan pembuatan<input value={createReason} maxLength={500} onChange={(event) => setCreateReason(event.target.value)} /></label><button type="submit" disabled={busy}>Simpan preview immutable</button></form><form className="admin-form" onSubmit={(event) => { event.preventDefault(); void submitActivation(); }}><h3>Aktivasi versi</h3><label>Versi preview/draft<select value={activationVersionId} onChange={(event) => setActivationVersionId(event.target.value)}><option value="">pilih versi</option>{activatable.map((version) => <option key={version.id} value={version.id}>v{version.version} (#{version.id})</option>)}</select></label><label>Referensi keputusan owner<input value={activationRef} maxLength={500} onChange={(event) => setActivationRef(event.target.value)} /></label><button type="submit" disabled={busy || activatable.length === 0}>Aktifkan versi</button></form></div></section>;
}
