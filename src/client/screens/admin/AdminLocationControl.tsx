import type { LocationRow } from '../../types.ts';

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

export function adminLocationLabel(locations: readonly LocationRow[], locationId: number | null): string {
  if (locationId === null) return 'semua lokasi';
  return locations.find((location) => location.id === locationId)?.name ?? `lokasi ID ${locationId}`;
}
