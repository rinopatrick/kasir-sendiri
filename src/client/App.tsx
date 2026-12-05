import { useEffect, useRef, useState } from 'react';
import { apiGet, setAuthInvalidListener } from './api';
import {
  getAuthMe,
  getAuthStatus,
  humanizeApiError,
  logout as logoutRequest,
  nextAuthState,
  pinLoginAvailable,
  requiresForcedCredentialChange,
  visibleModules,
  type AuthStatus,
} from './auth.ts';
import { ApiError, type AuthMe, type Bootstrap } from './types';
import { BootstrapOwnerScreen, ChangeSecretScreen, LoginScreen, UserMenu } from './screens/AuthScreens';
import { KasirScreen } from './screens/KasirScreen';
import { StockScreen } from './screens/StockScreen';
import { TransferScreen } from './screens/TransferScreen';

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

  const meRef = useRef<AuthMe | null>(null);
  meRef.current = me;
  const suppressAuthInvalidRef = useRef(false);
  const recoveryInFlightRef = useRef(false);

  function authenticated(nextMe: AuthMe): void {
    setMe(nextMe);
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
   * and nothing else changes. When the session is truly gone the shell must
   * reach a deterministic state rather than keep acting as if a dead session
   * were alive.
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
      if (meRef.current === null) return;
      if (fresh !== null) {
        setMe(fresh);
        setAuthError(null);
        return;
      }
      setMe(null);
      setAuthError(null);
      setLoginNotice('Sesi berakhir. Masuk lagi untuk melanjutkan.');
    } finally {
      recoveryInFlightRef.current = false;
    }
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
    setMe(null);
    setAuthError(null);
    setLoginNotice(kind === 'switch'
      ? 'Sesi pengguna sebelumnya ditutup. Masuk dengan akun berikutnya.'
      : serverLogoutCompleted
        ? 'Anda sudah keluar dengan aman.'
        : 'Anda sudah keluar dari perangkat ini.');
  }

  const state = nextAuthState({ loading, requiresSetup, me });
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
  if (me !== null && requiresForcedCredentialChange(me)) {
    return <ChangeSecretScreen me={me} onChanged={authenticated} onLogout={() => endSession('logout')} shellError={authError} />;
  }
  if (me !== null) return <OperationalApp me={me} onEndSession={endSession} shellError={authError} />;
  return null;
}

function OperationalApp({ me, onEndSession, shellError }: {
  me: AuthMe;
  onEndSession: (kind: 'logout' | 'switch') => Promise<void>;
  shellError: string | null;
}) {
  const [route, setRoute] = useState(window.location.hash || '#/kasir');
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modules = visibleModules(me);
  const activeRoute = modules.some((module) => module.href === route) ? route : modules[0]?.href ?? null;
  const locationName = me.locationId === null
    ? 'semua lokasi'
    : bootstrap?.locations.find((location) => location.id === me.locationId)?.name ?? `lokasi ID ${me.locationId}`;

  function refresh(): void {
    apiGet<Bootstrap>('/api/bootstrap')
      .then((data) => { setBootstrap(data); setError(null); })
      .catch((err) => setError(humanizeApiError(err, 'Gagal memuat data operasional.')));
  }

  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || '#/kasir');
    window.addEventListener('hashchange', onHash);
    refresh();
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (activeRoute !== null && route !== activeRoute) window.location.hash = activeRoute;
  }, [activeRoute, route]);

  return <main className="app-shell">
    <nav className="module-nav" aria-label="Modul utama">
      <h1>KasirSendiri</h1>
      {modules.map((module) => <a key={module.href} href={module.href} aria-current={activeRoute === module.href ? 'page' : undefined}>{module.label}</a>)}
      <UserMenu
        me={me}
        locationName={locationName}
        onLogout={() => onEndSession('logout')}
        onSwitchUser={() => onEndSession('switch')}
      />
    </nav>
    {shellError && <p className="error-banner" role="alert">{shellError}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {!bootstrap && !error && <p className="loading" role="status">Memuat data operasional…</p>}
    {modules.length === 0 && <p className="empty-state">Akun ini belum punya izin modul operasional. Minta owner/admin memeriksa hak akses; server tetap menjadi otoritas akhir.</p>}
    {bootstrap && activeRoute === '#/kasir' && <KasirScreen bootstrap={bootstrap} onPosted={refresh} me={me} />}
    {bootstrap && activeRoute === '#/stok' && <StockScreen bootstrap={bootstrap} me={me} />}
    {bootstrap && activeRoute === '#/transfer' && <TransferScreen bootstrap={bootstrap} onChanged={refresh} me={me} />}
  </main>;
}
