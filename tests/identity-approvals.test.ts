import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { exportAuditEvents, readAuditEvents } from '../src/identity/audit.ts';
import { transacted } from '../src/posting.ts';
import { canonicalJson, canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import {
  cancelApproval,
  consumeApproval,
  decideApproval,
  expireApprovals,
  listApprovalQueue,
  readApprovalDetail,
  requestApproval,
  revokeApproval,
  validateApprovalForConsumption,
} from '../src/identity/approvals.ts';
import type { ActorContext, DeviceType } from '../src/identity/types.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
  seedIdentityRoles(db);
  return db;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `role ${key} missing`);
  return row.id;
}

function seedActor(
  db: DatabaseSync,
  options: {
    userId: string;
    username: string;
    roleKey?: 'owner' | 'admin' | 'cashier' | null;
    deviceType?: DeviceType;
    locationId?: number | null;
    credentialKind?: 'password' | 'pin';
    sessionId?: string;
    deviceId?: string;
    locationScopeMode?: 'all' | 'selected';
    locationScopes?: number[];
  },
): ActorContext {
  const deviceId = options.deviceId ?? `${options.userId}-device`;
  const sessionId = options.sessionId ?? `${options.userId}-session`;
  const locationId = options.locationId === undefined ? null : options.locationId;
  const credentialKind = options.credentialKind ?? 'password';
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'test-verifier', ?, 1)
  `).run(options.userId, options.username, `User ${options.username}`, options.locationScopeMode ?? 'all');
  for (const scopeLocationId of options.locationScopes ?? []) {
    db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(options.userId, scopeLocationId);
  }
  if (options.roleKey) {
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
      .run(options.userId, roleId(db, options.roleKey), options.userId);
  }
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, 'active', 'actor-device-secret-hash', ?)
  `).run(deviceId, `Device ${deviceId}`, options.deviceType ?? 'backoffice', locationId, options.userId);
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, 0, ?, '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, options.userId, deviceId, `token-${sessionId}`, `csrf-${sessionId}`, credentialKind);
  return {
    userId: options.userId,
    username: options.username,
    displayName: `User ${options.username}`,
    sessionId,
    deviceId,
    deviceType: options.deviceType ?? 'backoffice',
    locationId,
    roles: [],
    isRemote: false,
    authVersion: 1,
    credentialKind,
  };
}

function seedCashier(db: DatabaseSync, suffix = ''): ActorContext {
  return seedActor(db, {
    userId: `cashier${suffix}`,
    username: `cashier${suffix}`,
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
  });
}

function seedOwner(db: DatabaseSync): ActorContext {
  return seedActor(db, { userId: 'owner-user', username: 'owner', roleKey: 'owner' });
}

const SALE_PAYLOAD = {
  actionType: 'sale.price_override',
  locationId: 1,
  cashSessionId: 10,
  lines: [{ itemId: 1, qty: '2', unitPrice: '12000', discountPercent: '0' }],
  payments: [{ channelCode: 'cash', bankId: null, amount: '24000' }],
  listPrices: [{ itemId: 1, unitPrice: '15000' }],
  reason: 'harga khusus pelanggan lama',
};

const IDENTIFIER_MAX_LENGTH = 128;
const REASON_MAX_LENGTH = 500;

function saleRequestInput() {
  return { actionType: 'sale.price_override', payload: SALE_PAYLOAD, reason: 'harga khusus pelanggan lama' };
}

function auditRows(db: DatabaseSync): Array<Record<string, any>> {
  return db.prepare('SELECT * FROM audit_events ORDER BY id ASC').all() as Array<Record<string, any>>;
}

function approvalAuditRows(db: DatabaseSync, approvalId: string): Array<Record<string, any>> {
  return db.prepare('SELECT * FROM audit_events WHERE approval_id = ? ORDER BY id ASC').all(approvalId) as Array<Record<string, any>>;
}

function approvalRow(db: DatabaseSync, id: string): Record<string, any> {
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(id) as Record<string, any>;
}

/**
 * Inserts a legacy/bypass-shaped row directly. Approval request validation is
 * deliberately not involved: queue and lifecycle fail-closed behavior must
 * remain safe for rows written before validation hardened or by any future
 * write-path bug.
 */
function insertRawApprovalRow(
  db: DatabaseSync,
  requester: ActorContext,
  input: { id: string; payloadSnapshot: string; requestedAt: string; actionType?: string; reason?: string },
): void {
  db.prepare(`
    INSERT INTO approvals(
      id, action_type, status, payload_version, payload_hash, payload_snapshot_json, payload_summary_json,
      requester_user_id, requester_session_id, requester_device_id, requester_location_id,
      request_reason, requested_at, expires_at
    ) VALUES (?, ?, 'pending', 1, ?, ?, '{}', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.actionType ?? 'sale.price_override',
    createHash('sha256').update(input.payloadSnapshot, 'utf8').digest('hex'),
    input.payloadSnapshot,
    requester.userId,
    requester.sessionId,
    requester.deviceId,
    requester.locationId,
    input.reason ?? 'raw bypass-shaped test row',
    input.requestedAt,
    '2099-01-01T00:00:00.000Z',
  );
}

function countApprovals(db: DatabaseSync): number {
  return (db.prepare('SELECT COUNT(*) AS c FROM approvals').get() as { c: number }).c;
}

function countWhere(db: DatabaseSync, table: string, where: string): number {
  return (db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`).get() as { c: number }).c;
}

function requestAndApprove(db: DatabaseSync, cashier: ActorContext, owner: ActorContext) {
  const requested = requestApproval(db, cashier, saleRequestInput());
  const decided = decideApproval(db, owner, requested.id, 'approve', 'pelanggan langganan');
  return { requested, decided };
}

function consumeInputFor(approvalId: string, code: string | undefined, actor: ActorContext, overrides: Record<string, unknown> = {}) {
  return {
    approvalId,
    code,
    actionType: 'sale.price_override',
    payload: SALE_PAYLOAD,
    actor,
    idempotencyKey: `consume-${approvalId}`,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// canonical-json contract
// ---------------------------------------------------------------------------

test('canonicalJson is stable across key ordering and nested objects but arrays keep order', () => {
  const forward = { a: 1, b: { x: 1, y: 2 }, c: [1, 2] };
  const shuffled = { c: [1, 2], b: { y: 2, x: 1 }, a: 1 };
  assert.equal(canonicalJson(forward), canonicalJson(shuffled));
  assert.equal(canonicalJson(forward), canonicalJson(shuffled));
  assert.notEqual(canonicalJson({ c: [1, 2] }), canonicalJson({ c: [2, 1] }), 'array order is significant');
  assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
});

test('canonicalJson uses exact shortest-round-trip numbers and close distinct numbers hash differently', () => {
  assert.equal(canonicalJson(2), '2');
  assert.equal(canonicalJson(2.5), '2.5');
  assert.equal(canonicalJson(-2.5), '-2.5');
  assert.equal(canonicalJson(1.5), '1.5');
  assert.equal(canonicalJson(15000), '15000');
  assert.equal(canonicalJson(0), '0');
  assert.equal(canonicalJson(-0), '0', 'JSON number semantics canonicalize negative zero as zero');
  assert.equal(canonicalJson(0.1 + 0.2), '0.30000000000000004');
  assert.notEqual(canonicalJson(0.30000000000000004), canonicalJson(0.3), 'distinct doubles must not collapse');
  assert.notEqual(canonicalJson(0.0000001), canonicalJson(0.0000002), 'sub-micro unit differences remain exact');
  assert.notEqual(
    canonicalPayloadHash({ amount: 0.0000001 }),
    canonicalPayloadHash({ amount: 0.0000002 }),
    'numerically close but distinct payloads must hash differently',
  );
  assert.equal(canonicalPayloadHash({ amount: 0.0000001 }), canonicalPayloadHash({ amount: 0.0000001 }), 'same payload hashes identically');
  assert.equal(canonicalJson(1e21), JSON.stringify(1e21));
  assert.equal(canonicalJson(Number.MIN_VALUE), JSON.stringify(Number.MIN_VALUE));
  assert.throws(() => canonicalJson(Number.NaN), /finite/);
  assert.throws(() => canonicalJson(Number.POSITIVE_INFINITY), /finite/);
  assert.throws(() => canonicalJson({ v: Number.NEGATIVE_INFINITY }), /finite/);
});

test('canonicalJson follows JSON semantics for undefined object properties and array holes', () => {
  assert.equal(canonicalJson({ a: undefined }), '{}', 'undefined object properties are dropped');
  assert.equal(canonicalJson({ a: undefined, b: 1 }), '{"b":1}');
  assert.equal(canonicalJson({ a: null }), '{"a":null}');
  assert.equal(canonicalJson([undefined]), '[null]');
  assert.equal(canonicalJson(new Array(1)), '[null]', 'array holes canonicalize as null');
  assert.equal(canonicalJson([undefined]), canonicalJson(new Array(1)), 'holes and undefined elements share JSON array semantics');
  assert.equal(canonicalJson({ a: [undefined, null], b: undefined }), '{"a":[null,null]}');
});

test('canonicalJson enforces depth breadth node string and byte budgets with clean errors', () => {
  let deep: unknown = { leaf: 1 };
  for (let index = 0; index < 32; index += 1) deep = { next: deep };
  assert.throws(() => canonicalJson(deep), /maximum depth/);

  assert.throws(() => canonicalJson({ values: Array.from({ length: 501 }, () => 1) }), /maximum breadth/);
  const wideObject: Record<string, number> = {};
  for (let index = 0; index < 501; index += 1) wideObject[`k${index}`] = index;
  assert.throws(() => canonicalJson(wideObject), /maximum breadth/);

  const branching = Array.from({ length: 30 }, () => Array.from({ length: 500 }, () => 1));
  assert.throws(() => canonicalJson({ values: branching }), /maximum node count/);
  assert.throws(() => canonicalJson({ value: 'x'.repeat(2049) }), /maximum string length/);

  const byteHeavy = Array.from({ length: 499 }, () => 'x'.repeat(140));
  assert.throws(() => canonicalJson({ values: byteHeavy }), /maximum serialized byte size/);
});

test('canonicalJson rejects circular, non-plain, and non-json values', () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.throws(() => canonicalJson(circular), /circular/);
  assert.throws(() => canonicalJson({ v: 1n }), /json|serializable|unsupported/i);
  assert.throws(() => canonicalJson({ v: () => 1 }), /json|serializable|unsupported/i);
  assert.throws(() => canonicalJson({ v: Symbol('x') }), /json|serializable|unsupported/i);
  class NotPlain { x = 1; }
  assert.throws(() => canonicalJson({ v: new NotPlain() }), /plain/);
});

test('canonicalPayloadHash is key-order insensitive and changes on any mutation', () => {
  const base = canonicalPayloadHash(SALE_PAYLOAD);
  const reordered = canonicalPayloadHash({
    reason: 'harga khusus pelanggan lama',
    listPrices: [{ unitPrice: '15000', itemId: 1 }],
    payments: [{ amount: '24000', bankId: null, channelCode: 'cash' }],
    lines: [{ discountPercent: '0', unitPrice: '12000', qty: '2', itemId: 1 }],
    cashSessionId: 10,
    locationId: 1,
    actionType: 'sale.price_override',
  });
  assert.equal(base, reordered, 'hash must be stable across key ordering');
  assert.match(base, /^[0-9a-f]{64}$/);

  const mutations = [
    { ...SALE_PAYLOAD, cashSessionId: 11 },
    { ...SALE_PAYLOAD, locationId: 2 },
    { ...SALE_PAYLOAD, lines: [{ itemId: 1, qty: '3', unitPrice: '12000', discountPercent: '0' }] },
    { ...SALE_PAYLOAD, lines: [{ itemId: 2, qty: '2', unitPrice: '12000', discountPercent: '0' }] },
    { ...SALE_PAYLOAD, payments: [{ channelCode: 'qris', bankId: null, amount: '24000' }] },
    { ...SALE_PAYLOAD, payments: [{ channelCode: 'cash', bankId: null, amount: '24001' }] },
    { ...SALE_PAYLOAD, extra: 'injected' },
    { ...SALE_PAYLOAD, reason: undefined },
  ];
  for (const mutated of mutations) {
    assert.notEqual(canonicalPayloadHash(mutated), base, `mutation must change hash: ${canonicalJson(mutated)}`);
  }
  const withoutReason = { ...SALE_PAYLOAD } as Record<string, unknown>;
  delete withoutReason.reason;
  assert.notEqual(canonicalPayloadHash(withoutReason), base, 'dropped key must change hash');
});

// ---------------------------------------------------------------------------
// request approval
// ---------------------------------------------------------------------------

test('requestApproval stores pending approval with canonical hash, expiry, summary, and atomic audit', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const before = Date.now();
  const record = requestApproval(db, cashier, saleRequestInput());
  const after = Date.now();

  assert.equal(record.status, 'pending');
  assert.equal(record.actionType, 'sale.price_override');
  assert.equal(record.payloadHash, canonicalPayloadHash(SALE_PAYLOAD));
  assert.equal(record.requesterUserId, cashier.userId);
  assert.equal(record.approverUserId, null);
  assert.equal(record.wrongAttempts, 0);
  assert.equal(record.consumedAt, null);
  assert.equal(record.payloadSummary.reason, 'harga khusus pelanggan lama');

  const requestedMs = Date.parse(record.requestedAt);
  const expiresMs = Date.parse(record.expiresAt);
  assert.ok(requestedMs >= before - 1000 && requestedMs <= after + 1000);
  assert.equal(expiresMs - requestedMs, 10 * 60 * 1000, 'approval expires 10 minutes after request');

  const row = approvalRow(db, record.id);
  assert.equal(row.status, 'pending');
  assert.equal(row.payload_version, 1);
  assert.equal(row.payload_hash, record.payloadHash);
  assert.equal(row.payload_snapshot_json, canonicalJson(SALE_PAYLOAD));
  assert.equal(row.requester_session_id, cashier.sessionId);
  assert.equal(row.requester_device_id, cashier.deviceId);
  assert.equal(row.requester_location_id, 1);
  assert.equal(row.code_hash, null, 'no code exists before approval');

  const audits = approvalAuditRows(db, record.id);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'approval.requested');
  assert.equal(audits[0].outcome, 'success');
  assert.equal(audits[0].object_type, 'approval');
  assert.equal(audits[0].object_id, record.id);
  assert.equal(audits[0].actor_user_id, cashier.userId);
  assert.ok(audits[0].after_json.includes(record.payloadHash), 'audit binds the payload hash');
});

test('requestApproval derives stored snapshot and payload hash from one canonicalization pass', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  let reads = 0;
  const payload: Record<string, unknown> = { ...SALE_PAYLOAD };
  Object.defineProperty(payload, 'locationId', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 1 : 2;
    },
  });

  const record = requestApproval(db, cashier, { actionType: 'sale.price_override', payload, reason: 'getter consistency' });
  const row = approvalRow(db, record.id);
  assert.equal(reads, 1, 'a value-mutating getter must be read exactly once even though canonical validation runs');
  assert.equal(row.payload_snapshot_json, canonicalJson(SALE_PAYLOAD));
  assert.equal(row.payload_hash, canonicalPayloadHash(SALE_PAYLOAD), 'hash commits to the same single canonical representation as the stored snapshot');
  assert.equal(record.payloadHash, row.payload_hash);
});

test('requestApproval exposes the true canonical payload snapshot separately from misleading requester summary context', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const misleadingSummary = {
    customer: 'pelanggan biasa tanpa diskon',
    amount: '1000',
    cart: [],
  };

  const record = requestApproval(db, cashier, { ...saleRequestInput(), summary: misleadingSummary });
  const row = approvalRow(db, record.id);

  assert.equal(record.payloadSummary.customer, 'pelanggan biasa tanpa diskon', 'the requester-controlled summary remains separately labeled');
  assert.deepEqual(record.payloadSnapshot, SALE_PAYLOAD, 'the service record exposes the exact transaction context the approver must inspect');
  assert.notEqual(canonicalJson(record.payloadSnapshot), canonicalJson(misleadingSummary), 'snapshot content is the real payload, not requester presentation');
  assert.equal(canonicalPayloadHash(record.payloadSnapshot), record.payloadHash, 'record snapshot recomputes to the bound payload hash');
  assert.equal(row.payload_snapshot_json, canonicalJson(SALE_PAYLOAD));
  assert.equal(
    createHash('sha256').update(row.payload_snapshot_json, 'utf8').digest('hex'),
    row.payload_hash,
    'the persisted canonical bytes recompute exactly to payload_hash',
  );
  assert.equal(row.payload_hash, record.payloadHash);
  assert.ok(row.payload_snapshot_json.includes('24000'), 'snapshot carries the true amount context');
  assert.equal(row.payload_snapshot_json.includes('pelanggan biasa'), false, 'snapshot is not contaminated by requester-controlled summary');
});

test('requestApproval rejects over-cap summaries before storing anything', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  let deep: unknown = { leaf: 1 };
  for (let index = 0; index < 32; index += 1) deep = { next: deep };
  const cases: Array<[string, Record<string, unknown>]> = [
    ['byte cap', { values: Array.from({ length: 499 }, () => 'x'.repeat(140)) }],
    ['depth cap', deep as Record<string, unknown>],
    ['item breadth cap', { values: Array.from({ length: 501 }, () => 1) }],
    ['string cap', { note: 'x'.repeat(2049) }],
  ];

  for (const [name, summary] of cases) {
    assert.throws(
      () => requestApproval(db, cashier, { ...saleRequestInput(), summary }),
      /approval summary/,
      `${name} must be rejected rather than truncated`,
    );
  }
  assert.equal(countApprovals(db), 0, 'over-cap summaries persist no approval');
  assert.equal(auditRows(db).length, 0, 'over-cap summaries write no audit');
});

test('requestApproval requires approval.request capability and validates input', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const noRole = seedActor(db, { userId: 'norole', username: 'norole', roleKey: null });
  assert.throws(() => requestApproval(db, noRole, saleRequestInput()), /access denied/);
  assert.throws(() => requestApproval(db, cashier, { ...saleRequestInput(), actionType: 'BAD TYPE!' }), /action type/);
  assert.throws(
    () => requestApproval(db, cashier, {
      actionType: 'sale.void',
      payload: { ...SALE_PAYLOAD, actionType: 'sale.void' },
      reason: 'unsupported action',
    }),
    /unsupported approval action type/,
    'well-formed but unregistered action types must fail closed rather than becoming arbitrary JSON approvals',
  );
  assert.throws(() => requestApproval(db, cashier, { ...saleRequestInput(), reason: '  ' }), /reason/);
  assert.throws(() => requestApproval(db, cashier, { ...saleRequestInput(), payload: 'not-an-object' }), /payload/);
  assert.throws(() => requestApproval(db, cashier, { ...saleRequestInput(), payload: [1, 2] }), /payload/);
  assert.throws(() => requestApproval(db, cashier, { ...saleRequestInput(), payload: null }), /payload/);
  assert.equal(countApprovals(db), 0, 'invalid requests persist nothing');
  assert.equal(auditRows(db).length, 0, 'invalid requests write no audit');
});

test('requestApproval rejects non-integer canonical payload locations before any write', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const malformedLocations: unknown[] = [true, false, '1', 1.5, 0, -1, null, {}, []];

  for (const locationId of malformedLocations) {
    assert.throws(
      () => requestApproval(db, cashier, {
        actionType: 'sale.price_override',
        payload: { ...SALE_PAYLOAD, locationId },
        reason: 'lokasi tidak valid',
      }),
      /locationId/,
      `malformed canonical location must be rejected at request time: ${JSON.stringify(locationId)}`,
    );
  }
  assert.equal(countApprovals(db), 0, 'malformed payload locations persist no approval');
  assert.equal(auditRows(db).length, 0, 'malformed payload locations write no audit');

  const legitimate = requestApproval(db, cashier, saleRequestInput());
  assert.equal(approvalRow(db, legitimate.id).status, 'pending', 'legitimate positive-integer locations remain accepted');
});

test('requestApproval validates exact canonical sale payload field types and structure', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const line = SALE_PAYLOAD.lines[0];
  const payment = SALE_PAYLOAD.payments[0];
  const listPrice = SALE_PAYLOAD.listPrices[0];
  const withoutTopLevelKey = (key: keyof typeof SALE_PAYLOAD): Record<string, unknown> => {
    const copy: Record<string, unknown> = { ...SALE_PAYLOAD };
    delete copy[key];
    return copy;
  };
  const malformedPayloads: Array<[string, Record<string, unknown>]> = [
    ['unknown top-level field', { ...SALE_PAYLOAD, unexpected: true }],
    ['missing lines', withoutTopLevelKey('lines')],
    ['missing payments', withoutTopLevelKey('payments')],
    ['missing listPrices', withoutTopLevelKey('listPrices')],
    ['action type mismatch', { ...SALE_PAYLOAD, actionType: 'sale.void' }],
    ['text cash session', { ...SALE_PAYLOAD, cashSessionId: '10' }],
    ['fractional cash session', { ...SALE_PAYLOAD, cashSessionId: 10.5 }],
    ['numeric line item id type confusion', { ...SALE_PAYLOAD, lines: [{ ...line, itemId: '1' }] }],
    ['fractional line item id', { ...SALE_PAYLOAD, lines: [{ ...line, itemId: 1.5 }] }],
    ['numeric qty instead of decimal text', { ...SALE_PAYLOAD, lines: [{ ...line, qty: 2 }] }],
    ['non-numeric qty text', { ...SALE_PAYLOAD, lines: [{ ...line, qty: 'two' }] }],
    ['non-canonical qty decimal text', { ...SALE_PAYLOAD, lines: [{ ...line, qty: '02' }] }],
    ['non-canonical unit price decimal text', { ...SALE_PAYLOAD, lines: [{ ...line, unitPrice: '12000.0' }] }],
    ['boolean unit price', { ...SALE_PAYLOAD, lines: [{ ...line, unitPrice: true }] }],
    ['unknown line field', { ...SALE_PAYLOAD, lines: [{ ...line, injected: true }] }],
    ['numeric payment amount instead of decimal text', { ...SALE_PAYLOAD, payments: [{ ...payment, amount: 24000 }] }],
    ['non-string payment channel', { ...SALE_PAYLOAD, payments: [{ ...payment, channelCode: 1 }] }],
    ['text payment bank id', { ...SALE_PAYLOAD, payments: [{ ...payment, bankId: '1' }] }],
    ['unknown payment field', { ...SALE_PAYLOAD, payments: [{ ...payment, injected: true }] }],
    ['numeric list price instead of decimal text', { ...SALE_PAYLOAD, listPrices: [{ ...listPrice, unitPrice: 15000 }] }],
    ['list price for an item not in the cart', { ...SALE_PAYLOAD, listPrices: [{ itemId: 2, unitPrice: '15000' }] }],
    ['duplicate list price item', { ...SALE_PAYLOAD, listPrices: [listPrice, listPrice] }],
    ['blank payload reason', { ...SALE_PAYLOAD, reason: '   ' }],
  ];

  for (const [name, payload] of malformedPayloads) {
    assert.throws(
      () => requestApproval(db, cashier, {
        actionType: 'sale.price_override',
        payload,
        reason: 'canonical shape validation',
      }),
      /approval payload/,
      `${name} must be rejected before request storage`,
    );
  }
  assert.equal(countApprovals(db), 0, 'malformed canonical payloads persist no approval');
  assert.equal(auditRows(db).length, 0, 'malformed canonical payloads write no audit');

  const legitimate = requestApproval(db, cashier, saleRequestInput());
  assert.equal(approvalRow(db, legitimate.id).status, 'pending', 'the exact canonical sale shape remains accepted');
});

test('requestApproval enforces string length caps before any write and accepts exact actor and reason boundaries', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const overCapIdentifier = 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1);
  const overCapReason = 'x'.repeat(REASON_MAX_LENGTH + 1);

  assert.throws(
    () => requestApproval(db, cashier, { ...saleRequestInput(), actionType: overCapIdentifier }),
    /action type.*at most 128/,
    'oversized action types must be rejected before request storage',
  );
  assert.throws(
    () => requestApproval(db, cashier, { ...saleRequestInput(), reason: overCapReason }),
    /request reason.*at most 500/,
    'oversized request reasons must be rejected before request storage',
  );

  const actorCases: Array<[keyof Pick<ActorContext, 'userId' | 'sessionId' | 'deviceId'>, RegExp]> = [
    ['userId', /actor user id.*at most 128/],
    ['sessionId', /actor session id.*at most 128/],
    ['deviceId', /actor device id.*at most 128/],
  ];
  for (const [field, error] of actorCases) {
    assert.throws(
      () => requestApproval(db, { ...cashier, [field]: overCapIdentifier }, saleRequestInput()),
      error,
      `oversized ${field} must be rejected before request/audit storage`,
    );
  }
  assert.equal(countApprovals(db), 0, 'over-cap request input persists no approval');
  assert.equal(auditRows(db).length, 0, 'over-cap request input writes no audit');

  const boundaryActor = seedActor(db, {
    userId: 'u'.repeat(IDENTIFIER_MAX_LENGTH),
    username: 'boundary-cashier',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
    sessionId: 's'.repeat(IDENTIFIER_MAX_LENGTH),
    deviceId: 'd'.repeat(IDENTIFIER_MAX_LENGTH),
  });
  const boundary = requestApproval(db, boundaryActor, {
    actionType: 'sale.price_override',
    payload: SALE_PAYLOAD,
    reason: 'x'.repeat(REASON_MAX_LENGTH),
  });
  const row = approvalRow(db, boundary.id);
  assert.equal(row.request_reason.length, REASON_MAX_LENGTH, 'exactly-at-cap request reason is accepted');
  assert.equal(row.requester_user_id.length, IDENTIFIER_MAX_LENGTH, 'exactly-at-cap actor user id is accepted');
  assert.equal(row.requester_session_id.length, IDENTIFIER_MAX_LENGTH, 'exactly-at-cap actor session id is accepted');
  assert.equal(row.requester_device_id.length, IDENTIFIER_MAX_LENGTH, 'exactly-at-cap actor device id is accepted');

  let actionTypeReads = 0;
  const mutableActionTypeInput = {
    get actionType() {
      actionTypeReads += 1;
      return actionTypeReads === 1 ? 'sale.price_override' : overCapIdentifier;
    },
    payload: SALE_PAYLOAD,
    reason: 'snapshot action type',
  };
  const snapshottedAction = requestApproval(db, cashier, mutableActionTypeInput);
  assert.equal(
    approvalRow(db, snapshottedAction.id).action_type,
    'sale.price_override',
    'the single validated action-type snapshot is the value that persists',
  );

  const validSnapshotReason = 'snapshot reason';
  let reasonReads = 0;
  const mutableReasonInput = {
    actionType: 'sale.price_override',
    payload: SALE_PAYLOAD,
    get reason() {
      reasonReads += 1;
      return reasonReads === 1 ? validSnapshotReason : overCapReason;
    },
  };
  const snapshottedReason = requestApproval(db, cashier, mutableReasonInput);
  assert.equal(
    approvalRow(db, snapshottedReason.id).request_reason,
    validSnapshotReason,
    'the single validated reason snapshot is the value that persists',
  );
});

// ---------------------------------------------------------------------------
// decide approval
// ---------------------------------------------------------------------------

test('decideApproval approve issues one-time 6 digit code, extends expiry, and audits without leaking plaintext', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  const decided = decideApproval(db, owner, requested.id, 'approve', 'pelanggan langganan');

  const plaintextCode = decided.code ?? '';
  assert.match(plaintextCode, /^\d{6}$/);
  assert.equal(decided.approval.status, 'approved');
  assert.equal(decided.approval.approverUserId, owner.userId);

  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'approved');
  assert.equal(row.approver_user_id, owner.userId);
  assert.equal(row.approver_session_id, owner.sessionId);
  assert.equal(row.approver_device_id, owner.deviceId);
  assert.equal(row.decision_reason, 'pelanggan langganan');
  assert.notEqual(row.code_hash, decided.code, 'code is never stored plaintext');
  assert.ok(row.code_salt.length > 0);
  assert.notEqual(row.code_hash, null);
  const decidedMs = Date.parse(row.decided_at);
  assert.equal(Date.parse(row.code_expires_at) - decidedMs, 10 * 60 * 1000, 'code expires 10 minutes after decision');
  assert.equal(Date.parse(row.expires_at) - decidedMs, 10 * 60 * 1000, 'approval expiry matches the code window after approval');
  assert.equal(row.code_expires_at, row.expires_at);

  const audits = approvalAuditRows(db, requested.id);
  assert.deepEqual(audits.map((r) => r.action), ['approval.requested', 'approval.approved']);
  assert.equal(audits[1].actor_user_id, owner.userId);

  for (const audit of auditRows(db)) {
    for (const column of ['before_json', 'after_json', 'reason']) {
      if (typeof audit[column] === 'string') {
        assert.equal(audit[column].includes(plaintextCode), false, `plaintext code must never appear in audit ${column}`);
      }
    }
  }
});

test('decideApproval reject audits and blocks further transitions', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  const decided = decideApproval(db, owner, requested.id, 'reject', 'harga tidak masuk akal');
  assert.equal(decided.approval.status, 'rejected');
  assert.equal(decided.code, undefined);
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'rejected');
  assert.equal(row.code_hash, null);
  assert.deepEqual(approvalAuditRows(db, requested.id).map((r) => r.action), ['approval.requested', 'approval.rejected']);
  assert.throws(() => decideApproval(db, owner, requested.id, 'approve', 'coba lagi'), /pending/);
});

test('decideApproval rejects self-decision, missing permission, and invalid input', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const admin = seedActor(db, { userId: 'admin-user', username: 'admin', roleKey: 'admin' });

  const ownRequest = requestApproval(db, owner, saleRequestInput());
  assert.throws(() => decideApproval(db, owner, ownRequest.id, 'approve', 'self'), /own/);
  assert.equal(approvalRow(db, ownRequest.id).status, 'pending', 'self-decision attempt must not mutate state');

  const requested = requestApproval(db, cashier, saleRequestInput());
  assert.throws(() => decideApproval(db, cashier, requested.id, 'approve', 'self'), /not found/, 'without decide authority the target is invisible before self-decision semantics');
  assert.throws(() => decideApproval(db, admin, requested.id, 'approve', 'admin tries'), /not found/);
  assert.throws(() => decideApproval(db, owner, requested.id, 'approve', ''), /reason/);
  assert.throws(() => decideApproval(db, owner, requested.id, 'maybe' as any, 'bad decision'), /decision/);
  assert.throws(() => decideApproval(db, owner, 'apr-does-not-exist', 'approve', 'missing'), /not found/);
  assert.equal(approvalRow(db, requested.id).status, 'pending');
});

test('decideApproval enforces approval id and reason caps before writes and accepts exact boundaries', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  const auditCountBefore = auditRows(db).length;
  const overCapIdentifier = 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1);

  assert.throws(
    () => decideApproval(db, owner, overCapIdentifier, 'approve', 'ok'),
    /approval id.*at most 128/,
    'oversized approval ids must be rejected before even a denial audit can copy them',
  );
  assert.throws(
    () => decideApproval(db, owner, requested.id, 'approve', 'x'.repeat(REASON_MAX_LENGTH + 1)),
    /decision reason.*at most 500/,
    'oversized decision reasons must be rejected before decision storage',
  );
  assert.equal(auditRows(db).length, auditCountBefore, 'over-cap decision input writes no audit');
  assert.equal(approvalRow(db, requested.id).status, 'pending', 'over-cap decision input does not mutate state');

  assert.throws(
    () => decideApproval(db, owner, 'a'.repeat(IDENTIFIER_MAX_LENGTH), 'approve', 'ok'),
    /not found/,
    'exactly-at-cap approval id passes shape validation',
  );
  assert.equal(auditRows(db).length, auditCountBefore + 1, 'the in-cap missing-id denial remains auditable');

  const exactReason = 'x'.repeat(REASON_MAX_LENGTH);
  const decided = decideApproval(db, owner, requested.id, 'approve', exactReason);
  assert.equal(decided.approval.status, 'approved', 'exactly-at-cap decision reason is accepted');
  assert.equal(approvalRow(db, requested.id).decision_reason.length, REASON_MAX_LENGTH);
});

test('decideApproval denial paths write exactly one denied audit per attempt', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const admin = seedActor(db, { userId: 'admin-user', username: 'admin', roleKey: 'admin' });

  const ownRequest = requestApproval(db, owner, saleRequestInput());
  assert.throws(() => decideApproval(db, owner, ownRequest.id, 'approve', 'self'), /own/);
  let denials = approvalAuditRows(db, ownRequest.id).filter((r) => r.action === 'approval.decide_denied');
  assert.equal(denials.length, 1, 'self-decision denial must be audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'requester cannot decide their own approval request');
  assert.equal(denials[0].actor_user_id, owner.userId);

  const requested = requestApproval(db, cashier, saleRequestInput());
  assert.throws(() => decideApproval(db, admin, requested.id, 'approve', 'admin tries'), /not found/);
  denials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.decide_denied');
  assert.equal(denials.length, 1, 'access-denied decision must be audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'access denied');
  assert.equal(denials[0].actor_user_id, admin.userId);
});

test('decideApproval on expired pending approval lazily expires it with audit', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), requested.id);
  assert.throws(() => decideApproval(db, owner, requested.id, 'approve', 'too late'), /expired/);
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'expired', 'expiry transition must be persisted');
  const actions = approvalAuditRows(db, requested.id).map((r) => r.action);
  assert.deepEqual(actions, ['approval.requested', 'approval.expired', 'approval.decide_denied']);
  assert.equal(approvalAuditRows(db, requested.id).at(-1)?.outcome, 'denied');
  assert.equal(approvalAuditRows(db, requested.id).at(-1)?.reason, 'approval expired');
});

// ---------------------------------------------------------------------------
// decide/revoke payload location scope
// ---------------------------------------------------------------------------

function seedScopedApprover(db: DatabaseSync, suffix = ''): ActorContext {
  // Holds the full owner role, so the granular decide capability is never the
  // denial reason: only the user location scope can decide the outcome.
  return seedActor(db, {
    userId: `scoped-approver${suffix}`,
    username: `scoped-approver${suffix}`,
    roleKey: 'owner',
    locationScopeMode: 'selected',
    locationScopes: [2],
  });
}

test('decideApproval enforces the payload location against the approver location scope', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const scopedApprover = seedScopedApprover(db);
  // The payload targets location 1; the approver's selected scope covers only
  // location 2, so the decide capability must be evaluated against location 1
  // and deny even though the approver holds the granular permission.
  const outOfScope = requestApproval(db, cashier, saleRequestInput());
  assert.throws(() => decideApproval(db, scopedApprover, outOfScope.id, 'approve', 'cabang saja'), /not found/);
  assert.equal(approvalRow(db, outOfScope.id).status, 'pending', 'out-of-scope decision must not mutate state');
  const denials = approvalAuditRows(db, outOfScope.id).filter((r) => r.action === 'approval.decide_denied');
  assert.equal(denials.length, 1, 'out-of-scope decide must be audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'access denied');
  assert.equal(denials[0].actor_user_id, scopedApprover.userId);

  // Control: the same approver decides a location-2 payload, which is inside
  // the selected scope, proving the denial above is location-scoped rather
  // than a capability or session artifact.
  const inScopePayload = { ...SALE_PAYLOAD, locationId: 2 };
  const inScope = requestApproval(db, cashier, { actionType: 'sale.price_override', payload: inScopePayload, reason: 'lokasi cabang' });
  const decided = decideApproval(db, scopedApprover, inScope.id, 'approve', 'dalam scope');
  assert.equal(decided.approval.status, 'approved');
});

test('decideApproval binds location-scoped devices to their own location for the payload scope', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  // A scope-'all' approver on a location-2-bound device must not decide
  // location-1 payloads: the device binding is part of canAccessLocation.
  const deviceBoundApprover = seedActor(db, {
    userId: 'device-bound-approver',
    username: 'device-bound-approver',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 2,
  });
  const requested = requestApproval(db, cashier, saleRequestInput());
  assert.throws(() => decideApproval(db, deviceBoundApprover, requested.id, 'approve', 'device lain'), /not found/);
  assert.equal(approvalRow(db, requested.id).status, 'pending');
});

test('decideApproval fails closed when the payload location is malformed or absent', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const malformedPayloads = [
    { noLocation: true },
    { locationId: '1' },
    { locationId: 0 },
    { locationId: 1.5 },
    { locationId: null },
  ];
  malformedPayloads.forEach((malformed, index) => {
    const approvalId = `malformed-decide-location-${index}`;
    insertRawApprovalRow(db, cashier, {
      id: approvalId,
      payloadSnapshot: canonicalJson(malformed),
      requestedAt: '2029-01-01T00:00:00.000Z',
      reason: 'payload rusak',
    });
    assert.throws(
      () => decideApproval(db, owner, approvalId, 'approve', 'lokasi tidak jelas'),
      /not found/,
      `even a scope-all owner must fail closed with missing-object semantics on malformed payload location: ${JSON.stringify(malformed)}`,
    );
    assert.equal(approvalRow(db, approvalId).status, 'pending', 'fail-closed denial must not mutate state');
    const denials = approvalAuditRows(db, approvalId).filter((r) => r.action === 'approval.decide_denied');
    assert.equal(denials.length, 1, 'fail-closed decide denial must be audited');
    assert.equal(denials[0].outcome, 'denied');
  });
});

test('revokeApproval enforces the payload location against the approver location scope', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const scopedApprover = seedScopedApprover(db);
  const { requested } = requestAndApprove(db, cashier, owner);

  assert.throws(() => revokeApproval(db, scopedApprover, requested.id, 'cabang tidak berhak'), /not found/);
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'out-of-scope revoke must not mutate state');
  const denials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.revoke_denied');
  assert.equal(denials.length, 1, 'out-of-scope revoke must be audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'access denied');
  assert.equal(denials[0].actor_user_id, scopedApprover.userId);

  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), requested.id);
  assert.throws(() => revokeApproval(db, scopedApprover, requested.id, 'cabang tidak berhak'), /not found/, 'expiry must remain invisible for out-of-scope revoke probes');
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'out-of-scope revoke probes must not run lazy expiry');

  // Control: the scoped approver revokes a location-2 pending approval.
  const inScopePayload = { ...SALE_PAYLOAD, locationId: 2 };
  const inScope = requestApproval(db, cashier, { actionType: 'sale.price_override', payload: inScopePayload, reason: 'lokasi cabang' });
  const revoked = revokeApproval(db, scopedApprover, inScope.id, 'batal cabang');
  assert.equal(revoked.status, 'revoked');
});

test('revokeApproval fails closed when the payload location is malformed or absent', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  insertRawApprovalRow(db, cashier, {
    id: 'malformed-revoke-location',
    payloadSnapshot: canonicalJson({ noLocation: true }),
    requestedAt: '2029-01-01T00:00:00.000Z',
    reason: 'payload rusak',
  });
  assert.throws(() => revokeApproval(db, owner, 'malformed-revoke-location', 'lokasi tidak jelas'), /not found/);
  assert.equal(approvalRow(db, 'malformed-revoke-location').status, 'pending', 'fail-closed revoke denial must not mutate state');
  const denials = approvalAuditRows(db, 'malformed-revoke-location').filter((r) => r.action === 'approval.revoke_denied');
  assert.equal(denials.length, 1, 'fail-closed revoke denial must be audited');
  assert.equal(denials[0].outcome, 'denied');
});

// ---------------------------------------------------------------------------
// validate + consume
// ---------------------------------------------------------------------------

test('approval decision issues one-time code and consume is atomic exactly once', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  assert.match(decided.code ?? '', /^\d{6}$/);

  const input = consumeInputFor(requested.id, decided.code, cashier);
  const consumed = consumeApproval(db, input);
  assert.equal(consumed.status, 'consumed');
  assert.ok(consumed.consumedAt !== null);

  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'consumed');
  assert.equal(row.consumed_by, cashier.userId);
  assert.equal(row.consumed_session_id, cashier.sessionId);
  assert.equal(row.consume_idempotency_key, input.idempotencyKey);

  assert.throws(() => consumeApproval(db, input), /already consumed|invalid/);
  assert.throws(
    () => consumeApproval(db, { ...input, idempotencyKey: 'different-key' }),
    /already consumed|invalid/,
    'retry with a different idempotency key must not consume twice',
  );
  const lifecycleActions = approvalAuditRows(db, requested.id).map((r) => r.action).filter((action) => action !== 'approval.consume_denied');
  assert.deepEqual(lifecycleActions, ['approval.requested', 'approval.approved', 'approval.consume_validated', 'approval.consumed']);
  assert.equal(
    approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied').length,
    2,
    'both post-consume retries are independently audited as denials',
  );
});

test('changed payload, expired approval, and wrong code are rejected', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const consumeInput = consumeInputFor(requested.id, decided.code, cashier);

  const wrongCode = decided.code === '000000' ? '000001' : '000000';
  const changedPayload = { ...SALE_PAYLOAD, payments: [{ channelCode: 'cash', bankId: null, amount: '99999' }] };
  assert.throws(() => consumeApproval(db, { ...consumeInput, payload: changedPayload }), /payload/);
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'payload mismatch must not consume');

  assert.throws(() => consumeApproval(db, { ...consumeInput, code: wrongCode }), /invalid approval code/);
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'wrong code must not consume');

  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), requested.id);
  assert.throws(() => consumeApproval(db, consumeInput), /expired/);
  assert.equal(approvalRow(db, requested.id).status, 'expired');
  assert.equal(approvalRow(db, requested.id).consumed_at, null);
});

test('wrong attempts count atomically and lock at exactly 5 even for the correct code', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const correctCode = decided.code ?? '';
  const wrongCode = correctCode === '000000' ? '000001' : '000000';
  const input = consumeInputFor(requested.id, wrongCode, cashier);

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    assert.throws(() => validateApprovalForConsumption(db, input), /invalid approval code/);
    assert.equal(approvalRow(db, requested.id).wrong_attempts, attempt, `attempt ${attempt} must be counted`);
    assert.equal(approvalRow(db, requested.id).status, 'approved');
  }
  assert.throws(() => validateApprovalForConsumption(db, input), /invalid approval code/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 5, 'fifth wrong attempt reaches the lockout threshold');

  assert.throws(
    () => validateApprovalForConsumption(db, { ...input, code: correctCode }),
    /locked/,
    'even the correct code is invalid after lockout',
  );
  assert.throws(() => consumeApproval(db, { ...input, code: correctCode }), /locked/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 5, 'locked approvals do not count further attempts');
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'lockout does not change lifecycle status');

  const denialAudits = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(denialAudits.length, 7, 'five wrong-code attempts plus both locked probes are audited exactly once each');
  assert.equal(denialAudits.filter((r) => r.reason === 'invalid approval code').length, 5);
  assert.equal(denialAudits.filter((r) => r.reason === 'approval code locked').length, 2);
  for (const audit of denialAudits) {
    assert.equal(audit.outcome, 'denied');
    assert.equal(audit.after_json.includes(wrongCode), false, 'audit must not leak the attempted code');
  }
});

test('wrong-attempt increments commit independently even though validation throws', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const wrongCode = decided.code === '111111' ? '111112' : '111111';

  assert.throws(() => validateApprovalForConsumption(db, consumeInputFor(requested.id, wrongCode, cashier)), /invalid approval code/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 1, 'increment persists after the throwing preflight');

  const payloadMismatchInput = { ...consumeInputFor(requested.id, wrongCode, cashier), payload: { ...SALE_PAYLOAD, cashSessionId: 99 } };
  assert.throws(() => validateApprovalForConsumption(db, payloadMismatchInput), /payload/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 1, 'payload mismatch is not a code guess and must not increment');
  const denialAudits = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(denialAudits.length, 2, 'wrong code and payload mismatch denials are both audited');
  assert.equal(denialAudits[1].reason, 'approval payload mismatch');
  assert.ok(denialAudits[1].after_json.includes('attemptedPayloadHash'), 'denial audit stores the attempted hash, not payload contents');
  assert.equal(denialAudits[1].after_json.includes('harga khusus'), false, 'denial audit must not embed payload contents');
});

test('validateApprovalForConsumption persists a bound one-use validation marker and refuses caller transactions', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);

  assert.doesNotThrow(() => validateApprovalForConsumption(db, input));
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'approved', 'preflight must not consume');
  assert.equal(row.wrong_attempts, 0, 'preflight with correct code must not increment');
  assert.equal(row.consumed_at, null, 'validation is not consumption');
  assert.equal(row.consumed_by, null, 'validation must not masquerade as consumption metadata');
  assert.equal(row.consumed_session_id, null, 'validation must not masquerade as consumption session metadata');
  assert.notEqual(row.consume_idempotency_key, null, 'actor-bound validation marker is persisted before the business transaction');
  assert.notEqual(row.consume_idempotency_key, input.idempotencyKey, 'the pre-consume marker is distinguishable from the final idempotency record');

  const validationAudits = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_validated');
  assert.equal(validationAudits.length, 1, 'successful validation writes exactly one success audit');
  assert.equal(validationAudits[0].outcome, 'success');
  assert.ok(validationAudits[0].after_json.includes(requested.payloadHash), 'validation audit binds the exact payload hash');

  db.exec('BEGIN IMMEDIATE');
  assert.throws(() => validateApprovalForConsumption(db, input), /transaction/);
  db.exec('ROLLBACK');
});

test('consume inside a business transaction requires committed preflight proof before any code comparison', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);

  assert.throws(
    () => transacted(db, () => {
      consumeApproval(db, input);
    }),
    /validation|preflight/,
    'even the correct code cannot consume inside a business transaction without preflight proof',
  );
  assert.equal(approvalRow(db, requested.id).status, 'approved');
  assert.equal(approvalRow(db, requested.id).consumed_at, null);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 0);

  const wrongCode = decided.code === '000000' ? '000001' : '000000';
  assert.throws(
    () => transacted(db, () => {
      consumeApproval(db, { ...input, code: wrongCode, idempotencyKey: 'unvalidated-guess' });
    }),
    /validation|preflight/,
    'an unvalidated wrong-code guess must be rejected before it can act as an oracle',
  );
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 0, 'unvalidated in-transaction guesses never reach code comparison');
});

test('validation marker is actor key and payload bound and consume denial is audited', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const otherCashier = seedCashier(db, '-2');
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);

  const mismatched = { ...input, actor: otherCashier, idempotencyKey: 'different-consume-key' };
  transacted(db, () => {
    assert.throws(() => consumeApproval(db, mismatched), /validation|preflight/);
  });
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'approved', 'a mismatched validation marker must not consume');
  assert.equal(row.consumed_at, null);

  const denials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(denials.length, 1, 'the consume denial is audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'approval consumption validation missing');
  assert.equal(denials[0].actor_user_id, otherCashier.userId);
});

test('one preflight cannot consume twice even when the first consume used the valid proof', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);

  transacted(db, () => {
    consumeApproval(db, input);
  });
  assert.equal(approvalRow(db, requested.id).status, 'consumed');

  transacted(db, () => {
    assert.throws(() => consumeApproval(db, input), /already consumed|validation|preflight/);
  });
  assert.equal(
    approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consumed').length,
    1,
    'the validation proof cannot produce a second consumed audit or state transition',
  );
});

/**
 * Race-honest exactly-once consume coverage. node:sqlite DatabaseSync is fully
 * synchronous inside one process, so two connections cannot truly interleave
 * inside a single statement batch and no in-process test can produce a genuine
 * concurrent race. The strongest honest interleaving is the dangerous one: both
 * actors complete preflight validation — each holding a valid proof — BEFORE
 * either consume starts. Exactly one consume may succeed; the loser must be
 * denied, audited, and leave no second state transition. Both preflight
 * orderings (so each actor wins in turn) and both consume orderings are
 * exercised, with the exact per-ordering failure mode, denial attribution, and
 * persisted winner pinned so the invariant cannot pass by test luck.
 */
test('two actors passing preflight before either consumes produce exactly one consume in both orderings', () => {
  // The persisted validation marker is actor-bound and single-slot: the later
  // preflight overwrites the earlier one, so the LAST preflighter always holds
  // the winning proof regardless of consume order. Both preflight orderings
  // (so both actors win in turn) and both consume orderings are exercised,
  // and the loser's exact failure mode is pinned per ordering: consuming
  // first it fails the marker check; consuming after the winner it hits the
  // already-consumed guard. The atomic conditional UPDATE is the final
  // defense-in-depth gate behind these serialized checks.
  for (const lastPreflighter of ['a', 'b'] as const) {
    for (const winnerConsumesFirst of [true, false]) {
      const db = openDb();
      const cashierA = seedCashier(db, '-a');
      const cashierB = seedCashier(db, '-b');
      const owner = seedOwner(db);
      const { requested, decided } = requestAndApprove(db, cashierA, owner);
      const inputA = consumeInputFor(requested.id, decided.code, cashierA, { idempotencyKey: `race-a-${requested.id}` });
      const inputB = consumeInputFor(requested.id, decided.code, cashierB, { idempotencyKey: `race-b-${requested.id}` });

      // Both actors pass preflight validation before either consume begins,
      // with the requested actor preflighting last so it holds the live proof.
      const inputs = { a: inputA, b: inputB };
      const actors = { a: cashierA, b: cashierB };
      const loserKey = lastPreflighter === 'a' ? 'b' : 'a';
      const firstPreflight = lastPreflighter === 'a' ? inputB : inputA;
      validateApprovalForConsumption(db, firstPreflight);
      validateApprovalForConsumption(db, inputs[lastPreflighter]);

      const winner = inputs[lastPreflighter];
      const loser = inputs[loserKey];
      const order = winnerConsumesFirst ? [winner, loser] : [loser, winner];
      const errors = new Map<unknown, unknown>();
      for (const input of order) {
        transacted(db, () => {
          try {
            consumeApproval(db, input);
          } catch (error) {
            errors.set(input, error);
          }
        });
      }

      assert.equal(errors.has(winner), false, `the last preflighter must win (winnerConsumesFirst=${String(winnerConsumesFirst)})`);
      assert.equal(errors.has(loser), true, 'the loser consume must fail');
      const expectedReason = winnerConsumesFirst ? 'approval already consumed' : 'approval consumption validation missing';
      assert.match(String((errors.get(loser) as Error).message), new RegExp(expectedReason), 'the loser failure mode is pinned to the consume ordering');

      const row = approvalRow(db, requested.id);
      assert.equal(row.status, 'consumed');
      assert.equal(row.consumed_by, actors[lastPreflighter].userId, 'the persisted winner must be the last preflighter');
      assert.equal(
        approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consumed').length,
        1,
        'the race must produce exactly one consumed audit transition',
      );
      const denials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied');
      assert.equal(denials.length, 1, 'exactly one consume denial is audited for the loser');
      assert.equal(denials[0].outcome, 'denied');
      assert.equal(denials[0].actor_user_id, actors[loserKey].userId, 'the denial must be attributed to the losing actor');
      assert.equal(denials[0].reason, expectedReason);
    }
  }
});

test('consume idempotency key conflict is rejected with exactly one denial audit', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const first = requestAndApprove(db, cashier, owner);
  consumeApproval(db, consumeInputFor(first.requested.id, first.decided.code, cashier, { idempotencyKey: 'shared-consume-key' }));

  const second = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(second.requested.id, second.decided.code, cashier, { idempotencyKey: 'shared-consume-key' });
  validateApprovalForConsumption(db, input);
  transacted(db, () => {
    assert.throws(() => consumeApproval(db, input), /idempotency/i);
  });
  assert.equal(approvalRow(db, second.requested.id).status, 'approved', 'idempotency conflict must not consume');
  const denials = approvalAuditRows(db, second.requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(denials.length, 1, 'idempotency conflict is audited exactly once');
  assert.equal(denials[0].outcome, 'denied');
  assert.equal(denials[0].reason, 'consume idempotency key conflict');
});

test('validation proof consumption rolls back with the business transaction so exact retry can use the persisted proof', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);

  assert.throws(() => transacted(db, () => {
    consumeApproval(db, input);
    throw new Error('business posting failed');
  }), /business posting failed/);
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'the rolled-back posting did not consume the approval');

  transacted(db, () => {
    consumeApproval(db, input);
  });
  assert.equal(
    approvalRow(db, requested.id).status,
    'consumed',
    'because the first consume rolled back, the still-valid persisted proof may authorize the exact retry without a new preflight',
  );
});

test('failed consume proof invalidation rolls back when the caller transaction rolls back', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);
  const wrongCode = decided.code === '000000' ? '000001' : '000000';

  assert.throws(() => transacted(db, () => {
    assert.throws(() => consumeApproval(db, { ...input, code: wrongCode }), /invalid approval code/);
    throw new Error('business rollback');
  }), /business rollback/);
  assert.equal(approvalRow(db, requested.id).status, 'approved');

  transacted(db, () => {
    consumeApproval(db, input);
  });
  assert.equal(
    approvalRow(db, requested.id).status,
    'consumed',
    'proof invalidation is part of the caller transaction and rolls back with it',
  );
});

test('failed consume invalidates its validation proof when the caller keeps the transaction', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);
  const wrongCode = decided.code === '000000' ? '000001' : '000000';

  transacted(db, () => {
    assert.throws(() => consumeApproval(db, { ...input, code: wrongCode }), /invalid approval code/);
  });
  transacted(db, () => {
    assert.throws(() => consumeApproval(db, input), /validation|preflight/, 'the failed consume must consume its validation proof');
  });
  assert.equal(approvalRow(db, requested.id).status, 'approved');
  assert.equal(approvalRow(db, requested.id).consumed_at, null);
});

test('wrong-code preflight increments survive rolled-back business work while in-transaction guesses stay uncounted', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const wrongCode = decided.code === '111111' ? '111112' : '111111';
  const wrongInput = consumeInputFor(requested.id, wrongCode, cashier);

  assert.throws(() => validateApprovalForConsumption(db, wrongInput), /invalid approval code/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 1);

  assert.throws(() => transacted(db, () => {
    db.prepare("INSERT INTO items(id, sku, name, price) VALUES (902, 'RB2', 'rolled back', 100)").run();
    throw new Error('business rollback');
  }), /business rollback/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 1, 'the independent preflight increment is unaffected by business rollback');
  assert.equal(countWhere(db, 'items', 'id = 902'), 0);

  assert.throws(() => transacted(db, () => {
    consumeApproval(db, { ...wrongInput, idempotencyKey: 'unvalidated-in-transaction' });
  }), /validation|preflight/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 1, 'the bypass path is closed rather than silently unaudited');
});

test('max wrong attempts clamps configured ten to the owner maximum five and never resurrects a lock', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  db.prepare('UPDATE approvals SET wrong_attempts = 5 WHERE id = ?').run(requested.id);
  db.prepare("UPDATE auth_config SET value_json = '10' WHERE key = 'approval.maxWrongAttempts'").run();

  assert.throws(
    () => validateApprovalForConsumption(db, consumeInputFor(requested.id, decided.code, cashier)),
    /locked/,
    'configuring ten must resolve no higher than the owner-fixed maximum of five',
  );
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 5, 'locked attempt count is not extended');
});

test('validate denial paths write exactly one denied audit with the probing reason', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const noRole = seedActor(db, { userId: 'norole', username: 'norole', roleKey: null });
  const { requested, decided } = requestAndApprove(db, cashier, owner);

  const denialRows = () => approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.throws(() => validateApprovalForConsumption(db, consumeInputFor(requested.id, decided.code, noRole)), /access denied/);
  assert.equal(denialRows().filter((r) => r.reason === 'access denied').length, 1);
  assert.equal(denialRows().at(-1)?.outcome, 'denied');

  assert.throws(
    () => validateApprovalForConsumption(db, { ...consumeInputFor(requested.id, decided.code, cashier), actionType: 'inventory.adjust.create' }),
    /action type/,
  );
  assert.equal(denialRows().filter((r) => r.reason === 'approval action type mismatch').length, 1);

  db.prepare('UPDATE approvals SET wrong_attempts = 5 WHERE id = ?').run(requested.id);
  assert.throws(() => validateApprovalForConsumption(db, consumeInputFor(requested.id, decided.code, cashier)), /locked/);
  assert.equal(denialRows().filter((r) => r.reason === 'approval code locked').length, 1);

  const expiredPair = requestAndApprove(db, cashier, owner);
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), expiredPair.requested.id);
  assert.throws(
    () => validateApprovalForConsumption(db, consumeInputFor(expiredPair.requested.id, expiredPair.decided.code, cashier)),
    /expired/,
  );
  const expiredDenials = approvalAuditRows(db, expiredPair.requested.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(expiredDenials.length, 1, 'expired validation denial is audited exactly once');
  assert.equal(expiredDenials[0].outcome, 'denied');
  assert.equal(expiredDenials[0].reason, 'approval expired');
});

test('consume inside business transaction rolls back with business failure and commits with success', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  const first = requestAndApprove(db, cashier, owner);
  const firstInput = consumeInputFor(first.requested.id, first.decided.code, cashier);
  validateApprovalForConsumption(db, firstInput);
  assert.throws(() => transacted(db, () => {
    consumeApproval(db, firstInput);
    db.prepare("INSERT INTO items(id, sku, name, price) VALUES (900, 'RB1', 'rollback item', 100)").run();
    throw new Error('business posting failed');
  }), /business posting failed/);
  const rolledBack = approvalRow(db, first.requested.id);
  assert.equal(rolledBack.status, 'approved', 'failed business transaction must leave approval consumable');
  assert.equal(rolledBack.consumed_at, null);
  assert.equal(
    approvalAuditRows(db, first.requested.id).filter((r) => r.action === 'approval.consumed').length,
    0,
    'consume audit must roll back with the business transaction',
  );
  assert.equal(countWhere(db, 'items', 'id = 900'), 0);

  const second = requestAndApprove(db, cashier, owner);
  const secondInput = consumeInputFor(second.requested.id, second.decided.code, cashier);
  validateApprovalForConsumption(db, secondInput);
  transacted(db, () => {
    consumeApproval(db, secondInput);
    db.prepare("INSERT INTO items(id, sku, name, price) VALUES (901, 'OK1', 'committed item', 100)").run();
  });
  assert.equal(approvalRow(db, second.requested.id).status, 'consumed');
  assert.equal(countWhere(db, 'items', 'id = 901'), 1);
  assert.equal(
    approvalAuditRows(db, second.requested.id).filter((r) => r.action === 'approval.consumed').length,
    1,
    'consume and audit commit together',
  );
});

test('consume retry after business rollback still works with the same exact input', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);

  validateApprovalForConsumption(db, input);
  assert.throws(() => transacted(db, () => {
    consumeApproval(db, input);
    throw new Error('posting failure');
  }), /posting failure/);
  assert.equal(approvalRow(db, requested.id).status, 'approved');

  validateApprovalForConsumption(db, input);
  const consumed = consumeApproval(db, input);
  assert.equal(consumed.status, 'consumed', 'exact retry after rollback is allowed after a fresh preflight within expiry');
});

test('audit write failure rolls back the approval state change atomically', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  db.exec(`CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END`);
  assert.throws(() => requestApproval(db, cashier, saleRequestInput()), /forced failure/);
  assert.equal(countApprovals(db), 0, 'request must not exist when its audit fails');

  db.exec('DROP TRIGGER reject_audit_test');
  const requestedForDecide = requestApproval(db, cashier, saleRequestInput());
  db.exec(`CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END`);
  assert.throws(() => decideApproval(db, owner, requestedForDecide.id, 'approve', 'ok'), /forced failure/);
  db.exec('DROP TRIGGER reject_audit_test');
  const undecidedRow = approvalRow(db, requestedForDecide.id);
  assert.equal(undecidedRow.status, 'pending', 'decision state change must roll back when its audit fails');
  assert.equal(undecidedRow.code_hash, null, 'no code material may persist when the decision audit fails');

  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const input = consumeInputFor(requested.id, decided.code, cashier);
  validateApprovalForConsumption(db, input);
  db.exec(`CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END`);
  assert.throws(() => transacted(db, () => {
    consumeApproval(db, input);
  }), /forced failure/);
  db.exec('DROP TRIGGER reject_audit_test');
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'approved', 'consume state change must roll back when its audit fails');
  assert.equal(row.consumed_at, null);
});

test('consume validates actor session, action type, input shape, and allows non-requester cashier with exact payload', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const otherCashier = seedCashier(db, '-2');
  const owner = seedOwner(db);
  const noRole = seedActor(db, { userId: 'norole', username: 'norole', roleKey: null });
  const { requested, decided } = requestAndApprove(db, cashier, owner);

  assert.throws(
    () => consumeApproval(db, consumeInputFor(requested.id, decided.code, noRole)),
    /access denied/,
    'actor without valid capability context cannot consume',
  );
  assert.throws(
    () => consumeApproval(db, { ...consumeInputFor(requested.id, decided.code, cashier), actionType: 'inventory.adjust.create' }),
    /action type/,
  );
  assert.equal(approvalRow(db, requested.id).status, 'approved', 'rejected consume attempts leave the approval consumable');
  assert.ok(otherCashier.userId !== cashier.userId);
});

test('non-requester cashier can consume the exact transaction and pin sessions can consume', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const otherCashier = seedCashier(db, '-2');
  const pinCashier = seedActor(db, {
    userId: 'pin-cashier',
    username: 'pincashier',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
    credentialKind: 'pin',
  });
  const owner = seedOwner(db);

  const first = requestAndApprove(db, cashier, owner);
  const consumedByOther = consumeApproval(db, consumeInputFor(first.requested.id, first.decided.code, otherCashier, {
    idempotencyKey: 'consume-other-cashier',
  }));
  assert.equal(consumedByOther.status, 'consumed', 'approval binds the exact transaction, not the requester identity');

  const second = requestAndApprove(db, cashier, owner);
  const consumedByPin = consumeApproval(db, consumeInputFor(second.requested.id, second.decided.code, pinCashier, {
    idempotencyKey: 'consume-pin-cashier',
  }));
  assert.equal(consumedByPin.status, 'consumed', 'PIN-scope cashier sessions can consume counter approvals');
});

test('consume input validation rejects malformed input before touching state', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const base = consumeInputFor(requested.id, decided.code, cashier);

  assert.throws(() => consumeApproval(db, { ...base, approvalId: '' }), /approval id/i);
  assert.throws(() => consumeApproval(db, { ...base, code: undefined }), /code/);
  assert.throws(() => consumeApproval(db, { ...base, idempotencyKey: '' }), /idempotency/);
  assert.throws(() => consumeApproval(db, { ...base, approvalId: 'apr-missing' }), /not found/);
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 0);
  assert.equal(approvalRow(db, requested.id).status, 'approved');
});

test('validate and consume enforce string length caps before any write and accept exact boundaries', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const base = consumeInputFor(requested.id, decided.code, cashier);
  const auditCountBefore = auditRows(db).length;
  const overCapIdentifier = 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1);
  const cases: Array<{ name: string; overrides: Record<string, unknown>; error: RegExp }> = [
    { name: 'approval id', overrides: { approvalId: overCapIdentifier }, error: /approval id.*at most 128/ },
    { name: 'action type', overrides: { actionType: overCapIdentifier }, error: /action type.*at most 128/ },
    { name: 'idempotency key', overrides: { idempotencyKey: overCapIdentifier }, error: /idempotency key.*at most 128/ },
    { name: 'actor user id', overrides: { actor: { ...cashier, userId: overCapIdentifier } }, error: /actor user id.*at most 128/ },
    { name: 'actor session id', overrides: { actor: { ...cashier, sessionId: overCapIdentifier } }, error: /actor session id.*at most 128/ },
    { name: 'actor device id', overrides: { actor: { ...cashier, deviceId: overCapIdentifier } }, error: /actor device id.*at most 128/ },
  ];

  for (const { name, overrides, error } of cases) {
    const input = { ...base, ...overrides } as Parameters<typeof validateApprovalForConsumption>[1];
    assert.throws(() => validateApprovalForConsumption(db, input), error, `validate must reject oversized ${name} before writes`);
    assert.throws(() => consumeApproval(db, input), error, `consume must reject oversized ${name} before writes`);
  }
  assert.equal(auditRows(db).length, auditCountBefore, 'over-cap validate/consume input writes no audit');
  const unchanged = approvalRow(db, requested.id);
  assert.equal(unchanged.status, 'approved');
  assert.equal(unchanged.wrong_attempts, 0, 'over-cap input is rejected before wrong-attempt mutation');
  assert.equal(unchanged.consume_idempotency_key, null, 'over-cap input is rejected before marker/idempotency storage');

  assert.throws(
    () => validateApprovalForConsumption(db, { ...base, approvalId: 'a'.repeat(IDENTIFIER_MAX_LENGTH) }),
    /not found/,
    'exactly-at-cap approval id passes consume shape validation',
  );
  assert.throws(
    () => validateApprovalForConsumption(db, { ...base, actionType: 'a'.repeat(IDENTIFIER_MAX_LENGTH) }),
    /action type mismatch/,
    'exactly-at-cap action type passes consume shape validation',
  );

  const validSnapshotKey = 'snapshot-consume-key';
  let idempotencyKeyReads = 0;
  const mutableIdempotencyKeyInput = {
    ...base,
    get idempotencyKey() {
      idempotencyKeyReads += 1;
      return idempotencyKeyReads <= 3 ? validSnapshotKey : overCapIdentifier;
    },
  };
  validateApprovalForConsumption(db, mutableIdempotencyKeyInput);
  const snapshotKeyDigest = createHash('sha256').update(validSnapshotKey, 'utf8').digest('hex');
  const markerAfterValidate = String(approvalRow(db, requested.id).consume_idempotency_key);
  assert.ok(
    markerAfterValidate.startsWith('approval-validation:v1:') && markerAfterValidate.includes(`:${snapshotKeyDigest}:`),
    'the single validated idempotency-key snapshot is the value bound into the persisted validation proof',
  );

  const boundaryKey = 'k'.repeat(IDENTIFIER_MAX_LENGTH);
  const boundaryInput = { ...base, idempotencyKey: boundaryKey };
  validateApprovalForConsumption(db, boundaryInput);
  transacted(db, () => {
    consumeApproval(db, boundaryInput);
  });
  const consumedRow = approvalRow(db, requested.id);
  assert.equal(consumedRow.status, 'consumed', 'exactly-at-cap idempotency key is accepted');
  assert.equal(consumedRow.consume_idempotency_key, boundaryKey);
  assert.ok(
    approvalAuditRows(db, requested.id).some((row) => row.action === 'approval.consumed'),
    'the exactly-at-cap consume is audited after passing validation',
  );
  for (const row of approvalAuditRows(db, requested.id)) {
    assert.equal(row.correlation_id, null, 'consume audit events must never persist caller-key correlation material');
  }
});

// ---------------------------------------------------------------------------
// state machine: cancel, revoke, expire
// ---------------------------------------------------------------------------

test('requester can cancel own pending request and cancellation is audited', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const otherCashier = seedCashier(db, '-2');
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());

  assert.throws(() => cancelApproval(db, otherCashier, requested.id), /requester|access denied/);
  cancelApproval(db, cashier, requested.id);
  assert.equal(approvalRow(db, requested.id).status, 'cancelled');
  assert.deepEqual(
    approvalAuditRows(db, requested.id).map((r) => r.action),
    ['approval.requested', 'approval.cancel_denied', 'approval.cancelled'],
  );
  const cancelDenials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.cancel_denied');
  assert.equal(cancelDenials.length, 1, 'unauthorized cancel probing must be audited exactly once');
  assert.equal(cancelDenials[0].outcome, 'denied');
  assert.equal(cancelDenials[0].reason, 'only the requester can cancel this approval');
  assert.equal(cancelDenials[0].actor_user_id, otherCashier.userId);

  assert.throws(() => cancelApproval(db, cashier, requested.id), /pending/, 'cancel is terminal and cannot repeat');
  assert.throws(() => decideApproval(db, owner, requested.id, 'approve', 'too late'), /pending/);
});

test('cancel of approved approval is illegal and revoke requires decide permission', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);

  assert.throws(() => cancelApproval(db, cashier, requested.id), /pending/, 'approved approvals cannot be cancelled');
  assert.throws(() => revokeApproval(db, cashier, requested.id, 'cashier tries'), /not found/, 'without decide scope the revoke target is externally invisible');

  revokeApproval(db, owner, requested.id, 'transaksi dibatalkan pelanggan');
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'revoked');
  assert.equal(row.revoked_by, owner.userId);
  assert.equal(row.revoke_reason, 'transaksi dibatalkan pelanggan');
  assert.deepEqual(
    approvalAuditRows(db, requested.id).map((r) => r.action),
    ['approval.requested', 'approval.approved', 'approval.cancel_denied', 'approval.revoke_denied', 'approval.revoked'],
  );
  const revokeDenials = approvalAuditRows(db, requested.id).filter((r) => r.action === 'approval.revoke_denied');
  assert.equal(revokeDenials.length, 1, 'unauthorized revoke probing must be audited exactly once');
  assert.equal(revokeDenials[0].outcome, 'denied');
  assert.equal(revokeDenials[0].reason, 'access denied');
  assert.equal(revokeDenials[0].actor_user_id, cashier.userId);
  assert.throws(
    () => consumeApproval(db, consumeInputFor(requested.id, decided.code, cashier)),
    /revoked/,
    'revoked approval cannot be consumed even with correct code',
  );
  assert.throws(() => revokeApproval(db, owner, requested.id, 'again'), /pending|approved/, 'revocation is terminal');
});

test('revoke of consumed approval is illegal', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  consumeApproval(db, consumeInputFor(requested.id, decided.code, cashier));
  assert.throws(() => revokeApproval(db, owner, requested.id, 'too late'), /pending|approved/);
  assert.equal(approvalRow(db, requested.id).status, 'consumed');
});

test('cancel of expired pending approval lazily expires it instead of cancelling', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), requested.id);
  // The row is already past its validity window: the honest lifecycle fact is
  // expiry, never a cancellation of something that no longer exists. Cancelling
  // it would falsify the audit trail with a transition the timeline forbids.
  assert.throws(() => cancelApproval(db, cashier, requested.id), /expired/);
  assert.equal(approvalRow(db, requested.id).status, 'expired', 'expired rows must not transition to cancelled');
  assert.equal(approvalRow(db, requested.id).revoked_at, null);
  assert.deepEqual(
    approvalAuditRows(db, requested.id).map((r) => r.action),
    ['approval.requested', 'approval.expired', 'approval.cancel_denied'],
  );
  const denial = approvalAuditRows(db, requested.id).at(-1);
  assert.equal(denial?.outcome, 'denied');
  assert.equal(denial?.reason, 'approval expired');
});

test('revoke of expired pending or approved approval lazily expires it instead of revoking', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  const pending = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), pending.id);
  assert.throws(() => revokeApproval(db, owner, pending.id, 'too late'), /expired/);
  assert.equal(approvalRow(db, pending.id).status, 'expired', 'expired pending rows must not transition to revoked');
  assert.equal(approvalRow(db, pending.id).revoked_at, null);
  assert.equal(approvalRow(db, pending.id).revoked_by, null);
  assert.deepEqual(
    approvalAuditRows(db, pending.id).map((r) => r.action),
    ['approval.requested', 'approval.expired', 'approval.revoke_denied'],
  );

  const { requested: approved } = requestAndApprove(db, cashier, owner);
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), approved.id);
  assert.throws(() => revokeApproval(db, owner, approved.id, 'too late'), /expired/);
  assert.equal(approvalRow(db, approved.id).status, 'expired', 'expired approved rows must not transition to revoked');
  assert.equal(approvalRow(db, approved.id).revoked_at, null);
  assert.deepEqual(
    approvalAuditRows(db, approved.id).map((r) => r.action),
    ['approval.requested', 'approval.approved', 'approval.expired', 'approval.revoke_denied'],
  );
  const denial = approvalAuditRows(db, approved.id).at(-1);
  assert.equal(denial?.outcome, 'denied');
  assert.equal(denial?.reason, 'approval expired');
});

test('cancel and revoke of not-yet-expired approvals still transition normally', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  // Control for the lazy-expiry ordering: while the validity window is still
  // open the cancel/revoke transitions remain legal, so the expiry gate only
  // ever engages on rows whose clock has actually run out.
  const pending = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() + 60_000).toISOString(), pending.id);
  cancelApproval(db, cashier, pending.id);
  assert.equal(approvalRow(db, pending.id).status, 'cancelled');

  const second = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() + 60_000).toISOString(), second.id);
  revokeApproval(db, owner, second.id, 'masih berlaku');
  assert.equal(approvalRow(db, second.id).status, 'revoked');
});

test('cancel and revoke enforce string caps before writes and accept exact boundaries', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());
  const auditCountBefore = auditRows(db).length;
  const overCapIdentifier = 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1);

  assert.throws(
    () => cancelApproval(db, cashier, overCapIdentifier),
    /approval id.*at most 128/,
    'cancel must reject an oversized approval id before denial audit storage',
  );
  assert.throws(
    () => revokeApproval(db, owner, overCapIdentifier, 'ok'),
    /approval id.*at most 128/,
    'revoke must reject an oversized approval id before denial audit storage',
  );
  assert.throws(
    () => revokeApproval(db, owner, requested.id, 'x'.repeat(REASON_MAX_LENGTH + 1)),
    /revoke reason.*at most 500/,
    'oversized revoke reasons must be rejected before revocation storage',
  );
  assert.equal(auditRows(db).length, auditCountBefore, 'over-cap cancel/revoke input writes no audit');
  assert.equal(approvalRow(db, requested.id).status, 'pending', 'over-cap cancel/revoke input does not mutate state');

  const exactCapMissingId = 'a'.repeat(IDENTIFIER_MAX_LENGTH);
  assert.throws(() => cancelApproval(db, cashier, exactCapMissingId), /not found/, 'exactly-at-cap cancel id passes shape validation');
  assert.throws(() => revokeApproval(db, owner, exactCapMissingId, 'ok'), /not found/, 'exactly-at-cap revoke id passes shape validation');
  assert.equal(auditRows(db).length, auditCountBefore + 2, 'in-cap missing-id denials remain auditable');

  const exactReason = 'x'.repeat(REASON_MAX_LENGTH);
  revokeApproval(db, owner, requested.id, exactReason);
  const row = approvalRow(db, requested.id);
  assert.equal(row.status, 'revoked', 'exactly-at-cap revoke reason is accepted');
  assert.equal(row.revoke_reason.length, REASON_MAX_LENGTH);
});

test('expireApprovals lazily expires pending and approved approvals exactly at the boundary with audit', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  const pending = requestApproval(db, cashier, saleRequestInput());
  const approvedPair = requestAndApprove(db, cashier, owner);
  const consumedPair = requestAndApprove(db, cashier, owner);
  consumeApproval(db, consumeInputFor(consumedPair.requested.id, consumedPair.decided.code, cashier));

  const pendingExpiry = '2099-01-01T00:00:00.000Z';
  const approvedExpiry = '2099-01-01T00:00:01.000Z';
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(pendingExpiry, pending.id);
  for (const pair of [approvedPair, consumedPair]) {
    db.prepare('UPDATE approvals SET expires_at = ?, code_expires_at = ? WHERE id = ?')
      .run(approvedExpiry, approvedExpiry, pair.requested.id);
  }

  const beforeBoundary = new Date(Date.parse(pendingExpiry) - 1).toISOString();
  assert.equal(expireApprovals(db, beforeBoundary), 0, 'one millisecond before expiry nothing expires');
  assert.equal(approvalRow(db, pending.id).status, 'pending');

  assert.equal(expireApprovals(db, pendingExpiry), 1, 'exactly at expiry time the approval is expired');
  assert.equal(approvalRow(db, pending.id).status, 'expired');

  assert.equal(expireApprovals(db, approvedExpiry), 1);
  assert.equal(approvalRow(db, approvedPair.requested.id).status, 'expired', 'approved approvals expire too');
  assert.equal(approvalRow(db, consumedPair.requested.id).status, 'consumed', 'consumed approvals never expire');
  assert.equal(expireApprovals(db, approvedExpiry), 0, 'expiry is idempotent');

  const pendingAudits = approvalAuditRows(db, pending.id);
  assert.equal(pendingAudits.at(-1)?.action, 'approval.expired');
  assert.equal(pendingAudits.at(-1)?.actor_user_id, null, 'expiry is a system event');
  const approvedAudits = approvalAuditRows(db, approvedPair.requested.id);
  assert.deepEqual(approvedAudits.map((r) => r.action), ['approval.requested', 'approval.approved', 'approval.expired']);

  assert.throws(
    () => consumeApproval(db, consumeInputFor(approvedPair.requested.id, approvedPair.decided.code, cashier)),
    /expired/,
  );
});

test('expireApprovals expires every due pending and approved row when expiry boundaries collide', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  const pending = requestApproval(db, cashier, saleRequestInput());
  const approvedPair = requestAndApprove(db, cashier, owner);
  const consumedPair = requestAndApprove(db, cashier, owner);
  consumeApproval(db, consumeInputFor(consumedPair.requested.id, consumedPair.decided.code, cashier));

  const collisionExpiry = '2099-01-01T00:00:00.000Z';
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(collisionExpiry, pending.id);
  db.prepare('UPDATE approvals SET expires_at = ?, code_expires_at = ? WHERE id = ?')
    .run(collisionExpiry, collisionExpiry, approvedPair.requested.id);
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(collisionExpiry, consumedPair.requested.id);

  const beforeBoundary = new Date(Date.parse(collisionExpiry) - 1).toISOString();
  assert.equal(expireApprovals(db, beforeBoundary), 0, 'one millisecond before the shared boundary nothing expires');
  assert.equal(expireApprovals(db, collisionExpiry), 2, 'a shared boundary expires every due pending and approved row');
  assert.equal(approvalRow(db, pending.id).status, 'expired');
  assert.equal(approvalRow(db, approvedPair.requested.id).status, 'expired');
  assert.equal(approvalRow(db, consumedPair.requested.id).status, 'consumed', 'a due consumed row is still never expired');
  assert.equal(expireApprovals(db, collisionExpiry), 0, 'collision expiry is idempotent');

  for (const approvalId of [pending.id, approvedPair.requested.id]) {
    const expiryAudits = approvalAuditRows(db, approvalId).filter((row) => row.action === 'approval.expired');
    assert.equal(expiryAudits.length, 1, 'each expired row has exactly one expiry audit');
    assert.equal(expiryAudits[0].actor_user_id, null, 'collision expiry remains a system event');
  }
});

test('consume and preflight reject pending and rejected approvals without side effects', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);

  const pending = requestApproval(db, cashier, saleRequestInput());
  assert.throws(
    () => consumeApproval(db, consumeInputFor(pending.id, '123456', cashier)),
    /pending/,
    'pending approval has no usable code and cannot be consumed',
  );
  assert.equal(approvalRow(db, pending.id).status, 'pending');
  assert.equal(approvalRow(db, pending.id).wrong_attempts, 0, 'no code exists so no attempt is counted');
  const pendingDenials = approvalAuditRows(db, pending.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(pendingDenials.length, 1, 'the pending consume denial is audited even though it is not a code guess');
  assert.equal(pendingDenials[0].outcome, 'denied');

  const rejected = requestApproval(db, cashier, saleRequestInput());
  decideApproval(db, owner, rejected.id, 'reject', 'tidak bisa');
  assert.throws(
    () => validateApprovalForConsumption(db, consumeInputFor(rejected.id, '123456', cashier)),
    /rejected/,
  );
  assert.equal(
    approvalAuditRows(db, rejected.id).filter((r) => r.action === 'approval.consume_denied').length,
    1,
    'the validate rejection writes exactly one audit',
  );
  assert.throws(
    () => consumeApproval(db, consumeInputFor(rejected.id, '123456', cashier)),
    /rejected/,
  );
  assert.equal(approvalRow(db, rejected.id).wrong_attempts, 0);
  const rejectedDenials = approvalAuditRows(db, rejected.id).filter((r) => r.action === 'approval.consume_denied');
  assert.equal(rejectedDenials.length, 2, 'the separate validate and consume rejections are each audited exactly once');
  assert.ok(rejectedDenials.every((r) => r.outcome === 'denied' && typeof r.reason === 'string' && r.reason.includes('rejected')));
});

test('wrong attempt on expired approval fails as expired without counting', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested } = requestAndApprove(db, cashier, owner);
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), requested.id);
  assert.throws(
    () => validateApprovalForConsumption(db, consumeInputFor(requested.id, '000000', cashier)),
    /expired/,
  );
  assert.equal(approvalRow(db, requested.id).wrong_attempts, 0);
});

test('expireApprovals validates nowIso and is a no-op when nothing is expired', () => {
  const db = openDb();
  assert.throws(() => expireApprovals(db, 'not-a-date'), /date/i);
  assert.doesNotThrow(() => expireApprovals(db));
  assert.equal(expireApprovals(db), 0);
});

// ---------------------------------------------------------------------------
// Task 11 queue/detail read models
// ---------------------------------------------------------------------------

function allowPermissions(db: DatabaseSync, actor: ActorContext, permissions: readonly string[]): void {
  for (const permission of permissions) {
    db.prepare(`
      INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
      VALUES (?, ?, 'allow', 'approval queue test fixture', ?)
    `).run(actor.userId, permission, actor.userId);
  }
}

test('approval queue contains only actions and locations the reader can decide with decision context', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const first = requestApproval(db, cashier, { ...saleRequestInput(), reason: 'harga khusus' });
  const branchPayload = { ...SALE_PAYLOAD, locationId: 2, cashSessionId: 11 };
  const second = requestApproval(db, cashier, {
    actionType: 'sale.price_override',
    payload: branchPayload,
    reason: 'harga khusus cabang',
  });

  const ownerQueue = listApprovalQueue(db, owner, { status: 'pending' });
  assert.deepEqual(ownerQueue.map((approval) => approval.id).sort(), [first.id, second.id].sort());
  const ownerFirst = ownerQueue.find((approval) => approval.id === first.id);
  assert.ok(ownerFirst);
  assert.equal(ownerFirst.payloadSummary.reason, 'harga khusus');
  assert.equal(ownerFirst.requesterUserId, cashier.userId);
  assert.equal(ownerFirst.requesterDeviceId, cashier.deviceId);
  assert.equal(ownerFirst.requesterLocationId, cashier.locationId);
  assert.equal(typeof ownerFirst.expiresAt, 'string');
  assert.equal(Object.prototype.hasOwnProperty.call(ownerFirst, 'code'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ownerFirst, 'codeHash'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ownerFirst, 'codeSalt'), false);

  const scopedApprover = seedActor(db, {
    userId: 'scoped-approver',
    username: 'scoped-approver',
    roleKey: null,
    deviceType: 'backoffice',
    locationId: 1,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  allowPermissions(db, scopedApprover, ['approval.read', 'approval.decide.sale.price_override']);
  const scopedQueue = listApprovalQueue(db, scopedApprover, { status: 'pending' });
  assert.deepEqual(scopedQueue.map((approval) => approval.id), [first.id], 'location-scoped approver must not see branch approval work');
  assert.equal(scopedQueue[0].payloadSnapshot.locationId, 1);

  const admin = seedActor(db, { userId: 'admin-reader', username: 'admin-reader', roleKey: 'admin' });
  assert.deepEqual(listApprovalQueue(db, admin, { status: 'pending' }), [], 'approval.read alone is visibility, not decide authority');
  assert.throws(() => listApprovalQueue(db, cashier, { status: 'pending' }), /access denied/, 'cashier has no approval.read');
  assert.throws(() => listApprovalQueue(db, owner, { status: 'bogus' as never }), /status/i);
  assert.throws(() => listApprovalQueue(db, owner, null as never), /filter/i);
});

test('approval detail exposes lifecycle metadata but never the plaintext code after decision', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const requested = requestApproval(db, cashier, saleRequestInput());

  const pendingDetail = readApprovalDetail(db, owner, requested.id);
  assert.equal(pendingDetail.id, requested.id, 'owner/full-scope decide authority keeps detail visibility');
  assert.equal(pendingDetail.status, 'pending');
  assert.equal(pendingDetail.requestReason, 'harga khusus pelanggan lama');
  assert.equal(pendingDetail.requesterDeviceId, cashier.deviceId);

  const decided = decideApproval(db, owner, requested.id, 'approve', 'layak disetujui');
  assert.match(decided.code ?? '', /^\d{6}$/);
  const detail = readApprovalDetail(db, owner, requested.id);
  assert.equal(detail.status, 'approved');
  assert.equal(detail.approverUserId, owner.userId);
  assert.equal(detail.approverDeviceId, owner.deviceId);
  assert.equal(detail.decisionReason, 'layak disetujui');
  assert.equal(typeof detail.decidedAt, 'string');
  assert.equal(typeof detail.codeExpiresAt, 'string');
  assert.equal(Object.prototype.hasOwnProperty.call(detail, 'code'), false);
  assert.equal(Object.values(detail).includes(decided.code), false, 'plaintext code must not be re-readable as a value');
  assert.throws(() => readApprovalDetail(db, cashier, requested.id), /access denied/);
  assert.throws(() => readApprovalDetail(db, owner, `${requested.id}-missing`), /not found/);
});

test('approval queue lazily expires rows before applying the status filter', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const expired = requestApproval(db, cashier, saleRequestInput());
  const live = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), expired.id);

  assert.deepEqual(listApprovalQueue(db, owner, { status: 'pending' }).map((approval) => approval.id), [live.id]);
  assert.deepEqual(listApprovalQueue(db, owner, { status: 'expired' }).map((approval) => approval.id), [expired.id]);
  assert.equal(approvalRow(db, expired.id).status, 'expired');
  assert.equal(approvalAuditRows(db, expired.id).some((row) => row.action === 'approval.expired'), true);
});


test('approval detail uses the same decide action and location scope as the queue with uniform missing-object semantics', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const local = requestApproval(db, cashier, saleRequestInput());
  const branch = requestApproval(db, cashier, {
    actionType: 'sale.price_override',
    payload: { ...SALE_PAYLOAD, locationId: 2, cashSessionId: 11 },
    reason: 'cabang',
  });

  const scoped = seedActor(db, {
    userId: 'detail-scoped-approver',
    username: 'detail-scoped-approver',
    roleKey: null,
    deviceType: 'backoffice',
    locationId: null,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  allowPermissions(db, scoped, ['approval.read', 'approval.decide.sale.price_override']);
  assert.equal(readApprovalDetail(db, scoped, local.id).id, local.id, 'in-scope decide authority can read detail');
  assert.throws(() => readApprovalDetail(db, scoped, branch.id), /not found/, 'out-of-scope detail must be indistinguishable from missing');
  assert.throws(() => readApprovalDetail(db, scoped, `${branch.id}-missing`), /not found/);
  db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), branch.id);
  assert.throws(() => readApprovalDetail(db, scoped, branch.id), /not found/, 'expiry must remain invisible for out-of-scope detail probes');
  assert.equal(approvalRow(db, branch.id).status, 'pending', 'out-of-scope detail probes must not run lazy expiry');

  const adminReadOnly = seedActor(db, { userId: 'detail-read-only', username: 'detail-read-only', roleKey: 'admin' });
  assert.throws(() => readApprovalDetail(db, adminReadOnly, local.id), /not found/, 'approval.read without decide scope must not expose full payload detail');
  assert.equal(readApprovalDetail(db, owner, branch.id).id, branch.id, 'owner/full-scope decide authority is unaffected');
});

test('approval consume audit never persists an active code embedded in correlation or idempotency values', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const code = decided.code ?? '';
  assert.match(code, /^\d{6}$/);
  const rollbackKey = `sale-${code}-business-rollback`;
  validateApprovalForConsumption(db, consumeInputFor(requested.id, code, cashier, { idempotencyKey: rollbackKey }));

  // The business posting has not committed, so this code is still active. No
  // raw audit column, payload, read model, or export representation may contain it.
  const rawRows = JSON.stringify(auditRows(db));
  assert.equal(rawRows.includes(code), false, 'raw audit rows must never persist the active code through correlation values');
  const readRows = readAuditEvents(db, owner, { actionPrefix: 'approval.consume' });
  assert.equal(JSON.stringify(readRows).includes(code), false, 'audit readback must not expose the active code');
  const exported = exportAuditEvents(db, owner, { actionPrefix: 'approval.consume' });
  assert.equal(JSON.stringify(exported.rows).includes(code), false, 'audit export must not expose the active code');
  const consumeValidated = approvalAuditRows(db, requested.id).find((row) => row.action === 'approval.consume_validated');
  assert.ok(consumeValidated);
  assert.equal(consumeValidated.correlation_id, null, 'consume validation must not persist any correlation fingerprint while the embedded code is active');
  assert.equal(String(consumeValidated.after_json ?? '').includes('dempotencyKey'), false, 'consume validation must not persist key-derived payload facts');
});

test('approval consume audit persists no code-derived material and brute-force recovery is impossible by absence', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const { requested, decided } = requestAndApprove(db, cashier, owner);
  const code = decided.code ?? '';
  assert.match(code, /^\d{6}$/);
  // A natural caller-side key design embeds the correct approval code in the
  // operational idempotency key. The audit surface must survive exactly this
  // caller behavior: any unkeyed fingerprint of caller-controlled key material
  // is a 1e6 brute-force oracle while the approval remains active, because a
  // wrong-code attempt redacts only the wrong fragment and leaves the embedded
  // correct code inside the hashed input.
  const embeddedKey = `sale-${code}-void-approval`;
  const wrongCode = code === '000000' ? '000001' : '000000';

  // The wrong-code denial commits independently while the approval is active.
  assert.throws(
    () => validateApprovalForConsumption(db, consumeInputFor(requested.id, wrongCode, cashier, { idempotencyKey: embeddedKey })),
    /invalid approval code/,
  );
  // The correct-code validation also commits while no business posting exists yet.
  validateApprovalForConsumption(db, consumeInputFor(requested.id, code, cashier, { idempotencyKey: embeddedKey }));

  // Structural absence: no consume audit event may carry correlation material
  // or key-derived facts in any payload, active or consumed.
  const activeConsumeRows = approvalAuditRows(db, requested.id).filter((row) => String(row.action).startsWith('approval.consume'));
  assert.ok(activeConsumeRows.length >= 2, 'the scenario must produce denial and validated consume audit rows');
  for (const row of activeConsumeRows) {
    assert.equal(row.correlation_id, null, `${row.action} must not persist correlation material derived from caller-controlled keys`);
    assert.equal(String(row.after_json ?? '').includes('dempotencyKey'), false, `${row.action} must not persist key-derived payload facts`);
  }

  // Brute-force impossibility by absence: exhaustively try candidate codes
  // inside the caller's key template against every sha256 fingerprint stored
  // anywhere in audit. No candidate may ever match, because no audit value is
  // derived from caller-controlled key material at all.
  const bruteForceTemplate = (digests: ReadonlySet<string>): string | null => {
    for (let candidate = 0; candidate < 1_000_000; candidate += 1) {
      const candidateCode = String(candidate).padStart(6, '0');
      const template = `sale-${candidateCode}-void-approval`;
      const digest = `sha256:${createHash('sha256').update(`audit-correlation\0${template}`, 'utf8').digest('hex')}`;
      if (digests.has(digest)) return candidateCode;
    }
    return null;
  };
  // Control: the harness recovers a low-numbered embedded code from a raw-key
  // fingerprint in a handful of iterations, proving the oracle is real and the
  // structural absence above — not any weakness of the scan — is what protects
  // the active code.
  const controlCode = '000042';
  const controlDigest = `sha256:${createHash('sha256').update(`audit-correlation\0sale-${controlCode}-void-approval`, 'utf8').digest('hex')}`;
  assert.equal(bruteForceTemplate(new Set([controlDigest])), controlCode, 'the brute-force harness must demonstrate the oracle is real');
  const fingerprintValues = new Set(
    auditRows(db)
      .map((row) => row.correlation_id)
      .filter((value): value is string => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value)),
  );
  const recovered = fingerprintValues.size === 0 ? null : bruteForceTemplate(fingerprintValues);
  assert.equal(recovered, null, 'no audit correlation value may brute-force back to the active approval code');

  // The consumed terminal record commits with the business transaction; even it
  // must carry nothing derived from the code or the caller-controlled key.
  transacted(db, () => {
    consumeApproval(db, consumeInputFor(requested.id, code, cashier, { idempotencyKey: embeddedKey }));
  });
  assert.equal(approvalRow(db, requested.id).status, 'consumed');
  const serializedAudit = JSON.stringify(auditRows(db));
  assert.equal(serializedAudit.includes(code), false, 'no audit representation may contain the code, active or consumed');
  assert.equal(serializedAudit.includes(embeddedKey), false, 'no audit representation may contain the caller key material');
  assert.equal(serializedAudit.includes('dempotencyKeyHash'), false, 'no audit payload may carry key-derived facts');
  for (const row of approvalAuditRows(db, requested.id)) {
    assert.equal(row.correlation_id, null, `${row.action} must never persist correlation material derived from caller-controlled keys`);
  }
  const readBack = readAuditEvents(db, owner, { actionPrefix: 'approval.consume' });
  assert.equal(JSON.stringify(readBack).includes(code), false, 'audit readback must not expose code material');
  const exported = exportAuditEvents(db, owner, { actionPrefix: 'approval.consume' });
  assert.equal(JSON.stringify(exported.rows).includes(code), false, 'audit export must not expose code material');
});

test('approval queue page and lazy expiry work are bounded with deterministic FIFO ordering', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const owner = seedOwner(db);
  const liveIds: string[] = [];
  for (let index = 0; index < 105; index += 1) {
    const requested = requestApproval(db, cashier, { ...saleRequestInput(), reason: `live-${index}` });
    liveIds.push(requested.id);
    db.prepare('UPDATE approvals SET requested_at = ? WHERE id = ?')
      .run(new Date(Date.parse('2030-01-01T00:00:00.000Z') + index * 1000).toISOString(), requested.id);
  }
  for (let index = 0; index < 110; index += 1) {
    const expired = requestApproval(db, cashier, { ...saleRequestInput(), reason: `expired-${index}` });
    db.prepare('UPDATE approvals SET expires_at = ?, requested_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 1000).toISOString(), new Date(Date.parse('2029-01-01T00:00:00.000Z') + index * 1000).toISOString(), expired.id);
  }

  const queue = listApprovalQueue(db, owner, { status: 'pending' });
  assert.equal(queue.length, 100, 'queue read must apply the documented page-size cap');
  assert.deepEqual(queue.map((approval) => approval.id), liveIds.slice(0, 100), 'page must preserve FIFO requested_at ordering');
  for (let index = 1; index < queue.length; index += 1) {
    assert.ok(queue[index - 1].requestedAt < queue[index].requestedAt, 'queue ordering must be consistent');
  }
  const expiryWrites = auditRows(db).filter((row) => row.action === 'approval.expired');
  assert.ok(expiryWrites.length <= 100, `lazy expiry on a read must be batched/bounded, got ${expiryWrites.length}`);
});

test('approval queue excludes non-integer JSON payload location types exactly', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const scopedApprover = seedActor(db, {
    userId: 'json-type-scoped-approver',
    username: 'json-type-scoped-approver',
    roleKey: null,
    deviceType: 'backoffice',
    locationId: null,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  allowPermissions(db, scopedApprover, ['approval.read', 'approval.decide.sale.price_override']);

  // These literals exercise the exact SQLite json_type discrimination matrix:
  // true/false extract as integers 1/0, 1.0 compares numerically equal to 1,
  // and text/object/array shapes must never satisfy location equality either.
  const poisonShapes: Array<[string, string, string, number]> = [
    ['true', 'true', 'true', 1],
    ['real-one', '1.0', 'real', 1],
    ['false', 'false', 'false', 0],
    ['numeric-string', '"1"', 'text', 0],
    ['object', '{"nested":1}', 'object', 0],
    ['array', '[1]', 'array', 0],
    ['null', 'null', 'null', 0],
  ];
  for (const shape of poisonShapes) {
    const [, literal, expectedJsonType, expectedEqualityMatch] = shape;
    const payloadSnapshot = `{"locationId":${literal}}`;
    const semantics = db.prepare(`
      SELECT json_type(?, '$.locationId') AS json_type,
        (json_extract(?, '$.locationId') IN (1)) AS equality_matches
    `).get(payloadSnapshot, payloadSnapshot) as { json_type: string | null; equality_matches: number };
    assert.equal(semantics.json_type, expectedJsonType, `SQLite json_type matrix for ${literal}`);
    assert.equal(Number(semantics.equality_matches), expectedEqualityMatch, `SQLite numeric equality matrix for ${literal}`);
  }
  poisonShapes.forEach(([name, literal], index) => {
    insertRawApprovalRow(db, cashier, {
      id: `json-type-poison-${name}`,
      payloadSnapshot: `{"locationId":${literal}}`,
      requestedAt: new Date(Date.parse('2029-01-01T00:00:00.000Z') + index * 1000).toISOString(),
    });
  });
  insertRawApprovalRow(db, cashier, {
    id: 'json-type-poison-malformed-json',
    payloadSnapshot: 'not-json',
    requestedAt: '2029-01-01T00:00:10.000Z',
  });
  const legitimate = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET requested_at = ? WHERE id = ?')
    .run('2030-01-01T00:00:00.000Z', legitimate.id);

  const queue = listApprovalQueue(db, scopedApprover, { status: 'pending' });
  assert.deepEqual(
    queue.map((approval) => approval.id),
    [legitimate.id],
    'only an exact JSON integer location may satisfy the SQL location prefilter',
  );
});

test('approval queue scan budget cannot be consumed by legacy malformed-location poison shapes', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  const scopedApprover = seedActor(db, {
    userId: 'poison-starvation-scoped-approver',
    username: 'poison-starvation-scoped-approver',
    roleKey: null,
    deviceType: 'backoffice',
    locationId: null,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  allowPermissions(db, scopedApprover, ['approval.read', 'approval.decide.sale.price_override']);

  // Direct insertion simulates rows written before request validation hardened
  // or by any future write-path bug. More than the 500-row scan budget of true
  // rows extract as integer 1 in SQLite; the mixed trailing shapes cover the
  // rest of the bypass matrix even though true alone is the starvation driver.
  const poisonLiterals = [
    ...Array.from({ length: 510 }, () => 'true'),
    '1.0',
    'false',
    '"1"',
    '{"nested":1}',
    '[1]',
    'null',
  ];
  poisonLiterals.forEach((literal, index) => {
    insertRawApprovalRow(db, cashier, {
      id: `starvation-poison-${index}`,
      payloadSnapshot: `{"locationId":${literal}}`,
      requestedAt: new Date(Date.parse('2029-01-01T00:00:00.000Z') + index * 1000).toISOString(),
    });
  });
  const legitimate = requestApproval(db, cashier, saleRequestInput());
  db.prepare('UPDATE approvals SET requested_at = ? WHERE id = ?')
    .run('2030-01-01T00:00:00.000Z', legitimate.id);

  const queue = listApprovalQueue(db, scopedApprover, { status: 'pending' });
  assert.deepEqual(
    queue.map((approval) => approval.id),
    [legitimate.id],
    'malformed-location poison rows must neither fill the page nor consume scan budget ahead of legitimate work',
  );
  assert.equal(
    countWhere(db, 'approvals', "status = 'pending'"),
    poisonLiterals.length + 1,
    'the regression is visibility/scan discrimination, not deletion or expiry of the bypass-shaped rows',
  );
});

test('approval queue scope discrimination cannot be starved by out-of-scope noise volume', () => {
  const db = openDb();
  const cashier = seedCashier(db);
  seedOwner(db);
  // The approver can decide sale.price_override only at location 1.
  const scopedApprover = seedActor(db, {
    userId: 'starvation-scoped-approver',
    username: 'starvation-scoped-approver',
    roleKey: null,
    deviceType: 'backoffice',
    locationId: null,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  allowPermissions(db, scopedApprover, ['approval.read', 'approval.decide.sale.price_override']);

  // Two independent noise classes, each large enough to exhaust the legacy
  // 500-row scan budget on its own, all FIFO-ahead of every in-scope row:
  // location noise the approver cannot access, and action noise at the
  // approver's own location that nobody can decide because the action type
  // has no registered decide permission.
  const noiseRequestedAt = (index: number) => new Date(Date.parse('2029-01-01T00:00:00.000Z') + index * 1000).toISOString();
  let noiseIndex = 0;
  const stampNoise = (id: string) => {
    db.prepare('UPDATE approvals SET requested_at = ? WHERE id = ?').run(noiseRequestedAt(noiseIndex), id);
    noiseIndex += 1;
  };
  // Action noise is stamped FIFO-first so the owner assertion below is strong:
  // if undecidable action rows leaked into a full-scope queue, they would
  // occupy the first page ahead of every decidable row.
  for (let index = 0; index < 550; index += 1) {
    // Unsupported action types are rejected at request time, so this noise is
    // intentionally inserted as legacy/corrupt rows rather than through the
    // hardened request path. The queue must still discriminate it exactly.
    insertRawApprovalRow(db, cashier, {
      id: `action-noise-${index}`,
      actionType: 'sale.void',
      payloadSnapshot: canonicalJson({ ...SALE_PAYLOAD, locationId: 1 }),
      reason: `action-noise-${index}`,
      requestedAt: noiseRequestedAt(noiseIndex),
    });
    noiseIndex += 1;
  }
  for (let index = 0; index < 550; index += 1) {
    const noise = requestApproval(db, cashier, {
      actionType: 'sale.price_override',
      payload: { ...SALE_PAYLOAD, locationId: 2, cashSessionId: 11 },
      reason: `location-noise-${index}`,
    });
    stampNoise(noise.id);
  }

  const inScopeIds: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const requested = requestApproval(db, cashier, { ...saleRequestInput(), reason: `in-scope-${index}` });
    inScopeIds.push(requested.id);
    db.prepare('UPDATE approvals SET requested_at = ? WHERE id = ?')
      .run(new Date(Date.parse('2030-01-01T00:00:00.000Z') + index * 1000).toISOString(), requested.id);
  }

  // The queue contract holds regardless of out-of-scope volume: the approver
  // sees exactly their decide-entitled pending set in FIFO order even though
  // more than a thousand noise rows sit ahead of it in the scan order.
  const queue = listApprovalQueue(db, scopedApprover, { status: 'pending' });
  assert.deepEqual(queue.map((approval) => approval.id), inScopeIds, 'in-scope approvals must not be hidden behind out-of-scope noise');
  for (const row of queue) {
    assert.equal(row.actionType, 'sale.price_override');
    assert.equal(row.payloadSnapshot.locationId, 1);
  }

  // The unfiltered read model agrees: every noise row still exists, so the
  // visibility above is discrimination rather than noise expiry or deletion.
  const pendingCount = countWhere(db, 'approvals', "status = 'pending'");
  assert.equal(pendingCount, 1103, 'noise rows remain pending and merely out of scope');

  // Action-type noise must not leak into anyone's queue, including full-scope
  // owners, because unregistered decide actions are default-deny for everyone.
  const ownerActor = seedActor(db, { userId: 'starvation-owner', username: 'starvation-owner', roleKey: 'owner' });
  const ownerQueue = listApprovalQueue(db, ownerActor, { status: 'pending' });
  assert.equal(ownerQueue.some((approval) => approval.actionType === 'sale.void'), false, 'undecidable action noise must be invisible even to owners');
  assert.equal(ownerQueue.length, 100, 'owner page fills with genuine decide-entitled rows in FIFO order');
  assert.equal(ownerQueue.every((approval) => approval.actionType === 'sale.price_override'), true);
});
