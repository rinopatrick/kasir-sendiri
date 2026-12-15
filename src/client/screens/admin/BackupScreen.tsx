import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createBackup,
  createBackupCopy,
  listBackups,
  runBackupDrill,
  verifyBackupCopy,
  verifyBackupSnapshot,
  type BackupInventoryRecord,
  type BackupOperationalStatus,
  type BackupVerificationRecord,
} from '../../backup-api.ts';
import { hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import type { AuthMe } from '../../types.ts';
import { backupCopyDestinationError, backupManualBlockerMessage, backupManualReadiness, backupPlaintextCopyBlockerMessage, backupVerificationOutcomeMessage, backupVerificationOutcomeTone, formatBackupBytes } from './backup-model.ts';

type BusyAction = 'load' | 'create' | `verify:${string}` | `copy:${string}` | `verify-copy:${string}` | `drill:${string}` | null;

function BackupCopies({ backup, me, busyAction, onVerifyCopy }: {
  backup: BackupInventoryRecord;
  me: AuthMe;
  busyAction: BusyAction;
  onVerifyCopy: (backup: BackupInventoryRecord, copyId: string) => Promise<void>;
}) {
  if (backup.copies.length === 0) return <p className="empty-state compact-empty">Belum ada salinan lokal ter-track.</p>;
  return <ul className="backup-copy-list">
    {backup.copies.map((copy) => <li key={copy.id}>
      <div>
        <strong>{copy.status}</strong> · <code>{copy.copyPath}</code><br />
        <span className="muted">{formatBackupBytes(copy.bytes)} · SHA-256 <code>{copy.sha256}</code></span>
      </div>
      {hasPermission(me, 'backup.verify') && <button
        type="button"
        className="secondary-action"
        disabled={busyAction !== null}
        onClick={() => void onVerifyCopy(backup, copy.id)}
      >{busyAction === `verify-copy:${copy.id}` ? 'Memverifikasi…' : 'Verifikasi salinan'}</button>}
    </li>)}
  </ul>;
}

function BackupCopyForm({ backup, busyAction, destinationRoot, validationError, onDestinationChange, onSubmit }: {
  backup: BackupInventoryRecord;
  busyAction: BusyAction;
  destinationRoot: string;
  validationError: string | null;
  onDestinationChange: (value: string) => void;
  onSubmit: (backup: BackupInventoryRecord) => Promise<void>;
}) {
  const plaintextCopyBlocker = backupPlaintextCopyBlockerMessage(backup.manifestFormatVersion);
  const blockerId = `backup-copy-blocker-${backup.id}`;
  return <form className="backup-copy-form" onSubmit={(event) => {
    event.preventDefault();
    if (plaintextCopyBlocker === null) void onSubmit(backup);
  }}>
    <label htmlFor={`backup-copy-${backup.id}`}>Folder tujuan salinan lokal</label>
    <input
      id={`backup-copy-${backup.id}`}
      value={destinationRoot}
      autoComplete="off"
      placeholder="contoh: D:\backup-kasir"
      disabled={plaintextCopyBlocker !== null}
      aria-describedby={plaintextCopyBlocker === null ? undefined : blockerId}
      onChange={(event) => onDestinationChange(event.target.value)}
    />
    <button
      type="submit"
      disabled={busyAction !== null || plaintextCopyBlocker !== null}
      aria-describedby={plaintextCopyBlocker === null ? undefined : blockerId}
    >{busyAction === `copy:${backup.id}` ? 'Menyalin…' : 'Buat salinan lokal'}</button>
    {plaintextCopyBlocker !== null && <p className="field-help" id={blockerId}>{plaintextCopyBlocker}</p>}
    {validationError && <p className="error-banner" role="alert">{validationError}</p>}
    {plaintextCopyBlocker === null && <p className="field-help">Hanya path absolut lokal. Path jaringan/UNC ditolak server.</p>}
  </form>;
}

export function BackupScreen({ me }: { me: AuthMe }) {
  const [backups, setBackups] = useState<BackupInventoryRecord[]>([]);
  const [operationalStatus, setOperationalStatus] = useState<BackupOperationalStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [copyRoots, setCopyRoots] = useState<Record<string, string>>({});
  const [copyErrors, setCopyErrors] = useState<Record<string, string>>({});
  const generationRef = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setLoading(true);
    try {
      const response = await listBackups();
      if (generationRef.current !== generation) return;
      setBackups(response.backups);
      setOperationalStatus(response.operationalStatus);
      setError(null);
    } catch (loadError) {
      if (generationRef.current !== generation) return;
      setError(humanizeApiError(loadError, 'Gagal memuat inventaris backup.'));
    } finally {
      if (generationRef.current === generation) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { generationRef.current += 1; };
  }, [load]);

  async function runMutation(busy: Exclude<BusyAction, null>, mutation: () => Promise<{ verification?: BackupVerificationRecord }>, fallback: string): Promise<void> {
    setBusyAction(busy);
    setError(null);
    setNotice(null);
    try {
      const result = await mutation();
      setNotice(result.verification === undefined
        ? { message: 'Aksi backup selesai dan evidence audit dicatat server.', tone: 'success' }
        : { message: backupVerificationOutcomeMessage(result.verification), tone: backupVerificationOutcomeTone(result.verification) });
      await load();
    } catch (mutationError) {
      setError(humanizeApiError(mutationError, fallback));
    } finally {
      setBusyAction(null);
    }
  }

  async function submitCopy(backup: BackupInventoryRecord): Promise<void> {
    const destinationRoot = (copyRoots[backup.id] ?? '').trim();
    const validationError = backupCopyDestinationError(destinationRoot);
    if (validationError !== null) {
      setCopyErrors((current) => ({ ...current, [backup.id]: validationError }));
      return;
    }
    setCopyErrors((current) => ({ ...current, [backup.id]: '' }));
    await runMutation(`copy:${backup.id}`, async () => {
      await createBackupCopy(backup.id, destinationRoot, me.csrfToken);
      return { verification: undefined };
    }, 'Gagal membuat salinan lokal ter-track.');
  }

  const manualBackupReadiness = backupManualReadiness(operationalStatus);
  const manualBackupBlocker = operationalStatus?.manualBackupBlocker ?? null;
  const manualBlockerMessage = backupManualBlockerMessage(manualBackupBlocker);

  return <section className="module-screen admin-screen backup-screen">
    <h1>Backup</h1>
    <p className="admin-copy">Inventaris backup manual lokal dan evidence verifikasi. Backup baru memakai paket protected v2 yang terenkripsi dan bertanda tangan. Snapshot plaintext internal tetap berada di media lokal dan tidak ditawarkan sebagai salinan operator.</p>
    <div className="backup-warning" role="alert">
      <strong>Restore produksi belum aktif.</strong> Surface ini fail-closed dan hanya untuk backup manual, inventaris, verifikasi snapshot/salinan, serta uji restore file non-produksi. Tidak ada aktivasi, replay/merge, cloud, scheduler, atau restore produksi.
    </div>
    {manualBlockerMessage !== null && <div className="backup-warning" role="status" id="backup-manual-blocker">
      <strong>Backup manual belum tersedia.</strong> {manualBlockerMessage}
    </div>}
    <div className="admin-button-row">
      {hasPermission(me, 'backup.create') && <button
        type="button"
        disabled={busyAction !== null || manualBackupReadiness !== 'ready'}
        aria-describedby={manualBlockerMessage === null ? undefined : 'backup-manual-blocker'}
        onClick={() => void runMutation('create', () => createBackup(me.csrfToken), 'Gagal membuat backup manual.')}
      >
        {busyAction === 'create' ? 'Membuat backup…' : 'Buat backup manual'}
      </button>}
      <button type="button" className="secondary-action" disabled={busyAction !== null || loading} onClick={() => void load()}>Muat ulang</button>
    </div>
    {notice && <p className={notice.tone === 'error' ? 'error-banner' : 'success-banner'} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.message}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {loading && <p className="loading" role="status">Memuat inventaris backup…</p>}
    {!loading && backups.length === 0 && error === null && <p className="empty-state">Belum ada backup manual. Buat backup pertama hanya setelah media lokal yang aman tersedia.</p>}
    {!loading && backups.length > 0 && <div className="table-scroll" role="region" aria-label="Inventaris backup manual" tabIndex={0}><table className="dense-table small backup-table">
      <thead><tr><th>Waktu</th><th>Status</th><th>Metadata</th><th>Lokasi file</th><th>Salinan lokal</th><th>Aksi operator</th></tr></thead>
      <tbody>{backups.map((backup) => <tr key={backup.id}>
        <td>{formatDateTime(backup.createdAt)}<br /><span className="muted"><code>{backup.id}</code></span></td>
        <td><strong>{backup.status}</strong><br /><span className="muted">autentikasi: {backup.authenticityStatus}</span></td>
        <td><div className="backup-metadata">
          <span>versi aplikasi <code>{backup.appVersion}</code></span>
          <span>schema v{backup.schemaVersion}</span>
          <span>{formatBackupBytes(backup.snapshotBytes)}</span>
          <span>retensi <code>{backup.retentionClass}</code></span>
        </div></td>
        <td><code>{backup.snapshotPath}</code><br /><span className="muted">manifest <code>{backup.manifestPath}</code></span></td>
        <td><BackupCopies backup={backup} me={me} busyAction={busyAction} onVerifyCopy={async (target, copyId) => {
          await runMutation(`verify-copy:${copyId}`, () => verifyBackupCopy(target.id, copyId, me.csrfToken), 'Gagal memverifikasi salinan lokal.');
        }} /></td>
        <td>
          <div className="backup-actions">
            {hasPermission(me, 'backup.verify') && <button type="button" className="secondary-action" disabled={busyAction !== null} onClick={() => void runMutation(`verify:${backup.id}`, () => verifyBackupSnapshot(backup.id, me.csrfToken), 'Gagal memverifikasi snapshot.')}>
              {busyAction === `verify:${backup.id}` ? 'Memverifikasi…' : 'Verifikasi snapshot'}
            </button>}
            {hasPermission(me, 'backup.drill') && <button type="button" className="secondary-action" disabled={busyAction !== null} onClick={() => void runMutation(`drill:${backup.id}`, () => runBackupDrill(backup.id, me.csrfToken), 'Gagal menjalankan uji restore file non-produksi.')}>
              {busyAction === `drill:${backup.id}` ? 'Menguji…' : 'Uji restore file non-produksi'}
            </button>}
            {hasPermission(me, 'backup.copy') && <BackupCopyForm
              backup={backup}
              busyAction={busyAction}
              destinationRoot={copyRoots[backup.id] ?? ''}
              validationError={copyErrors[backup.id] ?? null}
              onDestinationChange={(value) => setCopyRoots((current) => ({ ...current, [backup.id]: value }))}
              onSubmit={submitCopy}
            />}
          </div>
        </td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
