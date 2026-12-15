import { formatQuantityString, parseQuantityString } from './exact-values.ts';

/** Canonical public rendering for exact scale-6 quantity wire text; malformed input fails closed. */
export function canonicalQuantityExactText(text: string): string {
  return formatQuantityString(parseQuantityString(text));
}

/**
 * Transitional display for a legacy numeric quantity projection. Exact-looking
 * output is emitted only when the number's shortest decimal representation is
 * losslessly representable at scale 6; otherwise the UI names the data dirty
 * instead of rendering binary noise as fact.
 */
export function legacyQuantityProjectionText(value: number): string {
  if (!Number.isFinite(value)) throw new Error('legacy quantity must be finite');
  const text = JSON.stringify(value);
  if (typeof text !== 'string') throw new Error('legacy quantity must be finite');
  try {
    return `legacy-only ${canonicalQuantityExactText(text)}`;
  } catch {
    return 'legacy dirty — exact tidak tersedia';
  }
}
