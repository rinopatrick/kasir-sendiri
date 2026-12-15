import { spawnSync } from 'node:child_process';
import { homedir, hostname } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultOpsPaths, evaluatePreflight, type ProcessInventoryEntry } from './lib/preflight.ts';
import { exitCode, parseOpsArgs, printCheckItems, printOverall, writeJsonEvidenceNewFile } from './lib/cli.ts';

function collectWindowsProcesses(): ProcessInventoryEntry[] {
  const command = 'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress';
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', timeout: 20_000 });
  if (result.error || result.status !== 0) throw new Error(`gagal membaca inventory proses Windows: ${result.stderr || result.error?.message || 'unknown'}`);
  const parsed = JSON.parse(result.stdout) as unknown;
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows.map((row) => {
    const value = row as { ProcessId?: unknown; Name?: unknown; CommandLine?: unknown };
    return { pid: Number(value.ProcessId), name: String(value.Name ?? ''), commandLine: typeof value.CommandLine === 'string' ? value.CommandLine : '' };
  }).filter((row) => Number.isInteger(row.pid) && row.pid > 0);
}

function collectPosixProcesses(): ProcessInventoryEntry[] {
  const result = spawnSync('ps', ['-eo', 'pid=,comm=,args='], { encoding: 'utf8', timeout: 10_000 });
  if (result.error || result.status !== 0) throw new Error(`gagal membaca inventory proses: ${result.stderr || result.error?.message || 'unknown'}`);
  return result.stdout.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = /^(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    return match ? { pid: Number(match[1]), name: match[2], commandLine: match[3] } : undefined;
  }).filter((row): row is ProcessInventoryEntry => row !== undefined);
}

function collectProcesses(): ProcessInventoryEntry[] {
  return process.platform === 'win32' ? collectWindowsProcesses() : collectPosixProcesses();
}

try {
  const args = parseOpsArgs(process.argv.slice(2));
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const computer = process.env.COMPUTERNAME ?? hostname();
  const defaults = defaultOpsPaths({ platform: process.platform, homeDir: homedir(), computer });
  const opsRoot = args['ops-root'] ?? process.env.KASIR_OPS_ROOT ?? defaults.opsRoot;
  const dbPath = args.db ?? process.env.KASIR_DB ?? defaults.dbPath;
  const backupRoot = args['backup-root'] ?? join(opsRoot, 'backup');
  const minFreeGb = Number(args['min-free-gb'] ?? '5');
  if (!Number.isFinite(minFreeGb) || minFreeGb < 0) throw new Error('--min-free-gb harus angka non-negatif');
  const processEntries = collectProcesses();
  const report = evaluatePreflight({
    dbPath,
    backupRoot,
    opsRoot,
    drillAdapterPath: args['drill-adapter'] ?? join(opsRoot, 'exact-money-drill-adapter.mjs'),
    policyMappingFile: args['policy-mapping-file'] ?? join(opsRoot, 'em8-policy-mappings.json'),
    approvalTransitionFile: args['approval-transition-file'] ?? join(opsRoot, 'em8-approval-transitions.json'),
    processEntries,
    minFreeBytes: Math.ceil(minFreeGb * 1_073_741_824),
  });
  printCheckItems('PRE-FLIGHT MIGRATION OWNER — pemeriksaan sebelum window', report.items);
  printOverall(report.overallStatus);
  if (args.report) {
    const evidencePath = writeJsonEvidenceNewFile(args.report, { kind: 'owner-preflight-report', repoRoot, dbPath, backupRoot, opsRoot, processInventory: processEntries, report });
    console.log(`Evidence JSON ditulis: ${evidencePath}`);
  }
  process.exitCode = exitCode(report.overallStatus);
} catch (error) {
  console.error(`FAIL | preflight tidak dapat dijalankan | ${error instanceof Error ? error.message : String(error)}`);
  console.error('STOP. Perbaiki konfigurasi/path lalu jalankan ulang.');
  process.exitCode = 2;
}
