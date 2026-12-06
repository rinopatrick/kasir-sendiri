import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apiPatch } from '../src/client/api.ts';
import { visibleModuleHrefs } from '../src/client/auth.ts';
import {
  DISABLE_USER_CONFIRMATION_COPY,
  buildPermissionPatch,
  destructiveConfirmationSatisfied,
  effectiveAccessExplanation,
  permissionChangeError,
  permissionDiff,
  resetSecretSubmission,
  rolePermissionMatrixState,
  userStatusActionView,
} from '../src/client/screens/admin/admin-model.ts';
import type { AuthMe } from '../src/client/types.ts';

function jsonResponse(status: number, payload: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

test('permission editor presents old to new diff before save', () => {
  const diff = permissionDiff(
    { 'sale.create': 'allow' },
    { 'sale.create': 'allow', 'sale.price_override': 'deny' },
  );
  assert.deepEqual(diff, [{ key: 'sale.price_override', before: 'unset', after: 'deny' }]);
});

test('permission diff is sorted and preserves removals and effect changes exactly', () => {
  const diff = permissionDiff(
    { 'sale.create': 'allow', 'audit.read': 'deny', 'inventory.cost.read': 'allow' },
    { 'sale.create': 'deny', 'inventory.cost.read': 'allow' },
  );
  assert.deepEqual(diff, [
    { key: 'audit.read', before: 'deny', after: 'unset' },
    { key: 'sale.create', before: 'allow', after: 'deny' },
  ]);
  assert.deepEqual(buildPermissionPatch(diff), {
    'audit.read': null,
    'sale.create': 'deny',
  });
});

test('permission changes require a non-empty reason before submit', () => {
  const diff = permissionDiff({}, { 'sale.price_override': 'allow' });
  assert.equal(permissionChangeError([], ''), 'Tidak ada perubahan permission untuk disimpan.');
  assert.equal(permissionChangeError(diff, '   '), 'Alasan perubahan permission wajib diisi.');
  assert.equal(permissionChangeError(diff, 'penyesuaian shift supervisor'), null);
});

test('owner system role matrix is protected even when the actor can manage permissions', () => {
  assert.deepEqual(rolePermissionMatrixState({
    target: { key: 'owner', system: true },
    canReadRoles: true,
    canManagePermissions: true,
  }), {
    mode: 'protected',
    canRead: true,
    canEdit: false,
    explanation: 'Template permission role sistem owner dilindungi dan tidak dapat diedit.',
  });
});

test('role matrix visibility and editability follow exact read and permission-management capabilities', () => {
  const role = { key: 'supervisor', system: false };
  assert.equal(rolePermissionMatrixState({ target: role, canReadRoles: false, canManagePermissions: true }).mode, 'hidden');
  assert.equal(rolePermissionMatrixState({ target: role, canReadRoles: true, canManagePermissions: false }).mode, 'readonly');
  assert.equal(rolePermissionMatrixState({ target: role, canReadRoles: true, canManagePermissions: true }).mode, 'editable');
});

test('user status action view model distinguishes hidden disable enable and self-protection decisions', () => {
  const active = { id: 'usr_cashier', status: 'active' as const };
  const disabled = { id: 'usr_cashier', status: 'disabled' as const };
  assert.deepEqual(userStatusActionView(active, 'usr_owner', false), {
    kind: 'hidden',
    label: null,
    destructive: false,
    reasonRequired: false,
    confirmationCopy: null,
    blockedReason: 'Akun ini tidak punya izin mengelola pengguna.',
  });
  assert.deepEqual(userStatusActionView(active, 'usr_owner', true), {
    kind: 'disable',
    label: 'Nonaktifkan pengguna',
    destructive: true,
    reasonRequired: true,
    confirmationCopy: DISABLE_USER_CONFIRMATION_COPY,
    blockedReason: null,
  });
  assert.deepEqual(userStatusActionView(disabled, 'usr_owner', true), {
    kind: 'enable',
    label: 'Aktifkan pengguna',
    destructive: false,
    reasonRequired: false,
    confirmationCopy: null,
    blockedReason: null,
  });
  assert.equal(userStatusActionView(active, 'usr_cashier', true).kind, 'blocked');
  assert.match(userStatusActionView(active, 'usr_cashier', true).blockedReason ?? '', /tidak dapat menonaktifkan akun sendiri/i);
});

test('destructive confirmation requires the exact copy rather than a click or color cue', () => {
  assert.equal(destructiveConfirmationSatisfied(DISABLE_USER_CONFIRMATION_COPY, DISABLE_USER_CONFIRMATION_COPY), true);
  assert.equal(destructiveConfirmationSatisfied(` ${DISABLE_USER_CONFIRMATION_COPY}`, DISABLE_USER_CONFIRMATION_COPY), false);
  assert.equal(destructiveConfirmationSatisfied('nonaktifkan pengguna', DISABLE_USER_CONFIRMATION_COPY), false);
  assert.equal(destructiveConfirmationSatisfied('', DISABLE_USER_CONFIRMATION_COPY), false);
});

test('reset secret view model builds password reset payload only when mandatory reason exists', () => {
  assert.deepEqual(resetSecretSubmission({
    reason: 'pemilik meminta rotasi',
    resetPassword: true,
    pinMode: 'unchanged',
    pin: '',
  }), {
    ok: true,
    body: { reason: 'pemilik meminta rotasi', resetPassword: true },
  });
  assert.deepEqual(resetSecretSubmission({
    reason: '   ',
    resetPassword: true,
    pinMode: 'unchanged',
    pin: '',
  }), {
    ok: false,
    error: 'Alasan reset secret wajib diisi.',
  });
});

test('reset secret view model rejects a no-op and can carry exact pin reset or clear intent', () => {
  assert.deepEqual(resetSecretSubmission({
    reason: 'rotasi pin',
    resetPassword: false,
    pinMode: 'unchanged',
    pin: '',
  }), {
    ok: false,
    error: 'Pilih reset password atau perubahan PIN.',
  });
  assert.deepEqual(resetSecretSubmission({
    reason: 'pin lama bocor',
    resetPassword: false,
    pinMode: 'clear',
    pin: '',
  }), {
    ok: true,
    body: { reason: 'pin lama bocor', resetPassword: false, pin: null },
  });
  assert.deepEqual(resetSecretSubmission({
    reason: 'pin shift baru',
    resetPassword: false,
    pinMode: 'set',
    pin: '654321',
  }), {
    ok: true,
    body: { reason: 'pin shift baru', resetPassword: false, pin: '654321' },
  });
});

test('effective access explanation translates server source and effect into Indonesian operator language', () => {
  assert.equal(effectiveAccessExplanation({
    key: 'sale.create',
    allowed: true,
    effect: 'allow',
    source: 'role',
    sourceId: 'role-cashier',
    reason: 'role role-cashier allows permission',
  }), 'Peran role-cashier mengizinkan permission ini.');
  assert.equal(effectiveAccessExplanation({
    key: 'audit.read',
    allowed: false,
    effect: 'default-deny',
    source: 'default',
    sourceId: null,
    reason: 'no user override or active role grant; default deny',
  }), 'Tidak ada override user atau grant peran aktif; default menolak.');
});

test('admin module visibility follows exact list-read permissions rather than manage-only assumptions', () => {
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
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.user.read'] }), ['#/admin/users']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.role.read'] }), ['#/admin/roles']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.user.read', 'auth.role.read'] }), ['#/admin/users', '#/admin/roles']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.user.manage'] }), []);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['auth.role.manage', 'auth.permission.manage'] }), []);
});

test('selected-user security panels are keyed so confirmation and one-time secret state cannot leak across users', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/UsersScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('<UserStatusPanel key={`status-${selectedUser.id}`} user={selectedUser}'));
  assert.ok(source.includes('<ResetSecretPanel key={`secret-${selectedUser.id}`} user={selectedUser}'));
});

test('security panel cancellation wiring returns focus to the disclosed action button', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/UserSecurityPanels.tsx', import.meta.url), 'utf8');
  assert.equal((source.match(/ref=\{openButtonRef\}/g) ?? []).length, 2);
  assert.equal((source.match(/openButtonRef\.current\?\.focus\(\)/g) ?? []).length, 2);
});

test('policy and device screens are mounted at their exact admin hash routes', () => {
  const source = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes("activeRoute === '#/admin/policies' && <PoliciesScreen"));
  assert.ok(source.includes("activeRoute === '#/admin/devices' && <DevicesScreen"));
});

test('policy and device detail focus uses the post-commit pending focus hook', () => {
  const policies = readFileSync(new URL('../src/client/screens/admin/PoliciesScreen.tsx', import.meta.url), 'utf8');
  const devices = readFileSync(new URL('../src/client/screens/admin/DevicesScreen.tsx', import.meta.url), 'utf8');
  const hook = readFileSync(new URL('../src/client/screens/admin/useAdminDetailFocus.ts', import.meta.url), 'utf8');
  assert.ok(policies.includes('useAdminDetailFocus()'));
  assert.ok(devices.includes('useAdminDetailFocus()'));
  assert.ok(hook.includes('pendingRef.current = true'));
  assert.ok(hook.includes('detailHeadingRef.current.focus()'));
});

test('device enrollment plaintext is never written to web storage by the screen', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/DevicesScreen.tsx', import.meta.url), 'utf8');
  assert.equal(source.includes('localStorage'), false);
  assert.equal(source.includes('sessionStorage'), false);
  assert.ok(source.includes('captureFreshEnrollmentResponse'));
  assert.ok(source.includes('visibleEnrollmentCode'));
});

test('apiPatch preserves same-origin credentials json body and csrf metadata like apiPost', async () => {
  const calls: Array<{ input: unknown; init: RequestInit | undefined }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return jsonResponse(200, { ok: true });
  }) as typeof fetch;
  try {
    await apiPatch('/api/auth/users/usr_1', { displayName: 'Kasir' }, { csrfToken: 'csrf-admin' });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(String(calls[0].input), '/api/auth/users/usr_1');
  assert.equal(calls[0].init?.method, 'PATCH');
  assert.equal(calls[0].init?.credentials, 'same-origin');
  assert.equal(calls[0].init?.body, JSON.stringify({ displayName: 'Kasir' }));
  assert.deepEqual(calls[0].init?.headers, {
    'content-type': 'application/json',
    'x-csrf-token': 'csrf-admin',
  });
});
