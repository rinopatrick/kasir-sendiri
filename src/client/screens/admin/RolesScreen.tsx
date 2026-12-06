import { useEffect, useRef, useState } from 'react';
import {
  createAdminRole,
  getAdminEffectiveAccess,
  listAdminRoles,
  updateAdminRole,
} from '../../admin-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import type { AdminRole, AuthMe, PermissionEffect } from '../../types.ts';
import { focusIdFromSearch, isOwnerSystemRole, mandatoryReasonError, rolePermissionMatrixState } from './admin-model.ts';
import { PermissionMatrixEditor } from './PermissionMatrixEditor.tsx';

function upsertRole(roles: readonly AdminRole[], updated: AdminRole): AdminRole[] {
  const exists = roles.some((role) => role.id === updated.id);
  const next = exists ? roles.map((role) => role.id === updated.id ? updated : role) : [...roles, updated];
  return next.sort((left, right) => left.key.localeCompare(right.key) || left.id.localeCompare(right.id));
}

function permissionCounts(roleRow: AdminRole): { allow: number; deny: number } {
  let allow = 0;
  let deny = 0;
  for (const effect of Object.values(roleRow.permissions)) {
    if (effect === 'allow') allow += 1;
    if (effect === 'deny') deny += 1;
  }
  return { allow, deny };
}

function CreateRoleForm({ me, onCreated }: { me: AuthMe; onCreated: (createdRole: AdminRole) => void }) {
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const reasonError = mandatoryReasonError(reason, 'pembuatan role');
    if (reasonError !== null) {
      setError(reasonError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createAdminRole({
        key: key.trim(),
        name: name.trim(),
        description: description.trim(),
        reason: reason.trim(),
      }, me.csrfToken);
      setKey('');
      setName('');
      setDescription('');
      setReason('');
      onCreated(created);
    } catch (err) {
      setError(humanizeApiError(err, 'Role baru belum tersimpan. Periksa isian, lalu coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return <form className="admin-form" onSubmit={submit}>
    <div className="admin-field-grid">
      <label>Key role<input value={key} onChange={(event) => setKey(event.target.value)} autoComplete="off" aria-describedby="role-key-help" required /></label>
      <label>Nama role<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" required /></label>
    </div>
    <p className="field-help" id="role-key-help">Key memakai huruf kecil/angka dengan pemisah titik, underscore, atau strip. Role baru dibuat tanpa permission; matrix diisi lewat diff tersendiri.</p>
    <label>Deskripsi<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} /></label>
    <label>Alasan pembuatan<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /></label>
    <button type="submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat role kosong'}</button>
    {error && <p className="error-banner" role="alert">{error}</p>}
  </form>;
}

export function RolesScreen({ me, routeSearch }: { me: AuthMe; routeSearch: string }) {
  const scopeKey = actorScopeKey(me);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(() => focusIdFromSearch(routeSearch));
  const [assignablePermissionKeys, setAssignablePermissionKeys] = useState<string[]>([...me.permissions]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const canReadRoles = hasPermission(me, 'auth.role.read');
  const canCreateRole = hasPermission(me, 'auth.role.manage');
  const canManagePermissions = hasPermission(me, 'auth.permission.manage');

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const rolesPromise = listAdminRoles();
        const selfAccessPromise = hasPermission(me, 'auth.user.read')
          ? getAdminEffectiveAccess(me.userId).catch(() => null)
          : Promise.resolve(null);
        const [roleRows, selfAccess] = await Promise.all([rolesPromise, selfAccessPromise]);
        if (cancelled) return;
        setRoles(roleRows);
        setAssignablePermissionKeys(selfAccess === null
          ? [...me.permissions]
          : selfAccess.access.filter((entry) => entry.allowed).map((entry) => entry.key));
        setSelectedRoleId((current) => current !== null && roleRows.some((role) => role.id === current)
          ? current
          : roleRows[0]?.id ?? null);
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat daftar role.'));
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
  // parameter. Applying it is selection-only: if the role is not visible in
  // this actor's rows the ordinary load reconciliation falls back honestly.
  useEffect(() => {
    const focus = focusIdFromSearch(routeSearch);
    if (focus !== null) setSelectedRoleId(focus);
  }, [routeSearch]);

  const selectedRole = roles.find((role) => role.id === selectedRoleId) ?? null;

  function focusDetailSoon(): void {
    window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
  }

  function replaceRole(updated: AdminRole): void {
    setRoles((current) => upsertRole(current, updated));
  }

  function roleCreated(createdRole: AdminRole): void {
    replaceRole(createdRole);
    setSelectedRoleId(createdRole.id);
    setNotice(`Role ${createdRole.key} dibuat tanpa permission awal.`);
    setError(null);
    focusDetailSoon();
  }

  async function submitRolePermissionPatch(targetRole: AdminRole, patch: Record<string, PermissionEffect | null>, reason: string): Promise<void> {
    replaceRole(await updateAdminRole(targetRole.id, { permissions: patch, reason }, me.csrfToken));
  }

  return <section className="module-screen admin-screen">
    <h1>Peran</h1>
    <p className="admin-copy">Daftar role dan matrix permission. Matrix dapat dibaca hanya dengan hak baca role dan diedit hanya dengan hak permission yang exact; role sistem owner dilindungi. Server tetap menegakkan anti-eskalasi dan audit.</p>
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading">
          <h2>Daftar role</h2>
          <button type="button" className="secondary-action" disabled={loading} onClick={() => setReloadGeneration((generation) => generation + 1)}>{loading ? 'Memuat…' : 'Muat ulang'}</button>
        </div>
        {canCreateRole && <section className="admin-subpanel" aria-labelledby="create-role-title">
          <h3 id="create-role-title">Buat role</h3>
          <CreateRoleForm me={me} onCreated={roleCreated} />
        </section>}
        {!canCreateRole && <p className="field-help">Pembuatan role disembunyikan karena akun ini tidak punya <code>auth.role.manage</code>.</p>}
        {loading && roles.length === 0 && <p className="loading" role="status">Memuat daftar role…</p>}
        {roles.length > 0 && <table className="dense-table small">
          <thead><tr><th>Key</th><th>Nama</th><th>Status</th><th>Sistem</th><th>Izin / Tolak</th><th>Aksi</th></tr></thead>
          <tbody>{roles.map((role) => {
            const counts = permissionCounts(role);
            return <tr key={role.id} className={role.id === selectedRoleId ? 'admin-row-selected' : undefined}>
              <td><code>{role.key}</code></td>
              <td>{role.name}</td>
              <td>{role.active ? 'aktif' : 'nonaktif'}</td>
              <td>{role.system ? 'sistem' : 'custom'}</td>
              <td>{counts.allow} / {counts.deny}</td>
              <td><button type="button" aria-label={`Lihat matrix role ${role.key}`} onClick={() => { setSelectedRoleId(role.id); focusDetailSoon(); }}>Matrix</button></td>
            </tr>;
          })}</tbody>
        </table>}
        {!loading && roles.length === 0 && !error && <p className="empty-state">Belum ada role.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail role">
        {selectedRole === null ? <p className="empty-state">Pilih role untuk membaca matrix permission.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Detail {selectedRole.key}</h2>
          {isOwnerSystemRole(selectedRole) && <p className="admin-warning" role="note">Role sistem owner adalah power anchor instalasi. Template permission-nya dilindungi dari edit UI dan server.</p>}
          <dl className="admin-summary">
            <div><dt>Nama</dt><dd>{selectedRole.name}</dd></div>
            <div><dt>Deskripsi</dt><dd>{selectedRole.description || '—'}</dd></div>
            <div><dt>Status</dt><dd>{selectedRole.active ? 'aktif' : 'nonaktif'}</dd></div>
            <div><dt>Jenis</dt><dd>{selectedRole.system ? 'role sistem' : 'role custom'}</dd></div>
          </dl>
          {rolePermissionMatrixState({ target: selectedRole, canReadRoles, canManagePermissions }).mode !== 'hidden' && <>
            <p className="field-help">{rolePermissionMatrixState({ target: selectedRole, canReadRoles, canManagePermissions }).explanation}</p>
            <PermissionMatrixEditor
              title={`Matrix permission ${selectedRole.key}`}
              description="Nilai role adalah template yang dipakai saat user tidak punya override. Deny role menang atas allow role lain; override user menang atas semua template role."
              baseline={selectedRole.permissions}
              assignablePermissionKeys={assignablePermissionKeys}
              canEdit={rolePermissionMatrixState({ target: selectedRole, canReadRoles, canManagePermissions }).canEdit}
              busy={false}
              resetKey={`role-${selectedRole.id}`}
              onSubmit={async (patch, reason) => { await submitRolePermissionPatch(selectedRole, patch, reason); }}
            />
          </>}
        </>}
      </aside>
    </div>
  </section>;
}
