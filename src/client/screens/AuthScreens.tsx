import { useEffect, useRef, useState } from 'react';
import { bootstrapOwner, changeSecret, decideRelockLogin, humanizeApiError, login, loginPin, logout } from '../auth.ts';
import type { AuthMe } from '../types.ts';

interface AuthenticatedHandler {
  onAuthenticated: (me: AuthMe) => void;
}

function deviceTypeLabel(type: AuthMe['deviceType']): string {
  if (type === 'counter') return 'kasir';
  if (type === 'owner_remote') return 'owner remote';
  return 'backoffice';
}

export function BootstrapOwnerScreen({ onAuthenticated }: AuthenticatedHandler) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [locationId, setLocationId] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    const parsedLocationId = Number(locationId);
    if (!Number.isInteger(parsedLocationId) || parsedLocationId <= 0) {
      setError('ID lokasi harus berupa angka bulat lebih dari nol.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak sama.');
      setPassword('');
      setConfirmPassword('');
      return;
    }
    setBusy(true);
    try {
      const me = await bootstrapOwner({
        username: username.trim(),
        displayName: displayName.trim(),
        password,
        deviceName: deviceName.trim(),
        locationId: parsedLocationId,
      });
      onAuthenticated(me);
    } catch (err) {
      setError(humanizeApiError(err, 'Setup owner pertama gagal. Periksa isian, lalu coba lagi.'));
    } finally {
      setPassword('');
      setConfirmPassword('');
      setBusy(false);
    }
  }

  return <main className="auth-shell">
    <section className="auth-card" aria-labelledby="bootstrap-title">
      <p className="auth-kicker">Setup pertama</p>
      <h1 id="bootstrap-title">Buat akun owner toko</h1>
      <p className="auth-copy">Setup ini hanya dilakukan sekali untuk membuat owner pertama. KasirSendiri tidak memakai username atau password bawaan; pilih credential khusus toko Anda dan simpan baik-baik.</p>
      <form className="auth-form" onSubmit={submit}>
        <label>Username<input autoFocus autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
        <label>Nama tampilan<input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="bootstrap-password-help" required /></label>
        <label>Konfirmasi password<input type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
        <p className="field-help" id="bootstrap-password-help">Password minimal 12 karakter. Kolom password tidak menampilkan plaintext.</p>
        <label>Nama perangkat<input autoComplete="off" placeholder="Contoh: Laptop backoffice" value={deviceName} onChange={(event) => setDeviceName(event.target.value)} required /></label>
        <label>ID lokasi<input inputMode="numeric" value={locationId} onChange={(event) => setLocationId(event.target.value)} aria-describedby="bootstrap-location-help" required /></label>
        <p className="field-help" id="bootstrap-location-help">Isi nomor ID lokasi tempat perangkat ini bekerja. Pada instalasi baru, lokasi utama biasanya ID 1.</p>
        <button type="submit" disabled={busy}>{busy ? 'Membuat owner…' : 'Buat owner pertama'}</button>
      </form>
      {error && <p className="error-banner" role="alert">{error}</p>}
    </section>
  </main>;
}

export function LoginScreen({ onAuthenticated, pinAvailable, notice, shellError }: AuthenticatedHandler & { pinAvailable: boolean; notice?: string | null; shellError?: string | null }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'pin' | null>(null);

  async function submitPassword(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy('password');
    try {
      onAuthenticated(await login(username.trim(), password));
    } catch (err) {
      setError(humanizeApiError(err, 'Login gagal. Coba lagi.'));
    } finally {
      setPassword('');
      setBusy(null);
    }
  }

  async function submitPin(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy('pin');
    try {
      onAuthenticated(await loginPin(username.trim(), pin));
    } catch (err) {
      setError(humanizeApiError(err, 'Login PIN gagal. Coba lagi.'));
    } finally {
      setPin('');
      setBusy(null);
    }
  }

  return <main className="auth-shell">
    <section className="auth-card" aria-labelledby="login-title">
      <p className="auth-kicker">KasirSendiri</p>
      <h1 id="login-title">Masuk ke toko</h1>
      <p className="auth-copy">Gunakan akun masing-masing. Jangan memakai akun bersama agar setiap transaksi tercatat atas nama orang yang benar.</p>
      {notice && <p className="success-banner" role="status">{notice}</p>}
      {shellError && <p className="error-banner" role="alert">{shellError}</p>}
      <form className="auth-form" onSubmit={submitPassword}>
        <label>Username<input autoFocus autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button type="submit" disabled={busy !== null}>{busy === 'password' ? 'Memeriksa…' : 'Masuk'}</button>
      </form>
      {pinAvailable && <section className="pin-login-section" aria-labelledby="pin-login-title">
        <h2 id="pin-login-title">PIN cepat kasir</h2>
        <p className="field-help">PIN hanya untuk perangkat kasir terdaftar. Aksi sensitif tetap memakai password atau approval.</p>
        <form className="auth-form" onSubmit={submitPin}>
          <label>Username<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
          <label>PIN<input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(event) => setPin(event.target.value)} required /></label>
          <button type="submit" disabled={busy !== null}>{busy === 'pin' ? 'Memeriksa…' : 'Masuk dengan PIN'}</button>
        </form>
      </section>}
      {error && <p className="error-banner" role="alert">{error}</p>}
    </section>
  </main>;
}

/**
 * Shared forced-change credential form. Used full-screen after a fresh login
 * and inside the relock overlay, where the operational tree must stay mounted
 * behind the dialog so the preserved draft survives the credential rotation.
 */
function ChangeSecretForm({ me, onChanged, shellError }: {
  me: AuthMe;
  onChanged: (me: AuthMe) => void;
  shellError?: string | null;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Konfirmasi password baru tidak sama.');
      setPassword('');
      setConfirmPassword('');
      return;
    }
    setBusy(true);
    try {
      onChanged(await changeSecret({ currentPassword, password }, me.csrfToken));
    } catch (err) {
      setError(humanizeApiError(err, 'Password belum berhasil diganti. Coba lagi.'));
    } finally {
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setBusy(false);
    }
  }

  return <>
    {shellError && <p className="error-banner" role="alert">{shellError}</p>}
    <form className="auth-form" onSubmit={submit}>
      <label>Password saat ini<input autoFocus type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
      <label>Password baru<input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <label>Konfirmasi password baru<input type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
      <button type="submit" disabled={busy}>{busy ? 'Mengganti…' : 'Ganti password'}</button>
    </form>
    {error && <p className="error-banner" role="alert">{error}</p>}
  </>;
}

export function ChangeSecretScreen({ me, onChanged, onLogout, shellError }: {
  me: AuthMe;
  onChanged: (me: AuthMe) => void;
  onLogout: () => Promise<void>;
  shellError?: string | null;
}) {
  const [busy, setBusy] = useState(false);

  async function logoutAndClear(): Promise<void> {
    setBusy(true);
    try { await onLogout(); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell">
    <section className="auth-card" aria-labelledby="change-secret-title">
      <p className="auth-kicker">Keamanan akun</p>
      <h1 id="change-secret-title">Ganti password wajib</h1>
      <p className="auth-copy">Akun <strong>{me.displayName}</strong> masih memakai password sementara. Ganti password dulu sebelum membuka modul toko; server menolak akses lain sampai penggantian selesai.</p>
      <ChangeSecretForm me={me} onChanged={onChanged} shellError={shellError} />
      <button className="secondary-action" type="button" disabled={busy} onClick={() => { void logoutAndClear(); }}>Keluar</button>
    </section>
  </main>;
}

export function RelockOverlay({ me, pinAvailable, onUnlocked, onAbandon }: {
  me: AuthMe;
  pinAvailable: boolean;
  onUnlocked: (nextMe: AuthMe) => void;
  onAbandon: () => Promise<void>;
}) {
  const [username, setUsername] = useState(me.username);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'pin' | 'abandon' | 'switch' | null>(null);
  const [abandonArmed, setAbandonArmed] = useState(false);
  // A must-change identity must never unlock the shell directly: the
  // operational tree would unmount for the forced-change interstitial and
  // the preserved draft would die. Instead the overlay routes the account
  // into its own forced-change stage — the operational tree stays mounted
  // behind the dialog the whole time, and only the completed, gate-free
  // identity unlocks the screen into the preserved state.
  const [stage, setStage] = useState<'credentials' | 'forced-change'>('credentials');
  const [pendingMe, setPendingMe] = useState<AuthMe | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function trapTab(event: KeyboardEvent): void {
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (dialog === null) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'));
      if (focusable.length === 0) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (active === null || !dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      }
    }
    document.addEventListener('keydown', trapTab, true);
    return () => document.removeEventListener('keydown', trapTab, true);
  }, []);

  function handleLoginResult(nextMe: AuthMe): void {
    if (decideRelockLogin(nextMe) === 'forced-change') {
      setPendingMe(nextMe);
      setStage('forced-change');
      return;
    }
    onUnlocked(nextMe);
  }

  async function submitPassword(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy('password');
    try {
      handleLoginResult(await login(username.trim(), password));
    } catch (err) {
      setError(humanizeApiError(err, 'Login gagal. Coba lagi.'));
    } finally {
      setPassword('');
      setBusy(null);
    }
  }

  async function submitPin(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy('pin');
    try {
      handleLoginResult(await loginPin(username.trim(), pin));
    } catch (err) {
      setError(humanizeApiError(err, 'Login PIN gagal. Coba lagi.'));
    } finally {
      setPin('');
      setBusy(null);
    }
  }

  async function revokePendingSession(): Promise<void> {
    // A completed login inside this overlay already replaced the browser
    // session cookie, so the live server session belongs to the pending
    // identity. Revoke it explicitly when the flow leaves it behind rather
    // than leaving it to expire on its own schedule.
    if (pendingMe === null) return;
    try { await logout(pendingMe.csrfToken); }
    catch { /* best-effort revoke; the session expires server-side regardless */ }
  }

  async function returnToCredentials(): Promise<void> {
    setBusy('switch');
    try {
      await revokePendingSession();
      setPendingMe(null);
      setStage('credentials');
      setError(null);
    } finally { setBusy(null); }
  }

  async function abandon(): Promise<void> {
    if (!abandonArmed) {
      setAbandonArmed(true);
      return;
    }
    setBusy('abandon');
    try {
      await revokePendingSession();
      await onAbandon();
    }
    finally { setBusy(null); }
  }

  return <div className="relock-backdrop">
    <section ref={dialogRef} className="relock-dialog" role="dialog" aria-modal="true" aria-labelledby="relock-title">
      <p className="auth-kicker">Sesi berakhir</p>
      <h1 id="relock-title">Layar terkunci</h1>
      {stage === 'forced-change' && pendingMe !== null ? <>
        <p className="auth-copy">Akun <strong>{pendingMe.displayName}</strong> masih memakai password sementara. Ganti password dulu untuk membuka layar ini; isian yang sedang dikerjakan tetap tersimpan di belakang layar dan lanjut persis setelah penggantian selesai.</p>
        <ChangeSecretForm me={pendingMe} onChanged={onUnlocked} />
        <button type="button" className="secondary-action" disabled={busy !== null} onClick={() => { void returnToCredentials(); }}>Masuk dengan akun lain</button>
      </> : <>
        <p className="auth-copy">Isian yang sedang dikerjakan tetap tersimpan di belakang layar ini. Masuk lagi dengan akun yang sama atau akun lain untuk melanjutkan pekerjaan di perangkat ini.</p>
        <form className="auth-form" onSubmit={submitPassword}>
          <label>Username<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
          <label>Password<input autoFocus type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <button type="submit" disabled={busy !== null}>{busy === 'password' ? 'Memeriksa…' : 'Buka kunci'}</button>
        </form>
        {pinAvailable && <section className="pin-login-section" aria-labelledby="relock-pin-title">
          <h2 id="relock-pin-title">PIN cepat kasir</h2>
          <p className="field-help">PIN hanya untuk perangkat kasir terdaftar. Aksi sensitif tetap memakai password atau approval.</p>
          <form className="auth-form" onSubmit={submitPin}>
            <label>Username<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
            <label>PIN<input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(event) => setPin(event.target.value)} required /></label>
            <button type="submit" disabled={busy !== null}>{busy === 'pin' ? 'Memeriksa…' : 'Masuk dengan PIN'}</button>
          </form>
        </section>}
        {error && <p className="error-banner" role="alert">{error}</p>}
      </>}
      <button
        type="button"
        className={abandonArmed ? 'secondary-action relock-abandon armed' : 'secondary-action relock-abandon'}
        disabled={busy !== null}
        onClick={() => { void abandon(); }}
      >{abandonArmed ? 'Isian akan dibuang. Klik lagi untuk keluar.' : 'Keluar dan buang isian'}</button>
    </section>
  </div>;
}

export function UserMenu({ me, locationName, onLogout, onSwitchUser }: {
  me: AuthMe;
  locationName: string;
  onLogout: () => Promise<void>;
  onSwitchUser: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<'logout' | 'switch' | null>(null);
  async function run(kind: 'logout' | 'switch', action: () => Promise<void>): Promise<void> {
    if (busy !== null) return;
    setBusy(kind);
    try { await action(); }
    finally { setBusy(null); }
  }
  return <div className="user-menu" role="group" aria-label="Sesi pengguna">
    <span className="user-menu-identity"><strong>{me.displayName}</strong> <span className="muted">@{me.username}</span></span>
    <span className="user-menu-context">{deviceTypeLabel(me.deviceType)} · perangkat {me.deviceId} · {locationName}{me.isRemote ? ' · remote' : ''}</span>
    <button type="button" disabled={busy !== null} onClick={() => { void run('switch', onSwitchUser); }}>{busy === 'switch' ? 'Memproses…' : 'Ganti pengguna'}</button>
    <button type="button" disabled={busy !== null} onClick={() => { void run('logout', onLogout); }}>{busy === 'logout' ? 'Keluar…' : 'Keluar'}</button>
  </div>;
}
