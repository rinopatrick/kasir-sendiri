import { apiGet, apiPost } from './api.ts';

export interface BackupOperationalStatus {
  posture: 'fail_closed_local_only';
  productionRestoreActive: false;
  plaintextExportOffDeviceActive: false;
  networkBackupActive: false;
  catalogTrustPosture: 'owner_attested_not_technically_enforced';
  protectedSigningKeyAvailable: boolean;
  manualBackupBlocker: 'backup_signing_key_unavailable' | null;
  openOwnerGates: string[];
}

export interface BackupCopyRecord {
  id: string;
  backupId: string;
  createdAt: string;
  createdByUserId: string | null;
  copyPath: string;
  manifestPath: string;
  sha256: string;
  bytes: number;
  copyKind: 'local_working';
  status: string;
}

export interface BackupInventoryRecord {
  id: string;
  installationId: string;
  createdAt: string;
  createdByUserId: string | null;
  kind: string;
  status: string;
  appVersion: string;
  schemaVersion: number;
  snapshotPath: string;
  snapshotSha256: string;
  snapshotBytes: number;
  manifestPath: string;
  manifestSha256: string;
  manifestFormatVersion: number | null;
  authenticityStatus: string;
  retentionClass: string;
  copies: BackupCopyRecord[];
}

export interface BackupResultVerificationRecord {
  backupId: string;
  copyId?: string | null;
  kind?: 'snapshot' | 'restore_file_drill';
  verificationKind?: 'protected_package' | 'catalog_anchor' | 'copy_package' | 'restore_file_drill' | 'tamper_negative';
  result: 'pass' | 'fail' | 'blocked';
  reason: string | null;
  hashMatch?: boolean | null;
  bytesMatch?: boolean | null;
  integrityOk?: boolean | null;
  foreignKeyOk?: boolean | null;
  installationMatch?: boolean | null;
  schemaVersion?: number | null;
  appVersion?: string | null;
  semanticCounts?: Record<string, number>;
}

export interface BackupDrillVerificationRecord {
  drillRunId: string;
  backupId: string;
  status: 'pass' | 'fail' | 'blocked';
  failureReason: string | null;
}

export type BackupVerificationRecord = BackupResultVerificationRecord | BackupDrillVerificationRecord;

interface BackupListResponse {
  backups: BackupInventoryRecord[];
  operationalStatus: BackupOperationalStatus;
}

interface BackupMutationResponse {
  backup?: BackupInventoryRecord;
  copy?: BackupCopyRecord;
  verification?: BackupVerificationRecord;
  operationalStatus: BackupOperationalStatus;
}

function backupPath(backupId: string): string {
  return `/api/backups/${encodeURIComponent(backupId)}`;
}

export async function listBackups(): Promise<BackupListResponse> {
  return apiGet<BackupListResponse>('/api/backups');
}

export async function createBackup(csrfToken: string): Promise<BackupMutationResponse> {
  return apiPost<BackupMutationResponse>('/api/backups', {}, { csrfToken });
}

export async function verifyBackupSnapshot(backupId: string, csrfToken: string): Promise<BackupMutationResponse> {
  return apiPost<BackupMutationResponse>(`${backupPath(backupId)}/verify`, {}, { csrfToken });
}

export async function createBackupCopy(backupId: string, destinationRoot: string, csrfToken: string): Promise<BackupMutationResponse> {
  return apiPost<BackupMutationResponse>(`${backupPath(backupId)}/copies`, { destinationRoot }, { csrfToken });
}

export async function verifyBackupCopy(backupId: string, copyId: string, csrfToken: string): Promise<BackupMutationResponse> {
  return apiPost<BackupMutationResponse>(`${backupPath(backupId)}/copies/${encodeURIComponent(copyId)}/verify`, {}, { csrfToken });
}

export async function runBackupDrill(backupId: string, csrfToken: string): Promise<BackupMutationResponse> {
  return apiPost<BackupMutationResponse>(`${backupPath(backupId)}/drill`, {}, { csrfToken });
}
