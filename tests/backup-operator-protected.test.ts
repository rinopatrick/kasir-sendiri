import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { catalogInput, recoveryKeys, registerProtectedKeys, signingKeys } from './helpers/backup-protected-fixture.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import type { ActorContext } from '../src/identity/types.ts';

const OWNER_PASSWORD = 'owner protected backup password';

interface CallResult { status: number; json: any; headers: IncomingHttpHeaders }
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<CallResult> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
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
async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}
async function bootstrap(port: number): Promise<Record<string, string>> {
  const response = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: OWNER_PASSWORD, deviceName: 'Protected backup test device', locationId: 1,
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  const cookies = response.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return { cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '), 'x-csrf-token': response.json.csrfToken };
}
function ownerActor(db: DatabaseSync): ActorContext {
  const row = db.prepare("SELECT id FROM auth_users WHERE username='owner'").get() as { id: string };
  return {
    userId: row.id, username: 'owner', displayName: 'Owner', sessionId: 'operator-session', deviceId: 'operator-device',
    deviceType: 'backoffice', locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
}

async function protectedFixture(t: test.TestContext, injectDependencies: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-backup-operator-protected-'));
  const backupRoot = join(dir, 'backups');
  const scratchRoot = join(dir, 'scratch');
  const catalogDir = join(dir, 'catalog');
  for (const path of [backupRoot, scratchRoot, catalogDir]) mkdirSync(path, { recursive: true });
  const prior = { root: process.env.KASIR_BACKUP_ROOT, scratch: process.env.KASIR_BACKUP_SCRATCH_ROOT };
  process.env.KASIR_BACKUP_ROOT = backupRoot;
  process.env.KASIR_BACKUP_SCRATCH_ROOT = scratchRoot;
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  const port = await listen(server);
  const auth = await bootstrap(port);
  server.close();
  await new Promise<void>((resolve) => setImmediate(resolve));

  const actor = ownerActor(db);
  const { signingEpoch } = registerProtectedKeys(db, actor);
  const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
  configureBackupCatalog(db, actor, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const protectedServer = injectDependencies
    ? (createServer as any)(db, { backupOperator: { signer, ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey } })
    : createServer(db);
  const protectedPort = await listen(protectedServer);
  t.after(async () => {
    await close(protectedServer);
    db.close();
    if (prior.root === undefined) delete process.env.KASIR_BACKUP_ROOT; else process.env.KASIR_BACKUP_ROOT = prior.root;
    if (prior.scratch === undefined) delete process.env.KASIR_BACKUP_SCRATCH_ROOT; else process.env.KASIR_BACKUP_SCRATCH_ROOT = prior.scratch;
    rmSync(dir, { recursive: true, force: true });
  });
  return { db, port: protectedPort, auth, catalogPath };
}

test('operator API without protected key injection fails closed and creates no plaintext v1 backup', async (t) => {
  const { db, port, auth } = await protectedFixture(t, false);
  const listed = await call(port, 'GET', '/api/backups', undefined, auth);
  assert.equal(listed.status, 200, JSON.stringify(listed.json));
  assert.equal(listed.json.operationalStatus.protectedSigningKeyAvailable, false);
  assert.equal(listed.json.operationalStatus.manualBackupBlocker, 'backup_signing_key_unavailable');
  assert.equal(JSON.stringify(listed.json).includes('PRIVATE KEY'), false);

  const created = await call(port, 'POST', '/api/backups', {}, auth);
  assert.equal(created.status, 400, JSON.stringify(created.json));
  assert.equal(created.json.code, 'backup_signing_key_unavailable');
  assert.equal(created.json.error, 'protected backup signing key dependency is not configured; plaintext backup fallback is retired');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_inventory').get() as { count: number }).count, 0);
});

test('operator API create verify and drill use only the protected signed encrypted v2 path', async (t) => {
  const { db, port, auth } = await protectedFixture(t, true);
  const created = await call(port, 'POST', '/api/backups', {}, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.operationalStatus.protectedSigningKeyAvailable, true);
  assert.equal(created.json.operationalStatus.manualBackupBlocker, null);
  const backup = created.json.backup;
  const manifest = JSON.parse(backup.manifestJson) as { formatVersion: number; backupSequence: number; payloadSha256?: string };
  assert.equal(manifest.formatVersion, 2);
  assert.equal(manifest.backupSequence, 1);
  assert.equal(typeof manifest.payloadSha256, 'string');
  assert.ok((db.prepare('SELECT COUNT(*) AS count FROM backup_payload_protection WHERE backup_id=?').get(backup.id) as { count: number }).count === 1);

  const verified = await call(port, 'POST', `/api/backups/${backup.id}/verify`, {}, auth);
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.verification.result, 'pass');
  assert.equal(verified.json.verification.verificationKind, 'catalog_anchor');
  assert.equal(verified.json.verification.signatureValid, true);
  assert.equal(verified.json.verification.catalogAnchorValid, true);

  const drilled = await call(port, 'POST', `/api/backups/${backup.id}/drill`, {}, auth);
  assert.equal(drilled.status, 200, JSON.stringify(drilled.json));
  assert.equal(drilled.json.verification.status, 'pass');
  assert.equal(drilled.json.verification.authenticityResult, 'pass');
  assert.equal(drilled.json.verification.continuityEnforcementResult, 'pass');
});
