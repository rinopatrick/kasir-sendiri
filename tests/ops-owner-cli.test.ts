import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cleanupRoot, closeProtectedFixture, createProtectedFixture, tempRoot } from './helpers/backup-protected-fixture.ts';

function runOpsScript(script: string, args: readonly string[]) {
  return spawnSync(process.execPath, [join('scripts', 'ops', script), ...args], { encoding: 'utf8', timeout: 20_000 });
}

function output(result: { stdout: string; stderr: string }): string {
  return `${result.stdout}\n${result.stderr}`;
}

function stopWriter(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try { process.kill(pid, 'SIGKILL'); } catch { }
  }
}

test('power-loss prepare only passes after the writer is genuinely in-flight and verify accepts the recovered drill', () => {
  const dir = tempRoot();
  const workDir = join(dir, 'drill-power');
  let writerPid: number | undefined;
  try {
    const result = runOpsScript('power-loss-drill.ts', ['--command', 'prepare', '--work-dir', workDir]);
    const statePath = join(workDir, 'power-loss-drill-state.json');
    if (existsSync(statePath)) {
      const state = JSON.parse(readFileSync(statePath, 'utf8')) as { writerPid?: number };
      writerPid = typeof state.writerPid === 'number' ? state.writerPid : undefined;
    }
    assert.equal(result.status, 0, output(result));
    const readinessPath = join(workDir, 'power-loss-writer-ready.json');
    assert.ok(existsSync(readinessPath), 'prepare must not report PASS before the writer has started its in-flight partial batch');
    const readiness = JSON.parse(readFileSync(readinessPath, 'utf8')) as { phase?: string; writerPid?: number };
    assert.equal(readiness.phase, 'in-flight-partial');
    assert.equal(readiness.writerPid, writerPid);
    assert.match(result.stdout, /writer in-flight/i);
    assert.doesNotMatch(result.stdout, /sampai pesan in-flight-partial muncul/i);
    stopWriter(writerPid);
    writerPid = undefined;
    const verify = runOpsScript('power-loss-drill.ts', [
      '--command', 'verify',
      '--work-dir', workDir,
      '--machine-label', 'kasir-depan-01',
      '--ups-model', 'APC BX950',
      '--battery-age-months', '18',
      '--witness', 'Saksi',
      '--power-pulled-at', '2026-01-10T21:05:00+07:00',
      '--power-restored-at', '2026-01-10T21:11:00+07:00',
      '--smoke-passed', 'yes',
    ]);
    assert.equal(verify.status, 0, output(verify));
    const evidence = JSON.parse(readFileSync(join(workDir, 'power-loss-physical-evidence.json'), 'utf8')) as { report?: { overallStatus?: string } };
    assert.equal(evidence.report?.overallStatus, 'PASS');
  } finally {
    stopWriter(writerPid);
    cleanupRoot(dir);
  }
});

test('usb rotation usage errors use the operator script failure exit code', () => {
  const result = runOpsScript('usb-rotate.ts', ['--backup-root', 'missing-backup-root']);
  assert.equal(result.status, 2, output(result));
  assert.match(output(result), /--usb-root wajib diisi/);
});

test('usb rotation cli copies a protected backup and writes pass evidence', () => {
  const fixture = createProtectedFixture();
  const usbRoot = tempRoot();
  try {
    const reportPath = join(usbRoot, 'usb-rotation-report.json');
    const result = runOpsScript('usb-rotate.ts', [
      '--backup-root', fixture.backupRoot,
      '--usb-root', usbRoot,
      '--operator-label', 'usb-safe-1',
      '--report', reportPath,
    ]);
    assert.equal(result.status, 0, output(result));
    const evidence = JSON.parse(readFileSync(reportPath, 'utf8')) as { kind?: string; verification?: { status?: string } };
    assert.equal(evidence.kind, 'usb-rotation-report');
    assert.equal(evidence.verification?.status, 'pass');
    assert.match(result.stdout, /tidak ada snapshot \.sqlite plaintext/i);
  } finally {
    closeProtectedFixture(fixture);
    cleanupRoot(usbRoot);
  }
});

test('preflight cli writes owner evidence and fails validation when the database is missing', () => {
  const dir = tempRoot();
  try {
    const reportPath = join(dir, 'preflight-report.json');
    const result = runOpsScript('preflight-check.ts', [
      '--db', join(dir, 'missing.sqlite'),
      '--backup-root', join(dir, 'backup'),
      '--ops-root', join(dir, 'ops'),
      '--min-free-gb', '0',
      '--report', reportPath,
    ]);
    assert.equal(result.status, 1, output(result));
    const evidence = JSON.parse(readFileSync(reportPath, 'utf8')) as { kind?: string; report?: { overallStatus?: string; items?: Array<{ id: string; status: string }> } };
    assert.equal(evidence.kind, 'owner-preflight-report');
    assert.equal(evidence.report?.overallStatus, 'FAIL');
    assert.equal(evidence.report?.items?.find((entry) => entry.id === 'database-file')?.status, 'FAIL');
  } finally {
    cleanupRoot(dir);
  }
});

test('post-migration smoke repeat writes a new immutable evidence file instead of clobbering or failing', () => {
  const dir = tempRoot();
  try {
    const dbPath = join(dir, 'kasir.sqlite');
    new DatabaseSync(dbPath).close();
    const reportPath = join(dir, 'post-smoke-report.json');
    const args = ['--db', dbPath, '--report', reportPath];
    const first = runOpsScript('post-migration-smoke.ts', args);
    const second = runOpsScript('post-migration-smoke.ts', args);
    assert.equal(first.status, 1, output(first));
    assert.equal(second.status, 1, output(second));
    const secondPath = join(dir, 'post-smoke-report-2.json');
    assert.ok(existsSync(reportPath), 'first evidence must remain immutable');
    assert.ok(existsSync(secondPath), 'repeat must write a new evidence file');
    assert.ok(second.stdout.includes(secondPath), second.stdout);
  } finally {
    cleanupRoot(dir);
  }
});
