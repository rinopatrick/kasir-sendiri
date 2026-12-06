import { useCallback, useEffect, useRef, useState } from 'react';
import {
  decideDrawerVarianceException,
  listAccountingJournals,
  listDrawerVarianceExceptions,
  readAccountingJournal,
} from '../../accounting-api.ts';
import { hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import type { AccountingJournalDetail, AccountingJournalSummary, AuthMe, DrawerVarianceException } from '../../types.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';
import {
  accountingPermissionError,
  drawerDecisionLabel,
  drawerVarianceDecisionSubmission,
  formatMinorString,
  journalReversalChainLabel,
} from './accounting-model.ts';

function signedMinor(value: string): string {
  return formatMinorString(value);
}

export function AccountingScreen({ me }: { me: AuthMe }) {
  const [journals, setJournals] = useState<AccountingJournalSummary[]>([]);
  const [exceptions, setExceptions] = useState<DrawerVarianceException[]>([]);
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AccountingJournalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedExceptionId, setSelectedExceptionId] = useState<number | null>(null);
  const [decision, setDecision] = useState('accept_short');
  const [reason, setReason] = useState('');
  const [approvalId, setApprovalId] = useState('');
  const [approvalCode, setApprovalCode] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const decisionKeyRef = useRef<string>('');
  const selectedRowButtonRef = useRef<HTMLButtonElement | null>(null);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();
  const canDecide = hasPermission(me, 'accounting.reconciliation.decide');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const [journalRows, exceptionRows] = await Promise.all([
        listAccountingJournals(),
        listDrawerVarianceExceptions().catch(() => []),
      ]);
      setJournals(journalRows);
      setExceptions(exceptionRows);
      setError(null);
    } catch (err) {
      setError(err instanceof Error && 'status' in err
        ? accountingPermissionError(err as { status?: number; message?: string })
        : humanizeApiError(err, 'Gagal memuat data accounting.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (selectedJournalId === null) return;
    let cancelled = false;
    setDetailLoading(true);
    readAccountingJournal(selectedJournalId)
      .then((journal) => { if (!cancelled) { setDetail(journal); setError(null); } })
      .catch((err) => { if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat detail jurnal.')); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [selectedJournalId]);

  const selectedException = exceptions.find((exception) => exception.cashSessionId === selectedExceptionId) ?? null;

  function selectJournal(journalId: string): void {
    setSelectedJournalId(journalId);
    focusDetailSoon();
  }

  function selectException(exception: DrawerVarianceException): void {
    setSelectedExceptionId(exception.cashSessionId);
    setDecision(exception.varianceMinor.startsWith('-') ? 'accept_short' : 'accept_over');
    setDecisionError(null);
    setNotice(null);
    decisionKeyRef.current = crypto.randomUUID();
  }

  async function submitDecision(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (selectedException === null) return;
    const submission = drawerVarianceDecisionSubmission({
      cashSessionId: selectedException.cashSessionId,
      varianceMinor: selectedException.varianceMinor,
      decision,
      reason,
      approvalCode,
      approvalId,
      idempotencyKey: decisionKeyRef.current || crypto.randomUUID(),
    });
    if (!submission.ok) {
      setDecisionError(submission.error);
      return;
    }
    setDecisionBusy(true);
    setDecisionError(null);
    try {
      const result = await decideDrawerVarianceException(submission.body, me.csrfToken);
      setNotice(`Keputusan tersimpan (${result.decisionId}); jurnal ${result.journalId ?? 'tidak diperlukan'}.`);
      setReason('');
      setApprovalId('');
      setApprovalCode('');
      decisionKeyRef.current = crypto.randomUUID();
      await load();
    } catch (err) {
      setDecisionError(humanizeApiError(err, 'Gagal menyimpan keputusan selisih kas.'));
    } finally {
      setDecisionBusy(false);
    }
  }

  return <section className="module-screen admin-screen">
    <h1>Accounting</h1>
    <p className="admin-copy">Investigasi jurnal immutable dan pengecualian selisih kas. Semua nilai minor-unit ditampilkan sebagai string exact; otorisasi, validasi, dan audit tetap dimiliki server.</p>

    <div className="admin-button-row">
      <button type="button" className="secondary-action" disabled={loading} onClick={() => void load()}>Muat ulang</button>
    </div>
    {loading && <p className="loading" role="status">Memuat accounting…</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {notice && <p role="status" className="field-help">{notice}</p>}

    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading"><h2>Jurnal</h2></div>
        {!loading && journals.length === 0 && !error && <p className="empty-state">Belum ada jurnal yang dapat dibaca akun ini.</p>}
        {journals.length > 0 && <div className="table-scroll"><table className="dense-table small">
          <thead><tr><th>No</th><th>Tanggal</th><th>Sumber</th><th>Debit</th><th>Kredit</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>{journals.map((journal) => <tr key={journal.journalId} className={journal.journalId === selectedJournalId ? 'admin-row-selected' : undefined}>
            <td><code>{journal.journalNo}</code></td>
            <td>{formatDateTime(journal.postedAt)}<br />{journal.documentDate}</td>
            <td><code>{journal.sourceType}</code><br /><code>{journal.sourceId}</code></td>
            <td className="num">{formatMinorString(journal.totalDebitMinor)}</td>
            <td className="num">{formatMinorString(journal.totalCreditMinor)}</td>
            <td>{journalReversalChainLabel(journal)}</td>
            <td><button
              ref={journal.journalId === selectedJournalId ? selectedRowButtonRef : undefined}
              type="button"
              aria-label={`Buka detail jurnal ${journal.journalNo}`}
              onClick={() => selectJournal(journal.journalId)}
            >Detail</button></td>
          </tr>)}</tbody>
        </table></div>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail jurnal accounting">
        {detail === null ? <p className="empty-state">Pilih jurnal untuk melihat debit/kredit exact dan rantai koreksi.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Jurnal {detail.journalNo}</h2>
          <div className="admin-button-row"><button type="button" className="secondary-action" onClick={() => selectedRowButtonRef.current?.focus()}>Kembali ke baris tabel</button></div>
          {detailLoading && <p className="loading" role="status">Memuat detail…</p>}
          <dl className="admin-summary">
            <div><dt>ID</dt><dd><code>{detail.journalId}</code></dd></div>
            <div><dt>Sumber</dt><dd><code>{detail.sourceType}</code> / <code>{detail.sourceId}</code> v{detail.sourceEventVersion}</dd></div>
            <div><dt>Actor</dt><dd><code>{detail.actorUserId ?? '—'}</code></dd></div>
            <div><dt>Device</dt><dd><code>{detail.actorDeviceId ?? '—'}</code></dd></div>
<div><dt>Lokasi actor</dt><dd>{detail.actorLocationId ?? 'semua/tidak terikat'}</dd></div>
            <div><dt>Rantai</dt><dd>{journalReversalChainLabel(detail)}</dd></div>
            <div><dt>Total debit</dt><dd>{formatMinorString(detail.totalDebitMinor)}</dd></div>
            <div><dt>Total kredit</dt><dd>{formatMinorString(detail.totalCreditMinor)}</dd></div>
          </dl>
          <div className="table-scroll"><table className="dense-table small">
            <thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th><th>Dimensi</th><th>Memo</th></tr></thead>
            <tbody>{detail.lines.map((line) => <tr key={line.lineNo}>
              <td><code>{line.accountCode}</code><br />{line.accountName}<br /><code>{line.accountSlot}</code></td>
              <td className="num">{signedMinor(line.debitMinor)}</td>
              <td className="num">{signedMinor(line.creditMinor)}</td>
              <td><code>{JSON.stringify(line.dimensions)}</code></td>
              <td>{line.memo ?? '�'}</td>
            </tr>)}</tbody>
          </table></div>
        </>}
      </aside>
    </div>

    <section className="admin-subpanel" aria-labelledby="drawer-exception-title">
      <h2 id="drawer-exception-title">Pengecualian selisih kas</h2>
      {!loading && exceptions.length === 0 && <p className="empty-state">Tidak ada pengecualian selisih kas terbuka.</p>}
      {exceptions.length > 0 && <div className="table-scroll"><table className="dense-table small">
        <thead><tr><th>Sesi kas</th><th>Lokasi</th><th>Ekspektasi</th><th>Hitung</th><th>Selisih</th><th>Ditutup</th><th>Aksi</th></tr></thead>
        <tbody>{exceptions.map((exception) => <tr key={exception.cashSessionId} className={exception.cashSessionId === selectedExceptionId ? 'admin-row-selected' : undefined}>
          <td className="num">{exception.cashSessionId}</td>
          <td className="num">{exception.locationId}</td>
          <td className="num">{formatMinorString(exception.expectedMinor)}</td>
          <td className="num">{formatMinorString(exception.countedMinor)}</td>
          <td className="num">{formatMinorString(exception.varianceMinor)}</td>
          <td>{formatDateTime(exception.closedAt)}</td>
          <td><button type="button" onClick={() => selectException(exception)}>Putuskan</button></td>
        </tr>)}</tbody>
      </table></div>}

      {selectedException !== null && (canDecide ? <form className="admin-form" onSubmit={submitDecision} aria-labelledby="drawer-decision-form-title">
        <h3 id="drawer-decision-form-title">Keputusan sesi kas {selectedException.cashSessionId}</h3>
        <div className="admin-field-grid">
          <label>Keputusan<select value={decision} onChange={(event) => setDecision(event.target.value)}>
            <option value="accept_short">{drawerDecisionLabel('accept_short')}</option>
            <option value="accept_over">{drawerDecisionLabel('accept_over')}</option>
            <option value="no_variance">{drawerDecisionLabel('no_variance')}</option>
          </select></label>
          <label>Alasan<input value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></label>
          <label>Approval ID (bila diminta kebijakan)<input value={approvalId} maxLength={200} autoComplete="off" onChange={(event) => setApprovalId(event.target.value)} /></label>
          <label>Kode approval<input value={approvalCode} maxLength={80} autoComplete="off" onChange={(event) => setApprovalCode(event.target.value)} /></label>
        </div>
        <div className="admin-button-row"><button type="submit" disabled={decisionBusy}>{decisionBusy ? 'Menyimpan�' : 'Simpan keputusan'}</button></div>
        {decisionError && <p className="error-banner" role="alert">{decisionError}</p>}
      </form> : <p className="field-help">Akun ini dapat membaca pengecualian tetapi tidak punya izin memutuskan selisih kas.</p>)}
    </section>
  </section>;
}
