import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalQuantityExactText, legacyQuantityProjectionText, rupiah, rupiahExactMinor, rupiahAccountingMinor, formatDateId } from '../src/client/format.ts';

test('rupiah places a negative sign before the currency prefix', () => {
  assert.equal(rupiah(-500), '-Rp500');
  assert.equal(rupiah(114000), 'Rp114.000');
});

test('rupiahExactMinor retail hides trailing ,00 but always shows non-zero sen', () => {
  assert.equal(rupiahExactMinor('1500000'), 'Rp15.000');
  assert.equal(rupiahExactMinor('1500053'), 'Rp15.000,53');
  assert.equal(rupiahExactMinor('1500050'), 'Rp15.000,50');
  assert.equal(rupiahExactMinor('100'), 'Rp1');
  assert.equal(rupiahExactMinor('1'), 'Rp0,01');
  assert.equal(rupiahExactMinor('0'), 'Rp0');
});

test('rupiahExactMinor groups thousands exactly beyond Number.MAX_SAFE_INTEGER', () => {
  assert.equal(rupiahExactMinor('900719925474099300'), 'Rp9.007.199.254.740.993');
  assert.equal(rupiahExactMinor('12345678901234567890'), 'Rp123.456.789.012.345.678,90');
});

test('rupiahExactMinor negative sign precedes prefix and negative zero is rejected', () => {
  assert.equal(rupiahExactMinor('-50000'), '-Rp500');
  assert.equal(rupiahExactMinor('-1500053'), '-Rp15.000,53');
  assert.throws(() => rupiahExactMinor('-0'), /negative zero/);
});

test('rupiahExactMinor rejects malformed input', () => {
  assert.throws(() => rupiahExactMinor(''), /malformed/);
  assert.throws(() => rupiahExactMinor('15.5'), /malformed/);
  assert.throws(() => rupiahExactMinor('007'), /malformed/);
  assert.throws(() => rupiahExactMinor('1e5'), /malformed/);
  assert.throws(() => rupiahExactMinor(' 100'), /malformed/);
});

test('rupiahAccountingMinor always displays exactly two decimals', () => {
  assert.equal(rupiahAccountingMinor('1500000'), 'Rp15.000,00');
  assert.equal(rupiahAccountingMinor('0'), 'Rp0,00');
  assert.equal(rupiahAccountingMinor('5'), 'Rp0,05');
  assert.equal(rupiahAccountingMinor('-11400000'), '-Rp114.000,00');
});

test('rupiah legacy number path stays exact for safe integers', () => {
  assert.equal(rupiah(0), 'Rp0');
  assert.equal(rupiah(1), 'Rp1');
  assert.equal(rupiah(1000000), 'Rp1.000.000');
  assert.throws(() => rupiah(Number.NaN), /finite/);
  assert.throws(() => rupiah(Number.POSITIVE_INFINITY), /finite/);
});


test('quantity exact text canonicalizes scale-6 strings without binary artifacts', () => {
  assert.equal(canonicalQuantityExactText('1.250000'), '1.25');
  assert.equal(canonicalQuantityExactText('0.000001'), '0.000001');
  assert.throws(() => canonicalQuantityExactText('0.0000001'), /scale 6/);
  assert.throws(() => canonicalQuantityExactText('1e0'), /malformed/);
});

test('legacy quantity projection is explicit and never renders binary noise as fact', () => {
  assert.equal(legacyQuantityProjectionText(1.25), 'legacy-only 1.25');
  assert.equal(legacyQuantityProjectionText(2), 'legacy-only 2');
  assert.equal(legacyQuantityProjectionText(0.30000000000000004), 'legacy dirty — exact tidak tersedia');
  assert.throws(() => legacyQuantityProjectionText(Number.NaN), /finite/);
});

test('formatDateId renders exact ISO dates in Indonesian day-first order without reparsing', () => {
  assert.equal(formatDateId('2026-12-02'), '02/12/2026');
  assert.equal(formatDateId('2026-12-02T04:32:41.123Z'), '02/12/2026');
  assert.equal(formatDateId('bukan-tanggal'), 'bukan-tanggal');
});
