import { useMemo, useState } from 'react';
import type { AdminUser, EffectiveAccessResponse, LocationRow } from '../../types.ts';
import {
  effectiveAccessExplanation,
  effectiveAccessResultLabel,
  locationScopeSummary,
  permissionEffectLabel,
  userStatusLabel,
} from './admin-model.ts';

function sourceLabel(source: string): string {
  if (source === 'user-override') return 'override user';
  if (source === 'role') return 'peran';
  if (source === 'system') return 'sistem';
  return 'default';
}

/** Explainability viewer for the server-produced effective-access projection. */
export function EffectiveAccessViewer({ user, effective, loading, error, locations, onRefresh }: {
  user: AdminUser;
  effective: EffectiveAccessResponse | null;
  loading: boolean;
  error: string | null;
  locations: readonly LocationRow[];
  onRefresh: () => void;
}) {
  const [query, setQuery] = useState('');
  const current = effective !== null && effective.user.id === user.id ? effective : null;
  const entries = useMemo(() => {
    const rows = current?.access ?? [];
    const needle = query.trim().toLowerCase();
    if (needle === '') return rows;
    return rows.filter((entry) => entry.key.toLowerCase().includes(needle) || entry.reason.toLowerCase().includes(needle));
  }, [current, query]);
  const overrideEntries = Object.entries(user.permissions).sort(([left], [right]) => left.localeCompare(right));
  const allowOverrides = overrideEntries.filter(([, effect]) => effect === 'allow').map(([key]) => key);
  const denyOverrides = overrideEntries.filter(([, effect]) => effect === 'deny').map(([key]) => key);
  const allowedCount = current?.access.filter((entry) => entry.allowed).length ?? 0;

  return <section className="admin-subpanel" aria-labelledby="effective-access-title">
    <div className="admin-section-heading">
      <h3 id="effective-access-title">Effective access user</h3>
      <button type="button" className="secondary-action" disabled={loading} onClick={onRefresh}>{loading ? 'Memuat…' : 'Muat ulang'}</button>
    </div>
    <ol className="access-path">
      <li><strong>User:</strong> {user.username} · status {userStatusLabel(user.status)} · auth v{user.authVersion}</li>
      <li><strong>Peran:</strong> {user.roles.length === 0 ? 'tanpa role' : user.roles.join(', ')}</li>
      <li><strong>Grant user:</strong> {allowOverrides.length === 0 ? 'tidak ada' : allowOverrides.join(', ')}</li>
      <li><strong>Deny user:</strong> {denyOverrides.length === 0 ? 'tidak ada' : denyOverrides.join(', ')}</li>
      <li><strong>Scope lokasi user:</strong> {locationScopeSummary(user, locations)}</li>
      <li><strong>Perangkat/remote:</strong> tidak ada assignment user→perangkat di data ini; sesi selalu memakai perangkat enrolled saat login. Server mengecek binding lokasi perangkat, scope user, credential kind, dan remote restriction lagi pada setiap request.</li>
      <li><strong>Hasil:</strong> {current === null ? 'belum termuat' : `${allowedCount} dari ${current.access.length} permission diizinkan pada lapisan user/role sebelum konteks request`}</li>
    </ol>
    <form className="admin-filter-form" onSubmit={(event) => event.preventDefault()}>
      <label>Saring effective access<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="contoh: inventory atau auth" /></label>
    </form>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {loading && <p className="loading" role="status">Memuat penjelasan effective access…</p>}
    {!loading && current !== null && <div className="permission-matrix-scroll" tabIndex={0} role="region" aria-label="Daftar effective access yang dapat digulir">
      <table className="dense-table small">
        <thead><tr><th>Permission</th><th>Hasil</th><th>Efek</th><th>Sumber</th><th>Penjelasan</th></tr></thead>
        <tbody>{entries.map((entry) => <tr key={entry.key}>
          <td><code>{entry.key}</code></td>
          <td className={entry.allowed ? 'access-allowed' : 'access-denied'}>{effectiveAccessResultLabel(entry)}</td>
          <td>{permissionEffectLabel(entry.effect)}</td>
          <td>{sourceLabel(entry.source)}{entry.sourceId ? ` · ${entry.sourceId}` : ''}</td>
          <td>{effectiveAccessExplanation(entry)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!loading && current !== null && entries.length === 0 && <p className="empty-state">Tidak ada permission yang cocok dengan saringan.</p>}
    {!loading && current === null && !error && <p className="empty-state">Effective access belum tersedia.</p>}
  </section>;
}
