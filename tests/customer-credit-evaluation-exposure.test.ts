import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: Record<string, unknown> }> {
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

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function cookies(headers: Record<string, unknown>): string {
  const value = headers['set-cookie'];
  return Array.isArray(value) ? value.map((cookie) => String(cookie).split(';')[0]).join('; ') : '';
}

async function ownerAuth(port: number) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', { username: 'owner', displayName: 'Owner', password: 'owner test password', deviceName: 'owner device', locationId: 1 });
  assert.equal(boot.status, 201);
  return { cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken };
}

function evaluationPayload() {
  return {
    proposedFinancedAmountMinor: '1000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'f'.repeat(64),
  };
}

test('credit evaluation route rejects client-supplied openDocuments fail closed without evidence writes', async () => {
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const created = await call(port, 'POST', '/api/customers/inline', { displayName: 'Evaluasi Trust Boundary' }, auth);
    assert.equal(created.status, 200);
    const response = await call(port, 'POST', `/api/customers/${created.json.id}/credit-evaluation`, {
      ...evaluationPayload(),
      openDocuments: [{ documentId: 'client-fake', dueDate: '2026-01-01', outstandingAmountMinor: '1' }],
    }, auth);
    assert.equal(response.status, 400);
    assert.equal(response.json.code, 'validation');
    assert.equal(response.json.error, 'openDocuments must be supplied by server-side exposure adapter');
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM customer_credit_evaluations WHERE customer_id = ?').get(created.json.id) as { count: number }).count, 0);
  } finally {
    await close(server);
    db.close();
  }
});

test('manual evaluation requires server-side exposure adapter and treats null adapter output as unavailable', async () => {
  const { openIdentityTestDb, seedIdentityActor } = await import('./helpers/identity-actor-context.ts');
  const { createCustomer, evaluateCustomerCredit } = await import('../src/customer-credit/service.ts');
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'cashier-eval', roleKey: 'cashier', locationId: 1 });
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Adapter Required Customer' });
  const input = {
    proposedFinancedAmountMinor: '1000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'e'.repeat(64),
  };
  assert.throws(() => evaluateCustomerCredit(db, actor, customer.id, input as never), /receivables exposure provider unavailable/);
  assert.throws(() => evaluateCustomerCredit(db, actor, customer.id, input as never, () => null), /receivables exposure provider unavailable/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM customer_credit_evaluations WHERE customer_id = ?').get(customer.id) as { count: number }).count, 0);
  db.close();
});

test('credit evaluation route uses exact server-side receivable exposure and treats limit equality as inclusive', async () => {
  const { seedReceivableReminderItems } = await import('./helpers/receivable-reminder-fixtures.ts');
  const { db, server, port } = await fixture();
  try {
    const auth = await ownerAuth(port);
    const created = await call(port, 'POST', '/api/customers/inline', { displayName: 'Exact Exposure Boundary Customer' }, auth);
    assert.equal(created.status, 200);
    const customerId = created.json.id;
    seedReceivableReminderItems(db, [
      { invoiceId: 'INV-BOUNDARY-1', customerId, customerName: 'Exact Exposure Boundary Customer', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 900n },
    ]);
    db.prepare(`UPDATE customer_credit_policies SET credit_enabled = 1, max_outstanding_amount_mode = 'value', max_outstanding_amount_minor = '1000', max_outstanding_action = 'block' WHERE customer_id = ?`).run(customerId);

    const equal = await call(port, 'POST', `/api/customers/${customerId}/credit-evaluation`, { ...evaluationPayload(), proposedFinancedAmountMinor: '100' }, auth);
    assert.equal(equal.status, 200);
    assert.equal(equal.json.decision, 'allowed');
    assert.equal(equal.json.projectedOutstandingAmountMinor, '1000');
    assert.equal(equal.json.projectedOpenDocumentCount, 2);
    assert.equal(equal.json.currentMaxOverdueDays, 10);
    assert.equal(equal.json.dimensions.max_outstanding_amount.projectedValue, '1000');
    assert.equal(equal.json.dimensions.max_outstanding_amount.triggered, false);
    assert.equal(equal.json.dimensions.max_outstanding_amount.limit.value, '1000');
    assert.equal(equal.json.dimensions.max_outstanding_amount.limit.source, 'customer');
    assert.equal(equal.json.dimensions.max_outstanding_amount.limit.sourceId, customerId);
    assert.match(equal.json.inputHash, /^[0-9a-f]{64}$/);
    assert.match(equal.json.policyHash, /^[0-9a-f]{64}$/);
    const evidence = db.prepare('SELECT decision, input_json, output_json FROM customer_credit_evaluations WHERE id = ?').get(equal.json.evaluationId) as { decision: string; input_json: string; output_json: string };
    assert.equal(evidence.decision, 'allowed');
    assert.deepEqual(JSON.parse(evidence.input_json).openDocuments, [
      { documentId: 'INV-BOUNDARY-1', dueDate: '2026-01-10', outstandingAmountMinor: '900' },
    ]);

    const above = await call(port, 'POST', `/api/customers/${customerId}/credit-evaluation`, { ...evaluationPayload(), proposedFinancedAmountMinor: '101' }, auth);
    assert.equal(above.status, 200);
    assert.equal(above.json.decision, 'override_required');
    assert.equal(above.json.projectedOutstandingAmountMinor, '1001');
    assert.equal(above.json.dimensions.max_outstanding_amount.triggered, true);
    assert.ok(above.json.blockingReasons.some((reason: { code: string }) => reason.code === 'limit_exceeded'));
    assert.equal(above.json.approvalCanOverride, true);
    const auditCount = (db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'customer.credit_evaluation.create' AND object_id = ?").get(customerId) as { count: number }).count;
    assert.equal(auditCount, 2);
  } finally {
    await close(server);
    db.close();
  }
});
