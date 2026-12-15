import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { catalogInput, cleanupRoot, ownerActor, registerProtectedKeys, signingKeys, tempRoot } from './helpers/backup-protected-fixture.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { evaluatePreflight, classifyProcessInventory, defaultOpsPaths } from '../scripts/ops/lib/preflight.ts';

function fileBackedProtectedFixture() {
  const dir = tempRoot();
  const dbPath = join(dir, 'kasir.sqlite');
  const db = new DatabaseSync(dbPath);
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  seedIdentityRoles(db);
  const owner = ownerActor(db);
  const { signingEpoch } = registerProtectedKeys(db, owner);
  const backupRoot = join(dir, 'backup');
  const catalogDir = join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  configureBackupCatalog(db, owner, catalogInput(join(catalogDir, 'backup-catalog.jsonl')));
  createProtectedBackup(db, owner, {
    backupRoot,
    kind: 'manual',
    appVersion: '0.1.0-test',
    signer: createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id }),
  });
  db.close();
  return { dir, dbPath, backupRoot };
}

function readyOpsRoot(dir: string): string {
  const opsRoot = join(dir, 'ops');
  mkdirSync(opsRoot, { recursive: true });
  writeFileSync(join(opsRoot, 'exact-money-drill-adapter.mjs'), '// adapter invokes scripts/drill/run-drills.ts restore power-loss continuity rollback' + String.fromCharCode(10));
  writeFileSync(join(opsRoot, 'em8-policy-mappings.json'), '[]\n');
  writeFileSync(join(opsRoot, 'em8-approval-transitions.json'), '[]\n');
  return opsRoot;
}


test('ops default paths are generated for the host path grammar instead of hardcoded Windows drives', () => {
  const windows = defaultOpsPaths({ platform: 'win32', homeDir: 'C:\\Users\\owner', computer: 'TOKO-1' });
  assert.equal(windows.opsRoot, 'D:\\KasirOps\\exact-money\\TOKO-1');
  assert.equal(windows.dbPath, 'D:\\KasirSendiriData\\kasir.sqlite');

  const linux = defaultOpsPaths({ platform: 'linux', homeDir: '/home/owner', computer: 'toko-1' });
  assert.equal(linux.opsRoot, '/home/owner/.local/share/kasirsendiri/ops/exact-money/toko-1');
  assert.equal(linux.dbPath, '/home/owner/.local/share/kasirsendiri/kasir.sqlite');
});

test('preflight passes a realistic ready owner machine and reports PASS per required item', () => {
  const fixture = fileBackedProtectedFixture();
  try {
    const opsRoot = readyOpsRoot(fixture.dir);
    const report = evaluatePreflight({
      dbPath: fixture.dbPath,
      backupRoot: fixture.backupRoot,
      opsRoot,
      drillAdapterPath: join(opsRoot, 'exact-money-drill-adapter.mjs'),
      policyMappingFile: join(opsRoot, 'em8-policy-mappings.json'),
      approvalTransitionFile: join(opsRoot, 'em8-approval-transitions.json'),
      processEntries: [],
      minFreeBytes: 1,
      now: new Date(),
    });
    assert.equal(report.overallStatus, 'PASS', report.items.map((entry) => `${entry.id}:${entry.status}:${entry.detail}`).join(String.fromCharCode(10)));
    for (const id of ['database-file', 'database-integrity', 'backup-package', 'backup-freshness', 'disk-space', 'process-inventory', 'artifact-readiness', 'drill-adapter', 'em8-input-files']) {
      const item = report.items.find((candidate) => candidate.id === id);
      assert.equal(item?.status, 'PASS', `${id}: ${item?.detail ?? 'missing'}`);
    }
  } finally {
    cleanupRoot(fixture.dir);
  }
});

test('preflight fails artifact readiness when immutable canonical evidence already exists', () => {
  const fixture = fileBackedProtectedFixture();
  try {
    const opsRoot = readyOpsRoot(fixture.dir);
    const staleRoot = join(opsRoot, 'artifacts-em6');
    mkdirSync(staleRoot, { recursive: true });
    writeFileSync(join(staleRoot, 'semantic_snapshot.json'), '{}\n');
    const report = evaluatePreflight({
      dbPath: fixture.dbPath,
      backupRoot: fixture.backupRoot,
      opsRoot,
      drillAdapterPath: join(opsRoot, 'exact-money-drill-adapter.mjs'),
      policyMappingFile: join(opsRoot, 'em8-policy-mappings.json'),
      approvalTransitionFile: join(opsRoot, 'em8-approval-transitions.json'),
      processEntries: [],
      minFreeBytes: 1,
      now: new Date(),
    });
    assert.equal(report.overallStatus, 'FAIL');
    const artifact = report.items.find((candidate) => candidate.id === 'artifact-readiness');
    assert.equal(artifact?.status, 'FAIL');
    assert.match(artifact?.detail ?? '', /semantic_snapshot|artifact|immutable|em6/i);
  } finally {
    cleanupRoot(fixture.dir);
  }
});

test('process inventory classifier flags POS backup migration and scheduler writers but ignores this preflight process', () => {
  const writers = classifyProcessInventory([
    { pid: 10, name: 'node.exe', commandLine: ['node', 'C:', 'shop', 'kasir-sendiri', 'src', 'server', 'index.ts'].join(String.fromCharCode(92)) },
    { pid: 11, name: 'node.exe', commandLine: 'node src/backup/cli.ts create --username owner' },
    { pid: 12, name: 'node.exe', commandLine: 'node src/db/exact-money-production-migration.ts --step em6-migrate' },
    { pid: 13, name: 'node.exe', commandLine: 'node src/receivable-reminders/cli.ts --daily' },
    { pid: process.pid, name: 'node.exe', commandLine: ['node', 'scripts/ops/preflight-check.ts', '--db', 'D:', 'db.sqlite'].join(String.fromCharCode(92)) },
    { pid: 14, name: 'chrome.exe', commandLine: 'chrome --type=renderer' },
  ]);
  assert.deepEqual(writers.map((entry) => entry.pid), [10, 11, 12, 13]);
});
