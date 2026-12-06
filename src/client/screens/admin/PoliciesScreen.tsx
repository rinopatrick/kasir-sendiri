import { useEffect, useId, useMemo, useState } from 'react';
import { createAdminPolicy, listAdminPolicies, listAdminRoles, listAdminUsers, updateAdminPolicy } from '../../admin-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import type { AdminPolicy, AdminRole, AdminUser, AuthMe, LocationRow } from '../../types.ts';
import { focusIdFromSearch } from './admin-model.ts';
import { AdminLocationControl, adminLocationLabel } from './AdminLocationControl.tsx';
import {
  policyDecisionLabel,
  policyMutationSubmission,
  policySubjectLabel,
  previewPolicyDecision,
  type PolicyFormDraft,
  type PolicyMutationBody,
} from './policy-model.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';

function upsertPolicy(policies: readonly AdminPolicy[], updated: AdminPolicy): AdminPolicy[] {
  const exists = policies.some((policyRow) => policyRow.id === updated.id);
  const next = exists ? policies.map((policyRow) => policyRow.id === updated.id ? updated : policyRow) : [...policies, updated];
  return next.sort((left, right) => left.actionType.localeCompare(right.actionType) || right.priority - left.priority || left.id.localeCompare(right.id));
}

function emptyPolicyDraft(): PolicyFormDraft {
  return {
    actionType: 'sale.price_override',
    subjectType: 'global',
    subjectId: '',
    locationId: '',
    limitValue: '',
    requiresApproval: true,
    deny: false,
    priority: '0',
    active: true,
    reason: '',
  };
}

function draftFromPolicy(policyRow: AdminPolicy): PolicyFormDraft {
  return {
    actionType: policyRow.actionType,
    subjectType: policyRow.subjectType,
    subjectId: policyRow.subjectId ?? '',
    locationId: policyRow.locationId === null ? '' : String(policyRow.locationId),
    limitValue: policyRow.limitValue ?? '',
    requiresApproval: policyRow.requiresApproval,
    deny: policyRow.deny,
    priority: String(policyRow.priority),
    active: policyRow.active,
    reason: '',
  };
}

function PolicySubjectControl({ draft, roles, users, onChange }: {
  draft: PolicyFormDraft;
  roles: readonly AdminRole[];
  users: readonly AdminUser[];
  onChange: (value: string) => void;
}) {
  if (draft.subjectType === 'global') return null;
  const label = `Subject ID (${draft.subjectType})`;
  if (draft.subjectType === 'role' && roles.length > 0) {
    const known = roles.some((role) => role.id === draft.subjectId);
    return <label>{label}<select value={draft.subjectId} onChange={(event) => onChange(event.target.value)} required>
      <option value="" disabled>Pilih role</option>
      {roles.map((role) => <option key={role.id} value={role.id}>{role.key} — {role.name}</option>)}
      {draft.subjectId !== '' && !known && <option value={draft.subjectId}>role ID {draft.subjectId} (tidak ada di catalog)</option>}
    </select></label>;
  }
  if (draft.subjectType === 'user' && users.length > 0) {
    const known = users.some((user) => user.id === draft.subjectId);
    return <label>{label}<select value={draft.subjectId} onChange={(event) => onChange(event.target.value)} required>
      <option value="" disabled>Pilih user</option>
      {users.map((user) => <option key={user.id} value={user.id}>{user.username} — {user.displayName}</option>)}
      {draft.subjectId !== '' && !known && <option value={draft.subjectId}>user ID {draft.subjectId} (tidak ada di catalog)</option>}
    </select></label>;
  }
  return <label>{label}<input value={draft.subjectId} autoComplete="off" onChange={(event) => onChange(event.target.value)} required /></label>;
}

function PolicyForm({ initialDraft, locations, roles, users, submitLabel, busyLabel, resetAfterSubmit, onSubmit }: {
  initialDraft: PolicyFormDraft;
  locations: readonly LocationRow[];
  roles: readonly AdminRole[];
  users: readonly AdminUser[];
  submitLabel: string;
  busyLabel: string;
  resetAfterSubmit: boolean;
  onSubmit: (body: PolicyMutationBody) => Promise<void>;
}) {
  const [draft, setDraft] = useState<PolicyFormDraft>(initialDraft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const limitHelpId = useId();

  function update<K extends keyof PolicyFormDraft>(key: K, value: PolicyFormDraft[K]): void {
    setError(null);
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === 'subjectType') next.subjectId = '';
      return next;
    });
  }

  function reset(): void {
    setDraft(emptyPolicyDraft());
    setError(null);
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const submission = policyMutationSubmission(draft);
    if (!submission.ok) {
      setError(submission.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(submission.body);
      if (resetAfterSubmit) reset();
    } catch (err) {
      setError(humanizeApiError(err, 'Kebijakan belum tersimpan. Periksa isian, lalu coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return <form className="admin-form" onSubmit={submit}>
    <div className="admin-field-grid">
      <label>Action type<input value={draft.actionType} autoComplete="off" onChange={(event) => update('actionType', event.target.value)} required /></label>
      <label>Jenis subjek<select value={draft.subjectType} onChange={(event) => update('subjectType', event.target.value as PolicyFormDraft['subjectType'])}>
        <option value="global">Global</option>
        <option value="role">Role</option>
        <option value="user">User</option>
      </select></label>
      <PolicySubjectControl draft={draft} roles={roles} users={users} onChange={(value) => update('subjectId', value)} />
      <AdminLocationControl
        label="Lokasi kebijakan"
        blankLabel="Semua lokasi"
        value={draft.locationId}
        locations={locations}
        onChange={(value) => update('locationId', value)}
      />
      <label>Batas unit minor<input value={draft.limitValue} inputMode="numeric" autoComplete="off" placeholder="kosong = semua nominal" aria-describedby={limitHelpId} onChange={(event) => update('limitValue', event.target.value)} /></label>
      <label>Prioritas<input value={draft.priority} inputMode="numeric" autoComplete="off" onChange={(event) => update('priority', event.target.value)} required /></label>
    </div>
    <p className="field-help" id={limitHelpId}>Batas adalah bilangan bulat unit minor exact. Aturan berlaku bila nominal lebih besar dari batas; kosong berarti berlaku pada semua nominal. V1 server hanya mendukung metric <code>amount_minor</code> dan operator <code>gt</code>.</p>
    <fieldset className="admin-fieldset">
      <legend>Keputusan kebijakan</legend>
      <div className="admin-check-grid">
        <label><input type="checkbox" checked={draft.requiresApproval} onChange={(event) => update('requiresApproval', event.target.checked)} /> Wajib approval</label>
        <label><input type="checkbox" checked={draft.deny} onChange={(event) => update('deny', event.target.checked)} /> Tolak aksi</label>
        <label><input type="checkbox" checked={draft.active} onChange={(event) => update('active', event.target.checked)} /> Aktif</label>
      </div>
      <p className="field-help">Wajib approval dan tolak tidak boleh aktif bersamaan. Tidak ada penghapusan fisik; gunakan status nonaktif agar histori audit tetap utuh.</p>
    </fieldset>
    <label>Alasan perubahan<input value={draft.reason} maxLength={500} onChange={(event) => update('reason', event.target.value)} required /></label>
    <button type="submit" disabled={busy}>{busy ? busyLabel : submitLabel}</button>
    {error && <p className="error-banner" role="alert">{error}</p>}
  </form>;
}

function parsePreviewLocation(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+$/u.test(trimmed)) return { ok: false, error: 'Lokasi preview harus berupa ID bilangan bulat positif atau kosong.' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) return { ok: false, error: 'Lokasi preview harus berupa ID bilangan bulat positif atau kosong.' };
  return { ok: true, value };
}

function previewDecisionText(decision: 'allow' | 'deny' | 'require-approval'): string {
  if (decision === 'deny') return 'ditolak kebijakan';
  if (decision === 'require-approval') return 'wajib approval';
  return 'tidak ada keberatan kebijakan';
}

function EffectivePolicyPreview({ policies, locations, roles, users }: {
  policies: readonly AdminPolicy[];
  locations: readonly LocationRow[];
  roles: readonly AdminRole[];
  users: readonly AdminUser[];
}) {
  const [actionType, setActionType] = useState('sale.price_override');
  const [userId, setUserId] = useState('');
  const [roleIdsText, setRoleIdsText] = useState('');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [locationIdText, setLocationIdText] = useState('');
  const [amountMinor, setAmountMinor] = useState('0');
  const roleHelpId = useId();
  const catalogAvailable = roles.length > 0;
  // The server evaluates role-subject rules against the user's ACTIVE roles
  // only. When the catalog is lawfully available the simulation therefore
  // offers and matches exactly the active subset; without it the exact typed
  // ids are the honest input and the copy below says so.
  const activeRoles = useMemo(() => roles.filter((role) => role.active), [roles]);
  const previewRoleIds = useMemo(() => catalogAvailable
    ? selectedRoleIds
    : roleIdsText.split(/[\s,]+/u).filter((roleId) => roleId !== ''), [catalogAvailable, selectedRoleIds, roleIdsText]);

  const preview = useMemo(() => {
    const locationId = parsePreviewLocation(locationIdText);
    if (!locationId.ok) return locationId;
    return previewPolicyDecision({
      policies,
      actionType,
      userId,
      roleIds: previewRoleIds,
      activeRoleIds: catalogAvailable ? activeRoles.map((role) => role.id) : undefined,
      locationId: locationId.value,
      amountMinor,
    });
  }, [policies, actionType, userId, previewRoleIds, catalogAvailable, activeRoles, locationIdText, amountMinor]);

  return <section className="admin-subpanel" aria-labelledby="policy-preview-title">
    <h3 id="policy-preview-title">Preview efektif (decision support)</h3>
    <p className="field-help">Preview ini hanya penjelasan client-side dari aturan yang sudah dibaca. Ia bukan enforcement, tidak memanggil endpoint baru, dan tidak menggantikan permission atau keputusan server. Urutan mengikuti server: user → role → global, lokasi exact → semua lokasi, prioritas besar dulu, lalu ID terkecil.</p>
    <form className="admin-form" onSubmit={(event) => event.preventDefault()}>
      <div className="admin-field-grid">
        <label>Action type preview<input value={actionType} autoComplete="off" onChange={(event) => setActionType(event.target.value)} /></label>
        {users.length > 0 ? <label>User preview<select value={userId} onChange={(event) => setUserId(event.target.value)}>
          <option value="">Tanpa user exact</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.username} — {user.displayName}</option>)}
        </select></label> : <label>User ID preview<input value={userId} autoComplete="off" placeholder="opsional" onChange={(event) => setUserId(event.target.value)} /></label>}
        {catalogAvailable ? <label>Role preview<select multiple value={selectedRoleIds} size={Math.min(5, Math.max(2, activeRoles.length))} aria-describedby={roleHelpId} onChange={(event) => setSelectedRoleIds(Array.from(event.target.selectedOptions, (option) => option.value))}>
          {activeRoles.map((role) => <option key={role.id} value={role.id}>{role.key} — {role.name}</option>)}
        </select></label> : <label>Role ID preview<input value={roleIdsText} autoComplete="off" placeholder="pisahkan koma" aria-describedby={roleHelpId} onChange={(event) => setRoleIdsText(event.target.value)} /></label>}
        <AdminLocationControl
          label="Lokasi preview"
          blankLabel="Tanpa lokasi exact"
          value={locationIdText}
          locations={locations}
          onChange={setLocationIdText}
        />
        <label>Nominal unit minor<input value={amountMinor} inputMode="numeric" autoComplete="off" onChange={(event) => setAmountMinor(event.target.value)} /></label>
      </div>
      <p className="field-help" id={roleHelpId}>{catalogAvailable
        ? 'Hanya role aktif yang ditawarkan karena server mengevaluasi role aktif saja; role nonaktif tidak pernah membuat aturan efektif. Subject policy memakai ID role internal yang disimpan server.'
        : 'Catalog role tidak tersedia untuk akun ini; masukkan ID role internal exact, bukan key role. Beberapa ID dapat dipisah koma atau spasi. Preview memperlakukan ID yang dimasukkan sebagai aktif karena status tidak dapat dibuktikan tanpa catalog; server tetap mengevaluasi role aktif saja.'}</p>
    </form>
    {!preview.ok && <p className="error-banner" role="alert">{preview.error}</p>}
    {preview.ok && <>
      <p className={preview.decision === 'deny' ? 'error-banner' : preview.decision === 'require-approval' ? 'admin-warning' : 'success-banner'} role="status">
        Hasil preview: <strong>{previewDecisionText(preview.decision)}</strong>{preview.rule !== null ? ` oleh ${preview.rule.id}` : ''}.
      </p>
      <p className="admin-copy">{preview.explanation}</p>
      {preview.orderedCandidates.length > 0 && <table className="dense-table small">
        <thead><tr><th>Urutan</th><th>Aturan</th><th>Subjek</th><th>Lokasi</th><th>Prioritas</th><th>Keputusan</th></tr></thead>
        <tbody>{preview.orderedCandidates.map((candidate, index) => <tr key={candidate.id} className={index === 0 ? 'admin-row-selected' : undefined}>
          <td>{index + 1}{index === 0 ? ' (pemenang)' : ''}</td>
          <td><code>{candidate.id}</code></td>
          <td>{policySubjectLabel(candidate)}</td>
          <td>{adminLocationLabel(locations, candidate.locationId)}</td>
          <td className="num">{candidate.priority}</td>
          <td>{policyDecisionLabel(candidate)}</td>
        </tr>)}</tbody>
      </table>}
    </>}
  </section>;
}

export function PoliciesScreen({ me, locations, routeSearch }: { me: AuthMe; locations: readonly LocationRow[]; routeSearch: string }) {
  const scopeKey = actorScopeKey(me);
  const [policies, setPolicies] = useState<AdminPolicy[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(() => focusIdFromSearch(routeSearch));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();
  const canManagePolicies = hasPermission(me, 'auth.policy.manage');
  const canReadRoles = hasPermission(me, 'auth.role.read');
  const canReadUsers = hasPermission(me, 'auth.user.read');

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const policiesPromise = listAdminPolicies();
        // Subject catalogs are presentation conveniences only. A policy-only
        // administrator can still read/edit by exact IDs, and no forbidden
        // users/roles request is manufactured when the permission is absent.
        const rolesPromise = canReadRoles ? listAdminRoles().catch(() => [] as AdminRole[]) : Promise.resolve([] as AdminRole[]);
        const usersPromise = canReadUsers ? listAdminUsers().catch(() => [] as AdminUser[]) : Promise.resolve([] as AdminUser[]);
        const [rows, roleRows, userRows] = await Promise.all([policiesPromise, rolesPromise, usersPromise]);
        if (cancelled) return;
        setPolicies(rows);
        setRoles(roleRows);
        setUsers(userRows);
        setSelectedPolicyId((current) => current !== null && rows.some((policyRow) => policyRow.id === current)
          ? current
          : rows[0]?.id ?? null);
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat daftar kebijakan.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
    // scopeKey is the explicit invalidation boundary for actor/user/device/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, reloadGeneration]);

  // Audit drill-down deep-links carry the exact object id in the focus route
  // parameter. Applying it is selection-only: if the policy is not visible in
  // this actor's rows the ordinary load reconciliation falls back honestly.
  useEffect(() => {
    const focus = focusIdFromSearch(routeSearch);
    if (focus !== null) setSelectedPolicyId(focus);
  }, [routeSearch]);

  const selectedPolicy = policies.find((policyRow) => policyRow.id === selectedPolicyId) ?? null;

  function replacePolicy(updated: AdminPolicy): void {
    setPolicies((current) => upsertPolicy(current, updated));
  }

  async function createPolicy(body: PolicyMutationBody): Promise<void> {
    const created = await createAdminPolicy(body, me.csrfToken);
    replacePolicy(created);
    setSelectedPolicyId(created.id);
    setNotice(`Kebijakan ${created.id} dibuat dan teraudit oleh server.`);
    setError(null);
    focusDetailSoon();
  }

  async function savePolicy(policyRow: AdminPolicy, body: PolicyMutationBody): Promise<void> {
    const updated = await updateAdminPolicy(policyRow.id, body, me.csrfToken);
    replacePolicy(updated);
    setNotice(`Kebijakan ${updated.id} tersimpan dan teraudit oleh server.`);
    setError(null);
    focusDetailSoon();
  }

  return <section className="module-screen admin-screen">
    <h1>Kebijakan</h1>
    <p className="admin-copy">Aturan threshold, approval, dan tolak untuk aksi sensitif. Form hanya melakukan higiene input dan menyembunyikan aksi yang jelas tidak mungkin; validasi subject/lokasi, otorisasi, audit, dan enforcement tetap milik server.</p>
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {locations.length === 0 && <p className="field-help">Catalog nama lokasi tidak tersedia untuk akun ini. ID lokasi ditampilkan dan diinput apa adanya; layar tidak membuat fetch bootstrap yang tidak diizinkan.</p>}
    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading">
          <h2>Daftar kebijakan</h2>
          <button type="button" className="secondary-action" disabled={loading} onClick={() => setReloadGeneration((generation) => generation + 1)}>{loading ? 'Memuat…' : 'Muat ulang'}</button>
        </div>
        {canManagePolicies && <section className="admin-subpanel" aria-labelledby="create-policy-title">
          <h3 id="create-policy-title">Buat kebijakan</h3>
          <PolicyForm
            initialDraft={emptyPolicyDraft()}
            locations={locations}
            roles={roles}
            users={users}
            submitLabel="Buat kebijakan"
            busyLabel="Membuat…"
            resetAfterSubmit
            onSubmit={createPolicy}
          />
        </section>}
        {!canManagePolicies && <p className="field-help">Pembuatan dan edit kebijakan disembunyikan karena akun ini tidak punya <code>auth.policy.manage</code>.</p>}
        {loading && policies.length === 0 && <p className="loading" role="status">Memuat daftar kebijakan…</p>}
        {policies.length > 0 && <table className="dense-table small">
          <thead><tr><th>Action</th><th>Subjek</th><th>Lokasi</th><th>Batas</th><th>Keputusan</th><th>Prioritas</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>{policies.map((policyRow) => <tr key={policyRow.id} className={policyRow.id === selectedPolicyId ? 'admin-row-selected' : undefined}>
            <td><code>{policyRow.actionType}</code></td>
            <td>{policySubjectLabel(policyRow)}</td>
            <td>{adminLocationLabel(locations, policyRow.locationId)}</td>
            <td className="num">{policyRow.limitValue === null ? 'semua nominal' : `> ${policyRow.limitValue}`}</td>
            <td>{policyDecisionLabel(policyRow)}</td>
            <td className="num">{policyRow.priority}</td>
            <td>{policyRow.active ? 'aktif' : 'nonaktif'}</td>
            <td><button type="button" aria-label={`Kelola kebijakan ${policyRow.id}`} onClick={() => { setSelectedPolicyId(policyRow.id); focusDetailSoon(); }}>Kelola</button></td>
          </tr>)}</tbody>
        </table>}
        {!loading && policies.length === 0 && !error && <p className="empty-state">Belum ada kebijakan.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail kebijakan">
        {selectedPolicy === null ? <p className="empty-state">Pilih kebijakan untuk melihat detail dan preview efektif.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Detail {selectedPolicy.id}</h2>
          <dl className="admin-summary">
            <div><dt>Action</dt><dd><code>{selectedPolicy.actionType}</code></dd></div>
            <div><dt>Subjek</dt><dd>{policySubjectLabel(selectedPolicy)}</dd></div>
            <div><dt>Lokasi</dt><dd>{adminLocationLabel(locations, selectedPolicy.locationId)}</dd></div>
            <div><dt>Batas</dt><dd>{selectedPolicy.limitValue === null ? 'semua nominal' : `> ${selectedPolicy.limitValue} unit minor`}</dd></div>
            <div><dt>Keputusan</dt><dd>{policyDecisionLabel(selectedPolicy)}</dd></div>
            <div><dt>Prioritas</dt><dd>{selectedPolicy.priority}</dd></div>
            <div><dt>Status</dt><dd>{selectedPolicy.active ? 'aktif' : 'nonaktif'}</dd></div>
            <div><dt>Diubah</dt><dd>{selectedPolicy.updatedAt}</dd></div>
          </dl>
          {canManagePolicies && <section className="admin-subpanel" aria-labelledby="edit-policy-title">
            <h3 id="edit-policy-title">Edit kebijakan</h3>
            <PolicyForm
              key={`${selectedPolicy.id}-${selectedPolicy.updatedAt}`}
              initialDraft={draftFromPolicy(selectedPolicy)}
              locations={locations}
              roles={roles}
              users={users}
              submitLabel="Simpan kebijakan"
              busyLabel="Menyimpan…"
              resetAfterSubmit={false}
              onSubmit={async (body) => { await savePolicy(selectedPolicy, body); }}
            />
          </section>}
          <EffectivePolicyPreview policies={policies} locations={locations} roles={roles} users={users} />
        </>}
      </aside>
    </div>
  </section>;
}
