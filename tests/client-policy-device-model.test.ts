import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { visibleModuleHrefs } from '../src/client/auth.ts';
import {
  normalizeIntegerMinorText,
  policyMutationSubmission,
  previewPolicyDecision,
} from '../src/client/screens/admin/policy-model.ts';
import {
  REVOKE_DEVICE_CONFIRMATION_COPY,
  captureFreshEnrollmentResponse,
  deviceRevokeSubmission,
  visibleEnrollmentCode,
} from '../src/client/screens/admin/device-model.ts';
import type { AdminPolicy, AuthMe } from '../src/client/types.ts';

function policy(overrides: Partial<AdminPolicy>): AdminPolicy {
  return {
    id: 'pol_base',
    actionType: 'sale.price_override',
    subjectType: 'global',
    subjectId: null,
    locationId: null,
    metric: 'amount_minor',
    operator: 'gt',
    limitValue: null,
    requiresApproval: true,
    deny: false,
    priority: 0,
    active: true,
    createdBy: 'usr_owner',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('integer minor-unit input is normalized exactly and fractional or exponent notation is rejected', () => {
  assert.deepEqual(normalizeIntegerMinorText(' 00012500 '), { ok: true, value: '12500' });
  assert.deepEqual(normalizeIntegerMinorText('-0000'), { ok: true, value: '0' });
  for (const invalid of ['', '12.500', '12,500', '1e5', '+12500', 'abc', '1234567890123456789012345678901']) {
    assert.equal(normalizeIntegerMinorText(invalid).ok, false, `expected ${JSON.stringify(invalid)} to be rejected`);
  }
});

test('policy submission preserves exact integer minor units and server field shape', () => {
  const submission = policyMutationSubmission({
    actionType: ' sale.price_override ',
    subjectType: 'global',
    subjectId: '',
    locationId: '',
    limitValue: '00010000',
    requiresApproval: true,
    deny: false,
    priority: '010',
    active: true,
    reason: '  batas approval owner  ',
  });
  assert.deepEqual(submission, {
    ok: true,
    body: {
      actionType: 'sale.price_override',
      subjectType: 'global',
      subjectId: null,
      locationId: null,
      metric: 'amount_minor',
      operator: 'gt',
      limitValue: '10000',
      requiresApproval: true,
      deny: false,
      priority: 10,
      active: true,
      reason: 'batas approval owner',
    },
  });
});

test('policy submission rejects ambiguous require-approval plus deny before any server call', () => {
  const submission = policyMutationSubmission({
    actionType: 'sale.price_override',
    subjectType: 'global',
    subjectId: '',
    locationId: '',
    limitValue: '10000',
    requiresApproval: true,
    deny: true,
    priority: '0',
    active: true,
    reason: 'ambiguous test',
  });
  assert.deepEqual(submission, {
    ok: false,
    error: 'Kebijakan tidak dapat sekaligus menolak dan mewajibkan approval.',
  });
});

test('policy submission requires reason and subject/location inputs stay explicit', () => {
  const base = {
    actionType: 'sale.price_override',
    subjectType: 'role' as const,
    subjectId: 'role-cashier',
    locationId: '1',
    limitValue: '',
    requiresApproval: false,
    deny: false,
    priority: '0',
    active: true,
    reason: 'reason',
  };
  assert.deepEqual(policyMutationSubmission({ ...base, reason: '  ' }), {
    ok: false,
    error: 'Alasan perubahan kebijakan wajib diisi.',
  });
  assert.equal(policyMutationSubmission({ ...base, subjectId: ' ' }).ok, false);
  assert.equal(policyMutationSubmission({ ...base, locationId: '0' }).ok, false);
  assert.equal(policyMutationSubmission({ ...base, locationId: '1.5' }).ok, false);
  assert.deepEqual(policyMutationSubmission({ ...base, subjectType: 'global', subjectId: 'unexpected' }), {
    ok: false,
    error: 'Subject global tidak boleh punya subject ID.',
  });
});

test('effective policy preview orders candidates by server semantics: subject precedence then location specificity priority and id', () => {
  const userGeneric = policy({ id: 'pol_user_generic', subjectType: 'user', subjectId: 'usr_1', priority: -100, requiresApproval: true });
  const roleSpecificLowPriority = policy({ id: 'pol_role_specific', subjectType: 'role', subjectId: 'role-cashier', locationId: 1, priority: -50, deny: true, requiresApproval: false });
  const roleGenericHighPriority = policy({ id: 'pol_role_generic', subjectType: 'role', subjectId: 'role-cashier', priority: 1000, requiresApproval: true });
  const globalHighPriority = policy({ id: 'pol_global', priority: 999, requiresApproval: true });
  const result = previewPolicyDecision({
    policies: [globalHighPriority, roleGenericHighPriority, roleSpecificLowPriority, userGeneric],
    actionType: 'sale.price_override',
    userId: 'usr_1',
    roleIds: ['role-cashier'],
    locationId: 1,
    amountMinor: '1',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rule?.id, 'pol_user_generic', 'user subject precedence wins before role/location specificity');
  assert.deepEqual(result.orderedCandidates.map((candidate) => candidate.id), [
    'pol_user_generic',
    'pol_role_specific',
    'pol_role_generic',
    'pol_global',
  ]);

  const roleOnly = previewPolicyDecision({
    policies: [globalHighPriority, roleGenericHighPriority, roleSpecificLowPriority],
    actionType: 'sale.price_override',
    userId: 'usr_other',
    roleIds: ['role-cashier'],
    locationId: 1,
    amountMinor: '1',
  });
  assert.equal(roleOnly.ok, true);
  if (!roleOnly.ok) return;
  assert.equal(roleOnly.rule?.id, 'pol_role_specific', 'within one subject class exact location beats generic before priority');
  assert.equal(roleOnly.decision, 'deny');
});

test('effective policy preview breaks equal priority deterministically by id and compares threshold as bigint', () => {
  const lowerId = policy({ id: 'pol_aaa', subjectType: 'global', limitValue: '9007199254740993', priority: 5, requiresApproval: true });
  const higherId = policy({ id: 'pol_zzz', subjectType: 'global', limitValue: '9007199254740993', priority: 5, deny: true, requiresApproval: false });
  const result = previewPolicyDecision({
    policies: [higherId, lowerId],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: [],
    locationId: null,
    amountMinor: '9007199254740994',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rule?.id, 'pol_aaa');
  assert.equal(result.decision, 'require-approval');
  assert.equal(result.thresholdExceeded, true);

  const atThreshold = previewPolicyDecision({
    policies: [lowerId],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: [],
    locationId: null,
    amountMinor: '9007199254740993',
  });
  assert.equal(atThreshold.ok, true);
  if (!atThreshold.ok) return;
  assert.equal(atThreshold.decision, 'allow');
  assert.equal(atThreshold.thresholdExceeded, false);
});

test('effective preview ignores inactive nonmatching and location-inapplicable rules', () => {
  const inactiveWinner = policy({ id: 'pol_inactive', subjectType: 'user', subjectId: 'usr_1', active: false, deny: true, requiresApproval: false });
  const otherAction = policy({ id: 'pol_other_action', actionType: 'inventory.adjustment', subjectType: 'global', deny: true, requiresApproval: false });
  const otherLocation = policy({ id: 'pol_other_location', subjectType: 'global', locationId: 2, deny: true, requiresApproval: false });
  const result = previewPolicyDecision({
    policies: [inactiveWinner, otherAction, otherLocation],
    actionType: 'sale.price_override',
    userId: 'usr_1',
    roleIds: [],
    locationId: 1,
    amountMinor: '1',
  });
  assert.deepEqual(result, {
    ok: true,
    decision: 'allow',
    rule: null,
    orderedCandidates: [],
    thresholdExceeded: null,
    explanation: 'Tidak ada kebijakan aktif yang cocok; preview tidak menemukan keberatan kebijakan. Permission tetap diperiksa server.',
  });
});

test('effective preview never lets an inactive role make rules effective when the catalog proves it inactive', () => {
  // The server evaluates role-subject rules against the user's ACTIVE roles
  // only. A preview that matches on any supplied role id would present an
  // approval/deny obligation the server will never enforce — or vice versa —
  // so catalog-proven inactive roles are excluded from matching.
  const roleRule = policy({ id: 'pol_role', subjectType: 'role', subjectId: 'role-dormant', deny: true, requiresApproval: false });
  const result = previewPolicyDecision({
    policies: [roleRule],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: ['role-dormant'],
    activeRoleIds: ['role-cashier'],
    locationId: null,
    amountMinor: '1',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rule, null, 'inactive role must not make the rule a candidate');
  assert.equal(result.decision, 'allow');

  const activeResult = previewPolicyDecision({
    policies: [roleRule],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: ['role-dormant'],
    activeRoleIds: ['role-dormant', 'role-cashier'],
    locationId: null,
    amountMinor: '1',
  });
  assert.equal(activeResult.ok, true);
  if (!activeResult.ok) return;
  assert.equal(activeResult.rule?.id, 'pol_role', 'catalog-proven active roles still match exactly');
  assert.equal(activeResult.decision, 'deny');
});

test('effective preview with an empty active-role catalog entry matches no role rule at all', () => {
  const roleRule = policy({ id: 'pol_role', subjectType: 'role', subjectId: 'role-cashier', deny: true, requiresApproval: false });
  const result = previewPolicyDecision({
    policies: [roleRule],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: ['role-cashier'],
    activeRoleIds: [],
    locationId: null,
    amountMinor: '1',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rule, null, 'a present-but-empty active set is authoritative: nothing matches');
});

test('effective preview without catalog data treats exact typed role ids as active rather than dropping them silently', () => {
  // When the role catalog is lawfully unavailable the client cannot disprove
  // active status; the honest simulation treats operator-entered exact ids as
  // active and the UI copy says the server still evaluates active roles only.
  const roleRule = policy({ id: 'pol_role', subjectType: 'role', subjectId: 'role-cashier', deny: true, requiresApproval: false });
  const result = previewPolicyDecision({
    policies: [roleRule],
    actionType: 'sale.price_override',
    userId: '',
    roleIds: ['role-cashier'],
    locationId: null,
    amountMinor: '1',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rule?.id, 'pol_role');
});

test('effective preview fails closed like the server on malformed persisted limit text instead of crashing', () => {
  // BigInt() throws synchronously on malformed integer text. Persisted
  // corrupt rows cannot be excluded with certainty, and the server fails
  // closed on them — the preview must mirror that decision rather than crash
  // the React render.
  for (const malformed of ['bukan-angka', '12.5', '1e5', '', ' 10000', '10000 ']) {
    const corruptRule = policy({ id: 'pol_corrupt', subjectType: 'global', limitValue: malformed, deny: true, requiresApproval: false });
    const result = previewPolicyDecision({
      policies: [corruptRule],
      actionType: 'sale.price_override',
      userId: '',
      roleIds: [],
      locationId: null,
      amountMinor: '999999999',
    });
    assert.equal(result.ok, true, `malformed limit ${JSON.stringify(malformed)} must not throw`);
    if (!result.ok) continue;
    assert.equal(result.decision, 'deny', 'server fail-closed mirror: malformed limit means the action is denied');
    assert.equal(result.rule?.id, 'pol_corrupt');
    assert.match(result.explanation, /fail-closed|malformed/i);
  }
});

test('policy preview role multi-select only offers active roles and explains the server semantic', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/PoliciesScreen.tsx', import.meta.url), 'utf8');
  assert.ok(/roles\.filter\([^)]*\.active\)/u.test(source) || source.includes('.filter((role) => role.active)'), 'preview multi-select must omit inactive roles because the server never evaluates them');
  assert.ok(source.includes('activeRoleIds'), 'preview evaluation must receive the catalog-proven active role set');
});

test('fresh enrollment plaintext is visible only for the exact fresh response object and never survives cloning or rehydration', () => {
  const fresh = captureFreshEnrollmentResponse({ enrollmentId: 'enr_1', code: '1234567890', expiresAt: '2026-01-01T00:15:00.000Z' });
  assert.equal(visibleEnrollmentCode(fresh, 'enr_1'), '1234567890');
  assert.equal(visibleEnrollmentCode(fresh, 'enr_other'), null);
  assert.equal(visibleEnrollmentCode({ ...fresh }, 'enr_1'), null);
  const rehydrated = JSON.parse(JSON.stringify(fresh)) as typeof fresh;
  assert.equal(visibleEnrollmentCode(rehydrated, 'enr_1'), null);
});

test('device revoke requires mandatory reason and exact destructive confirmation copy', () => {
  assert.deepEqual(deviceRevokeSubmission({ reason: ' perangkat kasir diganti ', confirmation: REVOKE_DEVICE_CONFIRMATION_COPY }), {
    ok: true,
    body: { reason: 'perangkat kasir diganti' },
  });
  assert.deepEqual(deviceRevokeSubmission({ reason: ' ', confirmation: REVOKE_DEVICE_CONFIRMATION_COPY }), {
    ok: false,
    error: 'Alasan pencabutan perangkat wajib diisi.',
  });
  assert.equal(deviceRevokeSubmission({ reason: 'valid', confirmation: ` ${REVOKE_DEVICE_CONFIRMATION_COPY}` }).ok, false);
  assert.equal(deviceRevokeSubmission({ reason: 'valid', confirmation: 'cabut perangkat' }).ok, false);
});

test('policy and device module visibility follows exact read permissions for the new admin hash routes', () => {
  const base: AuthMe = {
    userId: 'usr_identity_admin',
    username: 'identityadmin',
    displayName: 'Admin Identitas',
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
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.policy.read'] }), ['#/admin/policies']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.device.read'] }), ['#/admin/devices']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.user.read', 'auth.role.read', 'auth.policy.read', 'auth.device.read'] }), [
    '#/admin/users',
    '#/admin/roles',
    '#/admin/policies',
    '#/admin/devices',
  ]);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.policy.manage', 'auth.device.manage'] }), []);
});
