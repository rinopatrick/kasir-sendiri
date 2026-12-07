import type { DatabaseSync } from 'node:sqlite';
import type { CoverageState } from './types.ts';

export interface FraudDigestFinding {
  id: number;
  ruleId: string;
  severity: 'warning' | 'critical';
  firstObservedAt: string;
  detectedAt: string;
  scopeLocationId: number | null;
  scopeActorUserId: string | null;
}

export interface FraudDigest {
  date: string;
  completeness: 'complete' | 'incomplete';
  coverage: CoverageState | 'unavailable';
  summary: string;
  totals: { warning: number; critical: number; findings: number };
  byRule: Record<string, number>;
  findings: FraudDigestFinding[];
  nonCashClaims: { state: 'unverified_external_claim'; rowCount: number; amountMinor: string };
  scanRunId: number | null;
}

function validDigestDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))) throw new Error('digest date invalid');
}

export function readFraudDigest(db: DatabaseSync, input: { date: string }): FraudDigest {
  validDigestDate(input.date);
  const nextDay = new Date(Date.parse(`${input.date}T00:00:00.000Z`) + 86400000).toISOString();
  const scanStatement = db.prepare(`SELECT id, coverage, completed_at FROM fraud_scan_runs
    WHERE status = 'complete' AND completed_at >= ? ORDER BY id DESC LIMIT 1`);
  scanStatement.setReadBigInts(true);
  const scan = scanStatement.get(nextDay) as { id: bigint; coverage: string; completed_at: string } | undefined;

  const findingStatement = db.prepare(`SELECT id, rule_id, severity, first_observed_at, detected_at, scope_location_id, scope_actor_user_id
    FROM fraud_findings
    WHERE rule_id <> 'af05.noncash_claim_report' AND date(first_observed_at) <= date(?) AND date(window_end) >= date(?)
    ORDER BY first_observed_at, id LIMIT 200`);
  findingStatement.setReadBigInts(true);
  const rows = findingStatement.all(input.date, input.date) as unknown as Array<Record<string, unknown>>;
  const findings = rows.map((row) => ({
    id: Number(row.id),
    ruleId: String(row.rule_id),
    severity: String(row.severity) as 'warning' | 'critical',
    firstObservedAt: String(row.first_observed_at),
    detectedAt: String(row.detected_at),
    scopeLocationId: row.scope_location_id === null ? null : Number(row.scope_location_id),
    scopeActorUserId: row.scope_actor_user_id === null ? null : String(row.scope_actor_user_id),
  }));
  const totals = { warning: 0, critical: 0, findings: findings.length };
  const byRule: Record<string, number> = {};
  for (const finding of findings) {
    totals[finding.severity] += 1;
    byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
  }

  const claimStatement = db.prepare(`SELECT COALESCE(SUM(e.amount_minor), 0) AS amount, COUNT(*) AS count
    FROM fraud_sale_payment_evidence e JOIN sale_documents sd ON sd.ref_id = e.sale_ref
    WHERE e.posted_affects_cash_drawer = 0 AND date(sd.created_at) = date(?)`);
  claimStatement.setReadBigInts(true);
  const claims = claimStatement.get(input.date) as { amount: bigint; count: bigint };

  const coverage = scan === undefined ? 'unavailable' : scan.coverage as CoverageState;
  const completeness = scan !== undefined && coverage === 'complete' ? 'complete' : 'incomplete';
  const summary = completeness === 'complete'
    ? findings.length === 0 ? 'complete scan coverage; no findings recorded for this digest day' : `complete scan coverage; ${findings.length} finding(s) recorded`
    : 'digest incomplete: successful complete-coverage scan after the UTC day boundary is unavailable';
  return {
    date: input.date,
    completeness,
    coverage,
    summary,
    totals,
    byRule,
    findings,
    nonCashClaims: { state: 'unverified_external_claim', rowCount: Number(claims.count), amountMinor: BigInt(claims.amount).toString(10) },
    scanRunId: scan === undefined ? null : Number(scan.id),
  };
}
