import { useState } from 'react';
import type { LocationRow } from '../../types.ts';
import { addExactLocationId, parseExactLocationIdEntry } from './admin-model.ts';

/**
 * Location selector/input for identity administration. When bootstrap rows are
 * legally available it offers their exact IDs; when they are not available it
 * honestly accepts a numeric ID instead of manufacturing a forbidden fetch.
 */
export function AdminLocationControl({ label, blankLabel, value, locations, onChange, emptyInputPlaceholder = 'kosong = semua lokasi' }: {
  label: string;
  blankLabel: string;
  value: string;
  locations: readonly LocationRow[];
  onChange: (value: string) => void;
  emptyInputPlaceholder?: string;
}) {
  const numericValue = /^\d+$/u.test(value) ? Number(value) : null;
  const currentKnown = numericValue !== null && locations.some((location) => location.id === numericValue);
  if (locations.length > 0) {
    return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{blankLabel}</option>
      {locations.map((location) => <option key={location.id} value={String(location.id)}>{location.name} (ID {location.id})</option>)}
      {numericValue !== null && !currentKnown && <option value={String(numericValue)}>lokasi ID {numericValue} (tidak ada di data bootstrap)</option>}
    </select></label>;
  }
  return <label>{label}<input value={value} inputMode="numeric" autoComplete="off" placeholder={emptyInputPlaceholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

function toggleLocationId(values: readonly number[], value: number): number[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value].sort((left, right) => left - right);
}

function exactChipLabel(locations: readonly LocationRow[], id: number): string {
  const name = locations.find((location) => location.id === id)?.name;
  return name === undefined ? `lokasi ID ${id}` : `${name} (ID ${id})`;
}

/**
 * Multi-select for user location-scope assignment. Offered checkbox options
 * are a convenience list only; the server remains the authority for existence
 * and the actor's scope ceiling. Three honesty invariants are enforced here:
 * selected ids outside the offered list are always rendered as exact-ID
 * entries rather than being silently dropped, exact numeric entry is the
 * supported path when the bootstrap catalog is lawfully unavailable (no
 * forbidden fetch is ever manufactured), and a locked control disables every
 * mutation path at once so outside-scope locations cannot be dropped
 * accidentally.
 */
export function LocationScopeMultiSelect({ offeredOptions, selectedIds, onChangeIds, locations, exactEntryAllowed, locked = false }: {
  offeredOptions: readonly { id: number; label: string }[];
  selectedIds: readonly number[];
  onChangeIds: (ids: number[]) => void;
  locations: readonly LocationRow[];
  exactEntryAllowed: boolean;
  locked?: boolean;
}) {
  const [exactText, setExactText] = useState('');
  const [exactError, setExactError] = useState<string | null>(null);
  const offeredIds = new Set(offeredOptions.map((option) => option.id));
  const exactSelectedIds = selectedIds.filter((id) => !offeredIds.has(id));

  function addExact(): void {
    const parsed = parseExactLocationIdEntry(exactText);
    if (!parsed.ok) {
      setExactError(parsed.error);
      return;
    }
    setExactError(null);
    setExactText('');
    onChangeIds(addExactLocationId(selectedIds, parsed.value));
  }

  return <div className="admin-location-scope-picker">
    {offeredOptions.length > 0 && <div className="admin-check-grid">{offeredOptions.map((location) => <label key={location.id}><input
      type="checkbox"
      disabled={locked}
      checked={selectedIds.includes(location.id)}
      onChange={() => onChangeIds(toggleLocationId(selectedIds, location.id))}
    /> {location.label}</label>)}</div>}
    {exactSelectedIds.length > 0 && <ul className="admin-exact-location-list">
      {exactSelectedIds.map((id) => <li key={id}>
        <code>{exactChipLabel(locations, id)}</code>
        {!locked && <button type="button" className="secondary-action" aria-label={`Keluarkan lokasi ID ${id} dari scope`} onClick={() => onChangeIds(selectedIds.filter((entry) => entry !== id))}>Keluarkan</button>}
      </li>)}
    </ul>}
    {exactEntryAllowed && !locked && <div className="admin-exact-location-entry">
      <label>Tambah lokasi dengan ID exact<input
        value={exactText}
        inputMode="numeric"
        autoComplete="off"
        placeholder="ID lokasi exact"
        onChange={(event) => { setExactText(event.target.value); setExactError(null); }}
        onKeyDown={(event) => {
          // Enter inside this nested input must mean "add this exact id".
          // Letting it bubble would submit the outer create/edit form while
          // the typed id is still unadded, silently dropping the operator's
          // in-progress entry.
          if (event.key === 'Enter') {
            event.preventDefault();
            addExact();
          }
        }}
      /></label>
      <button type="button" className="secondary-action" onClick={addExact}>Tambahkan ID</button>
    </div>}
    {exactError && <p className="error-banner" role="alert">{exactError}</p>}
    {offeredOptions.length === 0 && !exactEntryAllowed && exactSelectedIds.length === 0 && <p className="field-help">Tidak ada lokasi dalam scope akun Anda yang dapat ditawarkan.</p>}
    {locations.length === 0 && <p className="field-help">Catalog nama lokasi dari bootstrap operasional tidak tersedia untuk akun ini; ID lokasi ditampilkan apa adanya dan layar tidak membuat request bootstrap yang tidak diizinkan.</p>}
    {exactEntryAllowed && !locked
      ? <p className="field-help">Lokasi di luar daftar penawaran dapat ditambahkan dengan ID exact; server tetap memeriksa keberadaan lokasi dan wewenang scope Anda.</p>
      : null}
    {!exactEntryAllowed && <p className="field-help">Penawaran lokasi dibatasi exact pada scope akun Anda; server tetap memeriksa ulang wewenang.</p>}
  </div>;
}

export function adminLocationLabel(locations: readonly LocationRow[], locationId: number | null): string {
  if (locationId === null) return 'semua lokasi';
  return locations.find((location) => location.id === locationId)?.name ?? `lokasi ID ${locationId}`;
}
