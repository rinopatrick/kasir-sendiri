import { useEffect, useRef, useState } from 'react';
import { apiGet, setAuthInvalidListener } from './api';
import {
  actorScopeKey,
  bootstrapMatchesScope,
  decideSessionRecovery,
  getAuthMe,
  getAuthStatus,
  humanizeApiError,
  logout as logoutRequest,
  nextAuthState,
  pinAvailabilityRefreshRequired,
  pinLoginAvailable,
  requiresForcedCredentialChange,
  splitClientHashRoute,
  visibleModules,
  type AuthStatus,
} from './auth.ts';
import { ApiError, type AuthMe, type Bootstrap } from './types';
import { BootstrapOwnerScreen, ChangeSecretScreen, LoginScreen, RelockOverlay, UserMenu } from './screens/AuthScreens';
import { focusElementNow } from './screens/admin/usePostCommitFocus.ts';
import { KasirScreen } from './screens/KasirScreen';
import { clearCartDraftsForUser } from './screens/kasir-draft.ts';
import { StockScreen } from './screens/StockScreen';
import { OpnameScreen } from './screens/OpnameScreen';
import { TransferScreen } from './screens/TransferScreen';
import { PiutangScreen } from './screens/PiutangScreen';
import { FraudScreen } from './screens/FraudScreen';
import { SalesReturnScreen } from './screens/SalesReturnScreen';
import { CustomerScreen } from './screens/CustomerScreen';
import { AccountingScreen } from './screens/admin/AccountingScreen';
import { AttachmentsScreen } from './screens/admin/AttachmentsScreen';
import { ApprovalsScreen } from './screens/admin/ApprovalsScreen';
import { AuditScreen } from './screens/admin/AuditScreen';
import { BackupScreen } from './screens/admin/BackupScreen';
import { SalesReturnsScreen } from './screens/admin/SalesReturnsScreen';
import { DevicesScreen } from './screens/admin/DevicesScreen';
import { PoliciesScreen } from './screens/admin/PoliciesScreen';
import { RolesScreen } from './screens/admin/RolesScreen';
import { UsersScreen } from './screens/admin/UsersScreen';

export function App() {
  return <AuthShell />;
}

function AuthShell() {
  const [loading, setLoading] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [me, setMe] = useState<AuthMe | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [pinStatus, setPinStatus] = useState<AuthStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const status = await getAuthStatus();
        if (cancelled) return;
        setRequiresSetup(status.requiresSetup);
        setPinStatus(status);
        if (!status.requiresSetup) {
          try {
            const currentMe = await getAuthMe();
            if (cancelled) return;
            setMe(currentMe);
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 401) && !cancelled) {
              setAuthError(humanizeApiError(error, 'Gagal membaca sesi aktif.'));
            }
          }
        }
      } catch (error) {
        if (!cancelled) setAuthError(humanizeApiError(error, 'Gagal membaca status autentikasi.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const [locked, setLocked] = useState(false);
  const relockFocusRestoreRef = useRef<HTMLElement | null>(null);
  const wasLockedRef = useRef(false);
  const meRef = useRef<AuthMe | null>(null);
  meRef.current = me;
  const lockedRef = useRef(false);
  lockedRef.current = locked;
  const suppressAuthInvalidRef = useRef(false);
  const recoveryInFlightRef = useRef(false);

  function rememberOperationalFocus(): void {
    const active = document.activeElement;
    relockFocusRestoreRef.current = active instanceof HTMLElement ? active : null;
  }

  function focusIfUsable(element: HTMLElement | null): boolean {
    if (element === null || !element.isConnected) return false;
    if (element.hasAttribute('disabled') || element.closest('[inert]') !== null) return false;
    return focusElementNow(element);
  }

  function restoreOperationalFocus(): void {
    const preferred = relockFocusRestoreRef.current;
    relockFocusRestoreRef.current = null;
    if (focusIfUsable(preferred)) return;
    if (focusIfUsable(document.querySelector<HTMLElement>('.scan-form input'))) return;
    focusIfUsable(document.getElementById('main-content'));
  }

  useEffect(() => {
    const wasLocked = wasLockedRef.current;
    wasLockedRef.current = locked;
    if (!wasLocked || locked || me === null) return;
    restoreOperationalFocus();
  }, [locked, me]);

  function authenticated(nextMe: AuthMe): void {
    setMe(nextMe);
    setLocked(false);
    setAuthError(null);
    setLoginNotice(null);
  }

  function bootstrapAuthenticated(nextMe: AuthMe): void {
    setRequiresSetup(false);
    authenticated(nextMe);
  }

  /**
   * Centralized recovery for session-invalidating responses. The shell
   * first re-reads /api/auth/me: when the session is secretly still valid
   * (stale CSRF token after rotation) the client state is silently renewed
   * and nothing else changes. When the session is truly gone the shell locks
   * in place rather than resetting: the operational tree stays mounted behind
   * the overlay, so a mid-draft cashier never loses work to session expiry.
   * Same-user re-authentication resumes exactly where the screen left off; a
   * different user receives a fresh operational instance while durable drafts
   * remain scoped to their owning user.
   */
  async function recoverInvalidSession(): Promise<void> {
    if (suppressAuthInvalidRef.current) return;
    if (meRef.current === null) return;
    if (recoveryInFlightRef.current) return;
    recoveryInFlightRef.current = true;
    try {
      let fresh: AuthMe | null = null;
      try {
        fresh = await getAuthMe();
      } catch {
        fresh = null;
      }
      const decision = decideSessionRecovery({
        hasSession: meRef.current !== null,
        alreadyLocked: lockedRef.current,
        refreshOutcome: fresh !== null ? 'renewed' : 'invalid',
      });
      if (decision === 'renew' && fresh !== null) {
        setMe(fresh);
        setAuthError(null);
        return;
      }
      if (decision === 'relock') {
        rememberOperationalFocus();
        setLocked(true);
        setAuthError(null);
      }
    } finally {
      recoveryInFlightRef.current = false;
    }
  }

  function unlockWith(nextMe: AuthMe): void {
    authenticated(nextMe);
  }

  async function abandonLockedSession(): Promise<void> {
    // The lock usually means the session is already dead server-side; the
    // logout is a best-effort cleanup and the client-side exit never depends
    // on it. Abandoning is the deliberate decision to discard the preserved
    // work, so the shell finally resets to a fresh login state here.
    suppressAuthInvalidRef.current = true;
    try {
      if (meRef.current !== null) await logoutRequest(meRef.current.csrfToken);
    } catch {
      // Session already dead or server unreachable; nothing more to revoke.
    } finally {
      suppressAuthInvalidRef.current = false;
    }
    try {
      if (typeof window !== 'undefined' && meRef.current !== null) clearCartDraftsForUser(window.localStorage, meRef.current.userId, meRef.current.deviceId);
    } catch {
      // Local cleanup is best-effort; the session is already being abandoned.
    }
    setLocked(false);
    setMe(null);
    setAuthError(null);
    setLoginNotice('Isian dibuang dan sesi ditutup. Masuk untuk memulai baru.');
  }

  useEffect(() => {
    setAuthInvalidListener(() => { void recoverInvalidSession(); });
    return () => setAuthInvalidListener(null);
    // The listener reads live state through refs only, so it is registered
    // once for the shell lifetime instead of re-registering per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function endSession(kind: 'logout' | 'switch'): Promise<void> {
    if (me === null) return;
    if (kind === 'switch') rememberOperationalFocus();
    // Deliberate exits coordinate locally: a 401 from the logout itself must
    // not re-enter the central recovery flow, and a failed logout must never
    // dead-end the exit path — an unreachable or already-dead server session
    // expires on its own server-side schedule either way.
    suppressAuthInvalidRef.current = true;
    let serverLogoutCompleted = true;
    try {
      await logoutRequest(me.csrfToken);
    } catch {
      serverLogoutCompleted = false;
    } finally {
      suppressAuthInvalidRef.current = false;
    }
    if (kind === 'logout') {
      try {
        if (typeof window !== 'undefined') clearCartDraftsForUser(window.localStorage, me.userId, me.deviceId);
      } catch {
        // Explicit logout must never be blocked by local cleanup; malformed or
        // inaccessible leftovers still fail closed on scope/integrity validation.
      }
    }
    if (kind === 'switch') {
      // User switch on a shared counter is a lock handover, not an abandonment:
      // the screen locks in place so the same user can resume preserved work,
      // while an identity change invalidates the in-memory workspace before it
      // can render. The previous session is already revoked server-side, and
      // the server remains the authority for every action the next user takes.
      setLocked(true);
      setAuthError(null);
      return;
    }
    setLocked(false);
    setMe(null);
    setAuthError(null);
    setLoginNotice(serverLogoutCompleted
      ? 'Anda sudah keluar dengan aman.'
      : 'Anda sudah keluar dari perangkat ini.');
  }

  const state = nextAuthState({ loading, requiresSetup, me });

  // PIN availability is a live server-resolved composite: an admin flipping
  // pin.enabled or a device enrollment/revocation must be reflected the next
  // time an authentication surface is presented rather than never. Each
  // presentation of the login screen or the relock overlay re-resolves the
  // status cheaply; a failed refresh keeps the last known value, which only
  // ever mis-hides or mis-shows a convenience surface — the login endpoints
  // remain the enforcement authority either way.
  useEffect(() => {
    if (!pinAvailabilityRefreshRequired(state, locked)) return;
    let cancelled = false;
    getAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setPinStatus(status);
        setRequiresSetup(status.requiresSetup);
      })
      .catch(() => { /* keep last known availability; enforcement is server-side */ });
    return () => { cancelled = true; };
  }, [state, locked]);

  if (state === 'loading') {
    return <main className="auth-shell"><section className="auth-card compact" aria-labelledby="auth-loading-title"><h1 id="auth-loading-title">KasirSendiri</h1><p role="status">Memeriksa sesi dan status toko…</p></section></main>;
  }
  if (state === 'setup') return <BootstrapOwnerScreen onAuthenticated={bootstrapAuthenticated} />;
  if (state === 'login') {
    return <LoginScreen
      onAuthenticated={authenticated}
      pinAvailable={pinLoginAvailable(pinStatus)}
      notice={loginNotice}
      shellError={authError}
    />;
  }
  if (me !== null) {
    // The authenticated tree is never unmounted by a lock transition itself:
    // the inert wrapper blocks all interaction while the overlay is up, but
    // React state — the cashier draft, payment allocations, transfer form —
    // survives underneath for the same actor scope. Re-authentication swaps
    // the me object; actor-scope changes then reset the operational subtree
    // instead of letting one user's memory render for another user.
    const screen = requiresForcedCredentialChange(me)
      ? <ChangeSecretScreen me={me} onChanged={authenticated} onLogout={() => endSession('logout')} shellError={authError} />
      : <OperationalApp me={me} onEndSession={endSession} shellError={authError} />;
    return <>
      <div style={{ display: 'contents' }} inert={locked}>{screen}</div>
      {locked && <RelockOverlay
        me={me}
        pinAvailable={pinLoginAvailable(pinStatus)}
        onUnlocked={unlockWith}
        onAbandon={abandonLockedSession}
      />}
    </>;
  }
  return null;
}

function OperationalApp({ me, onEndSession, shellError }: {
  me: AuthMe;
  onEndSession: (kind: 'logout' | 'switch') => Promise<void>;
  shellError: string | null;
}) {
  const [route, setRoute] = useState(window.location.hash || '#/kasir');
  const [bootstrap, setBootstrap] = useState<{ scopeKey: string; data: Bootstrap } | null>(null);
  const [refreshGeneration, setRefreshGeneration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const modules = visibleModules(me);
  const routeParts = splitClientHashRoute(route);
  const activeRoute = modules.find((module) => module.href === routeParts.path)?.href ?? modules[0]?.href ?? null;
  const activeModuleLabel = modules.find((module) => module.href === activeRoute)?.label ?? 'KasirSendiri';
  const routeSearch = activeRoute !== null && routeParts.path === activeRoute ? routeParts.search : '';
  const initialRouteFocusRef = useRef(true);
  const locationName = me.locationId === null
    ? 'semua lokasi'
    : bootstrap?.data.locations.find((location) => location.id === me.locationId)?.name ?? `lokasi ID ${me.locationId}`;
  const scopeKey = actorScopeKey(me);
  const canReadBootstrap = me.permissions.includes('bootstrap.read');
  const usableBootstrap = bootstrap !== null && bootstrapMatchesScope(bootstrap.scopeKey, scopeKey) ? bootstrap.data : null;
  const bootstrapIndependentRoute = activeRoute === '#/admin/users'
    || activeRoute === '#/admin/roles'
    || activeRoute === '#/admin/policies'
    || activeRoute === '#/admin/devices'
    || activeRoute === '#/approvals'
    || activeRoute === '#/audit'
    || activeRoute === '#/akuntansi'
    || activeRoute === '#/admin/backup'
    || activeRoute === '#/admin/attachments'
    || activeRoute === '#/admin/retur'
    || activeRoute === '#/pelanggan'
    || activeRoute === '#/fraud';

  function refresh(): void {
    setRefreshGeneration((generation) => generation + 1);
  }

  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || '#/kasir');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Scoped bootstrap data (accessible locations, stock, transfers, banks,
  // drawer sessions) is valid exactly for the actor scope it was fetched
  // under. A login, relock, or user switch that changes any scoping input —
  // user, device binding, network context, or the permission projection —
  // invalidates the data and re-fetches it for the new actor. While the
  // bootstrap is stale for the current scope the operational subtree is not
  // rendered at all: same-user relock does not move any scoping input and
  // therefore keeps its draft, whereas a user/scope change drops in-memory
  // workspace state immediately instead of merely hiding it. Once matching
  // bootstrap data arrives, screens mount fresh and user-owned durable drafts
  // can restore; the server remains the enforcement authority during the
  // brief refresh window.
  useEffect(() => {
    if (!canReadBootstrap) {
      // Identity-only administrators may administer users/roles without the
      // operational bootstrap capability. Do not manufacture a forbidden
      // request just to populate operational collections those routes do not
      // need; any stale scoped bootstrap remains hidden by the scope check.
      setError(null);
      return;
    }
    let cancelled = false;
    apiGet<Bootstrap>('/api/bootstrap')
      .then((data) => {
        if (cancelled) return;
        setBootstrap({ scopeKey, data });
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(humanizeApiError(err, 'Gagal memuat data operasional.'));
      });
    return () => { cancelled = true; };
  }, [scopeKey, refreshGeneration, canReadBootstrap]);

  useEffect(() => {
    if (activeRoute !== null && routeParts.path !== activeRoute) window.location.hash = activeRoute;
  }, [activeRoute, routeParts.path]);

  useEffect(() => {
    if (activeRoute === null) return;
    document.title = `${activeModuleLabel} — KasirSendiri`;
    if (initialRouteFocusRef.current) {
      initialRouteFocusRef.current = false;
      return;
    }
    document.getElementById('main-content')?.focus();
  }, [activeRoute, activeModuleLabel]);

  function focusMainContent(event: React.MouseEvent<HTMLAnchorElement>): void {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={focusMainContent}>Lewati ke konten utama</a>
    <nav className="module-nav" aria-label="Modul utama">
      <h1>KasirSendiri</h1>
      <button
        type="button"
        className="module-nav-toggle"
        aria-expanded={mobileNavOpen}
        aria-controls="module-nav-links"
        onClick={() => setMobileNavOpen((open) => !open)}
      >Menu modul</button>
      <div id="module-nav-links" className="module-nav-links" data-open={mobileNavOpen ? 'true' : 'false'}>
        {modules.map((module) => <a
          key={module.href}
          href={module.href}
          aria-current={activeRoute === module.href ? 'page' : undefined}
          onClick={() => setMobileNavOpen(false)}
        >{module.label}</a>)}
      </div>
      <UserMenu
        me={me}
        locationName={locationName}
        onLogout={() => onEndSession('logout')}
        onSwitchUser={() => onEndSession('switch')}
      />
    </nav>
    <main id="main-content" className="app-main" tabIndex={-1}>
    {shellError && <p className="error-banner" role="alert">{shellError}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {!bootstrap && !error && !bootstrapIndependentRoute && <p className="loading" role="status">Memuat data operasional…</p>}
    {bootstrap && !bootstrapMatchesScope(bootstrap.scopeKey, scopeKey) && !error && !bootstrapIndependentRoute && <p className="loading" role="status">Menyegarkan data operasional untuk scope akun ini…</p>}
    {modules.length === 0 && <p className="empty-state">Akun ini belum punya izin modul operasional. Minta owner/admin memeriksa hak akses; server tetap menjadi otoritas akhir.</p>}
    {activeRoute === '#/admin/users' && <UsersScreen key={`admin-users-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} routeSearch={routeSearch} />}
    {activeRoute === '#/admin/roles' && <RolesScreen key={`admin-roles-${scopeKey}`} me={me} routeSearch={routeSearch} />}
    {activeRoute === '#/admin/policies' && <PoliciesScreen key={`admin-policies-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} routeSearch={routeSearch} />}
    {activeRoute === '#/admin/devices' && <DevicesScreen key={`admin-devices-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} routeSearch={routeSearch} />}
    {activeRoute === '#/approvals' && <ApprovalsScreen
      key={`approvals-${scopeKey}-${routeSearch}`}
      me={me}
      locations={usableBootstrap?.locations ?? null}
      items={usableBootstrap?.items ?? null}
      routeSearch={routeSearch}
      operationalCatalogsLoading={canReadBootstrap && usableBootstrap === null && error === null}
    />}
    {activeRoute === '#/akuntansi' && <AccountingScreen key={`accounting-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} routeSearch={routeSearch} />}
    {activeRoute === '#/admin/backup' && <BackupScreen key={`backup-${scopeKey}`} me={me} />}
    {activeRoute === '#/admin/attachments' && <AttachmentsScreen key={`attachments-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} />}
    {activeRoute === '#/admin/retur' && <SalesReturnsScreen key={`sales-returns-${scopeKey}`} me={me} locations={usableBootstrap?.locations ?? []} banks={usableBootstrap?.banks ?? []} />}
    {activeRoute === '#/pelanggan' && <CustomerScreen key={`customers-${scopeKey}`} me={me} routeSearch={routeSearch} />}
    {activeRoute === '#/fraud' && <FraudScreen key={`fraud-${scopeKey}`} me={me} />}
    {activeRoute === '#/audit' && <AuditScreen
      key={`audit-${scopeKey}`}
      me={me}
      locations={usableBootstrap?.locations ?? null}
      routeSearch={routeSearch}
      operationalCatalogsLoading={canReadBootstrap && usableBootstrap === null && error === null}
    />}
    {usableBootstrap !== null && activeRoute !== null && !bootstrapIndependentRoute && <>
      {activeRoute === '#/kasir' && <KasirScreen key={`kasir-${scopeKey}`} bootstrap={usableBootstrap} onPosted={refresh} me={me} />}
      {activeRoute === '#/stok' && <StockScreen key={`stok-${scopeKey}`} bootstrap={usableBootstrap} me={me} />}
      {activeRoute === '#/opname' && <OpnameScreen key={`opname-${scopeKey}`} bootstrap={usableBootstrap} me={me} />}
      {activeRoute === '#/transfer' && <TransferScreen key={`transfer-${scopeKey}`} bootstrap={usableBootstrap} onChanged={refresh} me={me} />}
      {activeRoute === '#/piutang' && <PiutangScreen key={`piutang-${scopeKey}`} bootstrap={usableBootstrap} me={me} />}
      {activeRoute === '#/retur' && <SalesReturnScreen key={`retur-${scopeKey}`} bootstrap={usableBootstrap} onPosted={refresh} me={me} />}
    </>}
    </main>
  </div>;
}
