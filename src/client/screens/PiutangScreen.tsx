import { useEffect, useMemo, useState } from 'react';
import {
  fetchReminderConfig,
  fetchReminderDigest,
  fetchReminderRecipients,
  postFollowUp,
  postRecipient,
  postRecipientRevoke,
  postReminderRun,
  postSnooze,
  updateReminderConfig,
} from '../piutang-api.ts';
import { humanizeApiError } from '../auth.ts';
import { formatDateId, formatDateTime, rupiahAccountingMinor } from '../format.ts';
import { operableLocations } from '../locations.ts';
import type { AuthMe, Bootstrap } from '../types.ts';
import { TableScrollRegion } from '../TableScrollRegion.tsx';
import { PiutangOpenItems } from './PiutangOpenItems.tsx';
import {
  bucketLabel,
  bucketSummaryRows,
  followupDraftError,
  reminderCapabilities,
  reminderDigestState,
  reminderLocationId,
  reminderWhatsAppAction,
  type FollowupDraft,
  type ReminderConfig,
  type ReminderDigest,
  type ReminderRecipient,
} from './piutang-model.ts';
import {
  clearPiutangFollowupDraft,
  piutangFollowupDraftHasContent,
  readPiutangFollowupDraft,
  writePiutangFollowupDraft,
  type PiutangFollowupDraftScope,
} from './piutang-draft.ts';
import type { KeyValueStorage } from './kasir-draft.ts';

function localDraftStorage(): KeyValueStorage | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage; } catch { return null; }
}

const emptyFollowupDraft = (): FollowupDraft => ({ invoiceId: '', outcome: 'contacted', promiseDate: '', note: '' });

function followupScopeKey(scope: PiutangFollowupDraftScope | null): string {
  return scope === null ? 'none' : `${scope.userId}:${scope.deviceId}:${scope.locationId}`;
}

const outcomeOptions = [
  ['contacted', 'Sudah dihubungi'],
  ['promise_to_pay', 'Janji bayar'],
  ['invoice_requested', 'Minta invoice'],
  ['dispute', 'Sengketa'],
  ['no_response', 'Tidak ada respons'],
  ['other', 'Lainnya'],
] as const;

export function PiutangScreen({ bootstrap, me }: { bootstrap: Bootstrap; me: AuthMe }) {
  const capabilities = reminderCapabilities(me);
  const operable = operableLocations(bootstrap.locations, bootstrap.accessibleLocationIds);
  const [preferredLocation, setPreferredLocation] = useState<number | null>(null);
  const effectiveLocationId = reminderLocationId(preferredLocation, me, bootstrap.locations, bootstrap.accessibleLocationIds);
  const [digest, setDigest] = useState<ReminderDigest | null>(null);
  const [config, setConfig] = useState<ReminderConfig | null>(null);
  const [recipients, setRecipients] = useState<ReminderRecipient[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const followupScope: PiutangFollowupDraftScope | null = effectiveLocationId === null
    ? null
    : { userId: me.userId, deviceId: me.deviceId, locationId: effectiveLocationId };
  const currentFollowupScopeKey = followupScopeKey(followupScope);
  const [initialFollowupDraft] = useState(() => {
    const storage = localDraftStorage();
    if (storage === null || followupScope === null) return null;
    try { return readPiutangFollowupDraft(storage, followupScope); } catch { return null; }
  });
  const [followupDraft, setFollowupDraft] = useState<FollowupDraft>(initialFollowupDraft ?? emptyFollowupDraft());
  const [followupRecovery, setFollowupRecovery] = useState<{ savedAt: string } | null>(() => (
    initialFollowupDraft !== null && piutangFollowupDraftHasContent(initialFollowupDraft) ? { savedAt: initialFollowupDraft.savedAt } : null
  ));
  const [loadedFollowupScopeKey, setLoadedFollowupScopeKey] = useState(currentFollowupScopeKey);
  const [snoozeDraft, setSnoozeDraft] = useState({ targetType: 'invoice' as 'invoice' | 'customer', targetId: '', snoozedUntil: '', reason: '' });
  const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null);
  const [confirmManualRun, setConfirmManualRun] = useState(false);
  const [recipientDraft, setRecipientDraft] = useState({
    displayName: '', channel: 'telegram', privacyMode: 'inherit' as 'inherit' | 'ringkas' | 'detail',
    scopeMode: 'all' as 'all' | 'selected', locationIds: [] as number[], telegramChatId: '', telegramUsername: '',
  });

  const invoiceOptions = useMemo(() => digest?.items ?? [], [digest]);

  async function loadDigest(locationId: number): Promise<void> {
    setLoading(true);
    try {
      setDigest(await fetchReminderDigest(locationId));
      setError(null);
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal memuat pengingat piutang.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!capabilities.canView || effectiveLocationId === null) {
      setDigest(null);
      return;
    }
    void loadDigest(effectiveLocationId);
  }, [capabilities.canView, effectiveLocationId]);

  useEffect(() => {
    if (loadedFollowupScopeKey === currentFollowupScopeKey) return;
    const storage = localDraftStorage();
    const restored = storage !== null && followupScope !== null ? readPiutangFollowupDraft(storage, followupScope) : null;
    setFollowupDraft(restored ?? emptyFollowupDraft());
    setFollowupRecovery(restored !== null && piutangFollowupDraftHasContent(restored) ? { savedAt: restored.savedAt } : null);
    setLoadedFollowupScopeKey(currentFollowupScopeKey);
  }, [loadedFollowupScopeKey, currentFollowupScopeKey]);

  useEffect(() => {
    if (loadedFollowupScopeKey !== currentFollowupScopeKey || followupScope === null) return;
    const storage = localDraftStorage();
    if (storage === null) return;
    try {
      if (!piutangFollowupDraftHasContent(followupDraft)) {
        clearPiutangFollowupDraft(storage, followupScope);
        return;
      }
      const prior = readPiutangFollowupDraft(storage, followupScope);
      const unchanged = prior !== null
        && prior.invoiceId === followupDraft.invoiceId
        && prior.outcome === followupDraft.outcome
        && prior.promiseDate === followupDraft.promiseDate
        && prior.note === followupDraft.note;
      writePiutangFollowupDraft(storage, followupScope, {
        ...followupDraft,
        savedAt: unchanged ? prior.savedAt : new Date().toISOString(),
      });
    } catch { /* durable recovery is best-effort and must never block follow-up entry */ }
  }, [followupDraft, loadedFollowupScopeKey, currentFollowupScopeKey]);

  function clearPersistedFollowupDraft(): void {
    const storage = localDraftStorage();
    if (storage === null || followupScope === null) return;
    try { clearPiutangFollowupDraft(storage, followupScope); } catch { /* scoped stale data still fails closed */ }
  }

  function continueRecoveredFollowupDraft(): void {
    setFollowupRecovery(null);
  }

  function deleteRecoveredFollowupDraft(): void {
    clearPersistedFollowupDraft();
    setFollowupDraft(emptyFollowupDraft());
    setFollowupRecovery(null);
    setSuccess('Draft piutang dipulihkan dihapus.');
  }

  useEffect(() => {
    let cancelled = false;
    async function loadAdminData(): Promise<void> {
      try {
        if (capabilities.canConfigure) {
          const nextConfig = await fetchReminderConfig();
          if (!cancelled) setConfig(nextConfig);
        }
        if (capabilities.canManageRecipients) {
          const nextRecipients = await fetchReminderRecipients();
          if (!cancelled) setRecipients(nextRecipients);
        }
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat konfigurasi piutang.'));
      }
    }
    void loadAdminData();
    return () => { cancelled = true; };
  }, [capabilities.canConfigure, capabilities.canManageRecipients]);

  async function refreshAfterMutation(message: string): Promise<void> {
    setSuccess(message);
    if (effectiveLocationId !== null) await loadDigest(effectiveLocationId);
  }

  function exportAgingCsv(): void {
    if (effectiveLocationId === null) return;
    window.location.assign(`/api/piutang/open-items/export?originLocationId=${effectiveLocationId}`);
  }

  async function submitFollowUp(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (effectiveLocationId === null) return;
    const validation = followupDraftError(followupDraft);
    if (validation !== null) {
      setError(validation);
      return;
    }
    setBusy(true); setError(null); setSuccess(null);
    try {
      await postFollowUp({
        invoiceId: followupDraft.invoiceId,
        locationId: effectiveLocationId,
        outcome: followupDraft.outcome,
        ...(followupDraft.promiseDate ? { promiseDate: followupDraft.promiseDate } : {}),
        ...(followupDraft.note.trim() ? { note: followupDraft.note.trim() } : {}),
      }, me.csrfToken);
      clearPersistedFollowupDraft();
      setFollowupDraft(emptyFollowupDraft());
      setFollowupRecovery(null);
      await refreshAfterMutation('Tindak lanjut piutang tercatat.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal mencatat tindak lanjut piutang.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitSnooze(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (effectiveLocationId === null) return;
    if (!snoozeDraft.targetId.trim() || !snoozeDraft.snoozedUntil || !snoozeDraft.reason.trim()) {
      setError('Target, tanggal snooze, dan alasan wajib diisi.');
      return;
    }
    setBusy(true); setError(null); setSuccess(null);
    try {
      await postSnooze({ ...snoozeDraft, targetId: snoozeDraft.targetId.trim(), reason: snoozeDraft.reason.trim(), locationId: effectiveLocationId }, me.csrfToken);
      setSnoozeDraft({ targetType: 'invoice', targetId: '', snoozedUntil: '', reason: '' });
      await refreshAfterMutation('Pengingat ditunda sesuai target.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal menunda pengingat.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitConfig(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (config === null) return;
    setBusy(true); setError(null); setSuccess(null);
    try {
      setConfig(await updateReminderConfig(config, me.csrfToken));
      setSuccess('Konfigurasi pengingat tersimpan.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal menyimpan konfigurasi pengingat.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitRecipient(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!recipientDraft.displayName.trim()) {
      setError('Nama recipient wajib diisi.');
      return;
    }
    if (!recipientDraft.telegramChatId.trim()) {
      setError('Chat ID Telegram wajib diisi pada slice manual ini.');
      return;
    }
    if (recipientDraft.scopeMode === 'selected' && recipientDraft.locationIds.length === 0) {
      setError('Pilih minimal satu lokasi untuk recipient scope selected.');
      return;
    }
    setBusy(true); setError(null); setSuccess(null);
    try {
      await postRecipient({
        displayName: recipientDraft.displayName.trim(),
        channel: 'telegram',
        privacyMode: recipientDraft.privacyMode,
        scopeMode: recipientDraft.scopeMode,
        locationIds: recipientDraft.scopeMode === 'selected' ? recipientDraft.locationIds : [],
        ...(recipientDraft.telegramChatId.trim() ? { telegramChatId: recipientDraft.telegramChatId.trim() } : {}),
        ...(recipientDraft.telegramUsername.trim() ? { telegramUsername: recipientDraft.telegramUsername.trim() } : {}),
      }, me.csrfToken);
      setRecipientDraft({ displayName: '', channel: 'telegram', privacyMode: 'inherit', scopeMode: 'all', locationIds: [], telegramChatId: '', telegramUsername: '' });
      setRecipients(await fetchReminderRecipients());
      setSuccess('Recipient pengingat ditambahkan.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal menambah recipient pengingat.'));
    } finally {
      setBusy(false);
    }
  }

  async function runReminderNow(): Promise<void> {
    setBusy(true); setError(null); setSuccess(null);
    try {
      const result = await postReminderRun(me.csrfToken);
      setConfirmManualRun(false);
      if (result.status === 'failed') {
        setError(`Run pengingat gagal: ${result.error ?? 'penyebab tidak diketahui'}`);
      } else if (result.status === 'no_source') {
        setSuccess('Run pengingat selesai, tetapi sumber open-items piutang belum tersedia.');
      } else {
        setSuccess(`Run pengingat selesai: ${result.sentCount} terkirim, ${result.deliveriesCreated} delivery baru, ${result.candidatesCount} kandidat dokumen.`);
      }
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal menjalankan pengingat manual.'));
    } finally {
      setBusy(false);
    }
  }

  function announceManualWhatsApp(channel: 'deep-link' | 'copy'): void {
    setError(null);
    setSuccess(channel === 'deep-link'
      ? 'WhatsApp manual disiapkan; pengiriman tetap dilakukan staf di aplikasi WhatsApp.'
      : 'Pesan WhatsApp disalin; pengiriman tetap manual di aplikasi WhatsApp.');
  }

  async function recordManualWhatsAppSent(item: ReminderDigest['items'][number]): Promise<void> {
    const action = reminderWhatsAppAction(item);
    if (action === null || effectiveLocationId === null) return;
    setBusy(true); setError(null); setSuccess(null);
    try {
      await postFollowUp({
        invoiceId: item.invoiceId,
        locationId: effectiveLocationId,
        outcome: 'contacted',
        note: `Pengingat WhatsApp manual terkirim ke ${action.contactLabel}.`,
      }, me.csrfToken);
      await refreshAfterMutation('Pengiriman manual WhatsApp tercatat sebagai follow-up.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal mencatat pengiriman manual WhatsApp.'));
    } finally {
      setBusy(false);
    }
  }

  async function copyWhatsAppMessage(item: ReminderDigest['items'][number]): Promise<void> {
    const action = reminderWhatsAppAction(item);
    if (action === null) return;
    try {
      await navigator.clipboard.writeText(action.message);
      announceManualWhatsApp('copy');
    } catch {
      setError('Pesan belum tersalin. Izinkan akses clipboard browser lalu coba lagi.');
      setSuccess(null);
    }
  }

  async function revokeRecipient(recipient: ReminderRecipient): Promise<void> {
    setBusy(true); setError(null); setSuccess(null);
    try {
      await postRecipientRevoke(recipient.id, me.csrfToken);
      setRecipients(await fetchReminderRecipients());
      setPendingRevokeId(null);
      setSuccess('Recipient pengingat dicabut; histori recipient tetap tersimpan.');
    } catch (err) {
      setError(humanizeApiError(err, 'Gagal mencabut recipient pengingat.'));
    } finally {
      setBusy(false);
    }
  }

  const digestState = digest === null ? 'empty' : reminderDigestState(digest);

  return <section className="module-screen piutang-screen">
    <div className="piutang-heading">
      <div>
        <h1>Piutang</h1>
        <p className="admin-copy">Open items dan pengingat piutang harian berbasis data aplikasi. Layar ini tidak mengisi atau mengubah saldo piutang; sumber dokumen tetap dimiliki receivables-core.</p>
      </div>
      <label>Lokasi
        <select value={effectiveLocationId ?? ''} onChange={(event) => setPreferredLocation(Number(event.target.value))} disabled={operable.length === 0}>
          {effectiveLocationId === null && <option value="">Tidak ada lokasi</option>}
          {operable.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <div className="admin-button-row print-hidden">
        <button type="button" className="secondary-action" disabled={effectiveLocationId === null} onClick={exportAgingCsv}>Export CSV</button>
        <button type="button" className="secondary-action" disabled={effectiveLocationId === null} onClick={() => window.print()}>Print</button>
      </div>
    </div>

    {followupRecovery && <section className="draft-recovery-banner" role="status" aria-label="Draft piutang dipulihkan">
      <div className="draft-recovery-copy">
        <strong>Draft piutang dipulihkan.</strong>
        <span>Disimpan {formatDateTime(followupRecovery.savedAt)}. Periksa invoice, outcome, tanggal janji, dan catatan sebelum submit.</span>
      </div>
      <div className="draft-recovery-actions">
        <button type="button" onClick={continueRecoveredFollowupDraft}>Lanjutkan draft</button>
        <button type="button" className="danger-action" onClick={deleteRecoveredFollowupDraft}>Hapus draft</button>
      </div>
    </section>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {success && <p className="success-banner" role="status">{success}</p>}
    {capabilities.canView && loading && <p className="loading" role="status">Memuat digest piutang…</p>}
    {effectiveLocationId === null && <p className="empty-state">Tidak ada lokasi operasional dalam scope akun ini.</p>}
    {me.permissions.includes('piutang.read') && <PiutangOpenItems locationId={effectiveLocationId} locations={bootstrap.locations} />}
    {capabilities.canView && digestState === 'source-unavailable' && <div className="admin-warning" role="status">
      <strong>Sumber piutang belum tersedia.</strong> Receivables-core belum menyediakan kontrak <code>receivable_reminder_open_items</code>, jadi digest tidak menganggap piutang kosong. Konfigurasi bisa disiapkan, tetapi angka dokumen menunggu integrasi sumber.
    </div>}
    {capabilities.canView && digestState === 'empty' && effectiveLocationId !== null && !loading && <p className="empty-state">Tidak ada dokumen piutang yang masuk bucket pengingat pada lokasi ini.</p>}

    {capabilities.canView && digest !== null && digestState === 'data' && <>
      <div className="piutang-summary" role="group" aria-label="Ringkasan bucket pengingat">
        {bucketSummaryRows(digest).map((row) => <div key={row.key}>
          <span>{row.label}</span>
          <strong>{row.count} dok</strong>
          <b>{rupiahAccountingMinor(row.amountMinor)}</b>
        </div>)}
      </div>
      {digest.priorityCustomers.length > 0 && <section className="admin-subpanel" aria-labelledby="prioritas-piutang-title">
        <h2 id="prioritas-piutang-title">Prioritas follow-up</h2>
        <TableScrollRegion label="Prioritas follow-up piutang"><table className="dense-table small"><thead><tr><th>Pelanggan</th><th className="num">Dokumen</th><th className="num">Nominal overdue</th><th className="num">Overdue tertua</th></tr></thead>
          <tbody>{digest.priorityCustomers.map((customer) => <tr key={customer.customerId}><td>{customer.customerName}</td><td className="num">{customer.documentCount}</td><td className="num">{rupiahAccountingMinor(customer.amountMinor)}</td><td className="num">{customer.oldestOverdueDays} hari</td></tr>)}</tbody></table></TableScrollRegion>
      </section>}
      <section className="admin-subpanel" aria-labelledby="dokumen-piutang-title">
        <h2 id="dokumen-piutang-title">Dokumen dalam bucket</h2>
        <TableScrollRegion label="Dokumen dalam bucket piutang"><table className="dense-table"><thead><tr><th>Invoice</th><th>Pelanggan</th><th>Kontak WhatsApp</th><th>Bucket</th><th>Jatuh tempo</th><th className="num">Sisa</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>{digest.items.map((item) => {
            const whatsappAction = reminderWhatsAppAction(item);
            return <tr key={item.invoiceId}>
              <td className="strong">{item.invoiceId}</td><td>{item.customerName}</td>
              <td>{whatsappAction === null ? 'Tidak ada' : <>{whatsappAction.contactLabel}<br /><span>{whatsappAction.normalized.e164}</span></>}</td>
              <td>{bucketLabel(item.bucket)}</td><td>{formatDateId(item.dueDate)}</td><td className="num">{rupiahAccountingMinor(item.outstandingAmountMinor)}</td><td>{item.status}</td>
              <td>{whatsappAction === null
                ? <span className="field-help">Nomor WhatsApp belum valid</span>
                : <span className="admin-inline-actions">
                    <a className="button-link" href={whatsappAction.deepLink} target="_blank" rel="noreferrer" onClick={() => announceManualWhatsApp('deep-link')}>WhatsApp</a>
                    <button type="button" className="secondary-action" disabled={busy} onClick={() => { void copyWhatsAppMessage(item); }}>Salin pesan</button>
                    {capabilities.canFollowUp && <button type="button" className="secondary-action" disabled={busy} onClick={() => { void recordManualWhatsAppSent(item); }}>Catat WA terkirim</button>}
                  </span>}</td>
            </tr>;
          })}</tbody></table></TableScrollRegion>
      </section>
    </>}

    {capabilities.canFollowUp && effectiveLocationId !== null && <div className="piutang-actions-grid print-hidden">
      <form className="admin-form piutang-panel" onSubmit={submitFollowUp} aria-labelledby="followup-title">
        <h2 id="followup-title">Catat tindak lanjut</h2>
        <label>Invoice<select value={followupDraft.invoiceId} onChange={(event) => setFollowupDraft((draft) => ({ ...draft, invoiceId: event.target.value }))}>
          <option value="">Pilih invoice</option>
          {invoiceOptions.map((item) => <option key={item.invoiceId} value={item.invoiceId}>{item.invoiceId} — {item.customerName}</option>)}
        </select></label>
        <label>Outcome<select value={followupDraft.outcome} onChange={(event) => setFollowupDraft((draft) => ({ ...draft, outcome: event.target.value as FollowupDraft['outcome'] }))}>
          {outcomeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {followupDraft.outcome === 'promise_to_pay' && <label>Tanggal janji bayar<input type="date" value={followupDraft.promiseDate} onChange={(event) => setFollowupDraft((draft) => ({ ...draft, promiseDate: event.target.value }))} /></label>}
        <label>Catatan<input value={followupDraft.note} onChange={(event) => setFollowupDraft((draft) => ({ ...draft, note: event.target.value }))} /></label>
        <button type="submit" disabled={busy || invoiceOptions.length === 0}>Catat follow-up</button>
      </form>

      <form className="admin-form piutang-panel" onSubmit={submitSnooze} aria-labelledby="snooze-title">
        <h2 id="snooze-title">Tunda pengingat</h2>
        <label>Target<select value={snoozeDraft.targetType} onChange={(event) => setSnoozeDraft((draft) => ({ ...draft, targetType: event.target.value as 'invoice' | 'customer', targetId: '' }))}>
          <option value="invoice">Invoice</option><option value="customer">Pelanggan</option>
        </select></label>
        <label>ID target<input list="piutang-target-options" value={snoozeDraft.targetId} onChange={(event) => setSnoozeDraft((draft) => ({ ...draft, targetId: event.target.value }))} /></label>
        <datalist id="piutang-target-options">
          {snoozeDraft.targetType === 'invoice'
            ? invoiceOptions.map((item) => <option key={item.invoiceId} value={item.invoiceId}>{item.customerName}</option>)
            : [...new Map(invoiceOptions.map((item) => [item.customerId, item.customerName])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </datalist>
        <label>Snooze sampai<input type="date" value={snoozeDraft.snoozedUntil} onChange={(event) => setSnoozeDraft((draft) => ({ ...draft, snoozedUntil: event.target.value }))} /></label>
        <label>Alasan<input value={snoozeDraft.reason} onChange={(event) => setSnoozeDraft((draft) => ({ ...draft, reason: event.target.value }))} /></label>
        <button type="submit" disabled={busy}>Simpan snooze</button>
      </form>
    </div>}

    {(capabilities.canConfigure || capabilities.canManageRecipients) && <div className="piutang-admin-grid print-hidden">
      {capabilities.canConfigure && config !== null && <form className="admin-form piutang-panel" onSubmit={submitConfig} aria-labelledby="reminder-config-title">
        <h2 id="reminder-config-title">Konfigurasi pengingat</h2>
        <div className="admin-field-grid">
          <label>Zona waktu<input value={config.timezone} onChange={(event) => setConfig({ ...config, timezone: event.target.value })} /></label>
          <label>Jam kirim<input type="time" value={config.sendTime} onChange={(event) => setConfig({ ...config, sendTime: event.target.value })} /></label>
          <label>Privacy<select value={config.privacyMode} onChange={(event) => setConfig({ ...config, privacyMode: event.target.value as ReminderConfig['privacyMode'] })}>
            <option value="ringkas">Ringkas</option><option value="detail">Detail</option>
          </select></label>
        </div>
        <p className="field-help">Jam kirim tersimpan sebagai konfigurasi, tetapi slice ini belum membuat atau mengubah Windows Task Scheduler; penjadwalan aktual masih memakai task/CLI yang disiapkan operator.</p>
        <fieldset className="admin-fieldset"><legend>Bucket aktif</legend><div className="admin-check-grid">
          <label><input type="checkbox" checked={config.h7Enabled} onChange={(event) => setConfig({ ...config, h7Enabled: event.target.checked })} /> H-7</label>
          <label><input type="checkbox" checked={config.h1Enabled} onChange={(event) => setConfig({ ...config, h1Enabled: event.target.checked })} /> H-1</label>
          <label><input type="checkbox" checked={config.dueTodayEnabled} onChange={(event) => setConfig({ ...config, dueTodayEnabled: event.target.checked })} /> Jatuh tempo</label>
          <label><input type="checkbox" checked={config.overdueEnabled} onChange={(event) => setConfig({ ...config, overdueEnabled: event.target.checked })} /> Overdue</label>
        </div></fieldset>
        <button type="submit" disabled={busy}>Simpan konfigurasi</button>
        <div className="admin-action-block" role="group" aria-label="Run manual pengingat">
          <p className="field-help">Run manual mengirim Telegram nyata bila token server tersedia. Jika token belum terpasang, run tercatat gagal tanpa membuat dedupe delivery.</p>
          {confirmManualRun
            ? <span className="admin-inline-actions"><button type="button" disabled={busy} onClick={() => { void runReminderNow(); }}>Konfirmasi kirim sekarang</button><button type="button" className="secondary-action" disabled={busy} onClick={() => setConfirmManualRun(false)}>Batal</button></span>
            : <button type="button" className="secondary-action" disabled={busy} onClick={() => setConfirmManualRun(true)}>Jalankan pengingat sekarang</button>}
        </div>
      </form>}

      {capabilities.canManageRecipients && <section className="piutang-panel admin-subpanel" aria-labelledby="recipient-title">
        <h2 id="recipient-title">Recipient notifikasi</h2>
        <p className="field-help">Slice ini memakai chat ID manual. Pairing bot dengan kode sekali pakai sudah dimodelkan di schema, tetapi wizard pairing sengaja ditunda agar tidak meniru integrasi Telegram yang belum final.</p>
        <form className="admin-form" onSubmit={submitRecipient}>
          <div className="admin-field-grid">
            <label>Nama<input value={recipientDraft.displayName} onChange={(event) => setRecipientDraft((draft) => ({ ...draft, displayName: event.target.value }))} /></label>
            <label>Privacy<select value={recipientDraft.privacyMode} onChange={(event) => setRecipientDraft((draft) => ({ ...draft, privacyMode: event.target.value as 'inherit' | 'ringkas' | 'detail' }))}><option value="inherit">Ikut konfigurasi</option><option value="ringkas">Ringkas</option><option value="detail">Detail</option></select></label>
            <label>Scope<select value={recipientDraft.scopeMode} onChange={(event) => setRecipientDraft((draft) => ({ ...draft, scopeMode: event.target.value as 'all' | 'selected' }))}><option value="all">Semua lokasi</option><option value="selected">Lokasi terpilih</option></select></label>
            <label>Chat ID<input value={recipientDraft.telegramChatId} onChange={(event) => setRecipientDraft((draft) => ({ ...draft, telegramChatId: event.target.value }))} /></label>
            <label>Username<input value={recipientDraft.telegramUsername} onChange={(event) => setRecipientDraft((draft) => ({ ...draft, telegramUsername: event.target.value }))} /></label>
          </div>
          {recipientDraft.scopeMode === 'selected' && <fieldset className="admin-fieldset"><legend>Lokasi recipient</legend><div className="admin-check-grid">
            {operable.map((location) => <label key={location.id}><input type="checkbox" checked={recipientDraft.locationIds.includes(location.id)} onChange={(event) => setRecipientDraft((draft) => ({
              ...draft,
              locationIds: event.target.checked ? [...draft.locationIds, location.id] : draft.locationIds.filter((id) => id !== location.id),
            }))} /> {location.name}</label>)}
          </div></fieldset>}
          <button type="submit" disabled={busy}>Tambah recipient</button>
        </form>
        {recipients.length > 0 && <TableScrollRegion label="Recipient pengingat piutang"><table className="dense-table small"><thead><tr><th>Nama</th><th>Channel</th><th>Privacy</th><th>Scope</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>{recipients.map((recipient) => <tr key={recipient.id}>
            <td>{recipient.displayName}</td><td>{recipient.channel}</td><td>{recipient.privacyMode}</td><td>{recipient.scopeMode === 'all' ? 'semua lokasi' : `${recipient.locationIds.length} lokasi`}</td><td>{recipient.status}</td>
            <td>{recipient.status === 'active' && (pendingRevokeId === recipient.id
              ? <span className="admin-inline-actions"><button type="button" disabled={busy} onClick={() => { void revokeRecipient(recipient); }}>Konfirmasi cabut</button><button type="button" className="secondary-action" disabled={busy} onClick={() => setPendingRevokeId(null)}>Batal</button></span>
              : <button type="button" className="secondary-action" disabled={busy} onClick={() => setPendingRevokeId(recipient.id)}>Cabut</button>)}</td>
          </tr>)}</tbody></table></TableScrollRegion>}
        {recipients.length === 0 && <p className="empty-state">Belum ada recipient notifikasi.</p>}
      </section>}
    </div>}
  </section>;
}
