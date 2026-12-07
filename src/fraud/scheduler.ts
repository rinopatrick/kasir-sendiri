import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import type { ValidatedFraudPolicy } from './policy.ts';
import { runFraudScan, type FraudScanResult } from './scanner.ts';

const DAY_MS = 86400000;
const MAX_HISTORICAL_DAYS = 31;

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

export function runManualFraudScan(db: DatabaseSync, actor: ActorContext, input: {
  policy: ValidatedFraudPolicy;
  from?: string;
  to?: string;
  now?: string;
}): FraudScanResult {
  if ((input.from === undefined) !== (input.to === undefined)) throw new Error('historical scan range incomplete');
  if (input.from !== undefined && input.to !== undefined) {
    if (!validDate(input.from) || !validDate(input.to) || input.from > input.to) throw new Error('historical scan date range invalid');
    const days = (Date.parse(`${input.to}T00:00:00.000Z`) - Date.parse(`${input.from}T00:00:00.000Z`)) / DAY_MS + 1;
    if (days > MAX_HISTORICAL_DAYS) throw new Error('historical scan range exceeds 31 days');
  }
  writeAuditEvent(db, {
    actor,
    action: 'fraud.scan.requested',
    objectType: 'fraud_scan',
    outcome: 'success',
    after: {
      triggerType: input.from === undefined ? 'manual' : 'historical',
      ...(input.from === undefined ? {} : { from: input.from, to: input.to }),
    },
  });
  return runFraudScan(db, {
    triggerType: input.from === undefined ? 'manual' : 'historical',
    policy: input.policy,
    ...(input.now === undefined ? {} : { now: input.now }),
  });
}

export function startFraudScanScheduler(input: {
  db: DatabaseSync;
  policy: ValidatedFraudPolicy;
  intervalMs?: number;
}): { stop(): void } {
  const intervalMs = input.intervalMs ?? 60000;
  let stopped = false;
  const scanSafely = (triggerType: 'startup' | 'scheduled' | 'catchup') => {
    if (stopped) return;
    try {
      runFraudScan(input.db, { triggerType, policy: input.policy });
    } catch {
      // Failure is persisted on the scan run and surfaced through readFraudHealth;
      // the background scheduler must never throw into the posting process.
    }
  };
  scanSafely('startup');
  const timer = setInterval(() => scanSafely('scheduled'), intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return {
    stop(): void {
      stopped = true;
      clearInterval(timer);
    },
  };
}
