import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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

test('guard accepts the approved exact patterns without violations', () => {
  const violations = seededViolations().filter((v) => v.path.endsWith('seed-clean.ts'));
  assert.deepEqual(violations, []);
});

test('guard rule set is frozen and covers every EM-1 mandate', () => {
  assert.deepEqual([...STATIC_GUARD_RULE_IDS].sort(), [
    'no-bigint-in-canonical-json',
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
