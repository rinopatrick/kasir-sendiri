export function rupiah(value: number): string {
  return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 8 }).format(value)}`;
}
export function movementLocationLabel(fromName: string | null, toName: string | null): string {
  if (fromName && toName) return `${fromName} → ${toName}`;
  if (fromName) return `${fromName} → luar`;
  if (toName) return `luar → ${toName}`;
  return '—';
}
export function signedQty(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}
export function formatDateTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}
