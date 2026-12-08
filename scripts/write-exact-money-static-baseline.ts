/**
 * Owner-reviewed exact-money static baseline regeneration (R2-04).
 *
 * This command is deliberately separate from the ratchet CLI. It requires
 * provenance metadata for every regenerated entry so baseline writes cannot be
 * laundered through a placeholder TODO or an unowned bulk regeneration.
 */
import { writeFileSync } from 'node:fs';
import { fingerprintViolation, scanExactMoneyStatic } from './check-exact-money-static.ts';

function requiredArg(argv: readonly string[], name: string): string {
  const index = argv.indexOf(name);
  const value = index === -1 ? undefined : argv[index + 1];
  if (value === undefined || value.trim() === '') throw new Error(`${name} is required`);
  if (/TODO|TBD|owner-reviewed baseline note/i.test(value)) throw new Error(`${name} must be concrete, not a placeholder`);
  return value;
}

function optionalArg(argv: readonly string[], name: string, fallback: string): string {
  const index = argv.indexOf(name);
  return index === -1 ? fallback : argv[index + 1];
}

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function main(): void {
  const argv = process.argv.slice(2);
  const owner = requiredArg(argv, '--owner');
  const reason = requiredArg(argv, '--reason');
  const issue = requiredArg(argv, '--issue');
  const expiresOn = requiredArg(argv, '--expires-on');
  if (!validIsoDate(expiresOn)) throw new Error('--expires-on must be a valid YYYY-MM-DD calendar date');
  const createdOn = new Date().toISOString().slice(0, 10);
  if (expiresOn <= createdOn) throw new Error('--expires-on must be after today; expired baselines fail the guard');
  const scanDir = optionalArg(argv, '--scan-dir', 'src');
  const target = optionalArg(argv, '--baseline', 'scripts/exact-money-static-baseline.json');
  const { violations, scannedFiles } = scanExactMoneyStatic(scanDir);
  const entries = violations.map((violation) => ({
    rule: violation.ruleId,
    path: violation.path,
    fingerprint: fingerprintViolation(violation),
    snippet: violation.snippet,
    owner,
    reason,
    issue,
    expiresOn,
    createdOn,
  }));
  writeFileSync(target, `${JSON.stringify({ version: 'exact-money-static-baseline-v2', entries }, null, 2)}\n`);
  console.log(`wrote owner-reviewed exact-money baseline with ${entries.length} entries from ${scannedFiles} files to ${target}`);
}

main();
