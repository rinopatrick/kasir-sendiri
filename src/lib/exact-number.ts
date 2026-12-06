export interface ExactDecimal {
  readonly coefficient: bigint;
  readonly scale: number;
}

export interface ExactRatio {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function pow10(scale: number): bigint {
  return 10n ** BigInt(scale);
}

function normalize(coefficient: bigint, scale: number): ExactDecimal {
  if (!Number.isSafeInteger(scale) || scale < 0) throw new Error('decimal scale invalid');
  let value = coefficient;
  let places = scale;
  while (places > 0 && value % 10n === 0n) {
    value /= 10n;
    places -= 1;
  }
  return Object.freeze({ coefficient: value, scale: places });
}

function expandExponential(text: string): string {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))[eE]([+-]?\d+)$/.exec(text);
  if (!match) throw new Error('numeric value must be decimal');
  const [, mantissa, exponentText] = match;
  const exponent = Number(exponentText);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 1000) throw new Error('numeric exponent out of supported range');
  const negative = mantissa.startsWith('-');
  const unsigned = mantissa.replace(/^[+-]/, '');
  const [whole = '', fraction = ''] = unsigned.split('.');
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  const point = whole.length + exponent;
  let expanded: string;
  if (point <= 0) expanded = `0.${'0'.repeat(-point)}${digits}`;
  else if (point >= digits.length) expanded = `${digits}${'0'.repeat(point - digits.length)}`;
  else expanded = `${digits.slice(0, point)}.${digits.slice(point)}`;
  return `${negative ? '-' : ''}${expanded}`;
}

export function parseExactDecimal(value: number | string): ExactDecimal {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('numeric value must be finite');
    text = String(value);
    if (/[eE]/.test(text)) text = expandExponential(text);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    throw new Error('numeric value must be number or decimal string');
  }
  if (!DECIMAL_PATTERN.test(text)) throw new Error('numeric value must be decimal');
  const negative = text.startsWith('-');
  const unsigned = text.replace(/^[+-]/, '');
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '') || '0';
  const coefficient = BigInt(digits) * (negative ? -1n : 1n);
  return normalize(coefficient, fraction.length);
}

function align(left: ExactDecimal, right: ExactDecimal): [bigint, bigint, number] {
  const scale = Math.max(left.scale, right.scale);
  return [
    left.coefficient * pow10(scale - left.scale),
    right.coefficient * pow10(scale - right.scale),
    scale,
  ];
}

export function addExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const [l, r, scale] = align(left, right);
  return normalize(l + r, scale);
}

export function subtractExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const [l, r, scale] = align(left, right);
  return normalize(l - r, scale);
}

export function multiplyExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  return normalize(left.coefficient * right.coefficient, left.scale + right.scale);
}

export function divideExactDecimal(left: ExactDecimal, right: ExactDecimal): ExactRatio {
  if (right.coefficient === 0n) throw new Error('division by zero');
  let numerator = left.coefficient * pow10(right.scale);
  let denominator = right.coefficient * pow10(left.scale);
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const divisor = gcd(numerator < 0n ? -numerator : numerator, denominator);
  return Object.freeze({ numerator: numerator / divisor, denominator: denominator / divisor });
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a === 0n ? 1n : a;
}

function asRatio(value: ExactDecimal | ExactRatio): ExactRatio {
  if ('numerator' in value) return value;
  return { numerator: value.coefficient, denominator: pow10(value.scale) };
}

export function roundHalfUpToMinorUnits(value: ExactDecimal | ExactRatio, scale = 2): bigint {
  if (!Number.isSafeInteger(scale) || scale < 0) throw new Error('minor unit scale invalid');
  const ratio = asRatio(value);
  const multiplier = pow10(scale);
  const numerator = ratio.numerator * multiplier;
  const quotient = numerator / ratio.denominator;
  const remainder = numerator % ratio.denominator;
  const absRemainder = remainder < 0n ? -remainder : remainder;
  const roundUp = absRemainder * 2n >= ratio.denominator;
  if (!roundUp) return quotient;
  return numerator >= 0n ? quotient + 1n : quotient - 1n;
}

export function rupiahToMinorUnits(value: number | string): bigint {
  return roundHalfUpToMinorUnits(parseExactDecimal(value), 2);
}

export function minorUnitsToApiString(value: bigint): string {
  if (typeof value !== 'bigint') throw new Error('minor units must be bigint');
  return value.toString(10);
}

export function exactDecimalToString(value: ExactDecimal): string {
  const negative = value.coefficient < 0n;
  const digits = (negative ? -value.coefficient : value.coefficient).toString().padStart(value.scale + 1, '0');
  if (value.scale === 0) return `${negative ? '-' : ''}${digits}`;
  const whole = digits.slice(0, -value.scale);
  const fraction = digits.slice(-value.scale).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction.length > 0 ? `.${fraction}` : ''}`;
}

export function compareExactDecimal(left: ExactDecimal, right: ExactDecimal): number {
  const [l, r] = align(left, right);
  return l < r ? -1 : l > r ? 1 : 0;
}
