import test from 'node:test';
import assert from 'node:assert/strict';
import { apiGet, apiPost, setAuthInvalidListener, type AuthInvalidSignal } from '../src/client/api.ts';
import {
  actorScopeKey,
  authMeFromPayload,
  bootstrapMatchesScope,
  decideRelockLogin,
  decideSessionRecovery,
  getAuthStatus,
  humanizeApiError,
  login,
  nextAuthState,
  pinAvailabilityRefreshRequired,
  pinLoginAvailable,
  requiresForcedCredentialChange,
  visibleModuleHrefs,
} from '../src/client/auth.ts';
import { ApiError, type AuthMe } from '../src/client/types.ts';

interface FetchCall {
  input: unknown;
  init: RequestInit | undefined;
}

const fetchCalls: FetchCall[] = [];

function installWindowStorage(): void {
  const makeStorage = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
      clear: () => { values.clear(); },
    };
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: makeStorage(), sessionStorage: makeStorage() },
  });
}

function jsonResponse(status: number, payload: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

function installFetch(handler: (path: string, init: RequestInit | undefined) => Response | Promise<Response>): void {
  fetchCalls.length = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({ input, init });
    return handler(String(input), init);
  }) as typeof fetch;
}

function lastFetchHeaders(): Record<string, string> {
  return (fetchCalls.at(-1)?.init?.headers ?? {}) as Record<string, string>;
}

installWindowStorage();

const ownerMe: AuthMe = {
  userId: 'usr_owner',
  username: 'owner',
  displayName: 'Pemilik Toko',
  mustChangePassword: false,
  roles: ['owner'],
  permissions: [
    'bootstrap.read',
    'inventory.stock.read',
    'inventory.movement.read',
    'inventory.transfer.read',
    'inventory.transfer.create',
    'payment.bank.read',
    'payment.bank.manage',
    'drawer.read',
    'drawer.open',
    'drawer.close',
    'sale.create',
  ],
  deviceId: 'dev_backoffice',
  deviceType: 'backoffice',
  locationId: 1,
  locationScopeMode: 'selected',
  locationScopeIds: [1, 2],
  isRemote: false,
  csrfToken: 'csrf-owner',
};

test('api client sends csrf header and never stores session token in localStorage', async () => {
  installFetch(() => jsonResponse(200, { ok: true }));
  await apiPost('/api/auth/logout', {}, { csrfToken: 'csrf-test' });
  assert.equal(lastFetchHeaders()['x-csrf-token'], 'csrf-test');
  assert.equal(window.localStorage.getItem('session'), null);
  assert.equal(window.localStorage.getItem('csrf'), null);
  assert.equal(window.sessionStorage.getItem('session'), null);
  assert.equal(window.sessionStorage.getItem('csrf'), null);
});

test('auth shell routes setup login and authenticated states deterministically', () => {
  assert.deepEqual(nextAuthState({ loading: true }), 'loading');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: true }), 'setup');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: false, me: null }), 'login');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: false, me: ownerMe }), 'authenticated');
});

test('auth status client preserves the exact setup contract', async () => {
  installFetch((path) => path === '/api/auth/status'
    ? jsonResponse(200, { hasUsers: false, requiresSetup: true, pinLoginAvailable: false })
    : jsonResponse(404, { error: 'not found', code: 'not_found' }));
  assert.deepEqual(await getAuthStatus(), { hasUsers: false, requiresSetup: true, pinLoginAvailable: false });
  assert.equal((fetchCalls[0].init as RequestInit | undefined)?.credentials, 'same-origin');
});

test('login rehydrates the flattened AuthMe contract from the server session', async () => {
  installFetch((path) => {
    if (path === '/api/auth/login') {
      return jsonResponse(200, {
        user: { id: 'usr_owner', username: 'owner', displayName: 'Pemilik Toko', mustChangePassword: false },
        device: { id: 'dev_backoffice', type: 'backoffice', locationId: 1 },
        session: { isRemote: false },
        csrfToken: 'csrf-login',
      });
    }
    if (path === '/api/auth/me') {
      return jsonResponse(200, {
        user: { id: 'usr_owner', username: 'owner', displayName: 'Pemilik Toko', mustChangePassword: false },
        roles: ['owner'],
        permissions: ownerMe.permissions,
        device: { id: 'dev_backoffice', type: 'backoffice', locationId: 1 },
        locationId: 1,
        locationScope: { mode: 'selected', locationIds: [1, 2] },
        session: { isRemote: false },
        csrfToken: 'csrf-me',
      });
    }
    return jsonResponse(404, { error: 'not found', code: 'not_found' });
  });

  const me = await login('owner', 'owner correct password');
  assert.equal(me.userId, 'usr_owner');
  assert.equal(me.csrfToken, 'csrf-me');
  assert.deepEqual(me.roles, ['owner']);
  assert.deepEqual(fetchCalls.map((call) => String(call.input)), ['/api/auth/login', '/api/auth/me']);
  assert.equal((fetchCalls[0].init as RequestInit).credentials, 'same-origin');
  assert.equal((fetchCalls[1].init as RequestInit).credentials, 'same-origin');
});

test('auth payload mapper produces the exact shared AuthMe shape', () => {
  const mapped = authMeFromPayload({
    user: { id: 'usr_owner', username: 'owner', displayName: 'Pemilik Toko', mustChangePassword: false },
    roles: ['owner'],
    permissions: ['sale.create'],
    device: { id: 'dev_backoffice', type: 'backoffice', locationId: 1 },
    locationId: 1,
    locationScope: { mode: 'selected', locationIds: [1, 2] },
    session: { isRemote: false },
    csrfToken: 'csrf-me',
  });
  assert.deepEqual(Object.keys(mapped).sort(), [
    'csrfToken',
    'deviceId',
    'deviceType',
    'displayName',
    'isRemote',
    'locationId',
    'locationScopeIds',
    'locationScopeMode',
    'mustChangePassword',
    'permissions',
    'roles',
    'userId',
    'username',
  ].sort());
});

test('permission filtering hides modules the actor cannot use while server remains authority', () => {
  const cashier: AuthMe = {
    ...ownerMe,
    roles: ['cashier'],
    permissions: [
      'bootstrap.read',
      'inventory.stock.read',
      'inventory.movement.read',
      'payment.bank.read',
      'drawer.read',
      'drawer.open',
      'drawer.close',
      'sale.create',
    ],
  };
  assert.deepEqual(visibleModuleHrefs(cashier), ['#/kasir', '#/stok']);
  assert.deepEqual(visibleModuleHrefs(ownerMe), ['#/kasir', '#/stok', '#/transfer']);
});

test('forced credential change is explicit shell state derived from me', () => {
  assert.equal(requiresForcedCredentialChange(ownerMe), false);
  assert.equal(requiresForcedCredentialChange({ ...ownerMe, mustChangePassword: true }), true);
});

test('pin login availability derives from server auth status rather than remembered device type', () => {
  // The HttpOnly device cookie is invisible to the client, so shell PIN entry
  // visibility comes from the server-resolved auth status composite (global
  // pin.enabled config + active counter device + non-remote context), never
  // from in-memory device type state that a fresh reload cannot reproduce.
  assert.equal(pinLoginAvailable({ hasUsers: true, requiresSetup: false, pinLoginAvailable: true }), true);
  assert.equal(pinLoginAvailable({ hasUsers: true, requiresSetup: false, pinLoginAvailable: false }), false);
  assert.equal(pinLoginAvailable({ hasUsers: false, requiresSetup: true, pinLoginAvailable: false }), false);
  assert.equal(pinLoginAvailable(null), false);
  assert.equal(pinLoginAvailable(undefined), false);
});

test('api layer notifies the auth-invalid listener only for session-invalidating codes', async () => {
  const signals: AuthInvalidSignal[] = [];
  setAuthInvalidListener((signal) => { signals.push(signal); });
  try {
    installFetch(() => jsonResponse(401, { error: 'authentication required', code: 'unauthenticated' }));
    await assert.rejects(apiGet('/api/bootstrap'));
    assert.equal(signals.length, 1);
    assert.deepEqual(signals[0], { status: 401, code: 'unauthenticated', path: '/api/bootstrap' });

    installFetch(() => jsonResponse(403, { error: 'invalid csrf token', code: 'invalid_csrf' }));
    await assert.rejects(apiPost('/api/sales', {}, { csrfToken: 'stale' }));
    assert.equal(signals.length, 2);
    assert.deepEqual(signals[1], { status: 403, code: 'invalid_csrf', path: '/api/sales' });

    // A failed login is a credential rejection, not a session invalidation:
    // treating it as auth-invalid would loop the relock flow during reauth.
    installFetch(() => jsonResponse(401, { error: 'invalid credentials', code: 'invalid_credentials' }));
    await assert.rejects(apiPost('/api/auth/login', { username: 'x', password: 'y' }));
    assert.equal(signals.length, 2, 'invalid_credentials must not signal session invalidation');

    // Plain permission denials keep their local draft-preserving error path;
    // re-authentication cannot grant a missing capability.
    installFetch(() => jsonResponse(403, { error: 'access denied', code: 'forbidden' }));
    await assert.rejects(apiPost('/api/transfers', {}, { csrfToken: 'valid' }));
    assert.equal(signals.length, 2, 'forbidden must not signal session invalidation');

    installFetch(() => jsonResponse(200, { ok: true }));
    await apiGet('/api/auth/status');
    assert.equal(signals.length, 2, 'successful responses never signal');
  } finally {
    setAuthInvalidListener(null);
  }
});

test('api layer tolerates a missing or clearing auth-invalid listener', async () => {
  setAuthInvalidListener(null);
  installFetch(() => jsonResponse(401, { error: 'authentication required', code: 'unauthenticated' }));
  await assert.rejects(apiGet('/api/bootstrap'), /authentication required/);
});

test('session recovery relocks in place when the session is gone so operational drafts survive', () => {
  // The shared-counter workflow depends on this table: an expired or revoked
  // session must lock the screen in place (the operational tree stays mounted
  // and drafts survive), while a secretly-valid session only renews client
  // state. Without an authenticated session there is nothing to lock, and a
  // screen already locked does not stack a second recovery.
  assert.equal(decideSessionRecovery({ hasSession: true, alreadyLocked: false, refreshOutcome: 'invalid' }), 'relock');
  assert.equal(decideSessionRecovery({ hasSession: true, alreadyLocked: false, refreshOutcome: 'renewed' }), 'renew');
  assert.equal(decideSessionRecovery({ hasSession: true, alreadyLocked: true, refreshOutcome: 'invalid' }), 'ignore');
  assert.equal(decideSessionRecovery({ hasSession: true, alreadyLocked: true, refreshOutcome: 'renewed' }), 'ignore');
  assert.equal(decideSessionRecovery({ hasSession: false, alreadyLocked: false, refreshOutcome: 'invalid' }), 'ignore');
  assert.equal(decideSessionRecovery({ hasSession: false, alreadyLocked: false, refreshOutcome: 'renewed' }), 'ignore');
});

test('actor scope key is stable across credential rotation for the same actor', () => {
  // A same-user relock produces a fresh session and CSRF token, but nothing
  // that determines server-side scoping changed: the key must stay equal so
  // the shell does not needlessly invalidate the scoped bootstrap behind a
  // draft-preserving resume.
  const rotated: AuthMe = { ...ownerMe, csrfToken: 'csrf-rotated' };
  assert.equal(actorScopeKey(rotated), actorScopeKey(ownerMe));
});

test('actor scope key changes exactly with the inputs that drive server-side scoping', () => {
  const base = actorScopeKey(ownerMe);
  // User identity carries the user location scope; device id and bound
  // location carry device binding; the permission projection carries
  // mid-session authority changes. Any delta must re-scope the bootstrap.
  assert.notEqual(actorScopeKey({ ...ownerMe, userId: 'usr_other' }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, deviceId: 'dev_other' }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, locationId: 2 }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, locationId: null }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, isRemote: true }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, permissions: ownerMe.permissions.filter((key) => key !== 'sale.create') }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, permissions: [] }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, locationScopeMode: 'all', locationScopeIds: [] }), base);
  assert.notEqual(actorScopeKey({ ...ownerMe, locationScopeIds: [1] }), base, 'narrowing the user location scope invalidates scoped bootstrap even when permissions project identically');
});

test('actor scope key is insensitive to permission ordering and unrelated identity fields', () => {
  const reordered: AuthMe = { ...ownerMe, permissions: [...ownerMe.permissions].reverse() };
  assert.equal(actorScopeKey(reordered), actorScopeKey(ownerMe));
  const renamed: AuthMe = { ...ownerMe, displayName: 'Nama Baru', username: 'ownerbaru' };
  assert.equal(actorScopeKey(renamed), actorScopeKey(ownerMe));
});

test('scoped bootstrap data is usable only for the exact actor scope that fetched it', () => {
  assert.equal(bootstrapMatchesScope('scope-new', 'scope-new'), true);
  assert.equal(bootstrapMatchesScope('scope-old', 'scope-new'), false);
  assert.equal(bootstrapMatchesScope(undefined, 'scope-new'), false);
});

test('pin availability refresh is required exactly when an authentication surface is presented', () => {
  // PIN availability is a server-resolved composite (pin.enabled config,
  // counter device enrollment, network context) that admins and enrollment
  // events can change behind a running shell. A one-time startup snapshot
  // would go stale, so the shell must re-resolve every time the login screen
  // or the relock overlay is presented; the authenticated operational shell
  // does not need the value at all.
  assert.equal(pinAvailabilityRefreshRequired('login', false), true);
  assert.equal(pinAvailabilityRefreshRequired('authenticated', true), true);
  assert.equal(pinAvailabilityRefreshRequired('authenticated', false), false);
  assert.equal(pinAvailabilityRefreshRequired('loading', false), false);
  assert.equal(pinAvailabilityRefreshRequired('setup', false), false);
});

test('relock login outcome routes must-change accounts into the overlay forced-change stage instead of unlocking', () => {
  // The relock overlay exists to preserve the operational draft. Unlocking
  // straight into a must-change identity would swap the operational tree for
  // the forced-change interstitial and destroy that draft, so the overlay
  // must keep the account inside its own flow: the forced change happens in
  // the overlay, and only the completed identity unlocks the screen.
  assert.equal(decideRelockLogin({ ...ownerMe, mustChangePassword: true }), 'forced-change');
  assert.equal(decideRelockLogin(ownerMe), 'unlock');
});

test('human-readable auth errors avoid enumeration and preserve cashier draft context', () => {
  assert.equal(
    humanizeApiError(new ApiError('invalid credentials', 401, 'invalid_credentials')),
    'username atau password tidak cocok.',
  );
  assert.match(humanizeApiError(new ApiError('access denied', 403, 'forbidden')), /hak akses/i);
  assert.match(humanizeApiError(new ApiError('access denied', 403, 'forbidden')), /tidak dihapus/i);
  assert.match(humanizeApiError(new ApiError('invalid csrf token', 403, 'invalid_csrf')), /sesi/i);
  const backupSigningError = humanizeApiError(new ApiError('protected backup signing key dependency is not configured; plaintext backup fallback is retired', 400, 'backup_signing_key_unavailable'));
  assert.match(backupSigningError, /kunci penandatanganan backup produksi belum dikonfigurasi/i);
  assert.match(backupSigningError, /fail-closed/);
  assert.doesNotMatch(backupSigningError, /input belum valid/i);
});
