import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decideApproval, listApprovals, listAuditEvents } from '../src/client/approval-audit-api.ts';
import { splitClientHashRoute, visibleModuleHrefs } from '../src/client/auth.ts';
import {
  approvalDecisionPersistedState,
  approvalDecisionSubmission,
  approvalDetailViewModel,
  captureFreshApprovalDecisionResponse,
  retireFreshApprovalDecisionResponse,
  salePriceOverrideDiffView,
} from '../src/client/screens/admin/approval-model.ts';
import {
  auditObjectDrillTarget,
  auditPayloadViewModel,
  emptyAuditFilterDraft,
  serializeAuditFilterDraft,
} from '../src/client/screens/admin/audit-model.ts';
import { focusIdFromSearch } from '../src/client/screens/admin/admin-model.ts';
import type { ApprovalRecord, AuditEventRow, AuthMe } from '../src/client/types.ts';

const SALE_PAYLOAD = {
  actionType: 'sale.price_override',
  locationId: 1,
  cashSessionId: 10,
  lines: [{ itemId: 1, qty: '2', unitPrice: '12000', discountPercent: '0' }],
  payments: [{ channelCode: 'cash', bankId: null, amount: '24000' }],
  listPrices: [{ itemId: 1, unitPrice: '15000' }],
  reason: 'harga khusus pelanggan lama',
};

const SALE_SUMMARY = {
  lines: [{
    itemId: 1,
    qty: 2,
    requestedUnitPrice: 12000,
    listUnitPrice: 15000,
    discountPercent: 0,
    discountMinor: 6000,
  }],
  totalDiscountMinor: 6000,
  currency: 'IDR',
};

function approval(overrides: Partial<ApprovalRecord> = {}): ApprovalRecord {
  return {
    id: 'apr_test',
    actionType: 'sale.price_override',
    status: 'pending',
    payloadHash: 'a'.repeat(64),
    payloadSnapshot: structuredClone(SALE_PAYLOAD),
    payloadSummary: structuredClone(SALE_SUMMARY),
    requesterUserId: 'usr_cashier',
    requesterDeviceId: 'dev_counter',
    requesterLocationId: 1,
    requestReason: 'harga khusus pelanggan lama',
    requestedAt: '2026-01-01T10:00:00.000Z',
    expiresAt: '2026-01-01T10:10:00.000Z',
    approverUserId: null,
    approverDeviceId: null,
    decisionReason: null,
    decidedAt: null,
    codeExpiresAt: null,
    wrongAttempts: 0,
    consumedAt: null,
    consumedBy: null,
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
    ...overrides,
  };
}


function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

function auditRow(overrides: Partial<AuditEventRow> = {}): AuditEventRow {
  return {
    id: 10,
    occurredAt: '2026-01-01T10:00:00.000Z',
    actorUserId: 'usr_owner',
    actorSessionId: 'ses_owner',
    actorDeviceId: 'dev_backoffice',
    locationId: 1,
    isRemote: false,
    action: 'approval.approved',
    objectType: 'approval',
    objectId: 'apr_test',
    outcome: 'success',
    reason: null,
    beforeJson: null,
    afterJson: null,
    approvalId: 'apr_test',
    correlationId: null,
    ...overrides,
  };
}

test('approval detail shows plaintext code only for the exact fresh approve response object', () => {
  const pending = approval();
  assert.equal(approvalDetailViewModel(pending).codeVisible, false);

  const approved = approval({
    status: 'approved',
    approverUserId: 'usr_owner',
    approverDeviceId: 'dev_backoffice',
    decisionReason: 'pelanggan langganan',
    decidedAt: '2026-01-01T10:01:00.000Z',
    codeExpiresAt: '2026-01-01T10:11:00.000Z',
  });
  assert.equal(approvalDetailViewModel(approved).codeVisible, false, 'detail reads must never re-expose a code');
  assert.equal(approvalDetailViewModel(JSON.parse(JSON.stringify(approved)) as ApprovalRecord).codeVisible, false, 'rehydrated state must never expose a code');

  const freshResponse = captureFreshApprovalDecisionResponse({ approval: approved, code: '123456' });
  const freshView = approvalDetailViewModel(approved, { freshDecision: freshResponse });
  assert.equal(freshView.codeVisible, true);
  assert.equal(freshView.visibleCode, '123456');

  assert.equal(approvalDetailViewModel(approved, { freshDecision: { ...freshResponse } }).codeVisible, false, 'cloned response objects are not fresh');
  assert.equal(
    approvalDetailViewModel(approved, { freshDecision: JSON.parse(JSON.stringify(freshResponse)) as typeof freshResponse }).codeVisible,
    false,
    'serialized/rehydrated response objects are not fresh',
  );
  assert.equal(approvalDetailViewModel(pending, { freshDecision: freshResponse }).codeVisible, false, 'a stale pending detail cannot disclose the approve code');

  retireFreshApprovalDecisionResponse(freshResponse);
  assert.equal(approvalDetailViewModel(approved, { freshDecision: freshResponse }).codeVisible, false, 'dismissal retires the one-time disclosure');
});

test('approval decision submission requires decision, mandatory reason, and password while preserving exact API body keys', () => {
  assert.deepEqual(approvalDecisionSubmission({ decision: 'approve', reason: '  disetujui sesuai kebijakan  ', password: 'correct horse' }), {
    ok: true,
    body: { decision: 'approve', reason: 'disetujui sesuai kebijakan', password: 'correct horse' },
  });
  assert.deepEqual(approvalDecisionSubmission({ decision: 'reject', reason: ' ', password: 'correct horse' }), {
    ok: false,
    error: 'Alasan keputusan wajib diisi.',
  });
  assert.deepEqual(approvalDecisionSubmission({ decision: 'reject', reason: 'tidak sesuai', password: '' }), {
    ok: false,
    error: 'Password konfirmasi wajib diisi.',
  });
  assert.equal(approvalDecisionSubmission({ decision: 'maybe', reason: 'alasan', password: 'secret' }).ok, false);
});

test('persistable approval decision state never contains password material', () => {
  const persisted = approvalDecisionPersistedState({
    decision: 'approve',
    reason: 'disetujui owner',
    password: 'super-secret-password',
    busy: false,
    error: null,
  });
  assert.deepEqual(persisted, { decision: 'approve', reason: 'disetujui owner', busy: false, error: null });
  assert.equal(Object.prototype.hasOwnProperty.call(persisted, 'password'), false);
  assert.equal(JSON.stringify(persisted).includes('super-secret-password'), false);
});

test('sale price override view formats list-vs-requested decimals and server minor totals exactly without recomputation', () => {
  const result = salePriceOverrideDiffView(approval());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.view.lines, [{
    itemId: 1,
    qtyText: '2',
    listUnitPriceText: 'Rp15.000',
    requestedUnitPriceText: 'Rp12.000',
    discountPercentText: '0',
    discountMinor: 6000,
    discountMinorText: 'Rp6.000',
    effectLabel: 'diskon',
  }]);
  assert.deepEqual(result.view.payments, [{ channelCode: 'cash', bankId: null, amountText: 'Rp24.000' }]);
  assert.equal(result.view.totalDiscountMinor, 6000);
  assert.equal(result.view.totalDiscountMinorText, 'Rp6.000');
  assert.equal(result.view.currency, 'IDR');

  const serverAuthorityValues = approval({
    payloadSummary: {
      lines: [{ ...SALE_SUMMARY.lines[0], discountMinor: 5001 }],
      totalDiscountMinor: 5001,
      currency: 'IDR',
    },
  });
  const serverResult = salePriceOverrideDiffView(serverAuthorityValues);
  assert.equal(serverResult.ok, true);
  if (serverResult.ok) {
    assert.equal(serverResult.view.lines[0].discountMinorText, 'Rp5.001', 'server-computed minor units are displayed rather than recomputed client-side');
    assert.equal(serverResult.view.totalDiscountMinorText, 'Rp5.001');
  }
});

test('sale price override view preserves exact decimal text including exponent-form canonical decimals', () => {
  const fractional = approval({
    payloadSnapshot: {
      ...SALE_PAYLOAD,
      lines: [{ itemId: 1, qty: '1.5', unitPrice: '1e-7', discountPercent: '12.5' }],
      payments: [{ channelCode: 'cash', bankId: null, amount: '1e-7' }],
      listPrices: [{ itemId: 1, unitPrice: '2e-7' }],
    },
    payloadSummary: {
      lines: [{
        itemId: 1,
        qty: 1.5,
        requestedUnitPrice: 1e-7,
        listUnitPrice: 0.0000002,
        discountPercent: 12.5,
        discountMinor: -1,
      }],
      totalDiscountMinor: -1,
      currency: 'IDR',
    },
  });
  const result = salePriceOverrideDiffView(fractional);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.view.lines[0].qtyText, '1.5');
  assert.equal(result.view.lines[0].requestedUnitPriceText, 'Rp0,0000001');
  assert.equal(result.view.lines[0].listUnitPriceText, 'Rp0,0000002');
  assert.equal(result.view.lines[0].discountPercentText, '12.5');
  assert.equal(result.view.lines[0].discountMinorText, '-Rp1');
  assert.equal(result.view.lines[0].effectLabel, 'kenaikan harga');
  assert.equal(result.view.payments[0].amountText, 'Rp0,0000001');
});

test('sale price override view fails closed on malformed or inconsistent server shapes', () => {
  assert.equal(salePriceOverrideDiffView(approval({ payloadSnapshot: { ...SALE_PAYLOAD, lines: [] } })).ok, false);
  assert.equal(salePriceOverrideDiffView(approval({ payloadSummary: { ...SALE_SUMMARY, totalDiscountMinor: 1.5 } })).ok, false);
  const inconsistent = approval({
    payloadSummary: {
      ...SALE_SUMMARY,
      lines: [{ ...SALE_SUMMARY.lines[0], requestedUnitPrice: 12001 }],
    },
  });
  assert.equal(salePriceOverrideDiffView(inconsistent).ok, false, 'payload snapshot and summary disagreement must not be rendered as fact');
});

test('audit filter serialization emits exact query keys and rejects contradictory or invalid filters', () => {
  const result = serializeAuditFilterDraft({
    action: 'approval.approved',
    actionPrefix: '',
    actorUserId: 'usr_owner',
    objectType: 'approval',
    objectId: 'apr_test',
    outcome: 'success',
    occurredFrom: '2026-01-01T00:00',
    occurredTo: '2026-01-02T00:00',
    limit: '100',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const params = new URLSearchParams(result.query);
  assert.deepEqual([...params.keys()], [
    'action',
    'actorUserId',
    'objectType',
    'objectId',
    'outcome',
    'occurredFrom',
    'occurredTo',
    'limit',
  ]);
  assert.equal(params.get('action'), 'approval.approved');
  assert.equal(params.get('actorUserId'), 'usr_owner');
  assert.equal(params.get('objectType'), 'approval');
  assert.equal(params.get('objectId'), 'apr_test');
  assert.equal(params.get('outcome'), 'success');
  assert.equal(params.get('limit'), '100');

  assert.deepEqual(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, action: 'approval.approved', actionPrefix: 'approval.' }), {
    ok: false,
    error: 'Filter action exact dan prefix action tidak dapat dipakai bersamaan.',
  });
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, outcome: 'sometimes' }).ok, false);
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, occurredFrom: 'bukan tanggal' }).ok, false);
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, occurredFrom: '2026-01-03T00:00', occurredTo: '2026-01-02T00:00' }).ok, false);
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, limit: '0' }).ok, false);
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, limit: '201' }).ok, false);
  assert.equal(serializeAuditFilterDraft({ ...emptyAuditFilterDraft, limit: '1.5' }).ok, false);

  const prefixOnly = serializeAuditFilterDraft({ ...emptyAuditFilterDraft, actionPrefix: 'auth.' });
  assert.equal(prefixOnly.ok, true);
  if (prefixOnly.ok) assert.deepEqual([...new URLSearchParams(prefixOnly.query).keys()], ['actionPrefix', 'limit']);
});

test('audit before/after payload view redacts secret-looking keys and fails closed on malformed JSON', () => {
  const view = auditPayloadViewModel('{"note":"aman","password":"supersecret","nested":{"approvalCode":"123456","pin":"987654"}}');
  assert.equal(view.state, 'valid');
  assert.ok(view.text !== null);
  assert.equal(view.text.includes('supersecret'), false);
  assert.equal(view.text.includes('123456'), false);
  assert.equal(view.text.includes('987654'), false);
  assert.equal(view.text.includes('[redacted]'), true);
  assert.equal(view.text.includes('aman'), true);

  const malformed = auditPayloadViewModel('{"password":"supersecret"');
  assert.equal(malformed.state, 'invalid');
  assert.equal(malformed.text, null);
  assert.equal(JSON.stringify(malformed).includes('supersecret'), false);

  assert.deepEqual(auditPayloadViewModel(null), { state: 'empty', text: null, error: null });
});

test('audit object drill targets link approvals, recognized admin modules with object focus, stock, or useful audit object history', () => {
  assert.deepEqual(auditObjectDrillTarget(auditRow()), {
    href: '#/approvals?focus=apr_test',
    label: 'Buka approval apr_test',
    requiredPermission: 'approval.read',
  });
  // Identity object drills carry the exact object identity into the module's
  // focus route parameter rather than dropping it at a bare module route.
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'auth_user', objectId: 'usr_1', approvalId: null })), {
    href: '#/admin/users?focus=usr_1',
    label: 'Buka pengguna usr_1',
    requiredPermission: 'auth.user.read',
  });
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'auth_role', objectId: 'role-admin', approvalId: null })), {
    href: '#/admin/roles?focus=role-admin',
    label: 'Buka peran role-admin',
    requiredPermission: 'auth.role.read',
  });
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'auth_policy_rule', objectId: 'pol_1', approvalId: null })), {
    href: '#/admin/policies?focus=pol_1',
    label: 'Buka kebijakan pol_1',
    requiredPermission: 'auth.policy.read',
  });
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'auth_device', objectId: 'dev_1', approvalId: null })), {
    href: '#/admin/devices?focus=dev_1',
    label: 'Buka perangkat dev_1',
    requiredPermission: 'auth.device.read',
  });
  // Enrollment ids are not selectable rows in the devices screen, so the
  // enrollment drill honestly stays at module level instead of fabricating a
  // focus target nothing can resolve.
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'auth_device_enrollment', objectId: 'enr_1', approvalId: null })), {
    href: '#/admin/devices',
    label: 'Buka modul perangkat',
    requiredPermission: 'auth.device.read',
  });
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'inventory_item', objectId: '7', approvalId: null })), {
    href: '#/stok',
    label: 'Buka modul stok',
    requiredPermission: 'inventory.stock.read',
  });
  assert.deepEqual(auditObjectDrillTarget(auditRow({ objectType: 'sale_document', objectId: 'sale 1', approvalId: null })), {
    href: '#/audit?objectType=sale_document&objectId=sale%201',
    label: 'Filter audit objek ini',
    requiredPermission: 'audit.read',
  });
  assert.equal(auditObjectDrillTarget(auditRow({ objectType: null, objectId: null, approvalId: null })), null);
});

test('audit object drill focus hrefs encode special characters exactly', () => {
  const target = auditObjectDrillTarget(auditRow({ objectType: 'auth_user', objectId: 'usr odd/+id', approvalId: null }));
  assert.equal(target?.href, '#/admin/users?focus=usr%20odd%2F%2Bid');
});

test('admin focus route parsing reads the exact focus param and ignores absent blank or foreign keys', () => {
  assert.equal(focusIdFromSearch('focus=usr_1'), 'usr_1');
  assert.equal(focusIdFromSearch('?focus=usr%20odd'), 'usr odd');
  assert.equal(focusIdFromSearch(''), null);
  assert.equal(focusIdFromSearch('focus='), null);
  assert.equal(focusIdFromSearch('objectType=auth_user&objectId=usr_1'), null);
});

test('identity admin screens accept the focus deep-link and App forwards the route search to them', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  for (const screen of ['UsersScreen', 'RolesScreen', 'PoliciesScreen', 'DevicesScreen']) {
    const source = readFileSync(new URL(`../src/client/screens/admin/${screen}.tsx`, import.meta.url), 'utf8');
    assert.ok(source.includes('routeSearch'), `${screen} must accept the route search prop`);
    assert.ok(source.includes('focusIdFromSearch'), `${screen} must apply the focus deep-link parameter`);
    const mountLine = app.split('\n').find((line) => line.includes(`<${screen}`));
    assert.ok(mountLine?.includes('routeSearch={routeSearch}'), `App must forward routeSearch to ${screen}`);
  }
});

test('approval and audit module visibility follows exact read permissions for exact base hash routes', () => {
  const base: AuthMe = {
    userId: 'usr_reviewer',
    username: 'reviewer',
    displayName: 'Reviewer',
    mustChangePassword: false,
    roles: ['custom-admin'],
    permissions: [],
    deviceId: 'dev_backoffice',
    deviceType: 'backoffice',
    locationId: 1,
    locationScopeMode: 'all',
    locationScopeIds: [],
    isRemote: false,
    csrfToken: 'csrf-test',
  };
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['approval.read'] }), ['#/approvals']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['audit.read'] }), ['#/audit']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['approval.read', 'audit.read'] }), ['#/approvals', '#/audit']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['approval.decide.sale.price_override', 'audit.export'] }), []);
});

test('approval and audit API helpers consume exact endpoint contracts including csrf decision body', async () => {
  const calls: Array<{ input: unknown; init: RequestInit | undefined }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    const url = String(input);
    if (url.endsWith('/decision')) return jsonResponse(200, { approval: approval({ status: 'approved' }), code: '123456' });
    if (url.startsWith('/api/audit')) return jsonResponse(200, []);
    return jsonResponse(200, []);
  }) as typeof fetch;
  try {
    await listApprovals('pending');
    await decideApproval('apr_test', { decision: 'approve', reason: 'sesuai kebijakan', password: 'secret-password' }, 'csrf-owner');
    await listAuditEvents('actionPrefix=approval.&limit=50');
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(String(calls[0].input), '/api/approvals?status=pending');
  assert.equal(calls[0].init?.credentials, 'same-origin');
  assert.equal(String(calls[1].input), '/api/approvals/apr_test/decision');
  assert.equal(calls[1].init?.method, 'POST');
  assert.equal((calls[1].init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-owner');
  assert.equal(calls[1].init?.body, JSON.stringify({ decision: 'approve', reason: 'sesuai kebijakan', password: 'secret-password' }));
  assert.equal(String(calls[2].input), '/api/audit?actionPrefix=approval.&limit=50');
});

test('hash route splitting preserves exact base routes while exposing optional drill query parameters', () => {
  assert.deepEqual(splitClientHashRoute('#/audit?objectType=sale_document&objectId=sale%201'), {
    path: '#/audit',
    search: 'objectType=sale_document&objectId=sale%201',
  });
  assert.deepEqual(splitClientHashRoute('#/approvals?focus=apr_test'), {
    path: '#/approvals',
    search: 'focus=apr_test',
  });
  assert.deepEqual(splitClientHashRoute('#/audit'), { path: '#/audit', search: '' });
});

test('approval and audit screens are mounted at exact base hash routes and never persist secrets in web storage', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  const approvals = readFileSync(new URL('../src/client/screens/admin/ApprovalsScreen.tsx', import.meta.url), 'utf8');
  const audit = readFileSync(new URL('../src/client/screens/admin/AuditScreen.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes("activeRoute === '#/approvals' && <ApprovalsScreen"));
  assert.ok(app.includes("activeRoute === '#/audit' && <AuditScreen"));
  for (const source of [approvals, audit]) {
    assert.equal(source.includes('localStorage'), false);
    assert.equal(source.includes('sessionStorage'), false);
  }
  assert.ok(approvals.includes('className="table-scroll"'));
  assert.ok(audit.includes('<TableScrollRegion label="Daftar event audit">'));
  assert.ok(audit.includes('suppressNextRouteEffectRef'));
  assert.ok(approvals.includes('captureFreshApprovalDecisionResponse'));
  assert.ok(approvals.includes('type="password"'));
  assert.ok(approvals.includes('autoComplete="current-password"'));
  assert.ok(approvals.includes('setPassword(\'\')'));
});
