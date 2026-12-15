import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrations } from '../../src/db/schema.ts';
import { openDurableKasirDatabase } from '../../src/db/durability.ts';
import { buildPowerLossInstructions, evaluatePowerLossRecovery, type PhysicalPowerLossEvidence } from './lib/power-loss.ts';
import { exitCode, parseOpsArgs, printCheckItems, printOverall, required, writeJsonEvidence } from './lib/cli.ts';

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function waitForWriterReadiness(readinessPath: string, writerPid: number | undefined, timeoutMs = 10_000): void {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(readinessPath)) {
      try {
        const readiness = JSON.parse(readFileSync(readinessPath, 'utf8')) as { phase?: string; writerPid?: number };
        if (readiness.phase === 'in-flight-partial' && readiness.writerPid === writerPid) return;
      } catch {
      }
    }
    sleepSync(50);
  }
  throw new Error(`writer drill tidak mencapai batch in-flight dalam ${timeoutMs / 1000} detik; jangan cabut listrik karena drill belum valid`);
}

function prepare(workDir: string): void {
  mkdirSync(workDir, { recursive: true });
  const dbPath = join(workDir, 'power-loss.sqlite');
  if (existsSync(dbPath)) throw new Error(`database drill sudah ada; gunakan workdir baru agar evidence tidak tertimpa: ${dbPath}`);
  const opened = openDurableKasirDatabase(dbPath);
  try {
    applyMigrations(opened.db);
    opened.db.exec("INSERT INTO locations(id,name,code) VALUES (1,'power-loss utama','PLU')");
    opened.db.exec("INSERT INTO items(id,sku,name,price,unit) VALUES (1,'POWER-LOSS-ITEM','power loss drill item',1000,'pcs')");
  } finally {
    opened.close();
  }
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const child = spawn(process.execPath, [join(repoRoot, 'scripts', 'drill', 'power-loss-writer.ts'), dbPath, '24'], {
    cwd: repoRoot,
    detached: true,
    stdio: 'ignore',
  });
  const readinessPath = join(workDir, 'power-loss-writer-ready.json');
  try {
    waitForWriterReadiness(readinessPath, child.pid);
  } catch (error) {
    if (child.pid !== undefined) {
      try { process.kill(child.pid); } catch { }
    }
    throw error;
  }
  child.unref();
  const state = { formatVersion: 1, phase: 'prepared', workDir, dbPath, writerPid: child.pid ?? null, readinessPath, preparedAt: new Date().toISOString() };
  writeJsonEvidence(join(workDir, 'power-loss-drill-state.json'), state);
  console.log(buildPowerLossInstructions({ workDir, dbPath, writerPid: child.pid }));
  console.log('\nPASS | writer in-flight terkonfirmasi | batch partial sedang terbuka di database drill terpisah.');
  console.log('PASS | persiapan drill selesai | writer burst sudah dimulai di database drill terpisah.');
  console.log('JANGAN jalankan verify sebelum mesin benar-benar kehilangan listrik dan boot ulang.');
}

function evidenceFromArgs(args: Record<string, string>): PhysicalPowerLossEvidence {
  const batteryAgeMonths = Number(required(args, 'battery-age-months'));
  return {
    machineLabel: required(args, 'machine-label'),
    upsModel: required(args, 'ups-model'),
    batteryAgeMonths,
    witness: required(args, 'witness'),
    powerPulledAt: required(args, 'power-pulled-at'),
    powerRestoredAt: required(args, 'power-restored-at'),
    smokeTestPassed: args['smoke-passed'] === 'yes',
  };
}

function verify(workDir: string, args: Record<string, string>): void {
  const statePath = join(workDir, 'power-loss-drill-state.json');
  if (!existsSync(statePath)) throw new Error(`state drill tidak ditemukan; jalankan prepare pada mesin/workdir yang sama: ${statePath}`);
  const state = JSON.parse(readFileSync(statePath, 'utf8')) as { dbPath?: string };
  if (typeof state.dbPath !== 'string') throw new Error('state drill malformed: dbPath hilang');
  const ownerEvidence = evidenceFromArgs(args);
  const report = evaluatePowerLossRecovery({ dbPath: state.dbPath, ownerEvidence });
  printCheckItems('POWER-LOSS HARDWARE DRILL — verifikasi setelah boot ulang', report.items);
  printOverall(report.overallStatus);
  const artifact = join(workDir, 'power-loss-physical-evidence.json');
  writeJsonEvidence(artifact, {
    kind: 'physical-power-loss-drill-evidence',
    state,
    ownerEvidence,
    report,
    boundary: 'PASS adalah attestation owner atas tindakan fisik nyata; software tidak mensimulasikan atau memalsukan UPS/hardware.',
  });
  console.log(`Evidence JSON ditulis: ${artifact}`);
  process.exitCode = exitCode(report.overallStatus);
}

try {
  const args = parseOpsArgs(process.argv.slice(2));
  const command = required(args, 'command');
  const workDir = required(args, 'work-dir');
  if (command === 'prepare') prepare(workDir);
  else if (command === 'verify') verify(workDir, args);
  else throw new Error('--command harus prepare atau verify');
} catch (error) {
  console.error(`FAIL | power-loss drill tidak dapat dijalankan | ${error instanceof Error ? error.message : String(error)}`);
  console.error('STOP. Jangan klaim hardware readiness tanpa evidence fisik lengkap.');
  process.exitCode = 2;
}
