import { useEffect, useMemo, useRef, useState } from 'react';
import {
  decideDrawerVarianceException,
  getAccountingJournal,
  getAccountingReport,
  listAccountingAccounts,
  listAccountingJournals,
  listDrawerVarianceExceptions,
  reverseAccountingJournal,
  type AccountingAccount,
  type AccountingReportResponse,
  type BalanceSheetResponse,
  type CashBankPositionResponse,
  type CashFlowResponse,
  type ClearingAgingResponse,
  type GeneralLedgerResponse,
  type IncomeStatementResponse,
  type InventoryValuationResponse,
  type JournalDetail,
  type JournalListResponse,
  type TrialBalanceResponse,
} from '../../accounting-api.ts';
import { humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import type { AuthMe, DrawerVarianceException, LocationRow } from '../../types.ts';
import {
  accountingReportDefinition,
  accountingReportFromSearch,
  accountingReportServerExportPath,
  costAmountLabel,
  csvText,
  drawerDecisionLabel,
  drawerVarianceDecisionSubmission,
  formatMinorUnits,
  journalChainLabel,
  journalReversalAvailable,
  selectKeyedReportState,
  serializeAccountingPeriod,
  visibleAccountingReports,
  type AccountingReportKey,
  type KeyedReportState,
} from './accounting-model.ts';

type LoadState<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: T };

type MoneyRow = { accountId: number; accountCode: string; accountName: string; amountMinor: string };

function reportHash(report: AccountingReportKey, focus?: string): string {
  const params = new URLSearchParams({ report });
  if (focus) params.set('focus', focus);
  return `#/akuntansi?${params.toString()}`;
}

function sourceLabel(type: string, id: string): string {
  return `${type} / ${id}`;
}

export function AccountingScreen({ me, locations, routeSearch }: { me: AuthMe; locations: LocationRow[]; routeSearch: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  const reports = useMemo(() => visibleAccountingReports(me.permissions), [me.permissions]);
  const requested = accountingReportFromSearch(routeSearch);
  const activeReport = reports.some((report) => report.key === requested) ? requested : reports[0]?.key ?? 'journal';
  const definition = accountingReportDefinition(activeReport);
  const asOfMode = definition.periodMode === 'as-of';
  const [draft, setDraft] = useState({ from: monthStart, to: today, asOf: today, locationId: '', accountId: '' });
  const [filterError, setFilterError] = useState<string | null>(null);
  const [journals, setJournals] = useState<LoadState<JournalListResponse>>({ status: 'idle' });
  const [report, setReport] = useState<KeyedReportState<AccountingReportResponse>>({ status: 'idle', reportKey: 'journal' });
  const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [detail, setDetail] = useState<LoadState<JournalDetail>>({ status: 'idle' });
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [reverseSuccess, setReverseSuccess] = useState<string | null>(null);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [drawerExceptions, setDrawerExceptions] = useState<LoadState<DrawerVarianceException[]>>({ status: 'idle' });
  const [selectedExceptionId, setSelectedExceptionId] = useState<number | null>(null);
  const [drawerDecision, setDrawerDecision] = useState('accept_short');
  const [drawerReason, setDrawerReason] = useState('');
  const [drawerApprovalId, setDrawerApprovalId] = useState('');
  const [drawerApprovalCode, setDrawerApprovalCode] = useState('');
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const drawerDecisionKeyRef = useRef('');
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const focus = useMemo(() => new URLSearchParams(routeSearch).get('focus'), [routeSearch]);
  const canReverse = me.permissions.includes('accounting.journal.reverse');
  const canReadDrawerExceptions = me.permissions.includes('accounting.reconciliation.read');
  const canDecideDrawerExceptions = me.permissions.includes('accounting.reconciliation.decide');

  useEffect(() => {
    if (!me.permissions.includes('accounting.coa.read')) return;
    let cancelled = false;
    listAccountingAccounts()
      .then((result) => { if (!cancelled) setAccounts(result.accounts); })
      .catch((error) => { if (!cancelled) setAccountError(humanizeApiError(error, 'Daftar akun tidak dapat dimuat.')); });
    return () => { cancelled = true; };
  }, [me.permissions]);

  function journalQuery(serializedQuery: string): string {
    const params = new URLSearchParams(serializedQuery);
    params.set('limit', '100');
    return params.toString();
  }

  function loadJournals(serializedQuery: string): void {
    setJournals({ status: 'loading' });
    listAccountingJournals(journalQuery(serializedQuery))
      .then((data) => setJournals({ status: 'ready', data }))
      .catch((error) => setJournals({ status: 'error', error: humanizeApiError(error, 'Gagal memuat jurnal.') }));
  }

  function loadReport(): void {
    if (activeReport === 'journal') {
      const serialized = serializeAccountingPeriod({
        report: activeReport,
        from: draft.from,
        to: draft.to,
        locationId: draft.locationId,
        accountId: '',
      });
      if (!serialized.ok) {
        setFilterError(serialized.error);
        setJournals({ status: 'idle' });
        return;
      }
      setFilterError(null);
      loadJournals(serialized.query);
      return;
    }
    const serialized = serializeAccountingPeriod({
      report: activeReport,
      from: asOfMode ? '' : draft.from,
      to: asOfMode ? draft.asOf : draft.to,
      locationId: draft.locationId,
      accountId: activeReport === 'gl' ? draft.accountId : '',
    });
    if (!serialized.ok) {
      setFilterError(serialized.error);
      setReport({ status: 'idle', reportKey: activeReport });
      return;
    }
    setFilterError(null);
    setReport({ status: 'loading', reportKey: activeReport });
    getAccountingReport<AccountingReportResponse>(definition.endpoint, serialized.query)
      .then((data) => setReport({ status: 'ready', reportKey: activeReport, data }))
      .catch((error) => setReport({ status: 'error', reportKey: activeReport, error: humanizeApiError(error, 'Gagal memuat laporan akuntansi.') }));
  }

  useEffect(() => {
    loadReport();
    // Filter application is explicit; changing tabs performs the initial load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReport]);

  function loadDrawerExceptions(): void {
    if (!canReadDrawerExceptions) return;
    setDrawerExceptions({ status: 'loading' });
    listDrawerVarianceExceptions()
      .then((data) => setDrawerExceptions({ status: 'ready', data: data.exceptions }))
      .catch((error) => setDrawerExceptions({ status: 'error', error: humanizeApiError(error, 'Gagal memuat pengecualian selisih kas.') }));
  }

  useEffect(() => {
    loadDrawerExceptions();
    // Drawer exceptions are an operational queue independent from the report filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadDrawerExceptions]);

  function selectDrawerException(exception: DrawerVarianceException): void {
    setSelectedExceptionId(exception.cashSessionId);
    setDrawerDecision(exception.varianceMinor.startsWith('-') ? 'accept_short' : exception.varianceMinor === '0' ? 'no_variance' : 'accept_over');
    setDrawerReason('');
    setDrawerApprovalId('');
    setDrawerApprovalCode('');
    setDrawerError(null);
    setDrawerNotice(null);
    drawerDecisionKeyRef.current = crypto.randomUUID();
  }

  async function submitDrawerDecision(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const selected = drawerExceptions.status === 'ready'
      ? drawerExceptions.data.find((exception) => exception.cashSessionId === selectedExceptionId)
      : undefined;
    if (selected === undefined) return;
    if (drawerDecisionKeyRef.current === '') drawerDecisionKeyRef.current = crypto.randomUUID();
    const submission = drawerVarianceDecisionSubmission({
      cashSessionId: selected.cashSessionId,
      varianceMinor: selected.varianceMinor,
      decision: drawerDecision,
      reason: drawerReason,
      approvalCode: drawerApprovalCode,
      approvalId: drawerApprovalId,
      idempotencyKey: drawerDecisionKeyRef.current,
    });
    if (!submission.ok) {
      setDrawerError(submission.error);
      return;
    }
    setDrawerBusy(true);
    setDrawerError(null);
    try {
      const result = await decideDrawerVarianceException(submission.body, me.csrfToken);
      setDrawerNotice(`Keputusan tersimpan (${result.decisionId}); jurnal ${result.journalId ?? 'tidak diperlukan'}.`);
      setSelectedExceptionId(null);
      setDrawerReason('');
      setDrawerApprovalId('');
      setDrawerApprovalCode('');
      drawerDecisionKeyRef.current = crypto.randomUUID();
      loadDrawerExceptions();
    } catch (error) {
      setDrawerError(humanizeApiError(error, 'Gagal menyimpan keputusan selisih kas.'));
    } finally {
      setDrawerBusy(false);
    }
  }

  function selectJournal(journalId: string): Promise<boolean> {
    setSelectedJournalId(journalId);
    setDetail({ status: 'loading' });
    setReverseReason('');
    setReverseError(null);
    setReverseSuccess(null);
    return getAccountingJournal(journalId)
      .then((data) => {
        setDetail({ status: 'ready', data });
        window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
        return true;
      })
      .catch((error) => {
        setDetail({ status: 'error', error: humanizeApiError(error, 'Gagal membuka detail jurnal.') });
        return false;
      });
  }

  useEffect(() => {
    if (focus) void selectJournal(focus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  function openGl(accountId: number): void {
    setDraft((current) => ({ ...current, accountId: String(accountId) }));
    window.location.hash = reportHash('gl');
  }

  function openJournal(journalId: string): void {
    window.location.hash = reportHash('journal', journalId);
  }

  async function submitReverse(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!selectedJournalId || reverseReason.trim() === '') return;
    setReverseBusy(true);
    setReverseError(null);
    try {
      const result = await reverseAccountingJournal(selectedJournalId, {
        reason: reverseReason.trim(),
        idempotencyKey: `ui-reverse:${selectedJournalId}`,
      }, me.csrfToken);
      const refreshed = await selectJournal(selectedJournalId);
      if (refreshed) setReverseSuccess(`Reversal ${result.journalNo} dibuat dan tercatat dalam rantai jurnal.`);
      if (activeReport === 'journal') loadReport();
    } catch (error) {
      setReverseError(humanizeApiError(error, 'Reversal jurnal ditolak server.'));
    } finally {
      setReverseBusy(false);
    }
  }

  function exportRows(): unknown[][] {
    if (activeReport === 'journal' && journals.status === 'ready') {
      return [['No jurnal', 'Tanggal', 'Sumber', 'Debit minor', 'Kredit minor'], ...journals.data.entries.map((entry) => [entry.journalNo, entry.documentDate, sourceLabel(entry.sourceType, entry.sourceId), entry.totalDebitMinor, entry.totalCreditMinor])];
    }
    if (visibleReport.status !== 'ready') return [];
    const data = visibleReport.data;
    if (activeReport === 'trial-balance') {
      const rows = (data as TrialBalanceResponse).rows;
      return [['Kode', 'Akun', 'Debit minor', 'Kredit minor', 'Saldo minor'], ...rows.map((row) => [row.accountCode, row.accountName, row.debitMinor, row.creditMinor, row.balanceMinor])];
    }
    if (activeReport === 'gl') {
      const rows = (data as GeneralLedgerResponse).rows;
      return [['Jurnal', 'Tanggal', 'Debit minor', 'Kredit minor', 'Saldo minor'], ...rows.map((row) => [row.journalNo, row.documentDate, row.debitMinor, row.creditMinor, row.runningBalanceMinor])];
    }
    if (activeReport === 'income-statement' || activeReport === 'balance-sheet') {
      const rows: unknown[][] = [['Bagian', 'Kode', 'Akun', 'Nilai minor']];
      const sections = activeReport === 'income-statement' ? (data as IncomeStatementResponse).sections : (data as BalanceSheetResponse).sections;
      for (const [section, list] of Object.entries(sections)) for (const row of list as MoneyRow[]) rows.push([section, row.accountCode, row.accountName, row.amountMinor]);
      return rows;
    }
    if (activeReport === 'cash-flow') {
      const rows = (data as CashFlowResponse).rows;
      return [['Sumber', 'Masuk minor', 'Keluar minor', 'Net minor'], ...rows.map((row) => [row.sourceType, row.inflowMinor, row.outflowMinor, row.netMinor])];
    }
    if (activeReport === 'cash-position') {
      const rows = (data as CashBankPositionResponse).rows;
      return [['Akun', 'Lokasi', 'Bank', 'Kanal', 'Saldo minor'], ...rows.map((row) => [`${row.accountCode} ${row.accountName}`, row.locationName ?? '', row.bankName ?? '', row.channelCode ?? '', row.balanceMinor])];
    }
    if (activeReport === 'inventory-valuation') {
      const rows = (data as InventoryValuationResponse).rows;
      return [['SKU', 'Item', 'Lokasi', 'Qty', 'HPP minor', 'Valuasi minor', 'Jurnal minor', 'Selisih minor', 'Status'], ...rows.map((row) => [row.sku, row.itemName, row.locationName ?? row.locationId, row.quantity, row.companyAverageCostMinor ?? 'hidden', row.movementValuationMinor ?? 'hidden', row.journalBalanceMinor ?? 'hidden', row.differenceMinor ?? 'hidden', row.status])];
    }
    const rows = (data as ClearingAgingResponse).rows;
    return [['Lokasi', 'Kanal', 'Bank', 'Saldo minor', 'Umur hari', 'Debit tertua'], ...rows.map((row) => [row.locationName ?? '', row.channelCode ?? '', row.bankName ?? '', row.balanceMinor, row.ageDays, row.oldestDebitDate ?? ''])];
  }

  function exportCsv(): void {
    const serverExportPath = visibleReport.status === 'ready'
      ? accountingReportServerExportPath(activeReport, (visibleReport.data as { filter: { from: string | null; to: string | null; locationId: number | null } }).filter)
      : null;
    if (serverExportPath !== null) {
      window.location.assign(serverExportPath);
      return;
    }
    const rows = exportRows();
    if (rows.length === 0) return;
    const blob = new Blob([String.fromCharCode(0xfeff), csvText(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `kasirsendiri-${activeReport}-${today}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const visibleReport = selectKeyedReportState(report, activeReport);
  const exportable = activeReport === 'journal' ? journals.status === 'ready' : visibleReport.status === 'ready';
  if (reports.length === 0) return <section className="module-screen admin-screen"><h1>Laporan akuntansi</h1><p className="empty-state">Akun ini tidak memiliki izin laporan akuntansi.</p></section>;

  return <section className="module-screen admin-screen accounting-screen" aria-labelledby="accounting-title">
    <div className="accounting-heading-row">
      <div>
        <h1 id="accounting-title">Laporan akuntansi</h1>
        <p className="admin-copy">Angka dibaca dari jurnal immutable server sebagai minor unit exact. HPP tampil hanya bila admin/owner memberi izin <code>inventory.cost.read</code>.</p>
      </div>
      <div className="admin-button-row print-hidden">
        <button type="button" className="secondary-action" disabled={!exportable} onClick={exportCsv}>Export CSV</button>
        <button type="button" className="secondary-action" disabled={!exportable} onClick={() => window.print()}>Print</button>
      </div>
    </div>

    <nav className="accounting-tabs print-hidden" aria-label="Jenis laporan">
      {reports.map((item) => <a key={item.key} href={reportHash(item.key)} aria-current={item.key === activeReport ? 'page' : undefined}>{item.label}</a>)}
    </nav>

    <form className="accounting-filter print-hidden" onSubmit={(event) => { event.preventDefault(); loadReport(); }}>
      {asOfMode ? <label>Per tanggal<input type="date" value={draft.asOf} onChange={(event) => setDraft({ ...draft, asOf: event.target.value })} /></label> : <>
        <label>Dari<input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>Sampai<input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      </>}
      <label>Lokasi<select value={draft.locationId} onChange={(event) => setDraft({ ...draft, locationId: event.target.value })}>
        <option value="">Semua yang diizinkan</option>
        {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
      </select></label>
      {activeReport === 'gl' && <label>Akun{accounts.length > 0 ? <select value={draft.accountId} onChange={(event) => setDraft({ ...draft, accountId: event.target.value })}>
        <option value="">Pilih akun…</option>
        {accounts.filter((account) => account.active).map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
      </select> : <input inputMode="numeric" pattern="[0-9]+" placeholder="ID akun" value={draft.accountId} onChange={(event) => setDraft({ ...draft, accountId: event.target.value })} />}</label>}
      <div className="admin-button-row"><button type="submit">Terapkan filter</button><button type="button" className="secondary-action" onClick={() => setDraft({ from: monthStart, to: today, asOf: today, locationId: '', accountId: '' })}>Reset</button></div>
    </form>
    {activeReport === 'gl' && accountError && <p className="admin-warning print-hidden">{accountError} Masukkan ID akun manual bila perlu.</p>}
    {filterError && <p className="error-banner" role="alert">{filterError}</p>}

    {activeReport === 'journal' ? <div className="admin-layout accounting-journal-layout">
      <JournalList state={journals} selectedId={selectedJournalId} onSelect={selectJournal} />
      <JournalDetailView state={detail} headingRef={detailHeadingRef} canReverse={canReverse} reverseReason={reverseReason} setReverseReason={setReverseReason} reverseBusy={reverseBusy} reverseError={reverseError} reverseSuccess={reverseSuccess} onReverse={submitReverse} />
    </div> : <ReportView key={activeReport} activeReport={activeReport} state={visibleReport} onOpenGl={openGl} onOpenJournal={openJournal} />}

    {canReadDrawerExceptions && <DrawerExceptionsPanel
      state={drawerExceptions}
      selectedId={selectedExceptionId}
      canDecide={canDecideDrawerExceptions}
      decision={drawerDecision}
      reason={drawerReason}
      approvalId={drawerApprovalId}
      approvalCode={drawerApprovalCode}
      busy={drawerBusy}
      error={drawerError}
      notice={drawerNotice}
      onSelect={selectDrawerException}
      setDecision={setDrawerDecision}
      setReason={setDrawerReason}
      setApprovalId={setDrawerApprovalId}
      setApprovalCode={setDrawerApprovalCode}
      onSubmit={submitDrawerDecision}
    />}
  </section>;
}

function DrawerExceptionsPanel({ state, selectedId, canDecide, decision, reason, approvalId, approvalCode, busy, error, notice, onSelect, setDecision, setReason, setApprovalId, setApprovalCode, onSubmit }: {
  state: LoadState<DrawerVarianceException[]>;
  selectedId: number | null;
  canDecide: boolean;
  decision: string;
  reason: string;
  approvalId: string;
  approvalCode: string;
  busy: boolean;
  error: string | null;
  notice: string | null;
  onSelect: (exception: DrawerVarianceException) => void;
  setDecision: (value: string) => void;
  setReason: (value: string) => void;
  setApprovalId: (value: string) => void;
  setApprovalCode: (value: string) => void;
  onSubmit: (event: React.FormEvent) => Promise<void>;
}) {
  const exceptions = state.status === 'ready' ? state.data : [];
  const selected = exceptions.find((exception) => exception.cashSessionId === selectedId) ?? null;
  return <section className="admin-subpanel print-hidden" aria-labelledby="drawer-exception-title">
    <h2 id="drawer-exception-title">Pengecualian selisih kas</h2>
    {state.status === 'loading' && <p className="loading" role="status">Memuat pengecualian kas…</p>}
    {state.status === 'error' && <p className="error-banner" role="alert">{state.error}</p>}
    {state.status === 'ready' && exceptions.length === 0 && <p className="empty-state compact-empty">Tidak ada pengecualian selisih kas terbuka.</p>}
    {notice && <p role="status" className="field-help">{notice}</p>}
    {exceptions.length > 0 && <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>Sesi kas</th><th>Lokasi</th><th>Ekspektasi</th><th>Hitung</th><th>Selisih</th><th>Ditutup</th><th>Aksi</th></tr></thead>
      <tbody>{exceptions.map((exception) => <tr key={exception.cashSessionId} className={exception.cashSessionId === selectedId ? 'admin-row-selected' : undefined}>
        <td className="num">{exception.cashSessionId}</td>
        <td className="num">{exception.locationId}</td>
        <td className="num">{formatMinorUnits(exception.expectedMinor)}</td>
        <td className="num">{formatMinorUnits(exception.countedMinor)}</td>
        <td className="num">{formatMinorUnits(exception.varianceMinor)}</td>
        <td>{formatDateTime(exception.closedAt)}</td>
        <td><button type="button" onClick={() => onSelect(exception)}>Putuskan</button></td>
      </tr>)}</tbody>
    </table></div>}

    {selected !== null && (canDecide ? <form className="admin-form" onSubmit={onSubmit} aria-labelledby="drawer-decision-form-title">
      <h3 id="drawer-decision-form-title">Keputusan sesi kas {selected.cashSessionId}</h3>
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
      <div className="admin-button-row"><button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan keputusan'}</button></div>
      {error && <p className="error-banner" role="alert">{error}</p>}
    </form> : <p className="field-help">Akun ini dapat membaca pengecualian tetapi tidak punya izin memutuskan selisih kas.</p>)}
  </section>;
}

function JournalList({ state, selectedId, onSelect }: { state: LoadState<JournalListResponse>; selectedId: string | null; onSelect: (id: string) => void }) {
  return <div className="admin-list-panel">
    <div className="admin-section-heading"><h2>Daftar jurnal</h2>{state.status === 'loading' && <p className="loading" role="status">Memuat jurnal…</p>}</div>
    {state.status === 'error' && <p className="error-banner" role="alert">{state.error}</p>}
    {state.status === 'ready' && state.data.entries.length === 0 && <p className="empty-state">Tidak ada jurnal pada filter ini.</p>}
    {state.status === 'ready' && state.data.entries.length > 0 && <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>No</th><th>Tanggal</th><th>Sumber</th><th>Debit</th><th>Kredit</th><th>Rantai</th><th>Aksi</th></tr></thead>
      <tbody>{state.data.entries.map((entry) => <tr key={entry.journalId} className={entry.journalId === selectedId ? 'admin-row-selected' : undefined}>
        <td><code>{entry.journalNo}</code></td><td>{entry.documentDate}</td><td>{sourceLabel(entry.sourceType, entry.sourceId)}</td>
        <td className="num">{formatMinorUnits(entry.totalDebitMinor)}</td><td className="num">{formatMinorUnits(entry.totalCreditMinor)}</td>
        <td>{entry.reversalOf ? 'reversal' : entry.correctionOf ? 'koreksi' : 'asli'}</td>
        <td><button type="button" aria-label={`Buka jurnal ${entry.journalNo}`} onClick={() => onSelect(entry.journalId)}>Detail</button></td>
      </tr>)}</tbody>
    </table></div>}
  </div>;
}

function JournalDetailView({ state, headingRef, canReverse, reverseReason, setReverseReason, reverseBusy, reverseError, reverseSuccess, onReverse }: {
  state: LoadState<JournalDetail>;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  canReverse: boolean;
  reverseReason: string;
  setReverseReason: (value: string) => void;
  reverseBusy: boolean;
  reverseError: string | null;
  reverseSuccess: string | null;
  onReverse: (event: React.FormEvent) => void;
}) {
  if (state.status === 'idle') return <aside className="admin-detail-panel"><p className="empty-state">Pilih jurnal untuk melihat baris, dimensi, actor, dan rantai reversal.</p></aside>;
  if (state.status === 'loading') return <aside className="admin-detail-panel"><p className="loading" role="status">Memuat detail jurnal…</p></aside>;
  if (state.status === 'error') return <aside className="admin-detail-panel"><p className="error-banner" role="alert">{state.error}</p></aside>;
  const detail = state.data;
  return <aside className="admin-detail-panel" aria-label="Detail jurnal">
    <h2 ref={headingRef} tabIndex={-1}>Jurnal {detail.journalNo}</h2>
    <dl className="admin-summary">
      <div><dt>Tanggal</dt><dd>{detail.documentDate}</dd></div>
      <div><dt>Diposting</dt><dd>{formatDateTime(detail.postedAt)}</dd></div>
      <div><dt>Sumber</dt><dd>{sourceLabel(detail.sourceType, detail.sourceId)}</dd></div>
      <div><dt>Actor</dt><dd>{detail.actorUserId}</dd></div>
      <div><dt>Perangkat</dt><dd>{detail.actorDeviceId}</dd></div>
      <div><dt>Rantai</dt><dd>{journalChainLabel(detail)}</dd></div>
      <div><dt>Alasan</dt><dd>{detail.reason ?? '—'}</dd></div>
    </dl>
    <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>Baris</th><th>Akun</th><th>Debit</th><th>Kredit</th><th>Dimensi</th><th>Memo</th></tr></thead>
      <tbody>{detail.lines.map((line) => <tr key={line.lineNo}>
        <td className="num">{line.lineNo}</td>
        <td><code>{line.accountCode}</code><br />{line.accountName}</td>
        <td className="num">{formatMinorUnits(line.debitMinor)}</td><td className="num">{formatMinorUnits(line.creditMinor)}</td>
        <td>{Object.entries(line.dimensions).length === 0 ? '—' : Object.entries(line.dimensions).map(([key, value]) => <div key={key}><code>{key}</code>: {String(value)}</div>)}</td>
        <td>{line.memo ?? '—'}</td>
      </tr>)}</tbody>
      <tfoot><tr><th colSpan={2}>Total</th><th className="num">{formatMinorUnits(detail.totalDebitMinor)}</th><th className="num">{formatMinorUnits(detail.totalCreditMinor)}</th><th colSpan={2}>{detail.totalDebitMinor === detail.totalCreditMinor ? 'Balance' : 'Tidak balance'}</th></tr></tfoot>
    </table></div>
    {reverseSuccess && <p className="success-banner" role="status">{reverseSuccess}</p>}
    {(detail.reversals.length > 0 || detail.corrections.length > 0) && <section className="admin-subpanel"><h3>Rantai lanjutan</h3>
      {detail.reversals.map((entry) => <p key={entry.journalId}>Reversal: <a href={reportHash('journal', entry.journalId)}>{entry.journalNo}</a></p>)}
      {detail.corrections.map((entry) => <p key={entry.journalId}>Koreksi: <a href={reportHash('journal', entry.journalId)}>{entry.journalNo}</a></p>)}
    </section>}
    {journalReversalAvailable(detail, canReverse) && <form className="admin-form print-hidden" onSubmit={onReverse}>
      <h3>Reverse jurnal</h3>
      <label>Alasan reversal<input required maxLength={500} value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} /></label>
      <button type="submit" disabled={reverseBusy || reverseReason.trim() === ''}>{reverseBusy ? 'Memproses…' : 'Buat reversal'}</button>
      {reverseError && <p className="error-banner" role="alert">{reverseError}</p>}
    </form>}
  </aside>;
}

function ReportView({ activeReport, state, onOpenGl, onOpenJournal }: {
  activeReport: AccountingReportKey;
  state: LoadState<AccountingReportResponse>;
  onOpenGl: (accountId: number) => void;
  onOpenJournal: (journalId: string) => void;
}) {
  if (state.status === 'idle') return <p className="empty-state">Terapkan filter untuk memuat laporan.</p>;
  if (state.status === 'loading') return <p className="loading" role="status">Memuat laporan…</p>;
  if (state.status === 'error') return <p className="error-banner" role="alert">{state.error}</p>;
  const data = state.data;
  return <div className="report-panel">
    {activeReport === 'trial-balance' && <TrialBalance data={data as TrialBalanceResponse} onOpenGl={onOpenGl} />}
    {activeReport === 'gl' && <GeneralLedger data={data as GeneralLedgerResponse} onOpenJournal={onOpenJournal} />}
    {activeReport === 'income-statement' && <IncomeStatement data={data as IncomeStatementResponse} onOpenGl={onOpenGl} />}
    {activeReport === 'balance-sheet' && <BalanceSheet data={data as BalanceSheetResponse} onOpenGl={onOpenGl} />}
    {activeReport === 'cash-flow' && <CashFlow data={data as CashFlowResponse} />}
    {activeReport === 'cash-position' && <CashPosition data={data as CashBankPositionResponse} />}
    {activeReport === 'inventory-valuation' && <InventoryValuation data={data as InventoryValuationResponse} />}
    {activeReport === 'clearing-aging' && <ClearingAging data={data as ClearingAgingResponse} />}
  </div>;
}

function AccountLink({ id, code, onOpenGl }: { id: number; code: string; onOpenGl: (id: number) => void }) {
  return <button type="button" className="qty-link print-hidden" onClick={() => onOpenGl(id)}>{code}</button>;
}

function TrialBalance({ data, onOpenGl }: { data: TrialBalanceResponse; onOpenGl: (id: number) => void }) {
  return <div className="table-scroll"><table className="dense-table small">
    <thead><tr><th>Kode</th><th>Akun</th><th>Tipe</th><th>Debit</th><th>Kredit</th><th>Saldo</th></tr></thead>
    <tbody>{data.rows.map((row) => <tr key={row.accountId}><td><AccountLink id={row.accountId} code={row.accountCode} onOpenGl={onOpenGl} /><span className="print-only">{row.accountCode}</span></td><td>{row.accountName}</td><td>{row.accountType}</td><td className="num">{formatMinorUnits(row.debitMinor)}</td><td className="num">{formatMinorUnits(row.creditMinor)}</td><td className="num strong">{formatMinorUnits(row.balanceMinor)}</td></tr>)}</tbody>
    <tfoot><tr><th colSpan={3}>Total</th><th className="num">{formatMinorUnits(data.totals.debitMinor)}</th><th className="num">{formatMinorUnits(data.totals.creditMinor)}</th><th>{data.totals.debitMinor === data.totals.creditMinor ? 'Balance' : 'Tidak balance'}</th></tr></tfoot>
  </table></div>;
}

function GeneralLedger({ data, onOpenJournal }: { data: GeneralLedgerResponse; onOpenJournal: (id: string) => void }) {
  return <>
    <dl className="admin-summary report-summary"><div><dt>Akun</dt><dd>{data.account.code} — {data.account.name}</dd></div><div><dt>Saldo awal</dt><dd>{formatMinorUnits(data.openingBalanceMinor)}</dd></div><div><dt>Saldo akhir</dt><dd>{formatMinorUnits(data.closingBalanceMinor)}</dd></div></dl>
    <div className="table-scroll"><table className="dense-table small">
      <thead><tr><th>Tanggal</th><th>Jurnal</th><th>Sumber</th><th>Debit</th><th>Kredit</th><th>Saldo berjalan</th></tr></thead>
      <tbody>{data.rows.map((row) => <tr key={`${row.journalId}-${row.lineNo}`}><td>{row.documentDate}</td><td><button type="button" className="qty-link print-hidden" onClick={() => onOpenJournal(row.journalId)}>{row.journalNo}</button><span className="print-only">{row.journalNo}</span></td><td>{sourceLabel(row.sourceType, row.sourceId)}</td><td className="num">{formatMinorUnits(row.debitMinor)}</td><td className="num">{formatMinorUnits(row.creditMinor)}</td><td className="num strong">{formatMinorUnits(row.runningBalanceMinor)}</td></tr>)}</tbody>
    </table></div>
    {data.rows.length === 0 && <p className="empty-state">Tidak ada mutasi akun pada periode ini.</p>}
  </>;
}

function StatementSection({ title, rows, onOpenGl }: { title: string; rows: MoneyRow[]; onOpenGl: (id: number) => void }) {
  return <section className="statement-section"><h3>{title}</h3>{rows.length === 0 ? <p className="empty-state compact-empty">Tidak ada mutasi.</p> : <div className="table-scroll"><table className="dense-table small"><tbody>{rows.map((row) => <tr key={row.accountId}><td><AccountLink id={row.accountId} code={row.accountCode} onOpenGl={onOpenGl} /><span className="print-only">{row.accountCode}</span></td><td>{row.accountName}</td><td className="num">{formatMinorUnits(row.amountMinor)}</td></tr>)}</tbody></table></div>}</section>;
}

function IncomeStatement({ data, onOpenGl }: { data: IncomeStatementResponse; onOpenGl: (id: number) => void }) {
  return <>
    <StatementSection title="Pendapatan" rows={data.sections.revenue} onOpenGl={onOpenGl} />
    <StatementSection title="Kontra pendapatan" rows={data.sections.contraRevenue} onOpenGl={onOpenGl} />
    <StatementSection title="Beban" rows={data.sections.expense} onOpenGl={onOpenGl} />
    <StatementSection title="Pendapatan lain" rows={data.sections.income} onOpenGl={onOpenGl} />
    <dl className="admin-summary report-summary"><div><dt>Pendapatan bruto</dt><dd>{formatMinorUnits(data.totals.grossRevenueMinor)}</dd></div><div><dt>Pendapatan bersih</dt><dd>{formatMinorUnits(data.totals.netRevenueMinor)}</dd></div><div><dt>Beban</dt><dd>{formatMinorUnits(data.totals.expenseMinor)}</dd></div><div><dt>Laba bersih</dt><dd className="strong">{formatMinorUnits(data.totals.netIncomeMinor)}</dd></div></dl>
  </>;
}

function BalanceSheet({ data, onOpenGl }: { data: BalanceSheetResponse; onOpenGl: (id: number) => void }) {
  return <>
    <div className="balance-sheet-grid"><StatementSection title="Aset" rows={data.sections.assets} onOpenGl={onOpenGl} /><div><StatementSection title="Liabilitas" rows={data.sections.liabilities} onOpenGl={onOpenGl} /><StatementSection title="Ekuitas" rows={data.sections.equity} onOpenGl={onOpenGl} /></div></div>
    <dl className="admin-summary report-summary"><div><dt>Total aset</dt><dd>{formatMinorUnits(data.totals.assetMinor)}</dd></div><div><dt>Liabilitas</dt><dd>{formatMinorUnits(data.totals.liabilityMinor)}</dd></div><div><dt>Laba berjalan</dt><dd>{formatMinorUnits(data.totals.currentEarningsMinor)}</dd></div><div><dt>Liabilitas + ekuitas</dt><dd>{formatMinorUnits(data.totals.liabilitiesAndEquityMinor)}</dd></div><div><dt>Status</dt><dd>{data.totals.balanced ? 'Balance' : 'Tidak balance'}</dd></div></dl>
  </>;
}

function CashFlow({ data }: { data: CashFlowResponse }) {
  return <><div className="table-scroll"><table className="dense-table small"><thead><tr><th>Sumber</th><th>Akun kas</th><th>Masuk</th><th>Keluar</th><th>Net</th></tr></thead><tbody>{data.rows.map((row) => <tr key={row.sourceType}><td><code>{row.sourceType}</code></td><td>{row.accountCodes.join(', ')}</td><td className="num">{formatMinorUnits(row.inflowMinor)}</td><td className="num">{formatMinorUnits(row.outflowMinor)}</td><td className="num strong">{formatMinorUnits(row.netMinor)}</td></tr>)}</tbody></table></div>
  <dl className="admin-summary report-summary"><div><dt>Kas awal</dt><dd>{formatMinorUnits(data.totals.openingCashMinor)}</dd></div><div><dt>Mutasi net</dt><dd>{formatMinorUnits(data.totals.netCashMovementMinor)}</dd></div><div><dt>Kas akhir</dt><dd className="strong">{formatMinorUnits(data.totals.closingCashMinor)}</dd></div></dl></>;
}

function CashPosition({ data }: { data: CashBankPositionResponse }) {
  return <div className="table-scroll"><table className="dense-table small"><thead><tr><th>Akun</th><th>Lokasi</th><th>Bank</th><th>Kanal</th><th>Sesi kas</th><th>Saldo</th></tr></thead><tbody>{data.rows.map((row, index) => <tr key={`${row.accountId}-${index}`}><td><code>{row.accountCode}</code> {row.accountName}</td><td>{row.locationName ?? '—'}</td><td>{row.bankName ?? '—'}</td><td>{row.channelCode ?? '—'}</td><td>{row.cashSessionId ?? '—'}</td><td className="num strong">{formatMinorUnits(row.balanceMinor)}</td></tr>)}</tbody><tfoot><tr><th colSpan={5}>Total kas/bank</th><th className="num">{formatMinorUnits(data.totals.balanceMinor)}</th></tr></tfoot></table></div>;
}

function inventoryStatus(status: InventoryValuationResponse['rows'][number]['status']): string {
  if (status === 'matched') return 'cocok';
  if (status === 'unexplained_difference') return 'selisih belum dijelaskan';
  if (status === 'unvalued') return 'belum ada HPP';
  return 'HPP disembunyikan';
}

function InventoryValuation({ data }: { data: InventoryValuationResponse }) {
  return <><p className="admin-copy">Valuasi memakai moving-average cost company-wide. Kuantitas tetap tampil; nilai biaya disembunyikan bila permission biaya tidak diberikan.</p><div className="table-scroll"><table className="dense-table small">
    <thead><tr><th>SKU</th><th>Item</th><th>Lokasi</th><th>Qty</th><th>HPP rata-rata</th><th>Valuasi movement</th><th>Saldo jurnal</th><th>Selisih</th><th>Status</th></tr></thead>
    <tbody>{data.rows.map((row) => <tr key={`${row.itemId}-${row.locationId}`} className={row.status === 'unexplained_difference' ? 'reversal-row' : undefined}><td><code>{row.sku}</code></td><td>{row.itemName}</td><td>{row.locationName ?? row.locationId}</td><td className="num">{row.quantity}</td><td className="num">{costAmountLabel(row.companyAverageCostMinor)}</td><td className="num">{costAmountLabel(row.movementValuationMinor)}</td><td className="num">{costAmountLabel(row.journalBalanceMinor)}</td><td className="num">{costAmountLabel(row.differenceMinor)}</td><td>{inventoryStatus(row.status)}</td></tr>)}</tbody>
  </table></div><dl className="admin-summary report-summary"><div><dt>Valuasi movement</dt><dd>{costAmountLabel(data.totals.movementValuationMinor)}</dd></div><div><dt>Saldo jurnal</dt><dd>{costAmountLabel(data.totals.journalBalanceMinor)}</dd></div><div><dt>Baris selisih</dt><dd>{data.totals.unexplainedRowCount}</dd></div></dl></>;
}

function ClearingAging({ data }: { data: ClearingAgingResponse }) {
  return <><div className="table-scroll"><table className="dense-table small"><thead><tr><th>Lokasi</th><th>Kanal</th><th>Bank</th><th>Saldo clearing</th><th>Debit tertua</th><th>Umur</th></tr></thead><tbody>{data.rows.map((row, index) => <tr key={`${row.channelCode}-${row.bankId}-${index}`} className={row.ageDays > 30 ? 'reversal-row' : undefined}><td>{row.locationName ?? '—'}</td><td>{row.channelCode ?? '—'}</td><td>{row.bankName ?? '—'}</td><td className="num strong">{formatMinorUnits(row.balanceMinor)}</td><td>{row.oldestDebitDate ?? '—'}</td><td className="num">{row.ageDays} hari</td></tr>)}</tbody></table></div>
  <dl className="admin-summary report-summary"><div><dt>Total</dt><dd>{formatMinorUnits(data.totals.balanceMinor)}</dd></div><div><dt>0–7 hari</dt><dd>{formatMinorUnits(data.totals.currentMinor)}</dd></div><div><dt>8–30 hari</dt><dd>{formatMinorUnits(data.totals.eightToThirtyMinor)}</dd></div><div><dt>&gt;30 hari</dt><dd>{formatMinorUnits(data.totals.overThirtyMinor)}</dd></div></dl></>;
}
