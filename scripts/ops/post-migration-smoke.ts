import { evaluatePostMigrationSmoke } from './lib/post-smoke.ts';
import { exitCode, parseOpsArgs, printCheckItems, printOverall, required, writeJsonEvidenceNewFile } from './lib/cli.ts';

try {
  const args = parseOpsArgs(process.argv.slice(2));
  const dbPath = required(args, 'db');
  const report = evaluatePostMigrationSmoke({ dbPath });
  printCheckItems('POST-MIGRATION SMOKE CHECK — sebelum traffic POS dibuka', report.items);
  printOverall(report.overallStatus);
  if (args.report) {
    const evidencePath = writeJsonEvidenceNewFile(args.report, { kind: 'post-migration-smoke-report', dbPath, report });
    console.log(`Evidence JSON ditulis: ${evidencePath}`);
  }
  process.exitCode = exitCode(report.overallStatus);
} catch (error) {
  console.error(`FAIL | smoke check tidak dapat dijalankan | ${error instanceof Error ? error.message : String(error)}`);
  console.error('STOP. Jangan buka traffic POS.');
  process.exitCode = 2;
}
