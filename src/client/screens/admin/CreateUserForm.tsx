import { useState } from 'react';
import { createAdminUser } from '../../admin-api.ts';
import { humanizeApiError } from '../../auth.ts';
import type { AdminUser, AuthMe, LocationRow } from '../../types.ts';
import { LocationScopeMultiSelect } from './AdminLocationControl.tsx';

export interface AdminRoleOption {
  key: string;
  label: string;
}

export interface AdminLocationOption {
  id: number;
  label: string;
}

function toggleString(values: readonly string[], value: string): string[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value].sort();
}

/** Create-user form. The server remains the sole authority for password policy, anti-escalation, and location validation. */
export function CreateUserForm({ me, roleOptions, locationOptions, locations, onCreated }: {
  me: Pick<AuthMe, 'csrfToken' | 'locationScopeMode'>;
  roleOptions: readonly AdminRoleOption[];
  locationOptions: readonly AdminLocationOption[];
  locations: readonly LocationRow[];
  onCreated: (user: AdminUser) => void;
}) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [scopeMode, setScopeMode] = useState<'' | 'all' | 'selected'>('');
  const [locationIds, setLocationIds] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (scopeMode === '') {
      setError('Pilih scope lokasi secara eksplisit.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createAdminUser({
        username: username.trim(),
        displayName: displayName.trim(),
        password,
        roles,
        locationScopeMode: scopeMode,
        locationIds: scopeMode === 'selected' ? locationIds : [],
        ...(reason.trim() === '' ? {} : { reason: reason.trim() }),
      }, me.csrfToken);
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRoles([]);
      setScopeMode('');
      setLocationIds([]);
      setReason('');
      onCreated(created);
    } catch (err) {
      setError(humanizeApiError(err, 'Pengguna baru belum tersimpan. Periksa isian, lalu coba lagi.'));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return <form className="admin-form" onSubmit={submit}>
    <div className="admin-field-grid">
      <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="off" required /></label>
      <label>Nama tampilan<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="off" required /></label>
      <label>Password sementara<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" aria-describedby="create-user-password-help" required /></label>
      <label>Alasan audit (opsional)<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></label>
    </div>
    <p className="field-help" id="create-user-password-help">Panjang minimal password mengikuti policy server yang dikonfigurasi owner (default 12 karakter, dapat diturunkan sampai 10); server memvalidasi ulang setiap pengiriman. Pengguna wajib menggantinya saat login pertama.</p>
    <fieldset className="admin-fieldset">
      <legend>Role awal</legend>
      {roleOptions.length === 0 && <p className="field-help">Catalog role tidak tersedia untuk akun ini; pengguna dapat dibuat tanpa role lalu dilengkapi owner.</p>}
      <div className="admin-check-grid">{roleOptions.map((role) => <label key={role.key}><input type="checkbox" checked={roles.includes(role.key)} onChange={() => setRoles((current) => toggleString(current, role.key))} /> {role.label}</label>)}</div>
    </fieldset>
    <fieldset className="admin-fieldset">
      <legend>Scope lokasi</legend>
      <label>Mode scope<select value={scopeMode} onChange={(event) => setScopeMode(event.target.value as '' | 'all' | 'selected')} required>
        <option value="" disabled>Pilih scope</option>
        <option value="all" disabled={me.locationScopeMode !== 'all'}>Semua lokasi</option>
        <option value="selected">Lokasi terpilih</option>
      </select></label>
      {me.locationScopeMode !== 'all' && <p className="field-help">Anda tidak dapat menawarkan scope semua lokasi karena akun Anda sendiri dibatasi lokasi terpilih.</p>}
      {scopeMode === 'selected' && <LocationScopeMultiSelect
        offeredOptions={locationOptions}
        selectedIds={locationIds}
        onChangeIds={setLocationIds}
        locations={locations}
        exactEntryAllowed={me.locationScopeMode === 'all'}
      />}
    </fieldset>
    <button type="submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat pengguna'}</button>
    {error && <p className="error-banner" role="alert">{error}</p>}
  </form>;
}
