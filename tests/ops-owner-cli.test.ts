import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupRoot, tempRoot } from './helpers/backup-protected-fixture.ts';

function runOpsScript(script: string, args: readonly string[]) {
  return spawnSync(process.execPath, [join('scripts', 'ops', script), ...args], { encoding: 'utf8', timeout: 20_000 });
}

function stopWriter(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try { process.kill(pid, 'SIGKILL'); } catch { /* process may already be gone */ }
  }
}

test('power-loss prepare only passes after the writer is genuinely in-flight', () => {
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
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const readinessPath = join(workDir, 'power-loss-writer-ready.json');
    assert.ok(existsSync(readinessPath), 'prepare must not report PASS before the writer has started its in-flight partial batch');
    const readiness = JSON.parse(readFileSync(readinessPath, 'utf8')) as { phase?: string; writerPid?: number };
    assert.equal(readiness.phase, 'in-flight-partial');
    assert.equal(readiness.writerPid, writerPid);
    assert.match(result.stdout, /writer in-flight/i);
    assert.doesNotMatch(result.stdout, /sampai pesan in-flight-partial muncul/i);
  } finally {
    stopWriter(writerPid);
    cleanupRoot(dir);
  }
});


test('usb rotation usage errors use the operator script failure exit code', () => {
  const result = runOpsScript('usb-rotate.ts', ['--backup-root', 'C:\missing']);
  assert.equal(result.status, 2, `${result.stdout}
${result.stderr}`);
  assert.match(result.stderr + result.stdout, /--usb-root wajib diisi/);
});
