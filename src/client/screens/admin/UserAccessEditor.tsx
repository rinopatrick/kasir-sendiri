import { useMemo, useState } from 'react';
import { updateAdminUser, type UpdateAdminUserInput } from '../../admin-api.ts';
import { humanizeApiError } from '../../auth.ts';
import type { AdminUser, AuthMe, LocationRow } from '../../types.ts';
import { locationIdsOutsideActorScope, mandatoryReasonError } from './admin-model.ts';
import { LocationScopeMultiSelect } from './AdminLocationControl.tsx';
import type { AdminLocationOption, AdminRoleOption } from './CreateUserForm.tsx';

function sameMembers(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

function sameNumbers(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

function toggleString(values: readonly string[], value: string): string[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value].sort();
}

/** Profile, role-assignment, and location-scope editor for one selected user. */
export function UserAccessEditor({ user, me, roleOptions, locationOptions, locations, onSaved }: {
  user: AdminUser;
  me: AuthMe;
  roleOptions: readonly AdminRoleOption[];
  locationOptions: readonly AdminLocationOption[];
  locations: readonly LocationRow[];
  onSaved: (user: AdminUser) => void;
}) {
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [roles, setRoles] = useState<string[]>([...user.roles].sort());
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>(user.locationScopeMode);
  const [locationIds, setLocationIds] = useState<number[]>([...user.locationIds].sort((left, right) => left - right));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allRoleOptions = useMemo(() => {
    const options = new Map<string, AdminRoleOption>();
    for (const role of roleOptions) options.set(role.key, role);
    for (const key of user.roles) if (!options.has(key)) options.set(key, { key, label: `${key} (tidak ada di catalog aktif)` });
    return [...options.values()].sort((left, right) => left.key.localeCompare(right.key));
  }, [roleOptions, user.roles]);

  // The lock decision compares against the actor's authoritative scope
  // ceiling, never the convenience offer list: an all-scope actor has no
  // server ceiling even when the bootstrap catalog is lawfully unavailable,
  // so a missing catalog can never falsely lock the editor.
  const outsideActorScope = locationIdsOutsideActorScope(me, user.locationIds);
  const actorCanOfferAllScope = me.locationScopeMode === 'all';
  const locationControlsLocked = outsideActorScope.length > 0;

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const nextUsername = username.trim();
    const nextDisplayName = displayName.trim();
    const profileChanged = nextUsername !== user.username || nextDisplayName !== user.displayName;
    const rolesChanged = !sameMembers(roles, [...user.roles].sort());
    const nextLocationIds = scopeMode === 'all' ? [] : [...locationIds].sort((left, right) => left - right);
    const currentLocationIds = [...user.locationIds].sort((left, right) => left - right);
    const locationChanged = scopeMode !== user.locationScopeMode || !sameNumbers(nextLocationIds, currentLocationIds);
    if (!profileChanged && !rolesChanged && !locationChanged) {
      setError('Tidak ada perubahan profil, role, atau scope lokasi untuk disimpan.');
      return;
    }
    const reasonError = mandatoryReasonError(reason, 'perubahan pengguna');
    if (reasonError !== null) {
      setError(reasonError);
      return;
    }
    const body: UpdateAdminUserInput = { reason: reason.trim() };
    if (profileChanged) {
      body.username = nextUsername;
      body.displayName = nextDisplayName;
    }
    if (rolesChanged) body.roles = roles;
    if (locationChanged) {
      body.locationScopeMode = scopeMode;
      body.locationIds = nextLocationIds;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await updateAdminUser(user.id, body, me.csrfToken));
      setReason('');
    } catch (err) {
      setError(humanizeApiError(err, 'Perubahan pengguna belum tersimpan. Periksa isian, lalu coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return <form className="admin-form" onSubmit={submit}>
    <div className="admin-field-grid">
      <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="off" required /></label>
      <label>Nama tampilan<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="off" required /></label>
    </div>
    <fieldset className="admin-fieldset">
      <legend>Role</legend>
      <div className="admin-check-grid">{allRoleOptions.map((role) => <label key={role.key}><input type="checkbox" checked={roles.includes(role.key)} onChange={() => setRoles((current) => toggleString(current, role.key))} /> {role.label}</label>)}</div>
    </fieldset>
    <fieldset className="admin-fieldset">
      <legend>Scope lokasi</legend>
      <label>Mode scope<select value={scopeMode} disabled={locationControlsLocked} onChange={(event) => setScopeMode(event.target.value as 'all' | 'selected')}>
        <option value="all" disabled={!actorCanOfferAllScope}>Semua lokasi</option>
        <option value="selected">Lokasi terpilih</option>
      </select></label>
      {scopeMode === 'selected' && <LocationScopeMultiSelect
        offeredOptions={locationOptions}
        selectedIds={locationIds}
        onChangeIds={setLocationIds}
        locations={locations}
        exactEntryAllowed={me.locationScopeMode === 'all'}
        locked={locationControlsLocked}
      />}
      {locationControlsLocked && <p className="field-help">User ini punya scope lokasi di luar wewenang akun Anda ({outsideActorScope.map((id) => `ID ${id}`).join(', ')}). Editor lokasi dikunci agar scope tersebut tidak berubah tidak sengaja.</p>}
      {!actorCanOfferAllScope && <p className="field-help">Anda tidak dapat menawarkan scope semua lokasi karena akun Anda sendiri dibatasi lokasi terpilih.</p>}
    </fieldset>
    <label>Alasan perubahan<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /></label>
    <button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan profil / role / lokasi'}</button>
    {error && <p className="error-banner" role="alert">{error}</p>}
  </form>;
}
