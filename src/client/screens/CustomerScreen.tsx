import { useEffect, useMemo, useState } from 'react';
import {
  createCustomer, createCustomerType, evaluateCustomerCredit, fetchCustomerAdminSummary, fetchCustomers, fetchCustomerTiers, fetchCustomerTypes, fetchGlobalCreditPolicy,
  saveCustomerContact, saveCustomerTier, setCustomerManualHold, updateCustomer, updateCustomerCreditPolicy, updateCustomerType, updateGlobalCreditPolicy, updateTierCreditPolicy,
  type CustomerAdminSummary, type CustomerCreditEvaluationResult, type CustomerFilters, type CustomerListItem, type CustomerTier, type CustomerType, type GlobalCreditPolicy,
} from '../customer-api.ts';
import { humanizeApiError } from '../auth.ts';
import { ApiError, type AuthMe } from '../types.ts';
import { requestApproval } from '../approval-audit-api.ts';
import { customerCapabilities, customerListViewState, customerRouteFromSearch, customerSearchFromRoute, type CustomerRoute } from './customer-model.ts';
import { creditPolicyCapabilities } from './customer-policy-model.ts';
import { manualHoldCapabilities } from './customer-hold-model.ts';
import { creditEvaluationCapabilities } from './customer-evaluation-model.ts';
import { CustomerList } from './customer/CustomerList.tsx';
import { CustomerDetail } from './customer/CustomerDetail.tsx';
import { TypeTierSettingsPanel } from './customer/TypeTierSettingsPanel.tsx';

function navigate(route: CustomerRoute): void {
  const search = customerSearchFromRoute(route);
  window.location.hash = `#/pelanggan${search === '' ? '' : `?${search}`}`;
}

export function CustomerScreen({ me, routeSearch }: { me: AuthMe; routeSearch: string }) {
  const route = useMemo(() => customerRouteFromSearch(routeSearch), [routeSearch]);
  const capabilities = useMemo(() => customerCapabilities(me), [me]);
  const canWritePolicy = useMemo(() => creditPolicyCapabilities(me).canWritePolicy, [me]);
  const canWriteHold = useMemo(() => manualHoldCapabilities(me).canWriteHold, [me]);
  const canCreateEvaluation = useMemo(() => creditEvaluationCapabilities(me).canCreateEvaluation, [me]);
  const [rows, setRows] = useState<CustomerListItem[]>([]);
  const [types, setTypes] = useState<CustomerType[]>([]);
  const [tiers, setTiers] = useState<CustomerTier[]>([]);
  const [globalPolicy, setGlobalPolicy] = useState<GlobalCreditPolicy | null>(null);
  const [summary, setSummary] = useState<CustomerAdminSummary | null>(null);
  const [evaluationResult, setEvaluationResult] = useState<CustomerCreditEvaluationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [masterError, setMasterError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchCustomerTypes(), fetchCustomerTiers(), fetchGlobalCreditPolicy()])
      .then(([nextTypes, nextTiers, nextGlobalPolicy]) => { if (!cancelled) { setTypes(nextTypes); setTiers(nextTiers); setGlobalPolicy(nextGlobalPolicy); setMasterError(null); } })
      .catch((err) => { if (!cancelled) setMasterError(humanizeApiError(err, 'Gagal memuat master type/tier customer.')); });
    return () => { cancelled = true; };
  }, [generation]);

  useEffect(() => {
    if (!capabilities.canRead) return;
    let cancelled = false;
    setLoading(true);
    fetchCustomers(route.filters as CustomerFilters)
      .then((nextRows) => { if (!cancelled) { setRows(nextRows); setError(null); } })
      .catch((err) => { if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat daftar customer.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [routeSearch, generation, capabilities.canRead]);

  useEffect(() => {
    setEvaluationResult(null);
  }, [route.section === 'detail' ? route.customerId : '']);

  useEffect(() => {
    if (route.section !== 'detail') { setSummary(null); return; }
    let cancelled = false;
    setDetailLoading(true);
    fetchCustomerAdminSummary(route.customerId)
      .then((next) => { if (!cancelled) { setSummary(next); setDetailError(null); } })
      .catch((err) => { if (!cancelled) { setSummary(null); setDetailError(humanizeApiError(err, 'Gagal memuat detail customer.')); } })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [route, generation]);

  async function mutate(work: () => Promise<unknown>, message: string): Promise<boolean> {
    setBusy(true); setSuccess(null); setError(null); setDetailError(null);
    try { await work(); setSuccess(message); setGeneration((value) => value + 1); return true; }
    catch (err) { setDetailError(humanizeApiError(err, 'Perubahan customer gagal disimpan.')); return false; }
    finally { setBusy(false); }
  }
  async function submitEvaluation(input: Record<string, unknown>): Promise<boolean> {
    if (summary === null) return false;
    setBusy(true); setSuccess(null); setError(null); setDetailError(null); setEvaluationResult(null);
    try {
      const result = await evaluateCustomerCredit(summary.id, input, me.csrfToken);
      setEvaluationResult(result);
      setSuccess('Evaluasi kredit tersimpan.');
      return true;
    } catch (err) {
      setDetailError(humanizeApiError(err, 'Evaluasi kredit gagal disimpan.'));
      return false;
    } finally { setBusy(false); }
  }
  async function submitManualHold(input: Record<string, unknown>): Promise<boolean> {
    if (summary === null) return false;
    setBusy(true); setSuccess(null); setError(null); setDetailError(null);
    try {
      await setCustomerManualHold(summary.id, input, me.csrfToken);
      setSuccess(input.active === false ? 'Manual hold customer dilepas.' : 'Manual hold customer tersimpan.');
      setGeneration((value) => value + 1);
      return true;
    } catch (err) {
      const draft = err instanceof ApiError ? err.details?.approvalRequest : undefined;
      if (input.approval === undefined && typeof draft === 'object' && draft !== null && !Array.isArray(draft)) {
        const request = draft as { actionType?: unknown; reason?: unknown; payload?: unknown };
        if (typeof request.actionType === 'string' && typeof request.reason === 'string' && typeof request.payload === 'object' && request.payload !== null) {
          try {
            const created = await requestApproval({ actionType: request.actionType, reason: request.reason, payload: request.payload as Record<string, unknown> }, me.csrfToken);
            setDetailError(`Server menolak mutasi tanpa approval. Approval request ${created.approval.id} sudah dibuat; minta approver memutuskan di antrean approval, lalu isi Approval ID dan kode satu kali pada draft ini.`);
            return false;
          } catch (requestErr) {
            setDetailError(humanizeApiError(requestErr, 'Approval request manual hold gagal dibuat.'));
            return false;
          }
        }
      }
      setDetailError(humanizeApiError(err, 'Perubahan manual hold gagal disimpan.'));
      return false;
    } finally { setBusy(false); }
  }
  function retry(): void { setGeneration((value) => value + 1); }
  function changedFilters(filters: CustomerFilters): void { navigate({ section: 'list', filters, notice: null }); }

  if (!capabilities.canRead) return <main className="module-screen customer-screen"><p className="empty-state">Akun ini tidak memiliki izin customer.read. Minta owner/admin memeriksa hak akses; server tetap menjadi otoritas akhir.</p></main>;
  const listState = customerListViewState({ loading, error, rows });

  return <main className="module-screen customer-screen">
    {success && <p className="success-banner" role="status">{success}</p>}
    {masterError && <div className="empty-state customer-error-state"><p>{masterError}</p><button type="button" onClick={retry}>Coba lagi</button></div>}
    {detailError && <p className="error-banner" role="alert">{detailError}</p>}
    {route.section === 'list' && <CustomerList
      rows={rows} filters={route.filters} types={types} tiers={tiers} state={listState} error={error} notice={route.notice}
      canWrite={capabilities.canWrite} busy={busy} onFilters={changedFilters} onRetry={retry}
      onCreate={(input) => mutate(async () => {
        const created = await createCustomer(input, me.csrfToken);
        navigate({ section: 'detail', customerId: created.id, tab: 'ringkasan', filters: {}, notice: null });
      }, 'Customer baru tersimpan.')}
    />}
    {route.section === 'detail' && detailLoading && <div className="customer-skeleton" role="status">Memuat detail customer…</div>}
    {route.section === 'detail' && !detailLoading && summary === null && <div className="empty-state customer-error-state"><p>Detail customer tidak dapat dibuka.</p><button type="button" onClick={retry}>Coba lagi</button></div>}
    {route.section === 'detail' && !detailLoading && summary !== null && <CustomerDetail
      summary={summary} tab={route.tab} filters={route.filters} types={types} tiers={tiers}
      canWrite={capabilities.canWrite} canWritePolicy={canWritePolicy} canWriteHold={canWriteHold} canCreateEvaluation={canCreateEvaluation} busy={busy} evaluationResult={evaluationResult}
      onUpdate={(input) => mutate(() => updateCustomer(summary.id, input, me.csrfToken), 'Perubahan customer tersimpan.')}
      onSaveContact={(input) => mutate(() => saveCustomerContact(summary.id, input, me.csrfToken), 'Kontak customer tersimpan.')}
      onSavePolicy={(input) => mutate(() => updateCustomerCreditPolicy(summary.id, input, me.csrfToken), 'Kebijakan kredit customer tersimpan.')}
      onSaveHold={submitManualHold}
      onEvaluate={submitEvaluation}
    />}
    {route.section === 'settings' && <TypeTierSettingsPanel
      tab={route.tab} types={types} tiers={tiers} globalPolicy={globalPolicy} canWrite={capabilities.canWrite} canWritePolicy={canWritePolicy} busy={busy}
      onCreateType={(input) => mutate(() => createCustomerType(input, me.csrfToken), 'Tipe customer custom tersimpan.')}
      onUpdateType={(typeId, input) => mutate(() => updateCustomerType(typeId, input, me.csrfToken), 'Perubahan tipe customer tersimpan.')}
      onSaveTier={(input) => mutate(() => saveCustomerTier(input, me.csrfToken), 'Tier customer tersimpan.')}
      onSaveGlobalPolicy={(input) => mutate(() => updateGlobalCreditPolicy(input, me.csrfToken), 'Kebijakan kredit global tersimpan.')}
      onSaveTierPolicy={(tierId, input) => mutate(() => updateTierCreditPolicy(tierId, input, me.csrfToken), 'Kebijakan kredit tier tersimpan.')}
    />}
    {route.section === 'duplicates' && <section className="customer-detail-panel"><div className="customer-panel-heading"><div><h1>Duplikat customer</h1><p>Indikator duplikat muncul pada detail customer berdasarkan nama dan telepon. Gunakan detail customer untuk menilai kandidat sebelum proses merge berpermission.</p></div><a className="button-link" href="#/pelanggan">← Daftar customer</a></div><div className="customer-card"><h2>Kandidat dari daftar</h2><p className="compact-empty">Buka customer dari daftar untuk melihat duplicate warnings pada admin summary. Merge tetap dijalankan server-side melalui permission customer.merge.write.</p></div></section>}
  </main>;
}
