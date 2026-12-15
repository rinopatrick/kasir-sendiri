import { parseMoneyMinorString } from '../lib/exact-values.ts';
import type { ReminderBucket } from './types.ts';

export interface IndonesianWhatsAppNumber {
  e164: string;
  waMeDigits: string;
}

export function normalizeIndonesianWhatsAppNumber(input: string | null | undefined): IndonesianWhatsAppNumber | null {
  if (input === null || input === undefined) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0062')) digits = digits.slice(2);
  if (digits.startsWith('0')) {
    if (!digits.startsWith('08')) return null;
    digits = `62${digits.slice(1)}`;
  }
  if (!/^628\d{8,11}$/.test(digits)) return null;
  return { e164: `+${digits}`, waMeDigits: digits };
}

export function buildWhatsAppDeepLink(waMeDigits: string, message: string): string {
  return `https://wa.me/${waMeDigits}?text=${encodeURIComponent(message)}`;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatIdrMinor(minor: string): string {
  const units = parseMoneyMinorString(minor).units;
  const negative = units < 0n;
  const absolute = negative ? -units : units;
  const whole = absolute / 100n;
  const sen = absolute % 100n;
  const decimals = sen === 0n ? '' : `,${sen.toString().padStart(2, '0')}`;
  return `${negative ? '-' : ''}Rp${groupThousands(whole.toString(10))}${decimals}`;
}

function formatDateId(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export function renderCustomerReminderMessage(input: {
  customerName: string;
  invoiceId: string;
  outstandingAmountMinor: string;
  dueDate: string;
  bucket: ReminderBucket;
}): string {
  const amount = formatIdrMinor(input.outstandingAmountMinor);
  const dueDate = formatDateId(input.dueDate);
  const timing = input.bucket === 'h7'
    ? `akan jatuh tempo pada ${dueDate}`
    : input.bucket === 'h1'
      ? `akan jatuh tempo besok, ${dueDate}`
      : input.bucket === 'due_today'
        ? `jatuh tempo hari ini, ${dueDate}`
        : `telah melewati jatuh tempo pada ${dueDate}`;
  const request = input.bucket === 'overdue'
    ? 'Mohon segera melakukan pembayaran atau menghubungi kami bila ada kendala.'
    : input.bucket === 'due_today'
      ? 'Mohon konfirmasi atau pembayaran hari ini.'
      : 'Mohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo.';
  return `Assalamu'alaikum Bapak/Ibu ${input.customerName},\n\nKami ingin mengingatkan dengan hormat bahwa invoice ${input.invoiceId} sebesar ${amount} ${timing}.\n\n${request} Terima kasih atas kerja samanya.`;
}
