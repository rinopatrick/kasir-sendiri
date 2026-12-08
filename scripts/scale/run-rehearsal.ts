import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runScaleRehearsal } from './rehearse-production-scale.ts';
import { PRODUCTION_SCALE_PROFILE } from './seed-production-scale.ts';

const artifactRoot = process.env.KASIR_SCALE_ARTIFACT_ROOT ?? mkdtempSync(join(tmpdir(), 'kasir-production-scale-'));
const report = await runScaleRehearsal({
  profile: PRODUCTION_SCALE_PROFILE,
  artifactRoot,
  benchmarkIterations: Number(process.env.KASIR_SCALE_BENCHMARK_ITERATIONS ?? 5),
  memoryRounds: Number(process.env.KASIR_SCALE_MEMORY_ROUNDS ?? 12),
  backupDrill: process.env.KASIR_SCALE_BACKUP_DRILL !== '0',
});
console.log(`artifact root: ${artifactRoot}`);
console.log(JSON.stringify({
  generatedAt: report.generatedAt,
  seedMs: report.seed.seedMs,
  counts: report.seed.counts,
  datasetHash: report.seed.datasetHash,
  databaseBytes: report.databaseBytes,
  benchmarks: report.benchmarks,
  backup: report.backup,
  memory: report.memory,
}, null, 2));
