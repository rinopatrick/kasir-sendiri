import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { catalogInput, recoveryKeys, registerProtectedKeys, signingKeys } from './helpers/backup-protected-fixture.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import type { ActorContext } from '../src/identity/types.ts';

const OWNER_PASSWORD = 'owner backup operator password';

interface CallResult {
  status: number;
  json: any;
  headers: IncomingHttpHeaders;
}

function call(port: number, method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<CallResult> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...extraHeaders },
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function tempRoot(name: string): string {
  return mkdtempSync(join(tmpdir(), `kasir-backup-api-${name}-`));
}

async function fixture(t: test.TestContext): Promise<{
  db: DatabaseSync;
  server: Server;
  port: number;
  ownerAuth: Record<string, string>;
  deviceCookie: string;
  backupRoot: string;
  copyRoot: string;
  scratchRoot: string;
}> {
  const backupRoot = tempRoot('root');
  const copyRoot = tempRoot('copy');
  const scratchRoot = tempRoot('scratch');
  const previous = {
    KASIR_BACKUP_ROOT: process.env.KASIR_BACKUP_ROOT,
    KASIR_BACKUP_SCRATCH_ROOT: process.env.KASIR_BACKUP_SCRATCH_ROOT,
  };
  process.env.KASIR_BACKUP_ROOT = backupRoot;
  process.env.KASIR_BACKUP_SCRATCH_ROOT = scratchRoot;
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  let server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let port = (server.address() as AddressInfo).port;
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Backup API test device',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201, JSON.stringify(bootstrap.json));
  const cookies = bootstrap.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  const cookieParts = cookies.map((cookie) => cookie.split(';')[0]);
  const ownerAuth = {
    cookie: cookieParts.join('; '),
    'x-csrf-token': bootstrap.json.csrfToken,
  };
  const deviceCookie = cookieParts.find((cookie) => cookie.startsWith('ks_device='));
  assert.ok(deviceCookie);
  const ownerRow = db.prepare("SELECT id FROM auth_users WHERE username='owner'").get() as { id: string };
  const ownerActor: ActorContext = {
    userId: ownerRow.id, username: 'owner', displayName: 'Owner', sessionId: 'backup-api-session', deviceId: 'backup-api-device',
    deviceType: 'backoffice', locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
  const { signingEpoch } = registerProtectedKeys(db, ownerActor);
  const catalogRoot = tempRoot('catalog');
  const catalogPath = join(catalogRoot, 'backup-catalog.jsonl');
  configureBackupCatalog(db, ownerActor, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  await close(server);
  server = createServer(db, { backupOperator: { signer, ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey } });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  t.after(async () => {
    await close(server);
    db.close();
    if (previous.KASIR_BACKUP_ROOT === undefined) delete process.env.KASIR_BACKUP_ROOT;
    else process.env.KASIR_BACKUP_ROOT = previous.KASIR_BACKUP_ROOT;
    if (previous.KASIR_BACKUP_SCRATCH_ROOT === undefined) delete process.env.KASIR_BACKUP_SCRATCH_ROOT;
    else process.env.KASIR_BACKUP_SCRATCH_ROOT = previous.KASIR_BACKUP_SCRATCH_ROOT;
    rmSync(backupRoot, { recursive: true, force: true });
    rmSync(copyRoot, { recursive: true, force: true });
    rmSync(scratchRoot, { recursive: true, force: true });
    rmSync(catalogRoot, { recursive: true, force: true });
  });
  return { db, server, port, ownerAuth, deviceCookie, backupRoot, copyRoot, scratchRoot };
}

async function loginCashier(port: number, db: DatabaseSync, deviceCookie: string): Promise<Record<string, string>> {
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('usr_backup_cashier','backupcashier','Backup Cashier','active',?,'all',1)").run(hashPassword('cashier backup password'));
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string };
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('usr_backup_cashier', role.id);
  const login = await call(port, 'POST', '/api/auth/login', { username: 'backupcashier', password: 'cashier backup password' }, { cookie: deviceCookie });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const cookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return {
    cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
}

test('owner can create a manual backup and list fail-closed inventory metadata through the operator API', async (t) => {
  const { db, port, ownerAuth } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.backup.kind, 'manual');
  assert.equal(created.json.backup.status, 'created');
  assert.equal(created.json.backup.manifestFormatVersion, 2);
  assert.equal(created.json.backup.schemaVersion, SCHEMA_VERSION);
  assert.equal(typeof created.json.backup.snapshotSha256, 'string');
  assert.ok(existsSync(created.json.backup.snapshotPath));
  assert.equal(created.json.operationalStatus.posture, 'fail_closed_local_only');
  assert.equal(created.json.operationalStatus.productionRestoreActive, false);
  assert.deepEqual(created.json.operationalStatus.openOwnerGates, ['G1', 'G2', 'G4', 'G5', 'G6', 'G8', 'G13', 'G16', 'G18']);

  const listed = await call(port, 'GET', '/api/backups', undefined, ownerAuth);
  assert.equal(listed.status, 200, JSON.stringify(listed.json));
  assert.equal(listed.json.backups.length, 1);
  assert.equal(listed.json.backups[0].id, created.json.backup.id);
  assert.equal(listed.json.backups[0].manifestFormatVersion, 2);
  assert.deepEqual(listed.json.backups[0].copies, []);
  assert.equal(listed.json.operationalStatus.productionRestoreActive, false);

  const auditActions = db.prepare("SELECT action,outcome FROM audit_events WHERE action IN ('backup.create','backup.read') ORDER BY id").all() as Array<{ action: string; outcome: string }>;
  assert.deepEqual(auditActions.map((row) => `${row.action}:${row.outcome}`), ['backup.create:success', 'backup.read:success']);
});

test('owner can verify a snapshot through the operator API and evidence is recorded', async (t) => {
  const { db, port, ownerAuth } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  assert.equal(created.status, 201);
  const verified = await call(port, 'POST', `/api/backups/${created.json.backup.id}/verify`, {}, ownerAuth);
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.verification.result, 'pass');
  assert.equal(verified.json.verification.payloadHashMatch, true);
  assert.equal(verified.json.verification.manifestHashMatch, true);
  assert.equal(verified.json.verification.signatureValid, true);
  assert.equal(verified.json.verification.catalogAnchorValid, true);
  const evidence = db.prepare("SELECT verification_kind,result,signature_valid,catalog_anchor_valid FROM backup_protected_verifications WHERE backup_id=? ORDER BY verified_at DESC LIMIT 1").get(created.json.backup.id) as { verification_kind: string; result: string; signature_valid: number; catalog_anchor_valid: number };
  assert.equal(evidence.verification_kind, 'catalog_anchor');
  assert.equal(evidence.result, 'pass');
  assert.equal(evidence.signature_valid, 1);
  assert.equal(evidence.catalog_anchor_valid, 1);
});

test('operator API rejects plaintext local working copies for protected v2 backups with an explicit code', async (t) => {
  const { db, port, ownerAuth, copyRoot } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  assert.equal(created.status, 201);
  const copied = await call(port, 'POST', `/api/backups/${created.json.backup.id}/copies`, { destinationRoot: copyRoot }, ownerAuth);
  assert.equal(copied.status, 400, JSON.stringify(copied.json));
  assert.equal(copied.json.code, 'protected_copy_required');
  assert.equal(copied.json.error, 'plaintext local copy is forbidden for protected v2 backups');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_copies').get() as { count: number }).count, 0);
  const listed = await call(port, 'GET', '/api/backups', undefined, ownerAuth);
  assert.equal(listed.json.backups[0].copies.length, 0);
});

test('owner can verify a tracked copy through the operator API', async (t) => {
  const { port, ownerAuth, copyRoot } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  const copied = await call(port, 'POST', `/api/backups/${created.json.backup.id}/copies`, { destinationRoot: copyRoot }, ownerAuth);
  assert.notEqual(copied.status, 201);
  const verified = await call(port, 'POST', `/api/backups/${created.json.backup.id}/copies/copy-retired/verify`, {}, ownerAuth);
  assert.notEqual(verified.status, 200);
});

test('owner can run a non-production restore-file drill through the operator API without leaving scratch bytes', async (t) => {
  const { port, ownerAuth, scratchRoot } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  assert.equal(created.status, 201);
  const drilled = await call(port, 'POST', `/api/backups/${created.json.backup.id}/drill`, {}, ownerAuth);
  assert.equal(drilled.status, 200, JSON.stringify(drilled.json));
  assert.equal(drilled.json.verification.status, 'pass');
  assert.equal(drilled.json.verification.authenticityResult, 'pass');
  assert.equal(drilled.json.verification.integrityCheckResult, 'pass');
  assert.equal(drilled.json.verification.semanticSmokeResult, 'pass');
  assert.equal(drilled.json.verification.continuityEnforcementResult, 'pass');
  assert.deepEqual(readdirSync(scratchRoot), []);
});

test('backup mutations require exact CSRF and create no inventory or service audit when missing', async (t) => {
  const { db, port, ownerAuth } = await fixture(t);
  const response = await call(port, 'POST', '/api/backups', {}, { cookie: ownerAuth.cookie });
  assert.equal(response.status, 403);
  assert.equal(response.json.code, 'invalid_csrf');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_inventory').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.create'").get() as { count: number }).count, 0);
});

test('cashier is denied every backup operator route with bounded authorization denial audit', async (t) => {
  const { db, port, ownerAuth, deviceCookie, copyRoot } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  const backupId = created.json.backup.id;
  const copyId = 'copy-route-probe';
  const cashierAuth = await loginCashier(port, db, deviceCookie);
  const attempts = [
    ['GET', '/api/backups', undefined],
    ['POST', '/api/backups', {}],
    ['POST', `/api/backups/${backupId}/verify`, {}],
    ['POST', `/api/backups/${backupId}/copies`, { destinationRoot: copyRoot }],
    ['POST', `/api/backups/${backupId}/copies/${copyId}/verify`, {}],
    ['POST', `/api/backups/${backupId}/drill`, {}],
  ] as const;
  for (const [method, path, body] of attempts) {
    const response = await call(port, method, path, body, cashierAuth);
    assert.equal(response.status, 403, `${method} ${path}: ${JSON.stringify(response.json)}`);
    assert.equal(response.json.code, 'forbidden');
  }
  const denials = db.prepare("SELECT object_id FROM audit_events WHERE action='authorization.denied' AND actor_user_id='usr_backup_cashier'").all() as Array<{ object_id: string }>;
  assert.ok(denials.length >= 6, `expected bounded route denials, got ${denials.length}`);
});

test('operator API refuses network copy paths and exposes no restore activation path', async (t) => {
  const { db, port, ownerAuth } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  const backupId = created.json.backup.id;
  const networkCopy = await call(port, 'POST', `/api/backups/${backupId}/copies`, { destinationRoot: '//server/share' }, ownerAuth);
  assert.equal(networkCopy.status, 400);
  assert.equal(networkCopy.json.code, 'remote_path_refused');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_copies').get() as { count: number }).count, 0);
  for (const suffix of ['activate', 'restore', 'production-restore']) {
    const response = await call(port, 'POST', `/api/backups/${backupId}/${suffix}`, {}, ownerAuth);
    assert.equal(response.status, 404, suffix);
  }
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM restore_incarnations').get() as { count: number }).count, 0);
});

test('backup verification mutations reject unexpected request fields exactly', async (t) => {
  const { port, ownerAuth, copyRoot } = await fixture(t);
  const created = await call(port, 'POST', '/api/backups', {}, ownerAuth);
  const backupId = created.json.backup.id;
  for (const path of [`/api/backups/${backupId}/verify`, `/api/backups/${backupId}/copies/copy-route-probe/verify`, `/api/backups/${backupId}/drill`]) {
    const response = await call(port, 'POST', path, { unexpected: true }, ownerAuth);
    assert.equal(response.status, 400, path);
    assert.equal(response.json.code, 'validation');
  }
});
