import {
  formatMoneyMinorString,
  formatQuantityString,
  parseMoneyMajorDecimalString,
  parseQuantityString,
} from '../lib/exact-values.ts';

const CANONICAL_MINOR = /^(0|[1-9][0-9]*)$/;

function canonicalizeDigits(digits: string): string {
  const normalized = digits.replace(/^0+(?=\d)/, '');
  if (!CANONICAL_MINOR.test(normalized)) throw new Error('format nominal tidak valid');
  return normalized;
}

/** Parse operator-facing Indonesian rupiah major-unit input into the frozen exact minor wire string. */
export function parseIdrInputToMinorString(input: string): string {
  const text = input.trim();
  if (text === '') throw new Error('nominal wajib diisi');
  if (text.startsWith('-')) throw new Error('nominal tidak boleh negatif');
  if (!/^[0-9.,]+$/.test(text)) throw new Error('format nominal tidak valid');
  const commaParts = text.split(',');
  if (commaParts.length > 2 || (commaParts[1] !== undefined && !/^\d{1,2}$/.test(commaParts[1]))) throw new Error('format nominal tidak valid');
  const whole = commaParts[0];
  if (whole === '') throw new Error('format nominal tidak valid');
  if (whole.includes('.')) {
    const groups = whole.split('.');
    if (!/^[1-9]\d{0,2}$/.test(groups[0]) || groups.slice(1).some((group) => !/^\d{3}$/.test(group))) throw new Error('format nominal tidak valid');
  } else if (!/^\d+$/.test(whole)) throw new Error('format nominal tidak valid');
  const wholeDigits = canonicalizeDigits(whole.replaceAll('.', ''));
  const sen = commaParts[1] ?? '';
  const canonicalMajor = sen === '' ? wholeDigits : `${wholeDigits}.${sen}`;
  return formatMoneyMinorString(parseMoneyMajorDecimalString(canonicalMajor));
}

/** Empty cashier payment cells mean zero; non-empty cells use the same exact IDR grammar as policy input. */
export function optionalIdrInputToMinorString(input: string): string {
  return input.trim() === '' ? '0' : parseIdrInputToMinorString(input);
}

/** Parse operator quantity text, accepting comma as the local decimal separator, into canonical exact wire form. */
export function positiveQuantityInputToExactString(input: string): string {
  const text = input.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) throw new Error('qty harus exact decimal scale-6');
  const quantity = parseQuantityString(text.replace(',', '.'));
  if (quantity.units <= 0n) throw new Error('qty harus lebih dari nol');
  return formatQuantityString(quantity);
}
