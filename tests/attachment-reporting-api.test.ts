import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { hashPassword } from '../src/identity/credentials.ts';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64');
function sha(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex'); }

async function fixture() {
  const dataRoot = mkdtempSync(join(tmpdir(), 'kasir-attachment-report-api-'));
  process.env.KASIR_DATA_ROOT = dataRoot;
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, dataRoot, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; json: any; text: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1', port, path, method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(Buffer.from(c)));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* non-json */ }
        resolve({ status: res.statusCode ?? 0, json, text, headers: res.headers as Record<string, unknown> });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function cookies(headers: Record<string, unknown>): string {
  const v = headers['set-cookie'];
  return Array.isArray(v) ? v.map((x) => String(x).split(';')[0]).join('; ') : '';
}

async function ownerAuth(port: number) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: 'owner test password', deviceName: 'owner device', locationId: 1,
  });
  assert.equal(boot.status, 201, boot.text);
  return { actor: boot.json, cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken };
}

function seedCashier(db: DatabaseSync) {
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('cashier-user','cashier','Cashier','active',?,'all',1)").run(hashPassword('cashier password'));
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string };
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run('cashier-user', role.id, 'cashier-user');
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by) VALUES ('cashier-device','Counter','counter',1,'active',?,'cashier-user')").run(sha('cashier-device-secret'));
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,is_remote,credential_kind,expires_at,idle_expires_at) VALUES ('cashier-session','cashier-user','cashier-device',?,?,1,0,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:30:00.000Z')").run(sha('cashier-session-token'), sha('cashier-csrf'));
  return { cookie: 'ks_session=cashier-session-token; ks_device=cashier-device-secret', 'x-csrf-token': 'cashier-csrf' };
}

function sale(db: DatabaseSync, userId: string, deviceId: string): void {
  db.prepare('INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,?,0,?,\'open-report-api\')').run(userId, deviceId);
  db.prepare('INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES (\'sale-report-api\',\'sale-report-key\',1,1,100,100,0,?,?)').run(userId, deviceId);
  db.prepare('INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key) VALUES (91,\'sale-report-api\',\'qris\',NULL,100,\'pa-report-api\')').run();
}

function upload(key = 'report-up') {
  return {
    idempotencyKey: key,
    target: { type: 'payment_allocation', id: '91' },
    purpose: 'payment_evidence',
    fileName: 'bukti.png',
    captureSource: 'file_picker',
    mimeType: 'image/png',
    bytesBase64: png,
  };
}

test('payment evidence report route is owner permissioned scoped exact and denies cashier direct API access', async () => {
  const { db, server, dataRoot, port } = await fixture();
  try {
    const owner = await ownerAuth(port);
    sale(db, owner.actor.user.id, owner.actor.device.id);
    const cashier = seedCashier(db);

    const denied = await call(port, 'GET', '/api/attachment-reports/payment-evidence', undefined, cashier);
    assert.equal(denied.status, 403);
    assert.equal(denied.json.code, 'forbidden');

    const before = await call(port, 'GET', '/api/attachment-reports/payment-evidence', undefined, owner);
    assert.equal(before.status, 200, before.text);
    assert.deepEqual(before.json.missingPaymentEvidence.map((row: any) => row.allocationId), ['91']);
    assert.equal(before.json.missingPaymentEvidence[0].amountMinor, null);
    assert.equal(before.json.missingPaymentEvidence[0].amountUnknown, true);
    assert.equal(before.json.missingPaymentEvidence[0].legacyAmountDisplay, '100.0');
    assert.equal(before.json.unreviewedEvidence.length, 0);

    const created = await call(port, 'POST', '/api/attachments', upload(), owner);
    assert.equal(created.status, 201, created.text);

    const after = await call(port, 'GET', '/api/attachment-reports/payment-evidence?locationId=1', undefined, owner);
    assert.equal(after.status, 200, after.text);
    assert.equal(after.json.missingPaymentEvidence.length, 0);
    assert.equal(after.json.unreviewedEvidence.length, 1);
    assert.equal(after.json.unreviewedEvidence[0].attachmentId, created.json.attachmentId);
    assert.equal(after.json.unreviewedEvidence[0].target.saleRef, 'sale-report-api');
    assert.equal(after.json.unreviewedEvidence[0].target.amountMinor, null);
    assert.equal(after.json.unreviewedEvidence[0].target.amountUnknown, true);
    assert.equal(JSON.stringify(after.json).includes('bukti.png'), false);

    const audit = db.prepare("SELECT object_id,after_json FROM audit_events WHERE action='attachment.read_metadata' ORDER BY id DESC LIMIT 1").get() as { object_id: string | null; after_json: string } | undefined;
    assert.equal(audit?.object_id, null);
    assert.match(audit?.after_json ?? '', /paymentEvidenceReport/);
    assert.equal((audit?.after_json ?? '').includes('bukti.png'), false);

    const bytes = await call(port, 'GET', `/api/attachments/${created.json.attachmentId}/bytes`, undefined, owner);
    assert.equal(bytes.status, 200);
  } finally {
    await close(server);
    db.close();
    rmSync(dataRoot, { recursive: true, force: true });
    delete process.env.KASIR_DATA_ROOT;
  }
});
