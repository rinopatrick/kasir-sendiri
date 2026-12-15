import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface RollbackProbeResult {
  durationMs: number;
  exitCode: number | null;
  artifactPath: string;
  status: string | null;
  preMigrationChecksumRestored: boolean | null;
  semanticEquality: boolean | null;
  exactMinorValuesRestored: boolean | null;
  reverseSqlDowngradeScriptPresent: boolean | null;
  rollbackPolicyText: string | null;
}

export function runRollbackProbe(workRoot: string): RollbackProbeResult {
  const root = resolve(workRoot);
  mkdirSync(root, { recursive: true });
  const artifactPath = join(root, 'rollback.evidence.json');
  const started = performance.now();
  const result = spawnSync(process.execPath, [
    resolve('scripts/drill/run-drills.ts'),
    '--drill', 'rollback',
    '--work-dir', join(root, 'work'),
    '--artifact', artifactPath,
  ], { cwd: process.cwd(), encoding: 'utf8', timeout: 5 * 60_000, maxBuffer: 8 * 1024 * 1024 });
  const durationMs = Math.round((performance.now() - started) * 1000) / 1000;
  let parsed: Record<string, unknown> = {};
  try { parsed = JSON.parse(readFileSync(artifactPath, 'utf8')) as Record<string, unknown>; } catch { /* artifact absence is itself probe output */ }
  const evidence = (parsed.evidence ?? {}) as Record<string, unknown>;
  const policy = (evidence.rollbackPolicy ?? {}) as Record<string, unknown>;
  const semantic = (evidence.semanticRollback ?? {}) as Record<string, unknown>;
  return {
    durationMs,
    exitCode: result.status,
    artifactPath,
    status: typeof parsed.status === 'string' ? parsed.status : null,
    preMigrationChecksumRestored: typeof semantic.preMigrationChecksumRestored === 'boolean' ? semantic.preMigrationChecksumRestored : null,
    semanticEquality: typeof semantic.preMigrationChecksumRestored === 'boolean' ? semantic.preMigrationChecksumRestored : null,
    exactMinorValuesRestored: typeof semantic.exactMinorValuesRestored === 'boolean' ? semantic.exactMinorValuesRestored : null,
    reverseSqlDowngradeScriptPresent: typeof policy.reverseSqlDowngradeScriptPresent === 'boolean' ? policy.reverseSqlDowngradeScriptPresent : null,
    rollbackPolicyText: typeof policy.soleRollbackPath === 'string' ? policy.soleRollbackPath : null,
  };
}
