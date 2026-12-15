export type BackupManualReadiness = 'pending' | 'ready' | 'blocked';

export function backupManualReadiness(status: { manualBackupBlocker?: string | null } | null | undefined): BackupManualReadiness {
  if (status?.manualBackupBlocker === undefined) return 'pending';
  return status.manualBackupBlocker === null ? 'ready' : 'blocked';
}

export function backupManualBlockerMessage(blocker: string | null | undefined): string | null {
  if (blocker == null) return null;
  if (blocker === 'backup_signing_key_unavailable') {
    return 'Kunci penandatanganan backup produksi belum dikonfigurasi. Endpoint sengaja fail-closed; pemilik toko perlu menyelesaikan provisioning key custody sebelum backup dibuat.';
  }
  return 'Dependensi protected backup belum siap. Endpoint sengaja fail-closed; periksa konfigurasi backup produksi sebelum mencoba lagi.';
}

export function backupPlaintextCopyBlockerMessage(formatVersion: number | null | undefined): string | null {
  if (formatVersion !== 2) return null;
  return 'Salinan plaintext lokal tidak tersedia untuk backup protected v2. Paket backup sudah terenkripsi dan bertanda tangan; penyalinan protected ke media lain belum diaktifkan.';
}

export function backupCopyDestinationError(rawValue: string): string | null {
  const value = rawValue.trim();
  if (value === '') return 'Folder tujuan salinan wajib diisi.';
  if (value.startsWith('//') || value.startsWith('\\')) return 'Path jaringan tidak didukung; backup tetap lokal.';
  const driveLetter = value.length > 0 && ((value.charCodeAt(0) >= 65 && value.charCodeAt(0) <= 90) || (value.charCodeAt(0) >= 97 && value.charCodeAt(0) <= 122));
  const windowsAbsolute = driveLetter && value[1] === ':' && (value.charCodeAt(2) === 92 || value[2] === '/');
  const posixAbsolute = value.startsWith('/') && !value.startsWith('//');
  if (!windowsAbsolute && !posixAbsolute) return 'Folder tujuan harus path absolut lokal.';
  return null;
}

export interface BackupVerificationOutcomeInput {
  backupId?: string;
  drillRunId?: string;
  copyId?: string | null;
  kind?: string;
  verificationKind?: string;
  result?: 'pass' | 'fail' | 'blocked';
  reason?: string | null;
  status?: 'pass' | 'fail' | 'blocked';
  failureReason?: string | null;
}

export function backupVerificationMessage(kind: 'snapshot' | 'copy' | 'drill', result: string | undefined, reason?: string | null): string {
  const outcome = result === 'pass' ? 'lulus' : result === 'blocked' ? 'terblokir fail-closed' : 'gagal';
  const detail = result !== 'pass' && reason !== null && reason !== undefined && reason.trim() !== '' ? ` Alasan: ${reason}.` : '';
  if (kind === 'snapshot') return `Verifikasi snapshot ${outcome}. Evidence append-only sudah dicatat.${detail}`;
  if (kind === 'copy') return `Verifikasi salinan ${outcome}. Evidence append-only sudah dicatat.${detail}`;
  return `Uji restore file non-produksi ${outcome}.${detail} Tidak ada data produksi yang diganti.`;
}

function backupVerificationOutcomeParts(verification: BackupVerificationOutcomeInput): { kind: 'snapshot' | 'copy' | 'drill'; result: 'pass' | 'fail' | 'blocked' | undefined; reason: string | null } {
  const drill = verification.status !== undefined || verification.kind === 'restore_file_drill' || verification.verificationKind === 'restore_file_drill';
  const kind = drill ? 'drill' : verification.copyId ? 'copy' : 'snapshot';
  const result = drill ? verification.status ?? verification.result : verification.result;
  const reason = drill ? verification.failureReason ?? verification.reason ?? null : verification.reason ?? null;
  return { kind, result, reason };
}

export function backupVerificationOutcomeMessage(verification: BackupVerificationOutcomeInput): string {
  const outcome = backupVerificationOutcomeParts(verification);
  return backupVerificationMessage(outcome.kind, outcome.result, outcome.reason);
}

export function backupVerificationOutcomeTone(verification: BackupVerificationOutcomeInput): 'success' | 'error' {
  return backupVerificationOutcomeParts(verification).result === 'pass' ? 'success' : 'error';
}

export function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
