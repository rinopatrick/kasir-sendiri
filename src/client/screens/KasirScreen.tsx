import { useEffect, useRef, useState } from 'react';
import { apiPost } from '../api';
import { humanizeApiError } from '../auth.ts';
import { rupiah, rupiahExactMinor } from '../format';
import { defaultWorkingLocationId, operableLocations, workingLocationId } from '../locations.ts';
import { fetchCustomerReceivableExposure, fetchCustomers, fetchEffectiveCreditPolicy, postApprovalRequest, postCreditEvaluation } from '../credit-api.ts';
import type { AuthMe, Bootstrap, CustomerCreditEvaluation, CustomerListRow, DrawerSession, EffectiveCreditPolicy, SalePostResult } from '../types';
import { AttachmentEvidencePanel } from './AttachmentEvidencePanel.tsx';
import { buildPaymentEvidenceTargets, type PaymentEvidenceTarget } from './attachment-model.ts';
import {
  CREDIT_CHANNEL_CODE,
  addBusinessDaysUtc,
  buildCreditSalePayload,
  canonicalQuantityText,
  creditAmountInputInvolved,
  creditEvaluationOpenDocuments,
  creditSalePreflight,
  drawerPanelState,
  exactSaleTotalsDraft,
  legacyScale0PriceToMinor,
  lineSubtotal,
  moneyMajorInputToMinor,
  paymentSettlement,
  saleApprovalDraftFromApiError,
  saleTotal,
  sha256HexCanonical,
  type ExactPaymentDraft,
  type ExactSaleLineDraft,
  type PaymentAllocationInput,
  type SaleLine,
} from './kasir-model';
import { KasirCreditPanel } from './KasirCreditPanel.tsx';

function moneyInput(value: string): number {
  if (value.trim() === '') return 0;
  return Number(value);
}

interface CreditEvaluationState {
  key: string;
  evaluation: CustomerCreditEvaluation;
  dueDate: string;
  dueDateSource: string;
  approvalPayload: Record<string, unknown>;
}

function exactQtyValid(text: string): boolean {
  if (!/^(0|[1-9]\d*)(?:\.\d{1,6})?$/.test(text)) return false;
  return !/^(0(?:\.0+)?)$/.test(text);
}

export function KasirScreen({ bootstrap, onPosted, me }: { bootstrap: Bootstrap; onPosted: () => void; me: AuthMe }) {
  const [scan, setScan] = useState(''); const [qty, setQty] = useState('1');
  const [lines, setLines] = useState<SaleLine[]>([]); const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null); const [posting, setPosting] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('');
  const [locationId, setLocationId] = useState<number | null>(() => defaultWorkingLocationId(me, bootstrap.locations, bootstrap.accessibleLocationIds));
  const [countedCash, setCountedCash] = useState(''); const [closeReport, setCloseReport] = useState<DrawerSession | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [bankSelections, setBankSelections] = useState<Record<string, string>>({});
  const [evidenceTargets, setEvidenceTargets] = useState<PaymentEvidenceTarget[]>([]);
  const [saleResult, setSaleResult] = useState<SalePostResult | null>(null);
  const [bankName, setBankName] = useState(''); const [bankKind, setBankKind] = useState<'bank' | 'e_money'>('bank');
  const [customers, setCustomers] = useState<CustomerListRow[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [creditPolicy, setCreditPolicy] = useState<EffectiveCreditPolicy | null>(null);
  const [creditEvaluationState, setCreditEvaluationState] = useState<CreditEvaluationState | null>(null);
  const [evaluationBusy, setEvaluationBusy] = useState(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [dueDateOverride, setDueDateOverride] = useState('');
  const [dueDateOverrideReason, setDueDateOverrideReason] = useState('');
  const [approvalId, setApprovalId] = useState('');
  const [approvalCode, setApprovalCode] = useState('');
  const [approvalReason, setApprovalReason] = useState('');
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalNotice, setApprovalNotice] = useState<string | null>(null);
  const [serverApprovalDraft, setServerApprovalDraft] = useState<{ payload: Record<string, unknown> } | null>(null);
  const saleIdempotencyKey = useRef(crypto.randomUUID());
  const saleInFlight = useRef(false);
  const operable = operableLocations(bootstrap.locations, bootstrap.accessibleLocationIds);
  // The stored pick is a user preference, never scope truth: after a user
  // switch or scope change it can name a location the current actor cannot
  // operate. The resolution honours it exactly while it is operable and
  // falls back to the scope default otherwise — honestly null when nothing
  // is operable, never the in-transit pseudo-location sentinel.
  const activeLocationId = workingLocationId(locationId, me, bootstrap.locations, bootstrap.accessibleLocationIds);
  const openDrawerSessions = bootstrap.openDrawerSessions ?? [];
  const banks = bootstrap.banks ?? [];
  const session = activeLocationId === null
    ? null
    : openDrawerSessions.find((candidate) => candidate.locationId === activeLocationId) ?? null;
  const activeLocationName = activeLocationId === null
    ? '—'
    : bootstrap.locations.find((location) => location.id === activeLocationId)?.name ?? '—';
  const total = saleTotal(lines);
  const activeBanks = banks.filter((bank) => bank.active);
  const canOpenDrawer = me.permissions.includes('drawer.open');
  const canCloseDrawer = session !== null
    && me.permissions.includes('drawer.close')
    && (session.cashierId === me.userId || me.permissions.includes('drawer.close_other'));
  const canCreateSale = me.permissions.includes('sale.create');
  const canManageBanks = me.permissions.includes('payment.bank.manage');
  const canCreateCredit = me.permissions.includes('sale.credit_create');
  const canOverrideDueDate = me.permissions.includes('sale.credit_due_date.override');
  const canReadCustomers = me.permissions.includes('customer.read');
  const canReadExposure = me.permissions.includes('piutang.read');
  const canEvaluateCreditPermission = me.permissions.includes('customer.credit_evaluation.create');
  const creditEvaluationLaneAvailable = canEvaluateCreditPermission && canReadExposure;
  const canRequestApproval = me.permissions.includes('approval.request');

  function selectedBank(channelCode: string): string {
    const selected = bankSelections[channelCode];
    if (selected && activeBanks.some((bank) => String(bank.id) === selected)) return selected;
    return String(activeBanks[0]?.id ?? '');
  }
  function paymentInputs(): PaymentAllocationInput[] {
    return bootstrap.paymentChannels.map((channel) => {
      const settlementBankId = channel.requiresBank ? selectedBank(channel.code) : '';
      return {
        channelCode: channel.code,
        amount: moneyInput(amounts[channel.code] ?? ''),
        bankId: settlementBankId ? Number(settlementBankId) : undefined,
      };
    }).filter((payment) => payment.amount > 0);
  }
  const payments = paymentInputs();
  const settlement = paymentSettlement(total, payments);
  const invalidAmount = bootstrap.paymentChannels.some((channel) => {
    const raw = amounts[channel.code] ?? '';
    return raw.trim() !== '' && (!Number.isFinite(Number(raw)) || Number(raw) < 0);
  });
  const missingBank = bootstrap.paymentChannels.some((channel) => channel.requiresBank && moneyInput(amounts[channel.code] ?? '') > 0 && !selectedBank(channel.code));

  function exactPaymentDrafts(): { drafts: ExactPaymentDraft[]; invalid: boolean } {
    const drafts: ExactPaymentDraft[] = [];
    let invalid = false;
    const addAmount = (channelCode: string, requiresBank: boolean): void => {
      const raw = amounts[channelCode] ?? '';
      if (raw.trim() === '') return;
      const converted = moneyMajorInputToMinor(raw);
      if (!converted.ok) { invalid = true; return; }
      if (converted.minor === '0') return;
      const bankText = requiresBank ? selectedBank(channelCode) : '';
      drafts.push({
        channelCode,
        amountMinor: converted.minor,
        ...(bankText === '' ? {} : { bankId: Number(bankText) }),
      });
    };
    for (const channel of bootstrap.paymentChannels) addAmount(channel.code, channel.requiresBank);
    if (canCreateCredit) addAmount(CREDIT_CHANNEL_CODE, false);
    return { drafts, invalid };
  }

  const exactPaymentsInfo = exactPaymentDrafts();
  const exactPayments = exactPaymentsInfo.drafts;
  const creditInputInvolved = canCreateCredit && creditAmountInputInvolved(amounts[CREDIT_CHANNEL_CODE] ?? '');
  const usesCredit = creditInputInvolved || exactPayments.some((payment) => payment.channelCode === CREDIT_CHANNEL_CODE);
  let exactLinesError: string | null = null;
  let exactLines: ExactSaleLineDraft[] = [];
  try {
    exactLines = lines.map((line) => ({
      itemId: line.item.id,
      qty: canonicalQuantityText(line.qtyText ?? String(line.qty)),
      unitPriceMinor: legacyScale0PriceToMinor(line.unitPrice),
    }));
  } catch (conversionError) {
    exactLinesError = conversionError instanceof Error ? conversionError.message : 'harga item legacy tidak exact';
  }
  const exactTotals = exactSaleTotalsDraft({ lines: exactLines, payments: exactPayments });
  const transactionDate = new Date().toISOString().slice(0, 10);
  const effectiveDueDateOverride = canOverrideDueDate ? dueDateOverride : '';
  const dueDatePreview = effectiveDueDateOverride !== ''
    ? effectiveDueDateOverride
    : creditPolicy === null ? null : addBusinessDaysUtc(transactionDate, creditPolicy.defaultDueDays.value);
  const dueDateSource = effectiveDueDateOverride !== ''
    ? 'transaction_override'
    : creditPolicy?.defaultDueDays.source ?? null;
  const creditContextKey = JSON.stringify({
    lines: exactLines,
    payments: exactPayments,
    customerId: selectedCustomerId,
    dueDate: dueDatePreview,
    dueDateSource,
    cashSessionId: session?.sessionId ?? null,
    locationId: session?.locationId ?? null,
  });
  const evaluationStale = creditEvaluationState !== null && creditEvaluationState.key !== creditContextKey;
  const currentEvaluation = creditEvaluationState?.evaluation ?? null;
  const preflight = creditSalePreflight({
    financedMinor: exactTotals.financedMinor,
    customerId: selectedCustomerId,
    evaluation: evaluationStale ? null : currentEvaluation,
    creditPermission: canCreateCredit,
    evaluationRequired: creditEvaluationLaneAvailable,
    approvalProvided: approvalId.trim() !== '' && approvalCode !== '',
  });
  const preflightErrors = usesCredit
    ? [
        ...preflight.errors,
        ...(exactPaymentsInfo.invalid ? ['Nominal pembayaran exact tidak valid.'] : []),
        ...(exactLinesError !== null ? ['Harga item legacy tidak dapat dikonversi exact.'] : []),
      ]
    : [];

  useEffect(() => {
    if (!canCreateCredit || !canReadCustomers) return;
    let cancelled = false;
    setCustomersLoading(true);
    fetchCustomers()
      .then((rows) => { if (!cancelled) { setCustomers(rows); setCustomersError(null); } })
      .catch((err) => { if (!cancelled) setCustomersError(humanizeApiError(err, 'Gagal memuat pelanggan kredit.')); })
      .finally(() => { if (!cancelled) setCustomersLoading(false); });
    return () => { cancelled = true; };
  }, [canCreateCredit, canReadCustomers]);

  useEffect(() => {
    if (selectedCustomerId === '' || !canReadCustomers) {
      setCreditPolicy(null);
      return;
    }
    let cancelled = false;
    fetchEffectiveCreditPolicy(selectedCustomerId)
      .then((policy) => { if (!cancelled) setCreditPolicy(policy); })
      .catch((err) => { if (!cancelled) setEvaluationError(humanizeApiError(err, 'Gagal membaca kebijakan kredit pelanggan.')); });
    return () => { cancelled = true; };
  }, [selectedCustomerId, canReadCustomers]);

  function addLine(event: React.FormEvent): void {
    event.preventDefault(); setError(null); setNotice(null);
    const needle = scan.trim().toLowerCase();
    const item = bootstrap.items.find((candidate) => candidate.sku.toLowerCase() === needle);
    const quantity = Number(qty);
    if (!item) { setError('Item tidak ditemukan. Scan/isi kode exact.'); return; }
    if (!exactQtyValid(qty.trim()) || !Number.isFinite(quantity) || quantity <= 0) { setError('Qty harus decimal positif dengan maksimal 6 digit pecahan.'); return; }
    setLines((current) => [...current.filter((line) => line.item.id !== item.id), { item, qty: quantity, qtyText: qty.trim(), unitPrice: item.price, discountPercent: 0 }]);
    setScan(''); setQty('1');
  }
  async function openDrawer(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    // Defense in depth beneath the render decision: without a real operable
    // working location there is no honest drawer target at all.
    if (activeLocationId === null) return;
    setPosting(true); setError(null); setNotice(null);
    try {
      await apiPost('/api/drawer/open', { locationId: activeLocationId, openingFloat: Number(openingFloat), idempotencyKey: crypto.randomUUID() }, { csrfToken: me.csrfToken });
      setCountedCash(''); setCloseReport(null); onPosted();
    } catch (err) { setError(humanizeApiError(err, 'Gagal membuka laci.')); }
    finally { setPosting(false); }
  }
  async function closeDrawer(event: React.FormEvent): Promise<void> {
    event.preventDefault(); if (!session) return;
    setPosting(true); setError(null); setNotice(null);
    try {
      const closed = await apiPost<DrawerSession>('/api/drawer/close', { sessionId: session.sessionId, countedCash: Number(countedCash), idempotencyKey: crypto.randomUUID() }, { csrfToken: me.csrfToken });
      setCloseReport(closed); setCountedCash(''); onPosted();
    } catch (err) { setError(humanizeApiError(err, 'Gagal menutup laci.')); }
    finally { setPosting(false); }
  }
  async function addBank(event: React.FormEvent): Promise<void> {
    event.preventDefault(); setPosting(true); setError(null);
    try {
      await apiPost('/api/banks', { name: bankName, kind: bankKind }, { csrfToken: me.csrfToken });
      setBankName(''); onPosted();
    } catch (err) { setError(humanizeApiError(err, 'Gagal menambah bank.')); }
    finally { setPosting(false); }
  }

  async function evaluateCredit(): Promise<void> {
    if (!creditEvaluationLaneAvailable || !usesCredit || selectedCustomerId === '' || session === null || dueDatePreview === null || dueDateSource === null) return;
    if (!exactTotals.ok) { setEvaluationError(exactTotals.error ?? 'Input exact belum valid.'); return; }
    setEvaluationBusy(true); setEvaluationError(null); setApprovalNotice(null);
    try {
      const cartHash = await sha256HexCanonical({ locationId: session.locationId, cashSessionId: session.sessionId, lines: exactLines, payments: exactPayments });
      const sourceDocumentHash = await sha256HexCanonical({ cartHash, customerId: selectedCustomerId, financedAmountMinor: exactTotals.financedMinor, locationId: session.locationId, cashSessionId: session.sessionId });
      const exposure = await fetchCustomerReceivableExposure(selectedCustomerId);
      const openDocuments = creditEvaluationOpenDocuments(exposure);
      const evaluation = await postCreditEvaluation(selectedCustomerId, {
        proposedFinancedAmountMinor: exactTotals.financedMinor,
        transactionDate,
        dueDate: dueDatePreview,
        sourceDocumentHash,
        openDocuments,
      }, me.csrfToken);
      const approvalPayload = {
        actionType: 'sale.credit_create',
        version: 'sale-credit-v1',
        customerId: selectedCustomerId,
        transactionDate,
        dueDate: dueDatePreview,
        dueDateSource,
        saleDueMinor: exactTotals.totalMinor,
        totalTenderedMinor: exactTotals.totalTenderedMinor,
        financedAmountMinor: exactTotals.financedMinor,
        changeMinor: exactTotals.changeMinor,
        sourceDocumentHash,
        locationId: session.locationId,
        deviceId: me.deviceId,
        cashierUserId: me.userId,
      };
      setCreditEvaluationState({ key: creditContextKey, evaluation, dueDate: dueDatePreview, dueDateSource, approvalPayload });
    } catch (err) {
      setEvaluationError(humanizeApiError(err, 'Evaluasi kredit gagal. Periksa input dan hak akses.'));
    } finally {
      setEvaluationBusy(false);
    }
  }

  async function requestCreditApproval(): Promise<void> {
    const payload = serverApprovalDraft?.payload ?? creditEvaluationState?.approvalPayload;
    if (payload === undefined || approvalReason.trim() === '') return;
    setApprovalBusy(true); setError(null); setApprovalNotice(null);
    try {
      const response = await postApprovalRequest({ actionType: 'sale.credit_create', reason: approvalReason.trim(), payload }, me.csrfToken);
      setApprovalId(response.approval.id);
      setApprovalNotice(`Approval ${response.approval.id} terkirim. Setelah approver menyetujui, isi kode approval lalu simpan ulang transaksi yang sama.`);
    } catch (err) {
      setError(humanizeApiError(err, 'Permintaan approval kredit gagal terkirim.'));
    } finally {
      setApprovalBusy(false);
    }
  }

  function clearSaleDraftAfterPost(): void {
    saleIdempotencyKey.current = crypto.randomUUID();
    setLines([]); setScan(''); setQty('1'); setAmounts({});
    setSelectedCustomerId(''); setCreditPolicy(null); setCreditEvaluationState(null);
    setDueDateOverride(''); setDueDateOverrideReason(''); setApprovalId(''); setApprovalCode(''); setApprovalReason('');
    setServerApprovalDraft(null); setApprovalNotice(null);
  }

  async function submitSale(): Promise<void> {
    if (!canCreateSale) return;
    if (!session) { setError('Buka sesi laci dulu sebelum menyimpan penjualan.'); return; }
    if (invalidAmount || exactPaymentsInfo.invalid) { setError('Nominal pembayaran harus decimal rupiah valid, nol atau lebih.'); return; }
    if (missingBank) { setError('Bank settlement wajib dipilih untuk kanal non-tunai.'); return; }
    if (usesCredit) {
      if (!exactTotals.ok) { setError(exactTotals.error ?? 'Input penjualan exact belum valid.'); return; }
      if (preflightErrors.length > 0) { setError(preflightErrors[0]); return; }
    } else if (settlement.shortage > 0) { setError(`Pembayaran kurang ${rupiah(settlement.shortage)}.`); return; }
    if (saleInFlight.current) return;
    saleInFlight.current = true;
    setPosting(true); setError(null); setNotice(null); setSaleResult(null);
    const submissionId = saleIdempotencyKey.current;
    try {
      const body = usesCredit
        ? (() => {
            const built = buildCreditSalePayload({
              lines: exactLines,
              payments: exactPayments,
              credit: {
                customerId: selectedCustomerId,
                dueDate: effectiveDueDateOverride === '' ? undefined : effectiveDueDateOverride,
                dueDateOverrideReason: dueDateOverrideReason,
                approvalId: approvalId === '' ? undefined : approvalId,
                approvalCode: approvalCode === '' ? undefined : approvalCode,
              },
            });
            if (!built.ok) throw new Error(built.error);
            return { locationId: session.locationId, cashSessionId: session.sessionId, idempotencyKey: submissionId, ...built.body };
          })()
        : {
            locationId: session.locationId,
            cashSessionId: session.sessionId,
            idempotencyKey: submissionId,
            lines: lines.map((line) => ({ itemId: line.item.id, qty: line.qty, unitPrice: line.unitPrice, discountPercent: line.discountPercent })),
            payments,
          };
      const result = await apiPost<SalePostResult>('/api/sales', body, { csrfToken: me.csrfToken });
      const evidenceTargets = buildPaymentEvidenceTargets(payments, result.paymentAllocationIds, bootstrap.paymentChannels);
      clearSaleDraftAfterPost();
      setEvidenceTargets(evidenceTargets);
      setSaleResult(result);
      setNotice(usesCredit
        ? `Penjualan ${result.refId} tersimpan; piutang ${result.receivableDocumentId ?? 'tercatat'} dibuat.`
        : `Penjualan ${result.refId} tersimpan. Kembalian ${rupiah(result.change)}.`);
      onPosted();
    } catch (err) {
      const draft = saleApprovalDraftFromApiError(err);
      if (draft !== null) {
        setServerApprovalDraft(draft);
        setError('Kredit ditolak kebijakan dan membutuhkan approval. Payload penolakan server sudah siap untuk permintaan approval.');
      } else {
        setError(err instanceof Error && err.message.startsWith('Pelanggan wajib') ? err.message : humanizeApiError(err, 'Gagal menyimpan penjualan.'));
      }
    }
    finally { saleInFlight.current = false; setPosting(false); }
  }

  const panel = drawerPanelState({
    activeLocationId,
    hasOpenSession: session !== null,
    canOpenDrawer,
    canCloseDrawer,
  });

  return <section className="module-screen">
    <section className="drawer-panel" aria-label="Sesi laci">
      {activeLocationId !== null && <div className="drawer-location"><label>Lokasi kerja<select value={activeLocationId} onChange={(event) => setLocationId(Number(event.target.value))}>{operable.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label></div>}
      {panel.kind === 'no-operable-location' && <div className="drawer-form">
        <strong>Sesi laci tidak tersedia</strong>
        <span className="muted">Tidak ada lokasi kerja yang dapat dioperasikan akun ini di perangkat ini. Minta owner/admin memeriksa scope lokasi akun atau penugasan perangkat.</span>
      </div>}
      {panel.kind === 'close-form' && session !== null && <form className="drawer-form" onSubmit={closeDrawer}>
        <span><strong>Sesi laci</strong> #{session.sessionId} · {activeLocationName} · {session.cashierId}</span>
        <span>Modal awal <strong>{rupiah(session.openingFloat)}</strong></span>
        <label>Hitung fisik<input inputMode="decimal" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} required /></label>
        <button type="submit" disabled={posting || countedCash.trim() === ''}>Tutup Laci</button>
      </form>}
      {panel.kind === 'session-readonly' && session !== null && <div className="drawer-form">
        <span><strong>Sesi laci</strong> #{session.sessionId} · {activeLocationName} · {session.cashierId}</span>
        <span className="muted">Akun ini tidak punya izin menutup sesi laci ini.</span>
      </div>}
      {panel.kind === 'open-form' && <form className="drawer-form" onSubmit={openDrawer}>
        <strong>Buka sesi laci</strong>
        <label>Modal awal<input inputMode="decimal" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} required /></label>
        <button type="submit" disabled={posting}>Buka Laci</button>
      </form>}
      {panel.kind === 'open-forbidden' && <div className="drawer-form">
        <strong>Sesi laci belum dibuka</strong>
        <span className="muted">Akun ini tidak punya izin membuka laci.</span>
      </div>}
      {closeReport && <p className="close-report" role="status">Laci #{closeReport.sessionId} tutup: seharusnya <strong>{rupiah(closeReport.expectedCash ?? 0)}</strong>, hitung fisik <strong>{rupiah(closeReport.countedCash ?? 0)}</strong>, selisih <strong>{rupiah(closeReport.difference ?? 0)}</strong>.</p>}
    </section>

    {error && <p className="error-banner" role="alert">{error}</p>}
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {saleResult !== null && <section className="sale-result" aria-label="Ringkasan hasil penjualan">
      <h2>Hasil penjualan {saleResult.refId}</h2>
      <dl className="payment-summary">
        <div><dt>Uang diterima</dt><dd>{rupiahExactMinor(saleResult.totalTenderedMinor)}</dd></div>
        <div><dt>Dibiayai sebagai piutang</dt><dd>{rupiahExactMinor(saleResult.totalFinancedMinor)}</dd></div>
        <div><dt>Kembalian</dt><dd>{rupiahExactMinor(saleResult.changeMinor)}</dd></div>
        <div><dt>Dokumen piutang</dt><dd>{saleResult.receivableDocumentId ?? '—'}</dd></div>
      </dl>
    </section>}

    <div className="cashier-workspace">
      <div className="sale-entry">
        {canCreateSale ? <form className="scan-form" onSubmit={addLine}>
          <label>Scan / kode item<input autoFocus value={scan} onChange={(event) => setScan(event.target.value)} /></label>
          <label>Qty<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
          <button type="submit">Tambah</button>
        </form> : <p className="empty-state">Akun ini tidak punya izin membuat penjualan.</p>}
        <div className="table-scroll" role="region" aria-label="Daftar item penjualan" tabIndex={0}><table className="dense-table"><thead><tr><th>Kode</th><th>Item</th><th className="num">Qty</th><th className="num">Harga</th><th className="num">Diskon %</th><th className="num">Subtotal</th></tr></thead>
          <tbody>{lines.map((line) => <tr key={line.item.id}><td>{line.item.sku}</td><td>{line.item.name}</td><td className="num">{line.qtyText ?? line.qty}</td><td className="num">{rupiah(line.unitPrice)}</td><td className="num">{line.discountPercent}</td><td className="num">{rupiah(lineSubtotal(line))}</td></tr>)}</tbody></table></div>
        {lines.length === 0 && <p className="empty-state">Scan item pertama untuk mulai transaksi.</p>}
      </div>

      <aside className="payment-panel" aria-label="Pembayaran">
        <h2>Pembayaran</h2>
        <div className="table-scroll" role="region" aria-label="Kanal pembayaran" tabIndex={0}><table className="dense-table small payment-table"><thead><tr><th>Kanal</th><th>Bank / Settlement</th><th className="num">Nominal</th></tr></thead><tbody>
          {bootstrap.paymentChannels.map((channel) => <tr key={channel.code}>
            <td>{channel.name}</td>
            <td>{channel.requiresBank ? <select aria-label={`Bank ${channel.name}`} value={selectedBank(channel.code)} onChange={(event) => setBankSelections((current) => ({ ...current, [channel.code]: event.target.value }))}>
              <option value="">Pilih bank</option>{activeBanks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
            </select> : <span className="muted">—</span>}</td>
            <td><input aria-label={`Nominal ${channel.name}`} inputMode="decimal" value={amounts[channel.code] ?? ''} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void submitSale(); } }} onChange={(event) => setAmounts((current) => ({ ...current, [channel.code]: event.target.value }))} /></td>
          </tr>)}
          {canCreateCredit && <tr className="credit-channel-row">
            <td><strong>Kredit</strong><small>Kredit / membuat piutang — bukan uang masuk</small></td>
            <td><span className="muted">piutang pelanggan</span></td>
            <td><input aria-label="Nominal Kredit" inputMode="decimal" value={amounts[CREDIT_CHANNEL_CODE] ?? ''} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void submitSale(); } }} onChange={(event) => setAmounts((current) => ({ ...current, [CREDIT_CHANNEL_CODE]: event.target.value }))} /></td>
          </tr>}
        </tbody></table></div>
        <dl className="payment-summary">
          <div><dt>Total belanja</dt><dd>{usesCredit && exactTotals.ok ? rupiahExactMinor(exactTotals.totalMinor) : rupiah(total)}</dd></div>
          <div><dt>Uang diterima</dt><dd>{usesCredit && exactTotals.ok ? rupiahExactMinor(exactTotals.totalTenderedMinor) : rupiah(settlement.totalPaid)}</dd></div>
          {usesCredit && <div className="credit-financed-row"><dt>Dibiayai kredit</dt><dd>{exactTotals.ok ? rupiahExactMinor(exactTotals.financedMinor) : '—'}</dd></div>}
          <div><dt>Kurang</dt><dd>{usesCredit && exactTotals.ok ? rupiahExactMinor(exactTotals.shortageMinor) : rupiah(settlement.shortage)}</dd></div>
          <div className="change-row"><dt>Kembali</dt><dd>{usesCredit && exactTotals.ok ? rupiahExactMinor(exactTotals.changeMinor) : rupiah(settlement.change)}</dd></div>
        </dl>
        {canCreateCredit && <KasirCreditPanel
          customers={customers}
          customersLoading={customersLoading}
          customersError={customersError}
          selectedCustomerId={selectedCustomerId}
          onCustomerChange={(customerId) => { setSelectedCustomerId(customerId); setCreditEvaluationState(null); setServerApprovalDraft(null); }}
          policy={creditPolicy}
          evaluation={currentEvaluation}
          evaluationStale={evaluationStale}
          evaluationBusy={evaluationBusy}
          evaluationError={evaluationError}
          evaluationEndpointAllowed={canEvaluateCreditPermission}
          dueDatePreview={dueDatePreview}
          dueDateSource={dueDateSource}
          canOverrideDueDate={canOverrideDueDate}
          dueDateOverride={dueDateOverride}
          dueDateOverrideReason={dueDateOverrideReason}
          onDueDateOverride={setDueDateOverride}
          onDueDateOverrideReason={setDueDateOverrideReason}
          approvalId={approvalId}
          approvalCode={approvalCode}
          approvalReason={approvalReason}
          onApprovalId={setApprovalId}
          onApprovalCode={setApprovalCode}
          onApprovalReason={setApprovalReason}
          approvalBusy={approvalBusy}
          approvalNotice={approvalNotice}
          approvalRequestPayloadReady={(creditEvaluationState !== null && !evaluationStale) || serverApprovalDraft !== null}
          approvalRequestAllowed={canRequestApproval}
          exposureReadable={canReadExposure}
          warningRecorded={preflight.warningRecorded}
          preflightErrors={preflightErrors}
          onEvaluate={() => { void evaluateCredit(); }}
          onRequestApproval={() => { void requestCreditApproval(); }}
        />}
        {canManageBanks && <form className="bank-form" onSubmit={addBank}>
          <strong>Bank / e-money</strong>
          <input aria-label="Nama bank" placeholder="Nama bank" value={bankName} onChange={(event) => setBankName(event.target.value)} required />
          <select aria-label="Jenis bank" value={bankKind} onChange={(event) => setBankKind(event.target.value === 'e_money' ? 'e_money' : 'bank')}><option value="bank">Bank</option><option value="e_money">E-money</option></select>
          <button type="submit" disabled={posting || bankName.trim() === ''}>Tambah</button>
        </form>}
        <p className="bank-list">{banks.map((bank) => bank.name).join(' · ')}</p>
      </aside>
    </div>

    {evidenceTargets.length > 0 && <AttachmentEvidencePanel
      targets={evidenceTargets}
      canUpload={me.permissions.includes('attachment.create')}
      csrfToken={me.csrfToken}
    />}

    <footer className="total-bar"><span>Total</span><strong>{usesCredit && exactTotals.ok ? rupiahExactMinor(exactTotals.totalMinor) : rupiah(total)}</strong>{canCreateSale && <button disabled={lines.length === 0 || posting || !session || (usesCredit && preflightErrors.length > 0)} onClick={submitSale}>{posting ? 'Menyimpan…' : 'Simpan Penjualan'}</button>}</footer>
  </section>;
}
