import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  STATIC_GUARD_RULE_IDS,
  fingerprintViolation,
  loadStaticGuardBaseline,
  runExactMoneyStaticGuard,
} from '../scripts/check-exact-money-static.ts';

const SEEDS_DIR = 'tests/fixtures/exact-money-static-seeds';

function seededViolations() {
  const result = runExactMoneyStaticGuard({ scanDir: SEEDS_DIR, baselineEntries: [] });
  assert.equal(result.ok, false, 'seeded violations must fail the guard');
  return result.violations;
}

test('guard detects new money/quantity REAL columns but not non-money REAL columns', () => {
  const violations = seededViolations().filter(
    (violation) => violation.path.endsWith('seed-real-column.ts'),
  );
  const realViolations = violations.filter((v) => v.ruleId === 'no-new-real-money-column');
  assert.equal(realViolations.length, 2);
  assert.ok(realViolations.some((v) => v.snippet.includes('unit_price')));
  assert.ok(realViolations.some((v) => v.snippet.includes('quantity_scaled')));
  assert.ok(!realViolations.some((v) => v.snippet.includes('temperature')));
});

test('guard detects new epsilon comparison authority', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-epsilon.ts') && v.ruleId === 'no-new-epsilon-authority',
  );
  assert.equal(violations.length, 1);
  assert.ok(violations[0].snippet.includes('1e-9'));
});

test('guard detects parseFloat conversion of exact wire fields', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-parsefloat.ts') && v.ruleId === 'no-parsefloat-conversion',
  );
  assert.equal(violations.length, 1);
});

test('guard detects unsafe Number conversion of exact wire fields', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-unsafe-number.ts') && v.ruleId === 'no-unsafe-number-conversion',
  );
  assert.equal(violations.length, 1);
  assert.ok(violations[0].snippet.includes('amount_minor'));
});

test('guard detects implicit factor-100 money conversion', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-factor100.ts') && v.ruleId === 'no-implicit-factor-100',
  );
  assert.equal(violations.length, 1);
});

test('guard detects direct bigint insertion into canonical JSON payloads', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-bigint-canonical-json.ts') && v.ruleId === 'no-bigint-in-canonical-json',
  );
  assert.equal(violations.length, 2);
  assert.ok(violations.some((v) => v.snippet.includes('1200000n')));
  assert.ok(violations.some((v) => v.snippet.includes('.units')));
});

test('guard detects movement writes missing exact scaled columns', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('seed-legacy-movement-write.ts') && v.ruleId === 'no-legacy-only-movement-write',
  );
  assert.equal(violations.length, 1);
});

test('guard detects EM10 retired column references inside production inventory SQL', () => {
  const violations = seededViolations().filter(
    (v) => v.path.endsWith('src/opname/seed-em10-retired-reference.ts') && v.ruleId === 'no-em10-retired-column-reference',
  );
  assert.equal(violations.length, 4);
  assert.ok(violations.some((v) => v.snippet.includes('movements.qty+unit_cost')));
  assert.ok(violations.some((v) => v.snippet.includes('payment_allocations.amount')));
  assert.ok(violations.some((v) => v.snippet.includes('cash_sessions.opening_float')));
  assert.ok(violations.some((v) => v.snippet.includes('movement_stock retired')));
  assert.ok(!violations.some((v) => v.snippet.includes('qty_scaled')), 'exact replacement columns are not retired');
  assert.ok(!violations.some((v) => v.snippet.includes('movement_stock_exact')), 'exact replacement view is not retired');
});

test('guard accepts the approved exact patterns without violations', () => {
  const violations = seededViolations().filter((v) => v.path.endsWith('seed-clean.ts'));
  assert.deepEqual(violations, []);
});


test('guard detects structural bypasses demonstrated in adversarial review', () => {
  const violations = seededViolations().filter((v) => v.path.endsWith('seed-structural-bypass.ts'));
  const unsafe = violations.filter((v) => v.ruleId === 'no-unsafe-number-conversion');
  const factor = violations.filter((v) => v.ruleId === 'no-implicit-factor-100');
  assert.ok(unsafe.some((v) => v.snippet.includes('toNumber(amountMinor)')), 'Number alias conversion must be detected');
  assert.ok(unsafe.some((v) => v.snippet.includes('laterNumber(amountMinor)')), 'alias declared after a hoisted function must still be detected');
  assert.ok(unsafe.some((v) => v.snippet.includes('Number(round(amountMinor))')), 'nested Number conversion must be detected');
  assert.ok(factor.some((v) => v.snippet.includes('price * centsPerRupiah')), 'nonliteral factor-100 must be detected');
  assert.ok(factor.some((v) => v.snippet.includes('price * 1e2')), 'scientific factor-100 must be detected');
});

test('stale baseline entries fail closed instead of passing as informational debt', () => {
  const result = runExactMoneyStaticGuard({
    scanDir: `${SEEDS_DIR}/seed-clean.ts`,
    baselineEntries: [{
      rule: 'no-new-epsilon-authority',
      path: 'src/removed.ts',
      fingerprint: 'stale-fingerprint',
      snippet: 'removed debt',
      note: 'stale fixture',
    }],
  });
  assert.equal(result.staleBaselineEntries.length, 1);
  assert.equal(result.ok, false);
});

test('expired baseline entries stop suppressing violations and fail closed', () => {
  const all = runExactMoneyStaticGuard({ scanDir: SEEDS_DIR, baselineEntries: [] });
  const one = all.violations.find((v) => v.ruleId === 'no-new-epsilon-authority');
  assert.ok(one);
  const entry = {
    rule: one.ruleId,
    path: one.path,
    fingerprint: fingerprintViolation(one),
    snippet: one.snippet,
    owner: 'Patrick',
    reason: 'expired fixture debt',
    issue: 'EM transitional exact-money migration',
    createdOn: '2026-01-01',
    expiresOn: '2026-01-02',
  };
  const result = runExactMoneyStaticGuard({ scanDir: SEEDS_DIR, baselineEntries: [entry], now: '2026-01-03' });
  assert.equal(result.expiredBaselineEntries.length, 1);
  assert.ok(result.violations.some((v) => fingerprintViolation(v) === fingerprintViolation(one)), 'expired debt must not suppress its violation');
  assert.equal(result.ok, false);
});

test('guard rule set is frozen and covers every EM-1 mandate', () => {
  assert.deepEqual([...STATIC_GUARD_RULE_IDS].sort(), [
    'no-bigint-in-canonical-json',
    'no-em10-retired-column-reference',
    'no-implicit-factor-100',
    'no-legacy-only-movement-write',
    'no-new-epsilon-authority',
    'no-new-real-money-column',
    'no-parsefloat-conversion',
    'no-unsafe-number-conversion',
  ]);
});

test('violation fingerprints are stable across line-number shifts', () => {
  const first = { ruleId: 'no-new-epsilon-authority' as const, path: 'src/a.ts', line: 10, snippet: 'x + 1e-9 >= total' };
  const shifted = { ...first, line: 99 };
  assert.equal(fingerprintViolation(first), fingerprintViolation(shifted));
  const differentSnippet = { ...first, snippet: 'y + 1e-9 >= total' };
  assert.notEqual(fingerprintViolation(first), fingerprintViolation(differentSnippet));
});

test('baseline suppression hides only the exact baselined violation', () => {
  const all = runExactMoneyStaticGuard({ scanDir: SEEDS_DIR, baselineEntries: [] });
  const one = all.violations.find((v) => v.ruleId === 'no-new-epsilon-authority');
  assert.ok(one);
  const suppressed = runExactMoneyStaticGuard({
    scanDir: SEEDS_DIR,
    baselineEntries: [{
      rule: one.ruleId,
      path: one.path,
      fingerprint: fingerprintViolation(one),
      snippet: one.snippet,
      note: 'test suppression',
    }],
  });
  assert.ok(!suppressed.violations.some((v) => fingerprintViolation(v) === fingerprintViolation(one)));
  assert.ok(suppressed.violations.length === all.violations.length - 1);
  assert.equal(suppressed.ok, false, 'other seeded violations still fail');
});


test('baseline regeneration is separated from the guard and v2 provenance metadata is mandatory', () => {
  const temp = mkdtempSync(join(tmpdir(), 'exact-money-static-baseline-'));
  const generated = join(temp, 'generated.json');
  assert.throws(() => execFileSync(process.execPath, [
    'scripts/check-exact-money-static.ts',
    '--write-baseline',
    '--baseline', generated,
  ], { stdio: 'pipe' }), 'guard CLI must not regenerate baselines');

  const invalid = join(temp, 'v1.json');
  writeFileSync(invalid, JSON.stringify({ version: 'exact-money-static-baseline-v1', entries: [] }));
  assert.throws(() => loadStaticGuardBaseline(invalid), /version mismatch/);

  const missingMetadata = join(temp, 'missing-metadata.json');
  writeFileSync(missingMetadata, JSON.stringify({
    version: 'exact-money-static-baseline-v2',
    entries: [{ rule: 'no-new-epsilon-authority', path: 'src/x.ts', fingerprint: 'x', snippet: 'x', note: 'TODO owner-reviewed baseline note' }],
  }));
  assert.throws(() => loadStaticGuardBaseline(missingMetadata), /owner-approved provenance/);

  const writer = 'scripts/write-exact-money-static-baseline.ts';
  assert.throws(() => execFileSync(process.execPath, [writer, '--scan-dir', `${SEEDS_DIR}/seed-epsilon.ts`, '--baseline', generated], { stdio: 'pipe' }), 'writer must require explicit owner provenance');
  assert.throws(() => execFileSync(process.execPath, [
    writer,
    '--owner', 'Patrick',
    '--reason', 'test regeneration control',
    '--issue', 'EM transitional exact-money migration',
    '--expires-on', '2000-01-01',
    '--scan-dir', `${SEEDS_DIR}/seed-epsilon.ts`,
    '--baseline', generated,
  ], { stdio: 'pipe' }), 'writer must refuse an already expired baseline');
  assert.throws(() => execFileSync(process.execPath, [
    writer,
    '--owner', 'Patrick',
    '--reason', 'test regeneration control',
    '--issue', 'EM transitional exact-money migration',
    '--expires-on', '2999-99-99',
    '--scan-dir', `${SEEDS_DIR}/seed-epsilon.ts`,
    '--baseline', generated,
  ], { stdio: 'pipe' }), 'writer must refuse malformed calendar dates');

  execFileSync(process.execPath, [
    writer,
    '--owner', 'Patrick',
    '--reason', 'test regeneration control',
    '--issue', 'EM transitional exact-money migration',
    '--expires-on', '2999-01-01',
    '--scan-dir', `${SEEDS_DIR}/seed-epsilon.ts`,
    '--baseline', generated,
  ], { stdio: 'pipe' });
  const regenerated = loadStaticGuardBaseline(generated);
  assert.equal(regenerated.entries.length, 1);
  assert.equal(regenerated.entries[0].owner, 'Patrick');
  assert.equal(regenerated.entries[0].reason, 'test regeneration control');
  assert.equal(regenerated.entries[0].issue, 'EM transitional exact-money migration');
  assert.equal(regenerated.entries[0].expiresOn, '2999-01-01');
});

test('guard passes the current codebase with the committed baseline', () => {
  const baseline = loadStaticGuardBaseline('scripts/exact-money-static-baseline.json');
  const result = runExactMoneyStaticGuard({ scanDir: 'src', baselineEntries: baseline.entries });
  assert.deepEqual(
    result.violations.map((v) => `${v.ruleId} ${v.path}:${v.line} ${v.snippet}`),
    [],
  );
  assert.equal(result.ok, true);
});

test('guard CLI exits nonzero on seeded violations and zero on the clean repo', () => {
  let seedStatus = 0;
  try {
    execFileSync(process.execPath, [
      'scripts/check-exact-money-static.ts',
      '--scan-dir', SEEDS_DIR,
      '--no-baseline',
    ], { stdio: 'pipe' });
  } catch (error) {
    seedStatus = (error as { status?: number }).status ?? -1;
  }
  assert.equal(seedStatus, 1, 'seeded violations must exit 1');

  const clean = execFileSync(process.execPath, [
    'scripts/check-exact-money-static.ts',
  ], { stdio: 'pipe', encoding: 'utf8' });
  assert.match(clean, /exact-money static guard: ok/);
});
