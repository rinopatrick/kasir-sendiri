import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildRealisticPremigrationDataset } from './build-realistic-dataset.ts';
import { copyDatasetForProbe, probeFirstEvidenceSlice } from './probe-migration-window.ts';
import { runRollbackProbe } from './run-rollback-probe.ts';

export function runEm10MigrationRehearsal(workRoot: string): Record<string, unknown> {
  const root = resolve(workRoot);
  mkdirSync(root, { recursive: true });
  const dataset = buildRealisticPremigrationDataset({ dbPath: join(root, 'seeded-production-scale.sqlite') });
  writeFileSync(join(root, 'dataset.json'), `${JSON.stringify(dataset, null, 2)}\n`);
  const probeDbPath = copyDatasetForProbe(dataset.dbPath, join(root, 'migration-window'));
  const evidenceProbe = probeFirstEvidenceSlice({
    dbPath: probeDbPath,
    workRoot: join(root, 'migration-window'),
    actorUserId: dataset.owner.userId,
    ownerDecisionRef: 'em10-migration-rehearsal-2026-12',
  });
  const rollbackProbe = runRollbackProbe(join(root, 'rollback-probe'));
  const report = {
    generatedAt: new Date().toISOString(),
    dataset,
    evidenceProbe: { ...evidenceProbe, stdout: undefined, stderrTail: evidenceProbe.stderr.split('\n').slice(-20).join('\n') },
    rollbackProbe,
  };
  writeFileSync(join(root, 'rehearsal-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] !== undefined && process.argv[1].endsWith('run-rehearsal.ts')) {
  const root = process.argv[2];
  if (root === undefined) throw new Error('usage: node ops/em10-migration-rehearsal/run-rehearsal.ts <work-root>');
  const report = runEm10MigrationRehearsal(root);
  console.log(JSON.stringify({
    datasetCounts: (report.dataset as { seed: { counts: unknown } }).seed.counts,
    evidence: {
      durationMs: (report.evidenceProbe as { durationMs: number }).durationMs,
      exitCode: (report.evidenceProbe as { exitCode: number | null }).exitCode,
      errorClass: (report.evidenceProbe as { errorClass: string }).errorClass,
      errorMessage: (report.evidenceProbe as { errorMessage: string }).errorMessage,
    },
    rollback: report.rollbackProbe,
  }, null, 2));
}
