import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { decideApproval } from '../src/identity/approvals.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: Record<string, unknown> }> {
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
function cookies(headers: Record<string, unknown>): string {
  const value = headers['set-cookie'];
  return Array.isArray(value) ? value.map((cookie) => String(cookie).split(';')[0]).join('; ') : '';
}
async function ownerAuth(port: number) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', { username: 'owner', displayName: 'Owner', password: 'owner test password', deviceName: 'owner device', locationId: 1 });
  assert.equal(boot.status, 201);
  return { cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken };
}

test('customer inline API enforces authentication and csrf then creates minimal customer', async () => {
  const { db, server, port } = await fixture();
  try {
    assert.equal((await call(port, 'GET', '/api/customers')).status, 401);
    const auth = await ownerAuth(port);
    const noCsrf = await call(port, 'POST', '/api/customers/inline', { displayName: 'HTTP Customer', phone: '0812' }, { cookie: auth.cookie });
    assert.equal(noCsrf.status, 403);
    const created = await call(port, 'POST', '/api/customers/inline', { displayName: 'HTTP Customer', phone: '0812' }, auth);
    assert.equal(created.status, 200);
    assert.equal(created.json.source, 'cashier_inline');
    assert.equal(created.json.creditPolicy.creditEnabled, false);
    assert.equal((await call(port, 'GET', `/api/customers/${created.json.id}`, undefined, auth)).status, 200);
    const effective = await call(port, 'GET', `/api/customers/${created.json.id}/effective-policy`, undefined, auth);
    assert.equal(effective.status, 200);
    assert.equal(effective.json.defaultDueDays.value, 10);
    assert.equal(effective.json.defaultDueDays.source, 'global');
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM customers').get() as { count: number }).count, 1);
  } finally { await close(server); db.close(); }
});

test('customer policy hold and evaluation routes wire actor-derived service operations', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const created = await call(port, 'POST', '/api/customers/inline', { displayName: 'Credit HTTP' }, auth);
    const id = created.json.id;
    const policy = await call(port, 'PATCH', `/api/customers/${id}/credit-policy`, { creditEnabled: true, defaultDueDays: 10, reason: 'aktivasi kredit teruji' }, auth);
    assert.equal(policy.status, 200);
    assert.equal(policy.json.creditEnabled, true);
    const holdInput = { active: true, reason: 'dokumen kurang' };
    const holdRequired = await call(port, 'POST', `/api/customers/${id}/hold`, holdInput, auth);
    assert.equal(holdRequired.status, 403);
    assert.equal(holdRequired.json.code, 'APPROVAL_REQUIRED');
    assert.equal(holdRequired.json.approvalRequest.actionType, 'customer.credit_hold.write');
    assert.equal(holdRequired.json.approvalRequest.payload.customerId, id);
    assert.equal(holdRequired.json.approvalRequest.payload.policyVersion, 2);
    assert.equal(holdRequired.json.approvalRequest.payload.reason, 'dokumen kurang');

    const requested = await call(port, 'POST', '/api/approvals', holdRequired.json.approvalRequest, auth);
    assert.equal(requested.status, 201);
    const approver = seedIdentityActor(db, { userId: 'owner-hold-approver', roleKey: 'owner', locationId: 1 });
    const decided = decideApproval(db, approver, requested.json.approval.id, 'approve', 'hold disetujui');
    assert.ok(decided.code);
    const replayWithoutEvidence = await call(port, 'POST', `/api/customers/${id}/hold`, holdInput, auth);
    assert.equal(replayWithoutEvidence.status, 403);
    const hold = await call(port, 'POST', `/api/customers/${id}/hold`, { ...holdInput, approval: { approvalId: requested.json.approval.id, code: decided.code } }, auth);
    assert.equal(hold.status, 200);
    assert.equal(hold.json.holdActive, true);
    assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(requested.json.approval.id) as { status: string }).status, 'consumed');
    const evaluation = await call(port, 'POST', `/api/customers/${id}/credit-evaluation`, {
      proposedFinancedAmountMinor: '1000', transactionDate: '2026-01-20', dueDate: '2026-01-30', sourceDocumentHash: 'f'.repeat(64),
    }, auth);
    assert.equal(evaluation.status, 200);
    assert.equal(evaluation.json.decision, 'blocked');
    assert.equal(evaluation.json.approvalCanOverride, false);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM customer_credit_evaluations').get() as { count: number }).count, 1);
    const bad = await call(port, 'POST', `/api/customers/${id}/credit-evaluation`, {
      proposedFinancedAmountMinor: '10.5', transactionDate: '2026-01-20', dueDate: '2026-01-30', sourceDocumentHash: 'f'.repeat(64),
    }, auth);
    assert.equal(bad.status, 400);
    assert.equal(bad.json.code, 'validation');
  } finally { await close(server); db.close(); }
});


test('manual hold approval failures reuse the central machine-readable conflict contract', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const created = await call(port, 'POST', '/api/customers/inline', { displayName: 'Hold Error Contract' }, auth);
    const id = created.json.id;
    const input = { active: true, reason: 'dokumen kurang' };
    const approver = seedIdentityActor(db, { userId: 'owner-hold-error-approver', roleKey: 'owner', locationId: 1 });
    async function approvedHoldEvidence(reason = input.reason) {
      const required = await call(port, 'POST', `/api/customers/${id}/hold`, { ...input, reason }, auth);
      assert.equal(required.status, 403);
      assert.equal(required.json.code, 'APPROVAL_REQUIRED');
      const requested = await call(port, 'POST', '/api/approvals', required.json.approvalRequest, auth);
      assert.equal(requested.status, 201);
      const decided = decideApproval(db, approver, requested.json.approval.id, 'approve', 'hold disetujui');
      assert.ok(decided.code);
      return { approvalId: requested.json.approval.id, code: decided.code };
    }
    async function postHold(approval: { approvalId: string; code: string }, reason = input.reason) {
      return call(port, 'POST', `/api/customers/${id}/hold`, { ...input, reason, approval }, auth);
    }

    const consumed = await approvedHoldEvidence();
    db.prepare("UPDATE approvals SET status = 'consumed', consumed_at = ? WHERE id = ?").run(new Date().toISOString(), consumed.approvalId);
    const consumedResponse = await postHold(consumed);
    assert.equal(consumedResponse.status, 409);
    assert.equal(consumedResponse.json.code, 'approval_consumed');

    const expired = await approvedHoldEvidence();
    db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), expired.approvalId);
    const expiredResponse = await postHold(expired);
    assert.equal(expiredResponse.status, 409);
    assert.equal(expiredResponse.json.code, 'approval_expired');

    const locked = await approvedHoldEvidence();
    db.prepare('UPDATE approvals SET wrong_attempts = 5 WHERE id = ?').run(locked.approvalId);
    const lockedResponse = await postHold(locked);
    assert.equal(lockedResponse.status, 409);
    assert.equal(lockedResponse.json.code, 'approval_locked');

    const mismatched = await approvedHoldEvidence();
    const mismatchResponse = await postHold(mismatched, 'alasan berbeda');
    assert.equal(mismatchResponse.status, 409);
    assert.equal(mismatchResponse.json.code, 'approval_mismatch');
  } finally { await close(server); db.close(); }
});


test('customer merge preview and commit routes enforce permission csrf idempotency and audit', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const canonical = await call(port, 'POST', '/api/customers/inline', { displayName: 'Canonical HTTP Merge' }, auth);
    const duplicate = await call(port, 'POST', '/api/customers/inline', { displayName: 'Duplicate HTTP Merge' }, auth);
    assert.equal(canonical.status, 200);
    assert.equal(duplicate.status, 200);
    const input = { canonicalCustomerId: canonical.json.id, mergedAwayCustomerIds: [duplicate.json.id], reason: 'duplikat pelanggan', idempotencyKey: 'http-merge-1' };
    assert.equal((await call(port, 'POST', '/api/customer-merges/preview', input, { cookie: auth.cookie })).status, 403);
    const preview = await call(port, 'POST', '/api/customer-merges/preview', input, auth);
    assert.equal(preview.status, 200);
    assert.equal(preview.json.impact.receivables.status, 'unavailable');
    const committed = await call(port, 'POST', '/api/customer-merges', input, auth);
    assert.equal(committed.status, 200);
    assert.equal(committed.json.status, 'committed');
    const replay = await call(port, 'POST', '/api/customer-merges', input, auth);
    assert.equal(replay.status, 200);
    assert.equal(replay.json.id, committed.json.id);
    assert.equal(replay.json.idempotentReplay, true);
    const merged = db.prepare('SELECT status, merged_into FROM customers WHERE id = ?').get(duplicate.json.id) as { status: string; merged_into: string };
    assert.equal(merged.status, 'merged');
    assert.equal(merged.merged_into, canonical.json.id);
  } finally { await close(server); db.close(); }
});


test('customer config read APIs expose global policy tiers and types with server authorization', async () => {
  const { db, server, port } = await fixture();
  try {
    assert.equal((await call(port, 'GET', '/api/customer-credit-global-policy')).status, 401);
    const auth = await ownerAuth(port);
    const global = await call(port, 'GET', '/api/customer-credit-global-policy', undefined, auth);
    assert.equal(global.status, 200);
    assert.equal(global.json.defaultDueDays, 10);
    assert.equal(global.json.defaultCreditEnabled, false);
    const tiers = await call(port, 'GET', '/api/customer-tiers', undefined, auth);
    assert.equal(tiers.status, 200);
    assert.equal(tiers.json.some((tier: any) => tier.code === 'umum' && tier.isDefault === true), true);
    const types = await call(port, 'GET', '/api/customer-types', undefined, auth);
    assert.equal(types.status, 200);
    assert.deepEqual(types.json.map((type: any) => type.key).sort(), ['individual', 'organization']);
  } finally { await close(server); db.close(); }
});



test('customer credit policy write APIs return 403 without sensitive permission', async () => {
  const { db, server, port } = await fixture();
  try {
    const owner = await ownerAuth(port);
    db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version) VALUES ('usr_policy_cashier', 'policy-cashier', 'Policy Cashier', 'active', ?, 0, 0, 'all', 1)`).run(hashPassword('cashier test password'));
    const cashierRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'cashier'").get() as { id: string };
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run('usr_policy_cashier', cashierRole.id, 'usr_policy_cashier');
    const deviceCookie = owner.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
    assert.ok(deviceCookie, 'owner device cookie missing');
    const login = await call(port, 'POST', '/api/auth/login', { username: 'policy-cashier', password: 'cashier test password' }, { cookie: deviceCookie });
    assert.equal(login.status, 200);
    const loginCookies = login.headers['set-cookie'];
    assert.ok(Array.isArray(loginCookies));
    const cashier = { cookie: loginCookies.map((cookie) => String(cookie).split(';')[0]).join('; '), 'x-csrf-token': login.json.csrfToken };

    const customer = await call(port, 'POST', '/api/customers', { displayName: 'Forbidden Policy Customer' }, owner);
    assert.equal(customer.status, 200);
    const tiers = await call(port, 'GET', '/api/customer-tiers', undefined, owner);
    assert.equal(tiers.status, 200);
    const tierId = String(tiers.json[0].id);
    const patch = { defaultDueDays: 10, dimensions: {
      max_outstanding_amount: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
    } };
    assert.equal((await call(port, 'PATCH', `/api/customers/${customer.json.id}/credit-policy`, patch, cashier)).status, 403);
    assert.equal((await call(port, 'POST', `/api/customers/${customer.json.id}/hold`, { active: true, reason: 'tidak boleh tanpa permission' }, cashier)).status, 403);
    assert.equal((await call(port, 'PATCH', `/api/customer-tiers/${tierId}/credit-policy`, patch, cashier)).status, 403);
    assert.equal((await call(port, 'PATCH', '/api/customer-credit-global-policy', { defaultDueDays: 10, dimensions: {
      max_outstanding_amount: { value: null, action: 'block' },
      max_open_document_count: { value: null, action: 'block' },
      max_overdue_days: { value: null, action: 'block' },
    } }, cashier)).status, 403);
  } finally { await close(server); db.close(); }
});

test('customer credit money contract API exposes EM-8 owner-decided scale and storage metadata', async () => {
  const { db, server, port } = await fixture();
  try {
    assert.equal((await call(port, 'GET', '/api/customer-credit-money-contract')).status, 401);
    const auth = await ownerAuth(port);
    const contract = await call(port, 'GET', '/api/customer-credit-money-contract', undefined, auth);
    assert.equal(contract.status, 200);
    assert.equal(contract.json.wireFormat, 'canonical-decimal-integer-string');
    assert.equal(contract.json.scale, 'scale-2-sen');
    assert.equal(contract.json.scaleStatus, 'closed-owner-decision-d5');
    assert.equal(contract.json.arithmetic, 'bigint-exact-integer');
    assert.equal(contract.json.storage, 'sqlite-integer-after-em8;canonical-integer-text-before-em8');
    assert.equal(contract.json.jsonNumber, 'forbidden');
    assert.equal(contract.json.conversion, 'none-in-customer-credit-policy');
    assert.equal(contract.json.unitConsistency, 'all-limits-and-exposure-must-share-the-same-external-integer-unit');
    assert.equal(contract.json.storageStatus, 'em8-capability-built-production-execution-pending-owner-window');
  } finally { await close(server); db.close(); }
});

test('customer admin summary and type write routes enforce auth csrf permissions and conflict semantics', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const created = await call(port, 'POST', '/api/customers', { displayName: 'HTTP Admin Summary', notes: 'internal http', source: 'admin' }, auth);
    assert.equal(created.status, 200);
    assert.equal((await call(port, 'GET', `/api/customers/${created.json.id}/admin-summary`)).status, 401);
    const summary = await call(port, 'GET', `/api/customers/${created.json.id}/admin-summary`, undefined, auth);
    assert.equal(summary.status, 200);
    assert.equal(summary.json.id, created.json.id);
    assert.equal(summary.json.exposure.status, 'exact');
    assert.equal(summary.json.exposure.outstandingAmountMinor, '0');
    assert.equal(summary.json.exposure.openDocumentCount, 0);
    assert.equal(summary.json.exposure.source, 'receivables-open-items');
    assert.equal(Array.isArray(summary.json.manualHoldEvents), true);
    assert.equal(typeof summary.json.redaction.customerNotes, 'boolean');

    assert.equal((await call(port, 'POST', '/api/customer-types', { key: 'koperasi', name: 'Koperasi' }, { cookie: auth.cookie })).status, 403);
    const type = await call(port, 'POST', '/api/customer-types', { key: 'koperasi', name: 'Koperasi', sortOrder: 3 }, auth);
    assert.equal(type.status, 200);
    assert.equal(type.json.key, 'koperasi');
    assert.equal(type.json.system, false);
    assert.equal((await call(port, 'POST', '/api/customer-types', { key: 'koperasi', name: 'Duplikat' }, auth)).status, 409);
    assert.equal((await call(port, 'PATCH', `/api/customer-types/${type.json.id}`, { name: 'Tanpa reason' }, auth)).status, 400);
    const patched = await call(port, 'PATCH', `/api/customer-types/${type.json.id}`, { name: 'Koperasi Karyawan', active: false, reason: 'tidak dipakai customer baru' }, auth);
    assert.equal(patched.status, 200);
    assert.equal(patched.json.active, false);
    const seed = db.prepare("SELECT id FROM customer_types WHERE key = 'individual'").get() as { id: string };
    assert.equal((await call(port, 'PATCH', `/api/customer-types/${seed.id}`, { active: false, reason: 'coba nonaktifkan seed' }, auth)).status, 400);
  } finally { await close(server); db.close(); }
});
