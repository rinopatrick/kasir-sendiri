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

export function backupVerificationMessage(kind: 'snapshot' | 'copy' | 'drill', result: string | undefined): string {
  const outcome = result === 'pass' ? 'lulus' : result === 'blocked' ? 'terblokir fail-closed' : 'gagal';
  if (kind === 'snapshot') return `Verifikasi snapshot ${outcome}. Evidence append-only sudah dicatat.`;
  if (kind === 'copy') return `Verifikasi salinan ${outcome}. Evidence append-only sudah dicatat.`;
  return `Uji restore file non-produksi ${outcome}. Tidak ada data produksi yang diganti.`;
}

export function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
