import { useEffect, useRef, useState } from 'react';
import { decideApproval, getApproval, listApprovals } from '../../approval-audit-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import type { ApprovalDecisionResponse, ApprovalRecord, ApprovalStatus, AuthMe, ItemRow, LocationRow } from '../../types.ts';
import {
  approvalDecisionPersistedState,
  approvalDecisionSubmission,
  approvalDetailViewModel,
  approvalStatusLabel,
  captureFreshApprovalDecisionResponse,
  retireFreshApprovalDecisionResponse,
  salePriceOverrideDiffView,
  type ApprovalDecisionPersistedState,
} from './approval-model.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';
import { usePostCommitFocus } from './usePostCommitFocus.ts';
import {
  deviceReferenceLabel,
  itemReferenceLabel,
  locationReferenceLabel,
  useIdentityCatalogs,
  userReferenceLabel,
} from './useIdentityCatalogs.ts';

type ApprovalQueueStatus = Extract<ApprovalStatus, 'pending' | 'approved' | 'rejected' | 'expired'>;

const QUEUE_STATUSES: readonly ApprovalQueueStatus[] = Object.freeze(['pending', 'approved', 'rejected', 'expired']);

function approvalFocusFromSearch(search: string): string | null {
  const focus = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('focus');
  return focus !== null && focus.trim() !== '' ? focus : null;
}

function upsertForCurrentStatus(rows: readonly ApprovalRecord[], updated: ApprovalRecord, status: ApprovalQueueStatus): ApprovalRecord[] {
  const withoutUpdated = rows.filter((row) => row.id !== updated.id);
  if (updated.status !== status) return withoutUpdated;
  return [...withoutUpdated, updated].sort((left, right) => left.requestedAt.localeCompare(right.requestedAt) || left.id.localeCompare(right.id));
}

function DecisionPanel({ approval, me, onDecided }: {
  approval: ApprovalRecord;
  me: AuthMe;
  onDecided: (response: ApprovalDecisionResponse) => void;
}) {
  const [form, setForm] = useState<ApprovalDecisionPersistedState>({
    decision: 'approve',
    reason: '',
    busy: false,
    error: null,
  });
  // Password is deliberately separate, input-only transient React state. It
  // is never copied into the persisted form-state model, never written to web
  // storage, and is cleared immediately after the submit body is constructed.
  const [password, setPassword] = useState('');
  // Focus restoration must survive the disabled-busy race: the browser drops
  // focus when the input becomes disabled, and a bare zero-timeout can run
  // before React commits the re-enabled control. The post-commit hook only
  // consumes the request once focus verifiably lands.
  const { targetRef: passwordRef, focusTargetSoon: focusPasswordSoon } = usePostCommitFocus<HTMLInputElement>();

  function patchForm(patch: Partial<ApprovalDecisionPersistedState>): void {
    setForm((current) => ({ ...current, ...patch }));
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const submission = approvalDecisionSubmission({ decision: form.decision, reason: form.reason, password });
    if (!submission.ok) {
      patchForm({ error: submission.error });
      if (submission.error.includes('Password')) focusPasswordSoon();
      return;
    }
    setForm((current) => approvalDecisionPersistedState({
      decision: current.decision,
      reason: current.reason,
      password,
      busy: true,
      error: null,
    }));
    const body = submission.body;
    setPassword('');
    try {
      const response = await decideApproval(approval.id, body, me.csrfToken);
      setForm({ decision: 'approve', reason: '', busy: false, error: null });
      onDecided(response);
    } catch (err) {
      setForm((current) => ({
        ...current,
        busy: false,
        error: humanizeApiError(err, 'Keputusan approval belum tersimpan. Periksa password dan alasan, lalu coba lagi.'),
      }));
      focusPasswordSoon();
    }
  }

  return <form className="admin-form" onSubmit={submit}>
    <p className="admin-warning">Keputusan mengikat payload exact dan teraudit. Password Anda dipakai hanya untuk reautentikasi request ini; approve menghasilkan kode sekali tampil untuk kasir.</p>
    <fieldset className="admin-fieldset">
      <legend>Keputusan</legend>
      <div className="admin-check-grid">
        <label><input type="radio" name={`decision-${approval.id}`} value="approve" checked={form.decision === 'approve'} disabled={form.busy} onChange={() => patchForm({ decision: 'approve' })} /> Setujui</label>
        <label><input type="radio" name={`decision-${approval.id}`} value="reject" checked={form.decision === 'reject'} disabled={form.busy} onChange={() => patchForm({ decision: 'reject' })} /> Tolak</label>
      </div>
    </fieldset>
    <label>Alasan keputusan<input value={form.reason} maxLength={500} disabled={form.busy} onChange={(event) => patchForm({ reason: event.target.value })} required /></label>
    <label>Password Anda<input ref={passwordRef} type="password" value={password} autoComplete="current-password" disabled={form.busy} onChange={(event) => setPassword(event.target.value)} required /></label>
    <button type="submit" disabled={form.busy}>{form.busy ? 'Memeriksa password…' : 'Simpan keputusan'}</button>
    {form.error && <p className="error-banner" role="alert">{form.error}</p>}
  </form>;
}

function FreshApprovalCodePanel({ response, onDismiss }: {
  response: ApprovalDecisionResponse;
  onDismiss: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const view = approvalDetailViewModel(response.approval, { freshDecision: response });

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return <div className="secret-result" role="group" aria-labelledby="approval-code-title">
    <h3 id="approval-code-title">Kode approval baru</h3>
    <p>{view.codeExplanation}</p>
    {view.codeVisible
      ? <output className="secret-output" aria-label="Kode approval plaintext">{view.visibleCode}</output>
      : <p className="admin-warning">Kode tidak dapat ditampilkan lagi karena objek respons segar tidak tersedia. Detail approval tidak pernah dapat membaca ulang kode.</p>}
    <button ref={closeRef} type="button" onClick={onDismiss}>Sudah diberikan, hapus tampilan kode</button>
  </div>;
}

function SaleOverrideSummary({ approval, items }: { approval: ApprovalRecord; items: readonly ItemRow[] }) {
  const result = salePriceOverrideDiffView(approval);
  if (!result.ok) return <p className="error-banner" role="alert">{result.error}</p>;
  return <section className="admin-subpanel" aria-labelledby="sale-override-summary-title">
    <h3 id="sale-override-summary-title">Ringkasan override harga penjualan</h3>
    <p className="field-help">Harga list/requested dan qty berasal dari payload canonical. Nilai selisih minor dihitung server saat approval dibuat; layar hanya memformat exact dan tidak menghitung ulang otoritas bisnis.</p>
    <dl className="admin-summary">
      <div><dt>Total selisih server</dt><dd><strong>{result.view.totalDiscountMinorText}</strong></dd></div>
      <div><dt>Mata uang</dt><dd>{result.view.currency}</dd></div>
      <div><dt>Lokasi payload</dt><dd>{String(approval.payloadSnapshot.locationId ?? approval.requesterLocationId ?? '—')}</dd></div>
      <div><dt>Sesi laci</dt><dd>{String(approval.payloadSnapshot.cashSessionId ?? '—')}</dd></div>
    </dl>
    <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Harga list</th><th className="num">Harga diminta</th><th className="num">Diskon</th><th className="num">Selisih server</th><th>Efek</th></tr></thead>
      <tbody>{result.view.lines.map((line, index) => <tr key={`${line.itemId}-${index}`}>
        <td>{itemReferenceLabel(line.itemId, items)}<br /><code>{line.itemId}</code></td>
        <td className="num">{line.qtyText}</td>
        <td className="num">{line.listUnitPriceText}</td>
        <td className="num">{line.requestedUnitPriceText}</td>
        <td className="num">{line.discountPercentText}%</td>
        <td className="num strong">{line.discountMinorText}</td>
        <td>{line.effectLabel}</td>
      </tr>)}</tbody>
    </table></div>
    <h4>Pembayaran terikat payload</h4>
    <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>Kanal</th><th>Bank</th><th className="num">Nominal</th></tr></thead>
      <tbody>{result.view.payments.map((payment, index) => <tr key={`${payment.channelCode}-${index}`}>
        <td><code>{payment.channelCode}</code></td>
        <td>{payment.bankId === null ? '—' : `bank ID ${payment.bankId}`}</td>
        <td className="num">{payment.amountText}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

function decisionUnavailableExplanation(approval: ApprovalRecord, me: AuthMe): string | null {
  if (approval.status !== 'pending') return `Status approval ${approvalStatusLabel(approval.status)}; keputusan baru tidak mungkin.`;
  if (approval.requesterUserId === me.userId) return 'Peminta tidak dapat memutuskan approvalnya sendiri.';
  if (!hasPermission(me, `approval.decide.${approval.actionType}`)) {
    return `Form keputusan disembunyikan karena akun ini tidak punya approval.decide.${approval.actionType}.`;
  }
  return null;
}

export function ApprovalsScreen({ me, locations, items, routeSearch, operationalCatalogsLoading }: {
  me: AuthMe;
  locations: readonly LocationRow[] | null;
  items: readonly ItemRow[] | null;
  routeSearch: string;
  operationalCatalogsLoading: boolean;
}) {
  const scopeKey = actorScopeKey(me);
  const catalogs = useIdentityCatalogs(me);
  const initialFocus = approvalFocusFromSearch(routeSearch);
  const [statusFilter, setStatusFilter] = useState<ApprovalQueueStatus>('pending');
  const [queue, setQueue] = useState<ApprovalRecord[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueReloadGeneration, setQueueReloadGeneration] = useState(0);
  const [selectedApprovalId, setSelectedApprovalId] = useState<string | null>(initialFocus);
  const [detailState, setDetailState] = useState<{ id: string; approval: ApprovalRecord } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailFailure, setDetailFailure] = useState<{ id: string; message: string } | null>(null);
  const [freshDecision, setFreshDecision] = useState<ApprovalDecisionResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();

  useEffect(() => {
    const focus = approvalFocusFromSearch(routeSearch);
    if (focus !== null) setSelectedApprovalId(focus);
  }, [routeSearch]);

  useEffect(() => {
    let cancelled = false;
    async function loadQueue(): Promise<void> {
      setQueueLoading(true);
      setQueueError(null);
      try {
        const rows = await listApprovals(statusFilter);
        if (cancelled) return;
        setQueue(rows);
        setSelectedApprovalId((current) => {
          if (current !== null && rows.some((row) => row.id === current)) return current;
          if (current !== null && current === approvalFocusFromSearch(routeSearch)) return current;
          return rows[0]?.id ?? null;
        });
      } catch (err) {
        if (!cancelled) setQueueError(humanizeApiError(err, 'Gagal memuat antrean approval.'));
      } finally {
        if (!cancelled) setQueueLoading(false);
      }
    }
    void loadQueue();
    return () => { cancelled = true; };
    // scopeKey is the explicit invalidation boundary for actor/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, statusFilter, queueReloadGeneration, routeSearch]);

  useEffect(() => {
    if (selectedApprovalId === null) {
      setDetailState(null);
      setDetailFailure(null);
      return;
    }
    const approvalId = selectedApprovalId;
    let cancelled = false;
    async function loadDetail(): Promise<void> {
      setDetailLoading(true);
      setDetailFailure(null);
      try {
        const approval = await getApproval(approvalId);
        if (!cancelled) setDetailState({ id: approvalId, approval });
      } catch (err) {
        if (!cancelled) {
          setDetailFailure({
            id: approvalId,
            message: humanizeApiError(err, 'Detail approval tidak dapat dimuat. Muat ulang atau pilih antrean lain.'),
          });
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    }
    void loadDetail();
    return () => { cancelled = true; };
    // scopeKey is the explicit invalidation boundary for actor/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, selectedApprovalId]);

  useEffect(() => {
    if (freshDecision !== null && selectedApprovalId !== freshDecision.approval.id) {
      retireFreshApprovalDecisionResponse(freshDecision);
      setFreshDecision(null);
    }
  }, [freshDecision, selectedApprovalId]);

  const detail = detailState !== null && detailState.id === selectedApprovalId ? detailState.approval : null;
  const detailError = detailFailure !== null && detailFailure.id === selectedApprovalId ? detailFailure.message : null;
  const decisionExplanation = detail === null ? null : decisionUnavailableExplanation(detail, me);
  const canDecide = detail !== null && decisionExplanation === null;
  const locationRows = locations ?? [];
  const itemRows = items ?? [];

  function selectApproval(approvalId: string): void {
    setSelectedApprovalId(approvalId);
    setNotice(null);
    focusDetailSoon();
  }

  function approvalDecided(response: ApprovalDecisionResponse): void {
    const fresh = captureFreshApprovalDecisionResponse(response);
    setDetailState({ id: response.approval.id, approval: response.approval });
    setQueue((current) => upsertForCurrentStatus(current, response.approval, statusFilter));
    setNotice(response.approval.status === 'approved'
      ? `Approval ${response.approval.id} disetujui. Kode sekali tampil tersedia di bawah.`
      : `Approval ${response.approval.id} ditolak.`);
    setFreshDecision(typeof fresh.code === 'string' ? fresh : null);
    if (typeof fresh.code !== 'string') focusDetailSoon();
  }

  function dismissFreshCode(): void {
    if (freshDecision !== null) retireFreshApprovalDecisionResponse(freshDecision);
    setFreshDecision(null);
    window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
  }

  return <section className="module-screen admin-screen">
    <h1>Persetujuan</h1>
    <p className="admin-copy">Antrean approval yang berada dalam scope keputusan akun ini. Detail menampilkan payload exact dan konteks peminta; keputusan memakai password reautentikasi, alasan wajib, dan otorisasi server.</p>
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {queueError && <p className="error-banner" role="alert">{queueError}</p>}
    {catalogs.error && <p className="error-banner" role="alert">{catalogs.error}</p>}
    {catalogs.unavailableExplanation && <p className="field-help">{catalogs.unavailableExplanation}</p>}
    {(locations === null || items === null) && operationalCatalogsLoading && <p className="loading" role="status">Memuat katalog lokasi/item operasional…</p>}
    {(locations === null || items === null) && !operationalCatalogsLoading && <p className="field-help">Katalog lokasi/item dari bootstrap operasional tidak tersedia untuk akun atau scope ini. ID exact ditampilkan apa adanya; layar tidak membuat request bootstrap yang tidak diizinkan.</p>}

    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading">
          <h2>Antrean approval</h2>
          <button type="button" className="secondary-action" disabled={queueLoading} onClick={() => setQueueReloadGeneration((generation) => generation + 1)}>{queueLoading ? 'Memuat…' : 'Muat ulang'}</button>
        </div>
        <div className="admin-filter-form" role="radiogroup" aria-label="Filter status approval">
          {QUEUE_STATUSES.map((status) => <label key={status} className="admin-check-inline">
            <input
              type="radio"
              name="approval-status-filter"
              value={status}
              checked={statusFilter === status}
              onChange={() => setStatusFilter(status)}
            /> {approvalStatusLabel(status)}
          </label>)}
        </div>
        {queueLoading && queue.length === 0 && <p className="loading" role="status">Memuat antrean approval…</p>}
        {queue.length > 0 && <div className="table-scroll"><table className="dense-table small">
          <thead><tr><th>Diminta</th><th>Aksi</th><th>Peminta</th><th>Lokasi</th><th>Kedaluwarsa</th><th>Aksi layar</th></tr></thead>
          <tbody>{queue.map((approval) => <tr key={approval.id} className={approval.id === selectedApprovalId ? 'admin-row-selected' : undefined}>
            <td>{formatDateTime(approval.requestedAt)}<br /><code>{approval.id}</code></td>
            <td>{approvalDetailViewModel(approval).actionLabel}</td>
            <td>{userReferenceLabel(approval.requesterUserId, catalogs.users)}</td>
            <td>{locationReferenceLabel(approval.requesterLocationId, locationRows)}</td>
            <td>{formatDateTime(approval.expiresAt)}</td>
            <td><button type="button" aria-label={`Buka detail approval ${approval.id}`} onClick={() => selectApproval(approval.id)}>Detail</button></td>
          </tr>)}</tbody>
        </table></div>}
        {!queueLoading && queue.length === 0 && !queueError && <p className="empty-state">Tidak ada approval {approvalStatusLabel(statusFilter)} dalam scope keputusan akun ini.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail approval">
        {selectedApprovalId === null && <p className="empty-state">Pilih approval untuk melihat payload dan keputusan.</p>}
        {selectedApprovalId !== null && detailLoading && detail === null && <p className="loading" role="status">Memuat detail approval…</p>}
        {detailError && <p className="error-banner" role="alert">{detailError}</p>}
        {detail !== null && <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Detail {detail.id}</h2>
          {freshDecision !== null && freshDecision.approval.id === detail.id && <FreshApprovalCodePanel response={freshDecision} onDismiss={dismissFreshCode} />}
          <dl className="admin-summary">
            <div><dt>Status</dt><dd>{approvalDetailViewModel(detail, { freshDecision }).statusLabel}</dd></div>
            <div><dt>Aksi</dt><dd>{approvalDetailViewModel(detail).actionLabel}<br /><code>{detail.actionType}</code></dd></div>
            <div><dt>Diminta</dt><dd>{formatDateTime(detail.requestedAt)}</dd></div>
            <div><dt>Kedaluwarsa</dt><dd>{formatDateTime(detail.expiresAt)}</dd></div>
            <div><dt>Peminta</dt><dd>{userReferenceLabel(detail.requesterUserId, catalogs.users)}</dd></div>
            <div><dt>Perangkat peminta</dt><dd>{deviceReferenceLabel(detail.requesterDeviceId, catalogs.devices)}</dd></div>
            <div><dt>Lokasi peminta</dt><dd>{locationReferenceLabel(detail.requesterLocationId, locationRows)}</dd></div>
            <div><dt>Alasan permintaan</dt><dd>{detail.requestReason}</dd></div>
            {detail.decidedAt !== null && <div><dt>Diputuskan</dt><dd>{formatDateTime(detail.decidedAt)}</dd></div>}
            {detail.approverUserId !== null && <div><dt>Penyetuju/penolak</dt><dd>{userReferenceLabel(detail.approverUserId, catalogs.users)}</dd></div>}
            {detail.approverDeviceId !== null && <div><dt>Perangkat keputusan</dt><dd>{deviceReferenceLabel(detail.approverDeviceId, catalogs.devices)}</dd></div>}
            {detail.decisionReason !== null && <div><dt>Alasan keputusan</dt><dd>{detail.decisionReason}</dd></div>}
            {detail.codeExpiresAt !== null && <div><dt>Kode berlaku sampai</dt><dd>{formatDateTime(detail.codeExpiresAt)}</dd></div>}
            <div><dt>Percobaan kode salah</dt><dd>{detail.wrongAttempts}</dd></div>
            {detail.consumedAt !== null && <div><dt>Dipakai</dt><dd>{formatDateTime(detail.consumedAt)} oleh {userReferenceLabel(detail.consumedBy, catalogs.users)}</dd></div>}
            {detail.revokedAt !== null && <div><dt>Dicabut</dt><dd>{formatDateTime(detail.revokedAt)} oleh {userReferenceLabel(detail.revokedBy, catalogs.users)}</dd></div>}
            <div><dt>Hash payload</dt><dd><code>{detail.payloadHash}</code></dd></div>
          </dl>

          {detail.actionType === 'sale.price_override'
            ? <SaleOverrideSummary approval={detail} items={itemRows} />
            : <p className="admin-warning">Action type <code>{detail.actionType}</code> belum punya renderer ringkasan khusus. Payload tidak ditafsirkan di client.</p>}

          {canDecide && <section className="admin-subpanel" aria-labelledby="approval-decision-title">
            <h3 id="approval-decision-title">Keputusan approval</h3>
            <DecisionPanel key={`decision-${detail.id}`} approval={detail} me={me} onDecided={approvalDecided} />
          </section>}
          {!canDecide && decisionExplanation !== null && <p className="field-help">{decisionExplanation}</p>}
        </>}
        {selectedApprovalId !== null && !detailLoading && detail === null && !detailError && <p className="empty-state">Detail approval tidak tersedia.</p>}
      </aside>
    </div>
  </section>;
}
