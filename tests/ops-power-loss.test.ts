import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cleanupRoot, tempRoot } from './helpers/backup-protected-fixture.ts';
import { evaluatePowerLossRecovery, buildPowerLossInstructions } from '../scripts/ops/lib/power-loss.ts';

function recoveredFixture(options: { partial?: boolean } = {}) {
  const dir = tempRoot();
  const dbPath = join(dir, 'power-loss.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE drill_power_loss_batches(batch_id INTEGER,row_no INTEGER,exact_minor INTEGER,payload TEXT,PRIMARY KEY(batch_id,row_no)); CREATE TABLE movements(id INTEGER PRIMARY KEY,ref_id TEXT)');
  for (let batch = 1; batch <= 24; batch += 1) for (let row = 1; row <= 5; row += 1) db.prepare('INSERT INTO drill_power_loss_batches VALUES (?,?,?,?)').run(batch,row,batch*1000+row,'x');
  if (options.partial) {
    db.prepare('INSERT INTO drill_power_loss_batches VALUES (25,1,25001,\'x\')').run();
    db.prepare('INSERT INTO movements(ref_id) VALUES (\'power-loss-batch-25\')').run();
  }
  db.close();
  return { dir, dbPath };
}
const evidence = {
  machineLabel: 'POS-TOKO-01',
  upsModel: 'UPS toko',
  batteryAgeMonths: 8,
  witness: 'owner dan satu saksi',
  powerPulledAt: '2026-01-01T01:00:00.000Z',
  powerRestoredAt: '2026-01-01T01:04:00.000Z',
  smokeTestPassed: true,
};

test('power-loss recovery evaluator passes only committed batches atomic recovery and complete physical owner evidence', () => {
  const fixture = recoveredFixture();
  try {
    const report = evaluatePowerLossRecovery({ dbPath: fixture.dbPath, ownerEvidence: evidence });
    assert.equal(report.overallStatus, 'PASS', report.items.map((entry) => `${entry.id}:${entry.status}:${entry.detail}`).join(String.fromCharCode(10)));
    for (const id of ['sqlite-recovery','committed-batch-atomicity','partial-batch-rollback','physical-evidence']) assert.equal(report.items.find((entry) => entry.id === id)?.status, 'PASS', id);
  } finally { cleanupRoot(fixture.dir); }
});

test('power-loss recovery evaluator fails visible partial in-flight batch and incomplete owner attestation', () => {
  const fixture = recoveredFixture({ partial: true });
  try {
    const report = evaluatePowerLossRecovery({ dbPath: fixture.dbPath, ownerEvidence: { ...evidence, witness: '' } });
    assert.equal(report.overallStatus, 'FAIL');
    assert.equal(report.items.find((entry) => entry.id === 'partial-batch-rollback')?.status, 'FAIL');
    assert.equal(report.items.find((entry) => entry.id === 'physical-evidence')?.status, 'FAIL');
  } finally { cleanupRoot(fixture.dir); }
});

test('power-loss instructions are Indonesian physical steps and never claim software simulation is hardware proof', () => {
  const text = buildPowerLossInstructions({ workDir: 'D:\drill', dbPath: 'D:\drill\power-loss.sqlite', writerPid: 123 });
  assert.match(text, /cabut listrik/i);
  assert.match(text, /UPS/i);
  assert.match(text, /bukan bukti otomatis/i);
  assert.match(text, /verify/i);
});
