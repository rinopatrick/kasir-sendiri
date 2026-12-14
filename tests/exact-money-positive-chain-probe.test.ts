import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PositiveChainPlan } from '../scripts/prove-exact-money-positive-chain.ts';
import { validateMigrationStepOutput } from '../scripts/prove-exact-money-positive-chain.ts';
import { SCHEMA_VERSION } from '../src/db/schema.ts';

const probeScript = join(process.cwd(), 'scripts', 'prove-exact-money-positive-chain.ts');

function runDryRun(args: readonly string[]) {
  return spawnSync(process.execPath, [probeScript, ...args], { encoding: 'utf8' });
}

test('positive-chain probe dry-run exposes the complete production CLI chain in runbook order', () => {
  const root = mkdtempSync(join(tmpdir(), 'kasir-positive-chain-dry-run-'));
  try {
    const result = runDryRun(['--root', root, '--dry-run']);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const plan = JSON.parse(result.stdout) as PositiveChainPlan & { status: string };
    assert.equal(plan.status, 'dry-run');
    const evidenceEm6 = plan.steps.find((step) => step.name === 'evidence-em6');
    assert.equal(evidenceEm6?.expectedSchemaAfter, SCHEMA_VERSION, 'evidence-em6 must follow the current pre-migration base schema contract');
    assert.deepEqual(plan.steps.map((step) => step.name), [
      'evidence-em6',
      'em6-migrate',
      'evidence-em7',
      'em7-migrate',
      'evidence-em8',
      'em8-migrate',
      'em9-control-ddl',
      'evidence-em9',
      'em9-activate',
      'em10-control-ddl',
      'evidence-em10',
      'em10-retire',
    ]);
    for (const step of plan.steps) {
      if (step.name.startsWith('evidence-')) {
        assert.match(step.script, /exact-money-operator-entrypoint\.ts$/, `${step.name} must use the production evidence CLI`);
      } else {
        assert.match(step.script, /exact-money-production-migration\.ts$/, `${step.name} must use the production migration CLI`);
      }
    }
    const artifactRootOf = (name: string): string => {
      const step = plan.steps.find((row) => row.name === name);
      assert.ok(step, `${name} missing`);
      const index = step.args.indexOf('--artifact-root');
      assert.notEqual(index, -1, `${name} must pass --artifact-root`);
      return step.args[index + 1];
    };
    assert.match(artifactRootOf('em9-control-ddl'), /artifacts-em8$/);
    assert.match(artifactRootOf('em10-control-ddl'), /artifacts-em9$/);
    assert.match(artifactRootOf('em10-retire'), /artifacts-em10$/);
    for (const name of ['evidence-em9', 'evidence-em10']) {
      const step = plan.steps.find((row) => row.name === name);
      assert.ok(step?.args.includes('--drill-command'), `${name} must use the production drill adapter lane`);
    }
    for (const name of ['evidence-em6', 'evidence-em7', 'evidence-em8']) {
      const step = plan.steps.find((row) => row.name === name);
      assert.equal(step?.args.includes('--drill-command'), false, `${name} must not carry drill evidence`);
    }
    assert.deepEqual(readdirSync(root), [], 'dry-run must not create proof artifacts');
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});

test('positive-chain probe refuses a proof root inside the repository', () => {
  const insideRepo = join(process.cwd(), 'artifacts', 'positive-chain-inside-repo-test');
  const result = runDryRun(['--root', insideRepo, '--dry-run']);
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /outside the repository/i);
});


test('positive-chain probe accepts the production em9 activation report contract', () => {
  assert.deepEqual(validateMigrationStepOutput('em9-activate', {
    status: 'pass',
    step: 'em9-activate',
    activationReportHash: 'a'.repeat(64),
    reportStatus: 'active',
  }), []);
  assert.ok(validateMigrationStepOutput('em10-retire', {
    status: 'pass',
    step: 'em10-retire',
    reportHash: 'b'.repeat(64),
    reportStatus: 'active',
    foreignKeyCheckPassed: true,
    rejectedRows: 0,
  }).some((failure) => failure.includes('reportStatus')));
});
