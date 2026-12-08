import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion } from '../src/fraud/policy-service.ts';
import { defaultFraudPolicyInput } from '../src/fraud/policy.ts';
import type { ActorContext } from '../src/identity/types.ts';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject); req.end(payload);
  });
}
async function close(server: Server) { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
function cookies(headers: IncomingHttpHeaders): string {
  const value = headers['set-cookie'];
  return Array.isArray(value) ? value.map((cookie) => cookie.split(';')[0]).join('; ') : '';
}
async function ownerAuth(port: number) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', { username: 'owner', displayName: 'Owner', password: 'owner test password', deviceName: 'owner device', locationId: 1 });
  assert.equal(boot.status, 201);
  const actor: ActorContext = {
    userId: boot.json.user.id, username: 'owner', displayName: 'Owner', sessionId: boot.json.session.id,
    deviceId: boot.json.device.id, deviceType: boot.json.device.type, locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
  return { auth: { cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken }, actor };
}

test('fraud HTTP read models and authenticated manual scan expose scan health and findings end-to-end', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });

  assert.equal((await call(port, 'GET', '/api/fraud/health')).status, 401);
  assert.equal((await call(port, 'GET', '/api/fraud/findings')).status, 401);
  const { auth, actor } = await ownerAuth(port);

  const initialHealth = await call(port, 'GET', '/api/fraud/health', undefined, auth);
  assert.equal(initialHealth.status, 200);
  assert.equal(initialHealth.json.state, 'never_run');

  const inactivePolicyScan = await call(port, 'POST', '/api/fraud/scans', {}, auth);
  assert.equal(inactivePolicyScan.status, 409);
  assert.equal(inactivePolicyScan.json.code, 'fraud_policy_inactive');

  const createdPolicy = createFraudPolicyVersion(db, { actorContext: actor, input: defaultFraudPolicyInput(), reason: 'initial anti fraud baseline' });
  activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: createdPolicy.policyVersionId, ownerDecisionRef: 'AF-G1-ratified' });

  const sensitiveUser = await call(port, 'POST', '/api/auth/users', {
    username: 'fraud-sensitive-user', displayName: 'Fraud Sensitive User', password: 'fraud test user password',
    roles: ['cashier'], locationScopeMode: 'all', reason: 'browser fraud evidence fixture',
  }, auth);
  assert.equal(sensitiveUser.status, 201);

  const scan = await call(port, 'POST', '/api/fraud/scans', {}, auth);
  assert.equal(scan.status, 201, JSON.stringify(scan.json));
  assert.ok(Number.isSafeInteger(scan.json.scanRunId));
  assert.equal(scan.json.coverage, 'complete');

  const health = await call(port, 'GET', '/api/fraud/health', undefined, auth);
  assert.equal(health.status, 200);
  assert.equal(health.json.state, 'healthy');
  assert.equal(health.json.lastScanStatus, 'complete');
  assert.equal(health.json.lastScanRunId, scan.json.scanRunId);

  const findings = await call(port, 'GET', '/api/fraud/findings', undefined, auth);
  assert.equal(findings.status, 200);
  assert.ok(Array.isArray(findings.json));
  const sensitive = findings.json.find((finding: Record<string, unknown>) => finding.ruleId === 'af04.sensitive_change');
  assert.ok(sensitive, JSON.stringify(findings.json));
  assert.equal(sensitive.severity, 'critical');
  assert.ok(Array.isArray(sensitive.sources));
  assert.ok(sensitive.sources.length > 0);
});
