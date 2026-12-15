import { useEffect, useMemo, useRef, useState } from 'react';
import { apiPost } from '../api';
import { humanizeApiError } from '../auth.ts';
import { formatDateTime, rupiahExactMinor } from '../format';
import { optionalIdrInputToMinorString, parseIdrInputToMinorString, positiveQuantityInputToExactString } from '../exact-input.ts';
import { defaultWorkingLocationId, operableLocations, workingLocationId } from '../locations.ts';
import type { AuthMe, Bootstrap, DrawerSession } from '../types';
import { AttachmentEvidencePanel } from './AttachmentEvidencePanel.tsx';
import { buildPaymentEvidenceTargets, type PaymentEvidenceTarget } from './attachment-model.ts';
import { buildItemSkuLookup, createCartIdempotencySession, drawerPanelState, findItemByScan, lineSubtotalMinor, paymentSettlement, saleSubmissionPayload, saleSubmitFailureKind, saleTotalMinor, type PaymentAllocationInput, type SaleLine } from './kasir-model';
import { cartDraftHasContent, clearCartDraft, restoreCartDraft, snapshotCartDraft, writeCartDraft, type CartDraftScope, type KeyValueStorage, type RestoredCartDraft } from './kasir-draft.ts';
import { paymentSettlementAnnouncement, scanAddedAnnouncement } from './kasir-announcements.ts';
import { usePostCommitFocus } from './admin/usePostCommitFocus.ts';

function amountMinorInput(value: string): string | null {
  try { return optionalIdrInputToMinorString(value); } catch { return null; }
}

function exactAwareMinorLabel(value: string | null | undefined, status: string | undefined): string {
  if (value === null || value === undefined) return status === 'dirty_legacy' ? 'legacy dirty — exact tidak tersedia' : '—';
  const formatted = rupiahExactMinor(value);
  return status === 'exact' ? formatted : `legacy-only ${formatted}`;
}

function openingFloatLabel(session: DrawerSession): string {
  return exactAwareMinorLabel(session.openingFloatMinor, session.exactStatus?.openingFloatMinor);
}

const SALE_HISTORY_HREF = '#/audit?action=sale.document.posted&objectType=sale_document';
const AMBIGUOUS_SUBMIT_MESSAGE = 'Koneksi/timeout terputus sebelum status transaksi diketahui. Transaksi mungkin sudah tersimpan di server. Periksa riwayat penjualan sebelum input ulang; bila tidak ada catatan penjualan untuk draft ini, lanjutkan draft yang sama.';

function localDraftStorage(): KeyValueStorage | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage; } catch { return null; }
}

function openSessionAtLocation(bootstrap: Bootstrap, locationId: number | null): DrawerSession | null {
  if (locationId === null) return null;
  return (bootstrap.openDrawerSessions ?? []).find((candidate) => candidate.locationId === locationId) ?? null;
}

function cashierDraftScope(me: AuthMe, activeLocationId: number | null, session: DrawerSession | null, userId: string): CartDraftScope | null {
  if (activeLocationId === null) return null;
  return {
    userId,
    deviceId: me.deviceId,
    locationId: activeLocationId,
    cashSessionId: session?.sessionId ?? null,
  };
}

function sameDraftScope(left: CartDraftScope, right: CartDraftScope): boolean {
  return left.userId === right.userId
    && left.deviceId === right.deviceId
    && left.locationId === right.locationId
    && left.cashSessionId === right.cashSessionId;
}

function initialCartDraftRestore(me: AuthMe, bootstrap: Bootstrap, preferredLocationId: number | null): { scope: CartDraftScope; restored: RestoredCartDraft } | null {
  const storage = localDraftStorage();
  const activeLocationId = workingLocationId(preferredLocationId, me, bootstrap.locations, bootstrap.accessibleLocationIds);
  const session = openSessionAtLocation(bootstrap, activeLocationId);
  const scope = cashierDraftScope(me, activeLocationId, session, me.userId);
  if (storage === null || scope === null) return null;
  try {
    const restored = restoreCartDraft(storage, scope, bootstrap.items);
    return restored === null ? null : { scope, restored };
  } catch {
    return null;
  }
}

export function KasirScreen({ bootstrap, onPosted, me }: { bootstrap: Bootstrap; onPosted: () => void; me: AuthMe }) {
  const [locationId, setLocationId] = useState<number | null>(() => defaultWorkingLocationId(me, bootstrap.locations, bootstrap.accessibleLocationIds));
  const [initialDraft] = useState(() => initialCartDraftRestore(me, bootstrap, locationId));
  const [scan, setScan] = useState(''); const [qty, setQty] = useState('1');
  const [lines, setLines] = useState<SaleLine[]>(initialDraft?.restored.lines ?? []); const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null); const [posting, setPosting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [entryError, setEntryError] = useState<{ field: 'scan' | 'qty'; message: string } | null>(null);
  const [openingFloat, setOpeningFloat] = useState('');
  const [countedCash, setCountedCash] = useState(''); const [closeReport, setCloseReport] = useState<DrawerSession | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>(initialDraft?.restored.draft.paymentAmounts ?? {});
  const emptyPaymentFingerprint = JSON.stringify(bootstrap.paymentChannels.map((channel) => [channel.code, '']));
  const paymentCommitFingerprint = useRef(emptyPaymentFingerprint);
  const [bankSelections, setBankSelections] = useState<Record<string, string>>(initialDraft?.restored.draft.bankSelections ?? {});
  const [evidenceTargets, setEvidenceTargets] = useState<PaymentEvidenceTarget[]>([]);
  const [bankName, setBankName] = useState(''); const [bankKind, setBankKind] = useState<'bank' | 'e_money'>('bank');
  const [saleIdempotencySession] = useState(() => createCartIdempotencySession(undefined, initialDraft?.restored.draft.idempotencyKey ?? null));
  const [draftOwnerUserId, setDraftOwnerUserId] = useState(me.userId);
  const [draftRecovery, setDraftRecovery] = useState<{ lineCount: number; droppedLineCount: number; savedAt: string } | null>(() => {
    if (initialDraft === null || !cartDraftHasContent(initialDraft.restored.draft)) return null;
    return {
      lineCount: initialDraft.restored.lines.length,
      droppedLineCount: initialDraft.restored.droppedLineCount,
      savedAt: initialDraft.restored.draft.savedAt,
    };
  });
  const [saleSubmitAmbiguous, setSaleSubmitAmbiguous] = useState(false);
  const [resetDraftArmed, setResetDraftArmed] = useState(false);
  const saleInFlight = useRef(false);
  const lastPersistedDraftScope = useRef<CartDraftScope | null>(initialDraft?.scope ?? null);
  const { targetRef: scanInputRef, focusTargetSoon: focusScanSoon } = usePostCommitFocus<HTMLInputElement>();
  const { targetRef: locationSelectRef, focusTargetSoon: focusLocationSoon } = usePostCommitFocus<HTMLSelectElement>();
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
  const totalMinor = saleTotalMinor(lines);
  const itemBySku = useMemo(() => buildItemSkuLookup(bootstrap.items), [bootstrap.items]);
  const activeBanks = banks.filter((bank) => bank.active);
  const canOpenDrawer = me.permissions.includes('drawer.open');
  const canCloseDrawer = session !== null
    && me.permissions.includes('drawer.close')
    && (session.cashierId === me.userId || me.permissions.includes('drawer.close_other'));
  const canCreateSale = me.permissions.includes('sale.create');
  const canManageBanks = me.permissions.includes('payment.bank.manage');

  function focusAfterDrawerCommit(): void {
    if (canCreateSale) focusScanSoon();
    else focusLocationSoon();
  }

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
        amountMinor: amountMinorInput(amounts[channel.code] ?? '') ?? '0',
        bankId: settlementBankId ? Number(settlementBankId) : undefined,
      };
    }).filter((payment) => payment.amountMinor !== '0');
  }
  const payments = paymentInputs();
  const settlement = paymentSettlement(totalMinor, payments);
  const invalidAmount = bootstrap.paymentChannels.some((channel) => {
    const raw = amounts[channel.code] ?? '';
    return raw.trim() !== '' && amountMinorInput(raw) === null;
  });
  const missingBank = bootstrap.paymentChannels.some((channel) => channel.requiresBank && (amountMinorInput(amounts[channel.code] ?? '') ?? '0') !== '0' && !selectedBank(channel.code));
  const workspaceDraftHasContent = lines.length > 0 || Object.values(amounts).some((amount) => amount.trim() !== '') || saleIdempotencySession.currentKey() !== null;

  function currentDraftScope(): CartDraftScope | null {
    return cashierDraftScope(me, activeLocationId, session, draftOwnerUserId);
  }

  function persistCartDraftForScope(scope: CartDraftScope | null, idempotencyKey: string | null = saleIdempotencySession.currentKey()): void {
    const storage = localDraftStorage();
    if (scope === null || storage === null) return;
    const snapshot = snapshotCartDraft({ lines, paymentAmounts: amounts, bankSelections, idempotencyKey });
    if (!cartDraftHasContent(snapshot)) return;
    try { writeCartDraft(storage, scope, snapshot); } catch { /* durable recovery is best-effort; the sale path itself must never be blocked by local storage */ }
  }

  function clearCartDraftForScope(scope: CartDraftScope | null): void {
    const storage = localDraftStorage();
    if (scope === null || storage === null) return;
    try { clearCartDraft(storage, scope); } catch { /* local cleanup is best-effort; stale scoped drafts still fail closed on scope mismatch */ }
  }

  function persistCurrentCartDraft(idempotencyKey: string | null = saleIdempotencySession.currentKey()): void {
    persistCartDraftForScope(currentDraftScope(), idempotencyKey);
  }

  function clearPersistedCartDraft(): void {
    clearCartDraftForScope(currentDraftScope());
  }

  useEffect(() => {
    if (!workspaceDraftHasContent && draftOwnerUserId !== me.userId) setDraftOwnerUserId(me.userId);
  }, [workspaceDraftHasContent, draftOwnerUserId, me.userId]);

  useEffect(() => {
    const scope = currentDraftScope();
    persistCurrentCartDraft();
    const previousScope = lastPersistedDraftScope.current;
    if (scope !== null && previousScope !== null && !sameDraftScope(scope, previousScope)) clearCartDraftForScope(previousScope);
    if (scope !== null) lastPersistedDraftScope.current = scope;
    // persistCurrentCartDraft reads the current render's draft state and the stable idempotency session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, amounts, bankSelections, activeLocationId, session?.sessionId, draftOwnerUserId, me.deviceId]);

  function paymentFingerprint(): string {
    return JSON.stringify(bootstrap.paymentChannels.map((channel) => [channel.code, amounts[channel.code] ?? '']));
  }

  function announcePaymentCommitment(): void {
    const fingerprint = paymentFingerprint();
    if (paymentCommitFingerprint.current === fingerprint) return;
    paymentCommitFingerprint.current = fingerprint;
    if (lines.length === 0 || invalidAmount) { setStatusMessage(''); return; }
    const announcement = paymentSettlementAnnouncement(settlement);
    if (announcement !== null) setStatusMessage(announcement);
    else setStatusMessage('');
  }

  /**
   * Returns focus to the scan input and selects its contents so the next
   * scan overwrites whatever is left in the field. focusScanSoon survives
   * the disabled-busy commit race; the trailing timeout runs after the
   * focus handoff queued inside it, so the selection only applies once
   * focus verifiably sits on the input.
   */
  function refocusScanForNextEntry(): void {
    focusScanSoon();
    window.setTimeout(() => {
      const input = scanInputRef.current;
      if (input !== null && input.ownerDocument.activeElement === input) input.select();
    }, 0);
  }

  function addLine(event: React.FormEvent): void {
    event.preventDefault(); setError(null); setNotice(null); setEntryError(null);
    const item = findItemByScan(itemBySku, scan);
    if (!item) { setEntryError({ field: 'scan', message: 'Item tidak ditemukan. Scan/isi kode exact.' }); refocusScanForNextEntry(); return; }
    let qtyExact: string;
    try { qtyExact = positiveQuantityInputToExactString(qty); } catch { setEntryError({ field: 'qty', message: 'Qty harus exact desimal scale-6 dan lebih dari nol.' }); return; }
    const unitPriceMinor = item.priceMinor;
    if (unitPriceMinor === undefined) { setEntryError({ field: 'scan', message: 'Harga exact item belum tersedia; transaksi tidak boleh memakai angka legacy.' }); refocusScanForNextEntry(); return; }
    const nextLine = { item, qtyExact, unitPriceMinor, discountPercentExact: '0' };
    const nextLines = [...lines.filter((line) => line.item.id !== item.id), nextLine];
    setLines(nextLines);
    setStatusMessage(scanAddedAnnouncement(item, saleTotalMinor(nextLines)));
    setScan(''); setQty('1');
    refocusScanForNextEntry();
  }
  async function openDrawer(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    // Defense in depth beneath the render decision: without a real operable
    // working location there is no honest drawer target at all.
    if (activeLocationId === null) return;
    setPosting(true); setError(null); setNotice(null);
    try {
      const opened = await apiPost<DrawerSession>('/api/drawer/open', { locationId: activeLocationId, openingFloatMinor: parseIdrInputToMinorString(openingFloat), idempotencyKey: crypto.randomUUID() }, { csrfToken: me.csrfToken });
      const preOpenScope = currentDraftScope();
      persistCartDraftForScope({ userId: draftOwnerUserId, deviceId: me.deviceId, locationId: activeLocationId, cashSessionId: opened.sessionId });
      clearCartDraftForScope(preOpenScope);
      setCountedCash(''); setCloseReport(null); onPosted(); focusAfterDrawerCommit();
    } catch (err) { setError(humanizeApiError(err, 'Gagal membuka laci.')); }
    finally { setPosting(false); }
  }
  async function closeDrawer(event: React.FormEvent): Promise<void> {
    event.preventDefault(); if (!session) return;
    setPosting(true); setError(null); setNotice(null);
    try {
      const closed = await apiPost<DrawerSession>('/api/drawer/close', { sessionId: session.sessionId, countedCashMinor: parseIdrInputToMinorString(countedCash), idempotencyKey: crypto.randomUUID() }, { csrfToken: me.csrfToken });
      setCloseReport(closed); setCountedCash(''); onPosted(); focusAfterDrawerCommit();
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

  function discardCartDraft(): void {
    saleIdempotencySession.finishCart();
    clearPersistedCartDraft();
    setLines([]); setScan(''); setQty('1'); setAmounts({}); setBankSelections({}); setEvidenceTargets([]);
    setDraftRecovery(null); setSaleSubmitAmbiguous(false); setStatusMessage(''); setError(null);
    paymentCommitFingerprint.current = emptyPaymentFingerprint;
  }

  function resetCartDraft(): void {
    if (!resetDraftArmed) { setResetDraftArmed(true); return; }
    setResetDraftArmed(false);
    discardCartDraft();
    setNotice('Draft kasir dikosongkan.');
    refocusScanForNextEntry();
  }

  function continueRecoveredDraft(): void {
    setDraftRecovery(null);
    refocusScanForNextEntry();
  }

  function deleteRecoveredDraft(): void {
    setResetDraftArmed(false);
    discardCartDraft();
    setNotice('Draft dipulihkan dihapus.');
    refocusScanForNextEntry();
  }

  async function submitSale(): Promise<void> {
    if (!canCreateSale) return;
    if (!session) { setError('Buka sesi laci dulu sebelum menyimpan penjualan.'); return; }
    if (invalidAmount) { setError('Nominal pembayaran harus angka nol atau lebih.'); return; }
    if (missingBank) { setError('Bank settlement wajib dipilih untuk kanal non-tunai.'); return; }
    if (settlement.shortageMinor !== '0') { setError(`Pembayaran kurang ${rupiahExactMinor(settlement.shortageMinor)}.`); return; }
    if (saleInFlight.current) return;
    saleInFlight.current = true;
    setPosting(true); setError(null); setNotice(null); setSaleSubmitAmbiguous(false);
    const submissionKey = saleIdempotencySession.keyForSubmit();
    persistCurrentCartDraft(submissionKey);
    try {
      const result = await apiPost<{ refId: string; changeMinor: string; paymentAllocationIds: number[] }>('/api/sales', saleSubmissionPayload({
        locationId: session.locationId, cashSessionId: session.sessionId, idempotencyKey: submissionKey,
        lines,
        payments,
      }), { csrfToken: me.csrfToken });
      const evidenceTargets = buildPaymentEvidenceTargets(payments, result.paymentAllocationIds, bootstrap.paymentChannels);
      saleIdempotencySession.finishCart();
      clearPersistedCartDraft();
      setLines([]); setScan(''); setQty('1'); setAmounts({}); setBankSelections({}); setStatusMessage(''); setDraftRecovery(null); setResetDraftArmed(false);
      paymentCommitFingerprint.current = emptyPaymentFingerprint;
      refocusScanForNextEntry();
      setEvidenceTargets(evidenceTargets);
      setNotice(`Penjualan ${result.refId} tersimpan. Total bayar ${rupiahExactMinor(settlement.totalPaidMinor)}. Kembalian ${rupiahExactMinor(result.changeMinor)}.`);
      onPosted();
    } catch (err) {
      const ambiguousNetwork = saleSubmitFailureKind(err) === 'ambiguous-network';
      setSaleSubmitAmbiguous(ambiguousNetwork);
      setError(ambiguousNetwork ? AMBIGUOUS_SUBMIT_MESSAGE : humanizeApiError(err, 'Gagal menyimpan penjualan.'));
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
      {activeLocationId !== null && <div className="drawer-location"><label>Lokasi kerja<select ref={locationSelectRef} value={activeLocationId} onChange={(event) => setLocationId(Number(event.target.value))}>{operable.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label></div>}
      {panel.kind === 'no-operable-location' && <div className="drawer-form">
        <strong>Sesi laci tidak tersedia</strong>
        <span className="muted">Tidak ada lokasi kerja yang dapat dioperasikan akun ini di perangkat ini. Minta owner/admin memeriksa scope lokasi akun atau penugasan perangkat.</span>
      </div>}
      {panel.kind === 'close-form' && session !== null && <form className="drawer-form" onSubmit={closeDrawer}>
        <span><strong>Sesi laci</strong> #{session.sessionId} · {activeLocationName} · {session.cashierId}</span>
        <span>Modal awal <strong>{openingFloatLabel(session)}</strong></span>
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
      {closeReport && <p className="close-report" role="status">Laci #{closeReport.sessionId} tutup: seharusnya <strong>{exactAwareMinorLabel(closeReport.expectedCashMinor, closeReport.exactStatus?.expectedCashMinor)}</strong>, hitung fisik <strong>{exactAwareMinorLabel(closeReport.countedCashMinor, closeReport.exactStatus?.countedCashMinor)}</strong>, selisih <strong>{exactAwareMinorLabel(closeReport.differenceMinor, closeReport.exactStatus?.differenceMinor)}</strong>.</p>}
    </section>

    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{statusMessage}</p>
    {draftRecovery && <section className="draft-recovery-banner" role="status" aria-label="Draft kasir dipulihkan">
      <div className="draft-recovery-copy">
        <strong>Draft kasir dipulihkan.</strong>
        <span>
          {draftRecovery.lineCount === 0
            ? 'Tidak ada baris item yang dapat dipulihkan; periksa nominal pembayaran yang tersisa.'
            : `${draftRecovery.lineCount} baris item dipulihkan.`}
          {draftRecovery.droppedLineCount > 0 ? ` ${draftRecovery.droppedLineCount} baris lama tidak dipulihkan karena harga exact item tidak tersedia lagi.` : ''}
          {' '}Disimpan {formatDateTime(draftRecovery.savedAt)}. Periksa ulang item, total, dan pembayaran sebelum menyimpan.
        </span>
      </div>
      <div className="draft-recovery-actions">
        <button type="button" onClick={continueRecoveredDraft}>Lanjutkan draft</button>
        <button type="button" className="danger-action" onClick={deleteRecoveredDraft}>Hapus draft</button>
      </div>
    </section>}
    {error && <p className="error-banner" role="alert">
      <span>{error}</span>
      {saleSubmitAmbiguous && <span className="error-banner-action">
        {me.permissions.includes('audit.read')
          ? <a href={SALE_HISTORY_HREF}>Buka riwayat penjualan</a>
          : 'Akun ini tidak punya akses audit; minta owner/admin memeriksa riwayat penjualan.'}
      </span>}
    </p>}
    {notice && <p className="success-banner" role="status">{notice}</p>}

    <div className="cashier-workspace">
      <div className="sale-entry">
        {canCreateSale ? <form className="scan-form" onSubmit={addLine}>
          <label>Scan / kode item<input ref={scanInputRef} autoFocus aria-invalid={entryError?.field === 'scan' ? true : undefined} aria-describedby={entryError?.field === 'scan' ? 'scan-entry-error' : undefined} value={scan} onChange={(event) => { setScan(event.target.value); if (entryError?.field === 'scan') setEntryError(null); }} /></label>
          <label>Qty<input inputMode="decimal" aria-invalid={entryError?.field === 'qty' ? true : undefined} aria-describedby={entryError?.field === 'qty' ? 'scan-entry-error' : undefined} value={qty} onChange={(event) => { setQty(event.target.value); if (entryError?.field === 'qty') setEntryError(null); }} /></label>
          <button type="submit">Tambah</button>
          {entryError && <p id="scan-entry-error" className="field-error scan-entry-error" role="alert">{entryError.message}</p>}
        </form> : <p className="empty-state">Akun ini tidak punya izin membuat penjualan.</p>}
        <div className="table-scroll" role="region" aria-label="Daftar item penjualan" tabIndex={0}><table className="dense-table"><thead><tr><th>Kode</th><th>Item</th><th className="num">Qty</th><th className="num">Harga</th><th className="num">Diskon %</th><th className="num">Subtotal</th></tr></thead>
          <tbody>{lines.map((line) => <tr key={line.item.id}><td>{line.item.sku}</td><td>{line.item.name}</td><td className="num">{line.qtyExact}</td><td className="num">{rupiahExactMinor(line.unitPriceMinor)}</td><td className="num">{line.discountPercentExact}</td><td className="num">{rupiahExactMinor(lineSubtotalMinor(line))}</td></tr>)}</tbody></table></div>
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
            <td><input aria-label={`Nominal ${channel.name}`} inputMode="decimal" value={amounts[channel.code] ?? ''} onBlur={announcePaymentCommitment} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void submitSale(); } }} onChange={(event) => setAmounts((current) => ({ ...current, [channel.code]: event.target.value }))} /></td>
          </tr>)}
        </tbody></table></div>
        <dl className="payment-summary">
          <div><dt>Total belanja</dt><dd>{rupiahExactMinor(totalMinor)}</dd></div>
          <div><dt>Total bayar</dt><dd>{rupiahExactMinor(settlement.totalPaidMinor)}</dd></div>
          <div><dt>Kurang</dt><dd>{rupiahExactMinor(settlement.shortageMinor)}</dd></div>
          <div className="change-row"><dt>Kembali</dt><dd>{rupiahExactMinor(settlement.changeMinor)}</dd></div>
        </dl>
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

    <footer className="total-bar"><span>Total</span><strong>{rupiahExactMinor(totalMinor)}</strong>{canCreateSale && <button type="button" className={resetDraftArmed ? 'danger-action' : 'secondary-action'} disabled={!workspaceDraftHasContent || posting} onClick={resetCartDraft}>{resetDraftArmed ? 'Konfirmasi kosongkan' : 'Kosongkan draft'}</button>}{canCreateSale && <button disabled={lines.length === 0 || posting || !session} onClick={submitSale}>{posting ? 'Menyimpan…' : 'Simpan Penjualan'}</button>}</footer>
  </section>;
}
