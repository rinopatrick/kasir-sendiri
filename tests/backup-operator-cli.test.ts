import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { executeBackupCli, parseBackupCliArgs, runBackupOperatorCli } from '../src/backup/cli.ts';
import { catalogInput, recoveryKeys, registerProtectedKeys, signingKeys } from './helpers/backup-protected-fixture.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';

function sha256(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function tempRoot(name: string): string { return mkdtempSync(join(tmpdir(), `kasir-backup-cli-${name}-`)); }

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  seedIdentityRoles(db);
  return db;
}

function insertUser(db: DatabaseSync, key: 'owner' | 'cashier'): void {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key=?').get(key) as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES (?,?,?,'active',?,'all',1)")
    .run(`u-${key}`, key, key, hashPassword(`${key} test password`));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run(`u-${key}`, role.id);
}

function insertDevice(db: DatabaseSync, secret: string): void {
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-operator','operator','backoffice',NULL,'active',?)").run(sha256(secret));
}

function envFor(key: 'owner' | 'cashier', secret: string): Record<string, string | undefined> {
  return { KASIR_BACKUP_OPERATOR_PASSWORD: `${key} test password`, KASIR_BACKUP_DEVICE_SECRET: secret };
}

test('backup CLI parser rejects missing commands secret arguments network-ish unknowns and activation commands', () => {
  assert.equal(parseBackupCliArgs(['list', '--username', 'owner']).command, 'list');
  const retentionReview = parseBackupCliArgs(['retention', '--username', 'owner', '--reason', 'owner retention decision ADR-test']);
  assert.equal(retentionReview.command, 'retention');
  assert.equal(retentionReview.execute, false);
  assert.equal(parseBackupCliArgs(['retention', '--username', 'owner', '--reason', 'owner retention decision ADR-test', '--execute']).execute, true);
  assert.throws(() => parseBackupCliArgs([]), /command/);
  assert.throws(() => parseBackupCliArgs(['activate', '--username', 'owner']), /unknown|command/);
  assert.throws(() => parseBackupCliArgs(['list', '--username', 'owner', '--password', 'secret']), /secret/i);
  assert.throws(() => parseBackupCliArgs(['copy', '--username', 'owner', '--backup-id', 'b']), /destination-root/);
  assert.throws(() => parseBackupCliArgs(['retention', '--username', 'owner']), /--reason/);
});

test('backup CLI drill exit code is nonzero when verification does not pass', async () => {
  const { backupCliExitCode } = await import('../src/backup/cli.ts');
  assert.equal(backupCliExitCode('drill', { verification: { status: 'pass' } }), 0);
  assert.equal(backupCliExitCode('drill', { verification: { status: 'fail' } }), 1);
  assert.equal(backupCliExitCode('drill', { verification: { status: 'blocked' } }), 1);
});

test('executeBackupCli exits nonzero for a tampered drill while preserving the JSON verification result', (t) => {
  const root = tempRoot('execute-negative');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dbPath = join(root, 'control.sqlite');
  const backupRoot = join(root, 'backups');
  const scratchRoot = join(root, 'scratch');
  const catalogPath = join(root, 'backup-catalog.jsonl');
  mkdirSync(backupRoot, { recursive: true });

  const db = new DatabaseSync(dbPath);
  let backupId = '';
  let installationId = '';
  let signer: ReturnType<typeof createEd25519Signer>;
  try {
    applyMigrations(db);
    db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
    seedIdentityRoles(db);
    insertUser(db, 'owner');
    const deviceSecret = 'operator device secret';
    insertDevice(db, deviceSecret);
    const ownerActor = { userId: 'u-owner', username: 'owner', displayName: 'owner', sessionId: 'fixture-session', deviceId: 'd-operator', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' as const };
    const { signingEpoch } = registerProtectedKeys(db, ownerActor);
    configureBackupCatalog(db, ownerActor, catalogInput(catalogPath));
    signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    const created = runBackupOperatorCli(db, parseBackupCliArgs(['create', '--username', 'owner', '--backup-root', backupRoot]), envFor('owner', deviceSecret), { signer }) as { backup: { id: string; installationId: string } };
    backupId = created.backup.id;
    installationId = created.backup.installationId;
  } finally {
    db.close();
  }

  const packagePath = join(backupRoot, installationId, `${backupId}.ksbrpkg`);
  const tampered = readFileSync(packagePath);
  tampered[tampered.length - 20] ^= 1;
  writeFileSync(packagePath, tampered);

  const priorPassword = process.env.KASIR_BACKUP_OPERATOR_PASSWORD;
  const priorDeviceSecret = process.env.KASIR_BACKUP_DEVICE_SECRET;
  const priorLog = console.log;
  const stdoutLines: string[] = [];
  process.env.KASIR_BACKUP_OPERATOR_PASSWORD = 'owner test password';
  process.env.KASIR_BACKUP_DEVICE_SECRET = 'operator device secret';
  console.log = (...values: unknown[]) => { stdoutLines.push(values.map(String).join(' ')); };
  let exitCode: number;
  try {
    exitCode = executeBackupCli([
      'drill',
      '--db', dbPath,
      '--username', 'owner',
      '--backup-id', backupId,
      '--scratch-root', scratchRoot,
    ], { dependencies: { signer, ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey } });
  } finally {
    console.log = priorLog;
    if (priorPassword === undefined) delete process.env.KASIR_BACKUP_OPERATOR_PASSWORD;
    else process.env.KASIR_BACKUP_OPERATOR_PASSWORD = priorPassword;
    if (priorDeviceSecret === undefined) delete process.env.KASIR_BACKUP_DEVICE_SECRET;
    else process.env.KASIR_BACKUP_DEVICE_SECRET = priorDeviceSecret;
  }

  assert.equal(exitCode, 1);
  const output = JSON.parse(stdoutLines[0]) as { verification: { status: string; failureReason: string | null } };
  assert.equal(stdoutLines.length, 1);
  assert.equal(output.verification.status, 'fail');
  assert.equal(output.verification.failureReason, 'encrypted payload hash, byte size, or protection metadata mismatch');
});

test('authenticated owner CLI can create list verify copy verify-copy and drill with exact service audit', async () => {
  const db = openDb();
  insertUser(db, 'owner');
  const secret = 'operator device secret';
  insertDevice(db, secret);
  const backupRoot = tempRoot('root');
  const copyRoot = tempRoot('copy');
  const scratchRoot = tempRoot('scratch');
  const catalogRoot = tempRoot('catalog');
  try {
    const ownerActor = { userId: 'u-owner', username: 'owner', displayName: 'owner', sessionId: 'cli-session', deviceId: 'd-operator', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' as const };
    const { signingEpoch } = registerProtectedKeys(db, ownerActor);
    configureBackupCatalog(db, ownerActor, catalogInput(join(catalogRoot, 'backup-catalog.jsonl')));
    const dependencies = { signer: createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id }), ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey };
    const env = envFor('owner', secret);
    const common = ['--username', 'owner', '--backup-root', backupRoot, '--scratch-root', scratchRoot];
    const created = await runBackupOperatorCli(db, parseBackupCliArgs(['create', ...common]), env, dependencies) as any;
    assert.equal(created.backup.kind, 'manual');
    assert.ok(existsSync(created.backup.snapshotPath));
    const listed = await runBackupOperatorCli(db, parseBackupCliArgs(['list', '--username', 'owner']), env, dependencies) as any;
    assert.equal(listed.backups.length, 1);
    const verified = await runBackupOperatorCli(db, parseBackupCliArgs(['verify', '--username', 'owner', '--backup-id', created.backup.id]), env, dependencies) as any;
    assert.equal(verified.verification.result, 'pass');
    assert.throws(() => runBackupOperatorCli(db, parseBackupCliArgs(['copy', '--username', 'owner', '--backup-id', created.backup.id, '--destination-root', copyRoot]), env, dependencies), /retired|not activated/i);
    assert.throws(() => runBackupOperatorCli(db, parseBackupCliArgs(['verify-copy', '--username', 'owner', '--backup-id', created.backup.id, '--copy-id', 'copy-retired']), env, dependencies), /retired|not activated/i);
    const drilled = await runBackupOperatorCli(db, parseBackupCliArgs(['drill', '--username', 'owner', '--backup-id', created.backup.id, '--scratch-root', scratchRoot]), env, dependencies) as any;
    assert.equal(drilled.verification.status, 'pass');
    const retention = await runBackupOperatorCli(db, parseBackupCliArgs(['retention', '--username', 'owner', '--reason', 'owner retention decision ADR-test review']), env, dependencies) as any;
    assert.equal(retention.retentionPlan.dryRun, true);
    assert.equal(retention.retentionRotation.executed, false);
    assert.equal(retention.retentionRotation.retiredCount, 0);
    assert.equal(retention.retentionRotation.blockedCount, 0);
    assert.ok(existsSync(created.backup.snapshotPath));
    for (const action of ['backup.create', 'backup.read', 'backup.protected_verify', 'backup.drill']) {
      assert.ok((db.prepare('SELECT COUNT(*) AS count FROM audit_events WHERE action=? AND outcome=?').get(action, 'success') as { count: number }).count > 0, action);
    }
    const sessions = db.prepare('SELECT COUNT(*) AS count FROM auth_sessions WHERE revoked_at IS NULL').get() as { count: number };
    assert.equal(sessions.count, 0);
  } finally {
    db.close();
    rmSync(backupRoot, { recursive: true, force: true });
    rmSync(copyRoot, { recursive: true, force: true });
    rmSync(scratchRoot, { recursive: true, force: true });
    rmSync(catalogRoot, { recursive: true, force: true });
  }
});

test('cashier CLI session cannot bypass backup permission and denial is audited', async () => {
  const db = openDb();
  insertUser(db, 'owner');
  insertUser(db, 'cashier');
  const secret = 'operator device secret';
  insertDevice(db, secret);
  assert.throws(
    () => runBackupOperatorCli(db, parseBackupCliArgs(['list', '--username', 'cashier']), envFor('cashier', secret)),
    /backup\.read|permission/i,
  );
  const denial = db.prepare("SELECT action,outcome FROM audit_events WHERE action='backup.read' AND outcome='denied' ORDER BY id DESC LIMIT 1").get() as { action: string; outcome: string } | undefined;
  assert.ok(denial);
  db.close();
});
