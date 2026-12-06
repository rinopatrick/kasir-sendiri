import { useEffect, useRef, useState } from 'react';
import { resetAdminUserSecret, setAdminUserStatus } from '../../admin-api.ts';
import { humanizeApiError } from '../../auth.ts';
import type { AdminUser, AuthMe } from '../../types.ts';
import {
  RESET_SECRET_CONFIRMATION_COPY,
  destructiveConfirmationSatisfied,
  resetSecretSubmission,
  userStatusActionView,
  type ResetPinMode,
} from './admin-model.ts';

export function UserStatusPanel({ user, me, onUpdated }: {
  user: AdminUser;
  me: AuthMe;
  onUpdated: (user: AdminUser) => void;
}) {
  const view = userStatusActionView(user, me.userId, me.permissions.includes('auth.user.manage'));
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);

  if (view.kind === 'hidden') return <p className="field-help">Aksi status pengguna disembunyikan karena akun ini tidak punya izin mengelola pengguna.</p>;
  if (view.kind === 'blocked') return <p className="field-help">{view.blockedReason}</p>;

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (view.reasonRequired && reason.trim() === '') {
      setError('Alasan perubahan status wajib diisi.');
      return;
    }
    if (view.destructive && view.confirmationCopy !== null && !destructiveConfirmationSatisfied(confirmation, view.confirmationCopy)) {
      setError(`Ketik persis ${view.confirmationCopy} untuk melanjutkan.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await setAdminUserStatus(user.id, view.kind === 'disable', reason.trim() === '' ? undefined : reason.trim(), me.csrfToken);
      setOpen(false);
      setReason('');
      setConfirmation('');
      onUpdated(updated);
    } catch (err) {
      setError(humanizeApiError(err, 'Status pengguna belum berubah. Coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  function cancel(): void {
    setOpen(false);
    setReason('');
    setConfirmation('');
    setError(null);
    window.setTimeout(() => openButtonRef.current?.focus(), 0);
  }

  return <div className="admin-action-block">
    {!open ? <button ref={openButtonRef} type="button" onClick={() => { setOpen(true); setError(null); }}>{view.label}</button> : <form className="admin-form" onSubmit={submit}>
      {view.destructive && <p className="admin-warning">Menonaktifkan pengguna langsung mencabut sesi aktifnya. Aksi ini teraudit; ketik konfirmasi exact untuk melanjutkan.</p>}
      <label>Alasan{view.reasonRequired ? '' : ' (opsional)'}<input autoFocus value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required={view.reasonRequired} /></label>
      {view.destructive && view.confirmationCopy !== null && <label>Ketik persis <strong>{view.confirmationCopy}</strong><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" required /></label>}
      <div className="admin-button-row">
        <button type="submit" disabled={busy}>{busy ? 'Memproses…' : view.label}</button>
        <button type="button" className="secondary-action" disabled={busy} onClick={cancel}>Batal</button>
      </div>
    </form>}
    {error && <p className="error-banner" role="alert">{error}</p>}
  </div>;
}

export function ResetSecretPanel({ user, me, onReset, onSecretDismissed }: {
  user: AdminUser;
  me: AuthMe;
  onReset: (user: AdminUser) => void;
  onSecretDismissed: () => void;
}) {
  const canManage = me.permissions.includes('auth.user.manage');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [resetPassword, setResetPassword] = useState(true);
  const [pinMode, setPinMode] = useState<ResetPinMode>('unchanged');
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeSecretRef = useRef<HTMLButtonElement | null>(null);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (temporaryPassword !== null) closeSecretRef.current?.focus();
  }, [temporaryPassword]);

  if (!canManage) return null;

  function clearForm(): void {
    setReason('');
    setResetPassword(true);
    setPinMode('unchanged');
    setPin('');
    setConfirmation('');
    setError(null);
  }

  function cancel(): void {
    setOpen(false);
    clearForm();
    window.setTimeout(() => openButtonRef.current?.focus(), 0);
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const submission = resetSecretSubmission({ reason, resetPassword, pinMode, pin });
    if (!submission.ok) {
      setError(submission.error);
      return;
    }
    if (!destructiveConfirmationSatisfied(confirmation, RESET_SECRET_CONFIRMATION_COPY)) {
      setError(`Ketik persis ${RESET_SECRET_CONFIRMATION_COPY} untuk melanjutkan.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await resetAdminUserSecret(user.id, submission.body, me.csrfToken);
      onReset(result.user);
      setPin('');
      setConfirmation('');
      if (result.temporaryPassword !== undefined) {
        setTemporaryPassword(result.temporaryPassword);
      } else {
        clearForm();
        setOpen(false);
        onSecretDismissed();
      }
    } catch (err) {
      setError(humanizeApiError(err, 'Reset secret belum berhasil. Coba lagi.'));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  if (temporaryPassword !== null) {
    return <div className="secret-result" role="group" aria-labelledby="temporary-secret-title">
      <h4 id="temporary-secret-title">Password sementara baru</h4>
      <p>Server menampilkan secret ini hanya pada respons reset. Salin dan serahkan lewat jalur aman sekarang; jangan simpan di chat atau catatan terbuka.</p>
      <output className="secret-output" aria-label="Password sementara baru">{temporaryPassword}</output>
      <button ref={closeSecretRef} type="button" onClick={() => {
        setTemporaryPassword(null);
        clearForm();
        setOpen(false);
        onSecretDismissed();
      }}>Sudah disalin, hapus tampilan secret</button>
    </div>;
  }

  return <div className="admin-action-block">
    {!open ? <button ref={openButtonRef} type="button" onClick={() => { setOpen(true); setError(null); }}>Reset secret pengguna</button> : <form className="admin-form" onSubmit={submit}>
      <p className="admin-warning">Reset secret mencabut sesi aktif pengguna dan memaksa penggantian password. Aksi ini sensitif; ketik konfirmasi exact untuk melanjutkan.</p>
      <label>Alasan reset<input autoFocus value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /></label>
      <label className="admin-check-inline"><input type="checkbox" checked={resetPassword} onChange={(event) => setResetPassword(event.target.checked)} /> Reset password dan buat password sementara baru</label>
      <label>Aksi PIN<select value={pinMode} onChange={(event) => setPinMode(event.target.value as ResetPinMode)}>
        <option value="unchanged">PIN tidak diubah</option>
        <option value="set">Set PIN baru</option>
        <option value="clear">Hapus / nonaktifkan PIN</option>
      </select></label>
      {pinMode === 'set' && <label>PIN baru<input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(event) => setPin(event.target.value)} required /></label>}
      <label>Ketik persis <strong>{RESET_SECRET_CONFIRMATION_COPY}</strong><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" required /></label>
      <div className="admin-button-row">
        <button type="submit" disabled={busy}>{busy ? 'Mereset…' : 'Reset secret'}</button>
        <button type="button" className="secondary-action" disabled={busy} onClick={cancel}>Batal</button>
      </div>
    </form>}
    {error && <p className="error-banner" role="alert">{error}</p>}
  </div>;
}
