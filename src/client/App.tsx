import { useEffect, useState } from 'react';
import { apiGet } from './api';
import {
  getAuthMe,
  getAuthStatus,
  humanizeApiError,
  logout as logoutRequest,
  nextAuthState,
  pinLoginAvailable,
  requiresForcedCredentialChange,
  visibleModules,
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
  const [lastDeviceType, setLastDeviceType] = useState<AuthMe['deviceType'] | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const status = await getAuthStatus();
        if (cancelled) return;
        setRequiresSetup(status.requiresSetup);
        if (!status.requiresSetup) {
          try {
            const currentMe = await getAuthMe();
            if (cancelled) return;
            setMe(currentMe);
            setLastDeviceType(currentMe.deviceType);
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

  function authenticated(nextMe: AuthMe): void {
    setMe(nextMe);
    setLastDeviceType(nextMe.deviceType);
    setAuthError(null);
    setLoginNotice(null);
  }

  function bootstrapAuthenticated(nextMe: AuthMe): void {
    setRequiresSetup(false);
    authenticated(nextMe);
  }

  async function endSession(kind: 'logout' | 'switch'): Promise<void> {
    if (me === null) return;
    try {
      await logoutRequest(me.csrfToken);
      setMe(null);
      setAuthError(null);
      setLoginNotice(kind === 'switch'
        ? 'Sesi pengguna sebelumnya ditutup. Masuk dengan akun berikutnya.'
        : 'Anda sudah keluar dengan aman.');
    } catch (error) {
      setAuthError(humanizeApiError(error, 'Logout belum berhasil. Coba lagi.'));
    }
  }

  const state = nextAuthState({ loading, requiresSetup, me });
  if (state === 'loading') {
    return <main className="auth-shell"><section className="auth-card compact" aria-labelledby="auth-loading-title"><h1 id="auth-loading-title">KasirSendiri</h1><p role="status">Memeriksa sesi dan status toko…</p></section></main>;
  }
  if (state === 'setup') return <BootstrapOwnerScreen onAuthenticated={bootstrapAuthenticated} />;
  if (state === 'login') {
    return <LoginScreen
      onAuthenticated={authenticated}
      pinAvailable={pinLoginAvailable(lastDeviceType)}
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
