import type { DatabaseSync } from 'node:sqlite';
import type { CoverageState } from './types.ts';

export interface FraudHealth {
  state: 'never_run' | 'healthy' | 'stale' | 'failed';
  healthy: boolean;
  coverage: CoverageState | null;
  lastScanRunId: number | null;
  lastSuccessfulScanRunId: number | null;
  lastScanStatus: string | null;
  lastScanStartedAt: string | null;
  lastScanCompletedAt: string | null;
  staleAfterSeconds: number;
  errorSummary?: string;
}

interface ScanRunRow {
  id: number | bigint;
  status: string;
  started_at: string;
  completed_at: string | null;
  coverage: string | null;
  error_summary: string | null;
}

function scanRows(db: DatabaseSync): ScanRunRow[] {
  const statement = db.prepare('SELECT id, status, started_at, completed_at, coverage, error_summary FROM fraud_scan_runs ORDER BY id DESC LIMIT 20');
  statement.setReadBigInts(true);
  return statement.all() as unknown as ScanRunRow[];
}

export function readFraudHealth(db: DatabaseSync, input: { serviceRunning: boolean; now?: string; staleAfterSeconds?: number }): FraudHealth {
  const staleAfterSeconds = input.staleAfterSeconds ?? 180;
  const nowMs = Date.parse(input.now ?? new Date().toISOString());
  const latest = scanRows(db)[0];
  if (latest === undefined) {
    return {
      state: 'never_run', healthy: false, coverage: null,
      lastScanRunId: null, lastSuccessfulScanRunId: null, lastScanStatus: null,
      lastScanStartedAt: null, lastScanCompletedAt: null, staleAfterSeconds,
    };
  }
  const successful = scanRows(db).find((row) => row.status === 'complete');
  const successfulCompletedMs = successful?.completed_at == null ? null : Date.parse(successful.completed_at);
  const stale = input.serviceRunning && successfulCompletedMs !== null && nowMs - successfulCompletedMs > staleAfterSeconds * 1000;
  const failedLatest = latest.status === 'failed';
  const state = failedLatest ? 'failed' : stale || successful === undefined ? 'stale' : 'healthy';
  return {
    state,
    healthy: state === 'healthy',
    coverage: (successful?.coverage ?? null) as CoverageState | null,
    lastScanRunId: Number(latest.id),
    lastSuccessfulScanRunId: successful === undefined ? null : Number(successful.id),
    lastScanStatus: latest.status,
    lastScanStartedAt: latest.started_at,
    lastScanCompletedAt: latest.completed_at,
    staleAfterSeconds,
    ...(latest.error_summary == null ? {} : { errorSummary: latest.error_summary }),
  };
}
