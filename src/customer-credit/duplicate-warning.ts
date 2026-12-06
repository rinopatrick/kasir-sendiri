import type { DatabaseSync } from 'node:sqlite';
import type { DuplicateWarning } from './service.ts';

type Row = Record<string, unknown>;

function normalizeDuplicateName(value: string | null): string {
  return (value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}
function normalizeDuplicatePhone(value: string | null): string {
  let digits = (value ?? '').replace(/\D/g, '');
  if (digits.startsWith('62') && digits.length >= 10) digits = `0${digits.slice(2)}`;
  if (digits.startsWith('8') && digits.length >= 9) digits = `0${digits}`;
  return digits;
}
export function findDuplicateWarnings(db: DatabaseSync, excludeCustomerId: string | null, displayName: string, phone: string | null): DuplicateWarning[] {
  const name = normalizeDuplicateName(displayName);
  const normalizedPhone = normalizeDuplicatePhone(phone);
  const rows = db.prepare("SELECT id, code, display_name, phone FROM customers WHERE status <> 'merged' AND (? IS NULL OR id <> ?) ORDER BY display_name COLLATE NOCASE, id LIMIT 500")
    .all(excludeCustomerId, excludeCustomerId) as Row[];
  const warnings: DuplicateWarning[] = [];
  for (const row of rows) {
    const otherName = normalizeDuplicateName(String(row.display_name));
    const otherPhone = normalizeDuplicatePhone(row.phone as string | null);
    const reasons: string[] = [];
    if (name !== '' && otherName !== '' && (name === otherName || (Math.min(name.length, otherName.length) >= 4 && (name.includes(otherName) || otherName.includes(name))))) reasons.push('similar_name');
    if (normalizedPhone !== '' && otherPhone !== '' && normalizedPhone === otherPhone) reasons.push('same_phone');
    if (reasons.length > 0) warnings.push({ customerId: String(row.id), code: String(row.code), displayName: String(row.display_name), reasons });
    if (warnings.length >= 20) break;
  }
  return warnings;
}
