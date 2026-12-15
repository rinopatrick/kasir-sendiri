import {
  convertLegacyScale0MoneyV1ToMinor,
  formatMoneyMinorString,
  legacyScale0MoneyV1,
} from '../lib/exact-values.ts';

const MINOR_PATTERN = /^-?(?:0|[1-9]\d*)$/;

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatMinorParts(minor: string): { negative: boolean; whole: string; sen: string } {
  if (!MINOR_PATTERN.test(minor)) throw new Error('money minor string is malformed');
  if (minor === '-0') throw new Error('money minor negative zero is ambiguous');
  const negative = minor.startsWith('-');
  const digits = negative ? minor.slice(1) : minor;
  const padded = digits.padStart(3, '0');
  const wholeRaw = padded.slice(0, -2).replace(/^0+(?=\d)/, '');
  return { negative, whole: groupThousands(wholeRaw), sen: padded.slice(-2) };
}

export function rupiahExactMinor(minor: string, options?: { fixedScale?: boolean }): string {
  const { negative, whole, sen } = formatMinorParts(minor);
  const zero = whole === '0' && sen === '00';
  const fixed = options?.fixedScale === true;
  const decimals = fixed || sen !== '00' ? `,${sen}` : '';
  return `${negative && !zero ? '-' : ''}Rp${whole}${decimals}`;
}

export function rupiahAccountingMinor(minor: string): string {
  return rupiahExactMinor(minor, { fixedScale: true });
}


export { canonicalQuantityExactText, legacyQuantityProjectionText } from '../lib/quantity-projection.ts';

export function rupiah(value: number): string {
  if (!Number.isFinite(value)) throw new Error('rupiah value must be finite');
  if (Number.isSafeInteger(value)) return rupiahExactMinor(formatMoneyMinorString(convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value))));
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 8 }).format(Math.abs(value));
  return `${value < 0 ? '-' : ''}Rp${formatted}`;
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
export function formatDateId(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
}

export function formatDateTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}
