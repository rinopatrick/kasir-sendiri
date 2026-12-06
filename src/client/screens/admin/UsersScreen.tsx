import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAdminEffectiveAccess,
  listAdminRoles,
  listAdminUsers,
  updateAdminUser,
} from '../../admin-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import type { AdminRole, AdminUser, AuthMe, EffectiveAccessResponse, LocationRow, PermissionEffect } from '../../types.ts';
import { focusIdFromSearch, locationScopeSummary, offeredLocationScopeIds, userStatusLabel } from './admin-model.ts';
import { CreateUserForm, type AdminLocationOption, type AdminRoleOption } from './CreateUserForm.tsx';
import { EffectiveAccessViewer } from './EffectiveAccessViewer.tsx';
import { PermissionMatrixEditor } from './PermissionMatrixEditor.tsx';
import { UserAccessEditor } from './UserAccessEditor.tsx';
import { ResetSecretPanel, UserStatusPanel } from './UserSecurityPanels.tsx';

function upsertUser(users: readonly AdminUser[], updated: AdminUser): AdminUser[] {
  const exists = users.some((user) => user.id === updated.id);
  const next = exists ? users.map((user) => user.id === updated.id ? updated : user) : [...users, updated];
  return next.sort((left, right) => left.username.localeCompare(right.username) || left.id.localeCompare(right.id));
}

function locationName(locations: readonly LocationRow[], id: number): string {
  return locations.find((location) => location.id === id)?.name ?? `lokasi ID ${id}`;
}

export function UsersScreen({ me, locations, routeSearch }: { me: AuthMe; locations: readonly LocationRow[]; routeSearch: string }) {
  const scopeKey = actorScopeKey(me);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(() => focusIdFromSearch(routeSearch));
  const [effectiveAccess, setEffectiveAccess] = useState<EffectiveAccessResponse | null>(null);
  const [assignablePermissionKeys, setAssignablePermissionKeys] = useState<string[]>([...me.permissions]);
  const [loading, setLoading] = useState(true);
  const [accessLoading, setAccessLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const [accessGeneration, setAccessGeneration] = useState(0);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const canManageUsers = hasPermission(me, 'auth.user.manage');
  const canReadRoles = hasPermission(me, 'auth.role.read');

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const usersPromise = listAdminUsers();
        // The user screen remains useful when the actor cannot read the role
        // catalog: existing assignments are already embedded in user rows and
        // creation can deliberately proceed roleless. Catalog absence is a
        // presentation limitation, never an authorization decision.
        const rolesPromise = canReadRoles
          ? listAdminRoles().catch(() => [] as AdminRole[])
          : Promise.resolve([] as AdminRole[]);
        const selfAccessPromise = getAdminEffectiveAccess(me.userId).catch(() => null);
        const [userRows, roleRows, selfAccess] = await Promise.all([usersPromise, rolesPromise, selfAccessPromise]);
        if (cancelled) return;
        setUsers(userRows);
        setRoles(roleRows);
        setAssignablePermissionKeys(selfAccess === null
          ? [...me.permissions]
          : selfAccess.access.filter((entry) => entry.allowed).map((entry) => entry.key));
        setSelectedUserId((current) => current !== null && userRows.some((user) => user.id === current)
          ? current
          : userRows[0]?.id ?? null);
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat daftar pengguna.'));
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
  // parameter. Applying it is selection-only: if the user is not visible in
  // this actor's rows the ordinary load reconciliation falls back honestly.
  useEffect(() => {
    const focus = focusIdFromSearch(routeSearch);
    if (focus !== null) setSelectedUserId(focus);
  }, [routeSearch]);

  useEffect(() => {
    if (selectedUserId === null) {
      setEffectiveAccess(null);
      setAccessError(null);
      return;
    }
    let cancelled = false;
    setAccessLoading(true);
    setAccessError(null);
    getAdminEffectiveAccess(selectedUserId)
      .then((result) => {
        if (!cancelled) setEffectiveAccess(result);
      })
      .catch((err) => {
        if (!cancelled) setAccessError(humanizeApiError(err, 'Gagal memuat effective access user.'));
      })
      .finally(() => {
        if (!cancelled) setAccessLoading(false);
      });
    return () => { cancelled = true; };
  }, [selectedUserId, accessGeneration, scopeKey]);

  const selectedUser = users.find((user) => user.id === selectedUserId) ?? null;
  const roleOptions = useMemo<AdminRoleOption[]>(() => {
    if (roles.length > 0) {
      return roles.filter((role) => role.active).map((role) => ({ key: role.key, label: `${role.key} — ${role.name}` }));
    }
    const assignedKeys = [...new Set(users.flatMap((user) => user.roles))].sort();
    return assignedKeys.map((key) => ({ key, label: key }));
  }, [roles, users]);
  const locationOptions = useMemo<AdminLocationOption[]>(() => offeredLocationScopeIds(me, locations)
    .map((id) => ({ id, label: locationName(locations, id) })), [me, locations]);

  function focusDetailSoon(): void {
    window.setTimeout(() => detailHeadingRef.current?.focus(), 0);
  }

  function replaceUser(updated: AdminUser): void {
    setUsers((current) => upsertUser(current, updated));
    if (updated.id === selectedUserId) setAccessGeneration((generation) => generation + 1);
  }

  function userCreated(user: AdminUser): void {
    replaceUser(user);
    setSelectedUserId(user.id);
    setNotice(`Pengguna ${user.username} dibuat. Password sementara harus diganti saat login pertama.`);
    setError(null);
    focusDetailSoon();
  }

  function userSaved(user: AdminUser): void {
    replaceUser(user);
    setNotice(`Perubahan ${user.username} tersimpan dan teraudit oleh server.`);
    setError(null);
    focusDetailSoon();
  }

  function userReset(user: AdminUser): void {
    replaceUser(user);
    setNotice(`Secret ${user.username} berhasil direset; sesi lama sudah dicabut server.`);
    setError(null);
  }

  async function submitPermissionPatch(patch: Record<string, PermissionEffect | null>, reason: string): Promise<void> {
    if (selectedUser === null) return;
    replaceUser(await updateAdminUser(selectedUser.id, { permissions: patch, reason }, me.csrfToken));
  }

  return <section className="module-screen admin-screen">
    <h1>Pengguna</h1>
    <p className="admin-copy">Administrasi akun, role, scope lokasi, secret, dan override permission. Semua keputusan otorisasi dan audit tetap divalidasi server; layar ini hanya menyembunyikan aksi yang jelas tidak mungkin.</p>
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading">
          <h2>Daftar pengguna</h2>
          <button type="button" className="secondary-action" disabled={loading} onClick={() => setReloadGeneration((generation) => generation + 1)}>{loading ? 'Memuat…' : 'Muat ulang'}</button>
        </div>
        {canManageUsers && <section className="admin-subpanel" aria-labelledby="create-user-title">
          <h3 id="create-user-title">Buat pengguna</h3>
          <CreateUserForm me={me} roleOptions={roleOptions} locationOptions={locationOptions} locations={locations} onCreated={userCreated} />
        </section>}
        {loading && users.length === 0 && <p className="loading" role="status">Memuat daftar pengguna…</p>}
        {users.length > 0 && <table className="dense-table small admin-users-table">
          <thead><tr><th>Username</th><th>Nama</th><th>Status</th><th>Role</th><th>Lokasi</th><th>Aksi</th></tr></thead>
          <tbody>{users.map((user) => <tr key={user.id} className={user.id === selectedUserId ? 'admin-row-selected' : undefined}>
            <td><code>{user.username}</code></td>
            <td>{user.displayName}</td>
            <td>{userStatusLabel(user.status)}{user.mustChangePassword ? <span className="muted"> · wajib ganti password</span> : null}</td>
            <td>{user.roles.length === 0 ? '—' : user.roles.join(', ')}</td>
            <td>{locationScopeSummary(user, locations)}</td>
            <td><button type="button" aria-label={`Kelola pengguna ${user.username}`} onClick={() => { setSelectedUserId(user.id); focusDetailSoon(); }}>Kelola</button></td>
          </tr>)}</tbody>
        </table>}
        {!loading && users.length === 0 && !error && <p className="empty-state">Belum ada pengguna.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail pengguna">
        {selectedUser === null ? <p className="empty-state">Pilih pengguna untuk melihat detail dan effective access.</p> : <>
          <h2 id="user-detail-title" ref={detailHeadingRef} tabIndex={-1}>Detail {selectedUser.username}</h2>
          <dl className="admin-summary">
            <div><dt>Nama</dt><dd>{selectedUser.displayName}</dd></div>
            <div><dt>Status</dt><dd>{userStatusLabel(selectedUser.status)}</dd></div>
            <div><dt>Password</dt><dd>{selectedUser.mustChangePassword ? 'wajib diganti' : 'sudah diganti pengguna'}</dd></div>
            <div><dt>PIN</dt><dd>{selectedUser.pinEnabled ? 'aktif' : 'tidak aktif'}</dd></div>
            <div><dt>Auth version</dt><dd>{selectedUser.authVersion}</dd></div>
            {selectedUser.disabledReason !== null && <div><dt>Alasan nonaktif</dt><dd>{selectedUser.disabledReason}</dd></div>}
          </dl>
          {canManageUsers && <section className="admin-subpanel" aria-labelledby="user-access-editor-title">
            <h3 id="user-access-editor-title">Profil, role, dan lokasi</h3>
            <UserAccessEditor key={selectedUser.id} user={selectedUser} me={me} roleOptions={roleOptions} locationOptions={locationOptions} locations={locations} onSaved={userSaved} />
          </section>}
          {canManageUsers && <section className="admin-subpanel" aria-labelledby="user-security-title">
            <h3 id="user-security-title">Status dan secret</h3>
            <UserStatusPanel key={`status-${selectedUser.id}`} user={selectedUser} me={me} onUpdated={userSaved} />
            <ResetSecretPanel key={`secret-${selectedUser.id}`} user={selectedUser} me={me} onReset={userReset} onSecretDismissed={focusDetailSoon} />
          </section>}
          {canManageUsers ? <PermissionMatrixEditor
            title="Override permission user"
            description="Override user menang atas template role. Nilai tidak diatur berarti tidak ada override; perubahan selalu dikirim sebagai diff exact dengan alasan wajib."
            baseline={selectedUser.permissions}
            assignablePermissionKeys={assignablePermissionKeys}
            canEdit
            busy={false}
            resetKey={`user-${selectedUser.id}`}
            onSubmit={async (patch, reason) => { await submitPermissionPatch(patch, reason); }}
          /> : <p className="field-help">Override permission dan aksi administrasi tidak ditampilkan karena akun ini tidak punya <code>auth.user.manage</code>.</p>}
          <EffectiveAccessViewer
            user={selectedUser}
            effective={effectiveAccess}
            loading={accessLoading}
            error={accessError}
            locations={locations}
            onRefresh={() => setAccessGeneration((generation) => generation + 1)}
          />
        </>}
      </aside>
    </div>
  </section>;
}
