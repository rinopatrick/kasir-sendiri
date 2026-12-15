import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { legacyMajorRupiahEvidenceToMoneyMinor, legacyQuantityEvidenceToQuantity, moneyMinorToApiString } from './exact-evidence.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { canonicalJson } from '../lib/canonical-json.ts';
import { fraudPolicyRulesForLocation, type FraudPolicyRuleKey, type ValidatedFraudPolicy } from './policy.ts';
import type { CoverageState, FraudFindingDraft, FraudSourceRef } from './types.ts';
import { evaluateRefundRules } from './refund-rules.ts';
import { evaluateAggregationRules } from './aggregation-rules.ts';
import { isExactMoneyAuthorityActive } from '../db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

const GENERATION = 'unanchored-baseline';
const SCAN_RULE_ID = 'core';
const SCAN_RULE_VERSION = 1;
const DAY_MS = 86400000;

type Row = Record<string, unknown>;

function rows(db: DatabaseSync, sql: string, ...params: never[]): Row[] {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as Row[];
}
function one(db: DatabaseSync, sql: string): Row | undefined {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.get() as Row | undefined;
}
function id(value: unknown): number { return Number(value); }
function text(value: unknown): string { return String(value); }
function timeMs(value: unknown): number { return Date.parse(String(value)); }
function dayOf(value: string): string { return value.slice(0, 10); }
function abs(value: bigint): bigint { return value < 0n ? -value : value; }
function integerUnits(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  return null;
}
function movementQuantityUnits(row: Row): bigint {
  const exact = integerUnits(row.qty_scaled);
  if (exact !== null) return exact;
  return legacyQuantityEvidenceToQuantity(row.qty as number, 'movement qty').units;
}
function movementCostMinorUnits(row: Row): bigint | null {
  const exact = integerUnits(row.unit_cost_minor);
  if (exact !== null) return exact;
  if (row.unit_cost === null || row.unit_cost === undefined) return null;
  return legacyMajorRupiahEvidenceToMoneyMinor(row.unit_cost as number, 'movement unit cost').units;
}
function movementQuantityUnitsOrNull(row: Row): bigint | null {
  try {
    return movementQuantityUnits(row);
  } catch {
    return null;
  }
}
function cashSessionMoneyMinorUnits(row: Row, exactColumn: string, legacyColumn: string, label: string): bigint {
  const exact = integerUnits(row[exactColumn]);
  if (exact !== null) return exact;
  return legacyMajorRupiahEvidenceToMoneyMinor(Number(row[legacyColumn]), label).units;
}
function cashSessionDifferenceMinorUnits(row: Row): bigint {
  return cashSessionMoneyMinorUnits(row, 'difference_minor', 'difference', 'cash session difference');
}
function source(type: string, sourceId: string | number, role = 'primary'): FraudSourceRef {
  return { sourceType: type, sourceId: String(sourceId), sourceGeneration: GENERATION, sourceRole: role };
}
function draft(input: Omit<FraudFindingDraft, 'coverage' | 'sources'> & { sources: readonly FraudSourceRef[] }): FraudFindingDraft {
  if (input.sources.length === 0 || input.sources.length > 100) throw new Error('finding source list invalid');
  if (!input.dedupKey || input.dedupKey.length > 500) throw new Error('finding dedup key invalid');
  return Object.freeze({ ...input, coverage: 'complete' });
}
function moneyObserved(signedUnits: bigint): { observedValue: string; observedMoneyMinor: bigint } {
  return { observedValue: signedUnits.toString(10), observedMoneyMinor: abs(signedUnits) };
}

function policyRuleKeyForFinding(policy: ValidatedFraudPolicy, ruleId: string): FraudPolicyRuleKey | null {
  if (ruleId.startsWith('af01.')) return 'af01.cash_variance';
  if (ruleId === 'af02.margin_below_cost' || ruleId === 'af02.low_margin') return 'af02.posting_margin_exception';
  if (ruleId === 'af04.sensitive_change') return 'af04.sensitive_audit_access';
  if (ruleId.startsWith('af06.')) return 'af06.document_integrity';
  if (Object.hasOwn(policy.rules, ruleId)) return ruleId as FraudPolicyRuleKey;
  return null;
}

function findingsAllowedByLocationRuleEnablement(policy: ValidatedFraudPolicy, findings: readonly FraudFindingDraft[]): FraudFindingDraft[] {
  return findings.filter((finding) => {
    const ruleKey = policyRuleKeyForFinding(policy, finding.ruleId);
    if (ruleKey === null) return true;
    return fraudPolicyRulesForLocation(policy, finding.scopeLocationId)[ruleKey].enabled;
  });
}

export interface FraudScanResult {
  scanRunId: number;
  coverage: CoverageState;
  coverageReason?: string;
  insertedFindings: number;
  duplicateFindings: number;
  checkpoint: { auditHighwaterId: number; movementHighwaterId: number; paymentAllocationHighwaterId: number; cashSessionHighwaterId: number };
}

interface Facts {
  cashSessions: Row[];
  saleLines: Row[];
  saleMovementsMissingEvidence: Row[];
  movements: Row[];
  saleDocuments: Row[];
  audit: Row[];
  returnDocuments: Row[];
  returnLines: Row[];
  refundAllocations: Row[];
  refundClaims: Row[];
  highwater: { audit: number; movement: number; payment: number; cashSession: number };
}

function readFacts(db: DatabaseSync): Facts {
  const exactAuthority = isExactMoneyEm10RetirementComplete(db) || isExactMoneyAuthorityActive(db);
  const cashMoneyColumns = exactAuthority
    ? "opening_float_minor, expected_cash_minor, counted_cash_minor, difference_minor"
    : "opening_float, expected_cash, counted_cash, difference";
  const movementNumericColumns = exactAuthority
    ? "qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled"
    : "qty, unit_cost, unit_price, discount_percent";
  const saleTotalColumn = exactAuthority ? "total_minor" : "total";

  const cashSessions = rows(db,
    `SELECT id, location_id, cashier_id, opened_at, closed_at, close_note, closed_by, device_id,
      open_idempotency_key, close_idempotency_key, ${cashMoneyColumns}
      FROM cash_sessions ORDER BY id`);
  const saleLines = rows(db, `SELECT e.movement_id, e.sale_ref, e.item_id, e.qty_units,
    e.list_unit_price_minor, e.unit_price_minor, e.discount_percent_units, e.unit_cost_minor,
    m.created_at AS movement_created_at, m.actor_id AS movement_actor_id,
    sd.location_id AS sale_location_id, sd.actor_id AS sale_actor_id, sd.created_at AS sale_created_at
    FROM fraud_sale_line_evidence e
    JOIN movements m ON m.id = e.movement_id
    JOIN sale_documents sd ON sd.ref_id = e.sale_ref
    ORDER BY e.movement_id`);
  const saleMovementsMissingEvidence = rows(db, `SELECT m.id, m.ref_id FROM movements m
    LEFT JOIN fraud_sale_line_evidence e ON e.movement_id = m.id
    WHERE m.type = 'sale' AND m.ref_id IS NOT NULL AND e.movement_id IS NULL ORDER BY m.id`);
  const movements = rows(db,
    `SELECT id, type, item_id, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key,
      reversal_of, note, actor_id, ${movementNumericColumns}
      FROM movements ORDER BY id`);
  const saleDocuments = rows(db,
    `SELECT ref_id, location_id, cash_session_id, actor_id, device_id, created_at, ${saleTotalColumn}
      FROM sale_documents ORDER BY rowid`);
  const audit = rows(db, `SELECT id, occurred_at, actor_user_id, actor_device_id, location_id, is_remote,
    action, object_type, object_id, outcome, reason, before_json, after_json, payload_hash
    FROM audit_events ORDER BY id`);
  const returnDocuments = rows(db, `SELECT id, ref_id, receipt_mode, reference_sale_ref, location_id,
    cash_session_id, actor_user_id, actor_device_id, reason_category, reason_note,
    refund_total_minor, inventory_cost_total_minor, journal_id, approval_id, payload_hash,
    idempotency_key, created_at
    FROM sales_return_documents ORDER BY created_at, id`);
  const returnLines = rows(db, `SELECT id, return_id, line_no, original_movement_id, item_id, qty_scaled,
    refund_minor, cost_reversal_minor, condition, inventory_movement_id, inspection_note
    FROM sales_return_lines ORDER BY return_id, line_no`);
  const refundAllocations = rows(db, `SELECT id, return_id, allocation_no, original_payment_allocation_id,
    channel_code, bank_id, amount_minor, custody_snapshot, affects_cash_drawer_snapshot,
    settlement_kind, cash_session_id, journal_id, idempotency_key, created_at
    FROM refund_allocations ORDER BY created_at, id`);
  const refundClaims = rows(db, `SELECT id, refund_allocation_id, return_id, status, amount_minor,
    verification_method, verification_reference, verification_reason, verified_by_user_id, verified_at,
    verification_journal_id, cancelled_by_user_id, cancelled_at, cancellation_reason, created_at, updated_at
    FROM refund_repayment_claims ORDER BY created_at, id`);
  const highwaterRow = one(db, `SELECT
    COALESCE((SELECT MAX(id) FROM audit_events), 0) AS audit,
    COALESCE((SELECT MAX(id) FROM movements), 0) AS movement,
    COALESCE((SELECT MAX(id) FROM payment_allocations), 0) AS payment,
    COALESCE((SELECT MAX(id) FROM cash_sessions), 0) AS cashSession`) ?? { audit: 0n, movement: 0n, payment: 0n, cashSession: 0n };
  return {
    cashSessions, saleLines, saleMovementsMissingEvidence, movements, saleDocuments, audit,
    returnDocuments, returnLines, refundAllocations, refundClaims,
    highwater: { audit: id(highwaterRow.audit), movement: id(highwaterRow.movement), payment: id(highwaterRow.payment), cashSession: id(highwaterRow.cashSession) },
  };
}

function evaluateAf01(facts: Facts, policy: ValidatedFraudPolicy, now: string): FraudFindingDraft[] {
  const config = policy.rules['af01.cash_variance'];
  if (!config.enabled) return [];
  const out: FraudFindingDraft[] = [];
  const closed = facts.cashSessions.filter((row) => row.closed_at !== null);
  for (const session of closed) {
    const difference = cashSessionDifferenceMinorUnits(session);
    if (difference === 0n) continue;
    const magnitude = abs(difference);
    const expected = cashSessionMoneyMinorUnits(session, 'expected_cash_minor', 'expected_cash', 'cash session expected cash');
    const percentTriggered = expected > 0n && magnitude * 100000000n >= config.warningPercent.units * expected;
    const severity = magnitude >= config.criticalMoney.units ? 'critical' : magnitude >= config.warningMoney.units || percentTriggered ? 'warning' : null;
    if (severity === null) continue;
    const closedAt = text(session.closed_at);
    out.push(draft({
      ruleId: 'af01.cash_variance', ruleVersion: 1, severity,
      scopeLocationId: id(session.location_id), scopeActorUserId: text(session.cashier_id),
      windowStart: closedAt, windowEnd: closedAt,
      ...moneyObserved(difference), observedKind: 'money_minor',
      thresholdValue: (severity === 'critical' ? config.criticalMoney : config.warningMoney).units.toString(10), thresholdKind: 'money_minor',
      thresholdMoneyMinor: (severity === 'critical' ? config.criticalMoney : config.warningMoney).units,
      firstObservedAt: closedAt,
      dedupKey: `af01.cash_variance:v1:${GENERATION}:cash_session:${id(session.id)}`,
      sources: [source('cash_session', id(session.id))],
    }));
  }

  const groups = new Map<string, Row[]>();
  for (const session of closed) {
    const difference = cashSessionDifferenceMinorUnits(session);
    if (difference === 0n) continue;
    const key = `${text(session.cashier_id)}|${id(session.location_id)}|${difference > 0n ? 'pos' : 'neg'}`;
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.closed_at) - timeMs(b.closed_at));
    for (let index = 0; index < group.length; index += 1) {
      const latest = group[index] as Row;
      const end = timeMs(latest.closed_at);
      const window = group.filter((row) => end - timeMs(row.closed_at) <= config.repeatedWindowHours * 3600000 && timeMs(row.closed_at) <= end);
      if (window.length < config.repeatedSessionCount) continue;
      const priorEnd = timeMs((group[index - 1] ?? latest).closed_at);
      const beforeLatest = group.filter((row) => row !== latest && end - timeMs(row.closed_at) <= config.repeatedWindowHours * 3600000 && timeMs(row.closed_at) <= end);
      if (beforeLatest.length >= config.repeatedSessionCount && priorEnd !== end) continue;
      let signedScaled = 0n;
      for (const row of window) signedScaled += cashSessionDifferenceMinorUnits(row);
      if (abs(signedScaled) < config.repeatedSignedSumMoney.units) continue;
      const [cashier, locationText, sign] = key.split('|');
      out.push(draft({
        ruleId: 'af01.repeated_cash_variance', ruleVersion: 1, severity: 'warning',
        scopeLocationId: Number(locationText), scopeActorUserId: cashier,
        windowStart: text((window[0] as Row).closed_at), windowEnd: text(latest.closed_at),
        ...moneyObserved(signedScaled), observedKind: 'money_minor',
        thresholdValue: config.repeatedSignedSumMoney.units.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: config.repeatedSignedSumMoney.units,
        firstObservedAt: text((window[0] as Row).closed_at),
        dedupKey: `af01.repeated_cash_variance:v1:${GENERATION}:${key}:${id(latest.id)}`,
        sources: window.map((row) => source('cash_session', id(row.id), row === latest ? 'anchor' : 'contributing')),
      }));
      if (sign === 'pos' || sign === 'neg') break;
    }
  }

  const nowMs = Date.parse(now);
  for (const session of facts.cashSessions.filter((row) => row.closed_at === null)) {
    const elapsedMs = nowMs - timeMs(session.opened_at);
    if (elapsedMs < config.longOpenHours * 3600000) continue;
    const openedAt = text(session.opened_at);
    out.push(draft({
      ruleId: 'af01.long_open_session', ruleVersion: 1, severity: 'warning',
      scopeLocationId: id(session.location_id), scopeActorUserId: text(session.cashier_id),
      windowStart: openedAt, windowEnd: now,
      observedValue: String(Math.floor(elapsedMs)), observedKind: 'duration_ms',
      thresholdValue: String(config.longOpenHours * 3600000), thresholdKind: 'duration_ms',
      firstObservedAt: openedAt,
      dedupKey: `af01.long_open_session:v1:${GENERATION}:cash_session:${id(session.id)}`,
      sources: [source('cash_session', id(session.id))],
    }));
  }
  return out;
}

const PCT_DEN = 100000000n;
function saleEffectiveScaled(line: Row): bigint {
  return BigInt(line.unit_price_minor as bigint) * (PCT_DEN - BigInt(line.discount_percent_units as bigint));
}
function saleReductionScaled(line: Row): bigint {
  const list = BigInt(line.list_unit_price_minor as bigint);
  return BigInt(line.qty_units as bigint) * (list * PCT_DEN - saleEffectiveScaled(line));
}
function decimalFixed(units: bigint, scale: bigint): string {
  const negative = units < 0n;
  const value = abs(units);
  const whole = value / scale;
  const fraction = (value % scale).toString().padStart(scale.toString().length - 1, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction === '' ? '' : `.${fraction}`}`;
}

function evaluateAf02(facts: Facts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const out: FraudFindingDraft[] = [];
  const aggregateConfig = policy.rules['af02.override_count_or_reduction'];
  const lineConfig = policy.rules['af02.line_reduction_percent'];
  const marginConfig = policy.rules['af02.posting_margin_exception'];
  const groups = new Map<string, { rows: Row[]; refs: Set<string>; reduction: bigint }>();
  for (const line of facts.saleLines) {
    const reduction = saleReductionScaled(line);
    const saleRef = text(line.sale_ref);
    const movementId = id(line.movement_id);
    const at = text(line.sale_created_at ?? line.movement_created_at);
    if (reduction > 0n) {
      if (lineConfig.enabled) {
        const list = BigInt(line.list_unit_price_minor as bigint);
        const unitDiff = list * PCT_DEN - saleEffectiveScaled(line);
        if (list > 0n && unitDiff >= lineConfig.warningPercent.units * list) {
          const percentUnits = list === 0n ? 0n : unitDiff / list;
          out.push(draft({
            ruleId: 'af02.line_reduction_percent', ruleVersion: 1, severity: 'warning',
            scopeLocationId: id(line.sale_location_id), scopeActorUserId: text(line.sale_actor_id),
            windowStart: at, windowEnd: at,
            observedValue: decimalFixed(percentUnits, 1000000n), observedKind: 'percent', observedPercentUnits: percentUnits,
            thresholdValue: decimalFixed(lineConfig.warningPercent.units, 1000000n), thresholdKind: 'percent', thresholdPercentUnits: lineConfig.warningPercent.units,
            firstObservedAt: at,
            dedupKey: `af02.line_reduction_percent:v1:${GENERATION}:movement:${movementId}`,
            sources: [source('sale_line', movementId), source('sale_document', saleRef, 'document')],
          }));
        }
      }
      if (aggregateConfig.enabled) {
        const key = `${text(line.sale_actor_id)}|${id(line.sale_location_id)}|${dayOf(at)}`;
        const group = groups.get(key) ?? { rows: [], refs: new Set<string>(), reduction: 0n };
        group.rows.push(line); group.refs.add(saleRef); group.reduction += reduction;
        groups.set(key, group);
      }
    }

    if (marginConfig.enabled) {
      const cost = line.unit_cost_minor === null ? null : BigInt(line.unit_cost_minor as bigint);
      const effective = saleEffectiveScaled(line);
      if (cost !== null && effective < cost * PCT_DEN) {
        out.push(draft({
          ruleId: 'af02.margin_below_cost', ruleVersion: 1, severity: 'critical',
          scopeLocationId: id(line.sale_location_id), scopeActorUserId: text(line.sale_actor_id),
          windowStart: at, windowEnd: at,
          observedValue: decimalFixed(effective, PCT_DEN), observedKind: 'money_minor', observedMoneyMinor: effective / PCT_DEN,
          thresholdValue: cost.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: cost,
          firstObservedAt: at,
          dedupKey: `af02.margin_below_cost:v1:${GENERATION}:movement:${movementId}`,
          sources: [source('sale_line', movementId), source('sale_document', saleRef, 'document')],
        }));
      } else if (cost !== null && effective > 0n) {
        const marginNumerator = effective - cost * PCT_DEN;
        if (marginNumerator >= 0n && marginNumerator * PCT_DEN < marginConfig.minimumMarginPercent.units * effective) {
          const marginPercentUnits = marginNumerator * PCT_DEN / effective;
          out.push(draft({
            ruleId: 'af02.low_margin', ruleVersion: 1, severity: 'warning',
            scopeLocationId: id(line.sale_location_id), scopeActorUserId: text(line.sale_actor_id),
            windowStart: at, windowEnd: at,
            observedValue: decimalFixed(marginPercentUnits, 1000000n), observedKind: 'percent', observedPercentUnits: marginPercentUnits,
            thresholdValue: decimalFixed(marginConfig.minimumMarginPercent.units, 1000000n), thresholdKind: 'percent', thresholdPercentUnits: marginConfig.minimumMarginPercent.units,
            firstObservedAt: at,
            dedupKey: `af02.low_margin:v1:${GENERATION}:movement:${movementId}`,
            sources: [source('sale_line', movementId), source('sale_document', saleRef, 'document')],
          }));
        }
      }
    }
  }
  if (aggregateConfig.enabled) {
    for (const [key, group] of groups) {
      const thresholdScaled = aggregateConfig.reductionMoney.units * 100000000000000n;
      if (group.refs.size < aggregateConfig.saleRefCount && group.reduction < thresholdScaled) continue;
      const sorted = group.rows.sort((a, b) => id(a.movement_id) - id(b.movement_id));
      const latest = sorted[sorted.length - 1] as Row;
      const [actor, location, day] = key.split('|');
      const minorUnits = group.reduction / 100000000000000n;
      out.push(draft({
        ruleId: 'af02.override_count_or_reduction', ruleVersion: 1, severity: 'warning',
        scopeLocationId: Number(location), scopeActorUserId: actor,
        windowStart: `${day}T00:00:00.000Z`, windowEnd: `${day}T23:59:59.999Z`,
        observedValue: minorUnits.toString(10), observedKind: 'money_minor', observedMoneyMinor: minorUnits,
        thresholdValue: aggregateConfig.reductionMoney.units.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: aggregateConfig.reductionMoney.units,
        firstObservedAt: text((sorted[0] as Row).sale_created_at),
        dedupKey: `af02.override_count_or_reduction:v1:${GENERATION}:${key}:${id(latest.movement_id)}`,
        sources: [...group.refs].slice(0, 80).map((ref) => source('sale_document', ref, 'contributing')),
      }));
    }
  }
  return out;
}

function evaluateAf03(facts: Facts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const out: FraudFindingDraft[] = [];
  const reversalConfig = policy.rules['af03.reversal_frequency'];
  const rapidConfig = policy.rules['af03.rapid_reversal'];
  const adjustmentConfig = policy.rules['af03.adjustment_frequency_or_value'];
  const byId = new Map(facts.movements.map((row) => [id(row.id), row]));
  const reversalGroups = new Map<string, Row[]>();
  for (const reversal of facts.movements.filter((row) => row.reversal_of !== null)) {
    const original = byId.get(id(reversal.reversal_of));
    if (original === undefined) continue;
    const at = text(reversal.created_at);
    const location = original.from_loc ?? original.to_loc ?? 0;
    const key = `${text(reversal.actor_id)}|${location}|${dayOf(at)}`;
    reversalGroups.set(key, [...(reversalGroups.get(key) ?? []), reversal]);
    if (rapidConfig.enabled && timeMs(at) - timeMs(original.created_at) <= rapidConfig.minutes * 60000) {
      out.push(draft({
        ruleId: 'af03.rapid_reversal', ruleVersion: 1, severity: 'warning',
        scopeLocationId: Number(location), scopeActorUserId: text(reversal.actor_id),
        windowStart: text(original.created_at), windowEnd: at,
        observedValue: String(Math.max(0, Math.floor((timeMs(at) - timeMs(original.created_at)) / 1000))), observedKind: 'count',
        thresholdValue: String(rapidConfig.minutes * 60), thresholdKind: 'count',
        firstObservedAt: at,
        dedupKey: `af03.rapid_reversal:v1:${GENERATION}:movement:${id(reversal.id)}`,
        sources: [source('movement', id(reversal.id)), source('movement', id(original.id), 'original')],
      }));
    }
  }
  const saleByRef = new Map(facts.saleDocuments.map((row) => [text(row.ref_id), row]));
  const sessionById = new Map(facts.cashSessions.map((row) => [id(row.id), row]));
  for (const reversal of facts.movements.filter((row) => row.reversal_of !== null)) {
    const original = byId.get(id(reversal.reversal_of));
    if (original === undefined || text(original.type) !== 'sale') continue;
    const sale = saleByRef.get(text(original.ref_id));
    if (sale === undefined || sale.cash_session_id === null) continue;
    const session = sessionById.get(id(sale.cash_session_id));
    if (session === undefined || session.closed_at === null) continue;
    const closedAt = text(session.closed_at);
    const reversedAt = text(reversal.created_at);
    if (timeMs(reversedAt) <= timeMs(closedAt)) continue;
    const location = original.from_loc ?? original.to_loc ?? sale.location_id ?? 0;
    out.push(draft({
      ruleId: 'af03.after_close_reversal', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(location), scopeActorUserId: text(reversal.actor_id),
      windowStart: closedAt, windowEnd: reversedAt,
      observedValue: String(Math.max(0, Math.floor((timeMs(reversedAt) - timeMs(closedAt)) / 1000))), observedKind: 'duration_ms',
      firstObservedAt: reversedAt,
      dedupKey: `af03.after_close_reversal:v1:${GENERATION}:movement:${id(reversal.id)}`,
      sources: [source('movement', id(reversal.id)), source('movement', id(original.id), 'original'), source('cash_session', id(session.id), 'closure')],
    }));
  }
  if (reversalConfig.enabled) {
    for (const [key, reversals] of reversalGroups) {
      const originalRefs = new Set(reversals.map((row) => text(byId.get(id(row.reversal_of))?.ref_id)));
      if (originalRefs.size < reversalConfig.documentCount) continue;
      const [actor, location, day] = key.split('|');
      const sorted = reversals.sort((a, b) => id(a.id) - id(b.id));
      const latest = sorted[sorted.length - 1] as Row;
      out.push(draft({
        ruleId: 'af03.reversal_frequency', ruleVersion: 1, severity: 'warning',
        scopeLocationId: Number(location), scopeActorUserId: actor,
        windowStart: `${day}T00:00:00.000Z`, windowEnd: `${day}T23:59:59.999Z`,
        observedValue: String(originalRefs.size), observedKind: 'count', thresholdValue: String(reversalConfig.documentCount), thresholdKind: 'count',
        firstObservedAt: text((sorted[0] as Row).created_at),
        dedupKey: `af03.reversal_frequency:v1:${GENERATION}:${key}:${id(latest.id)}`,
        sources: sorted.slice(0, 80).map((row) => source('movement', id(row.id), row === latest ? 'anchor' : 'contributing')),
      }));
    }
  }
  if (adjustmentConfig.enabled) {
    const adjustments = facts.movements.filter((row) => row.type === 'adjust');
    const groups = new Map<string, Row[]>();
    for (const row of adjustments) {
      const key = `${text(row.actor_id)}|${id(row.from_loc ?? row.to_loc)}|${id(row.item_id)}|${dayOf(text(row.created_at))}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const [key, group] of groups) {
      let valueScaled = 0n;
      let costUnknown = false;
      for (const row of group) {
        try {
          const cost = movementCostMinorUnits(row);
          if (cost === null) { costUnknown = true; continue; }
          const qty = abs(movementQuantityUnits(row));
          valueScaled += qty * cost;
        } catch {
          costUnknown = true;
        }
      }
      const valueMinor = valueScaled / 1000000n;
      const countTriggered = group.length >= adjustmentConfig.rowCount;
      const valueTriggered = !costUnknown && valueMinor >= adjustmentConfig.valueMoney.units;
      if (!countTriggered && !valueTriggered) continue;
      const [actor, location, , day] = key.split('|');
      const sorted = group.sort((a, b) => id(a.id) - id(b.id));
      const latest = sorted[sorted.length - 1] as Row;
      out.push(draft({
        ruleId: 'af03.adjustment_frequency_or_value', ruleVersion: 1, severity: 'warning', coverageReason: costUnknown ? 'unit cost unavailable for value component' : undefined,
        scopeLocationId: Number(location), scopeActorUserId: actor,
        windowStart: `${day}T00:00:00.000Z`, windowEnd: `${day}T23:59:59.999Z`,
        observedValue: countTriggered ? String(group.length) : valueMinor.toString(10), observedKind: countTriggered ? 'count' : 'money_minor',
        thresholdValue: countTriggered ? String(adjustmentConfig.rowCount) : adjustmentConfig.valueMoney.units.toString(10), thresholdKind: countTriggered ? 'count' : 'money_minor',
        ...(countTriggered ? {} : { observedMoneyMinor: valueMinor, thresholdMoneyMinor: adjustmentConfig.valueMoney.units }),
        firstObservedAt: text((sorted[0] as Row).created_at),
        dedupKey: `af03.adjustment_frequency_or_value:v1:${GENERATION}:${key}:${id(latest.id)}`,
        sources: sorted.slice(0, 80).map((row) => source('movement', id(row.id), row === latest ? 'anchor' : 'contributing')),
      }));
    }
  }
  return out;
}

const AF04_SENSITIVE_ACTIONS = new Set([
  'auth.permission.change', 'auth.role.create', 'auth.user.create', 'auth.user.disable', 'auth.user.enable',
  'auth.secret.reset', 'auth.device.enrollment_created', 'auth.device.enrolled', 'auth.device.revoked',
  'auth.config.change', 'auth.policy.create', 'auth.policy.update',
]);

function evaluateAf04(facts: Facts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const out: FraudFindingDraft[] = [];
  if (policy.rules['af04.sensitive_audit_access'].enabled) {
    for (const event of facts.audit.filter((row) => AF04_SENSITIVE_ACTIONS.has(text(row.action)) && text(row.outcome) === 'success')) {
      const at = text(event.occurred_at);
      out.push(draft({
        ruleId: 'af04.sensitive_change', ruleVersion: 1, severity: 'critical',
        scopeActorUserId: event.actor_user_id === null ? null : text(event.actor_user_id),
        scopeDeviceId: event.actor_device_id === null ? null : text(event.actor_device_id),
        scopeLocationId: event.location_id === null ? null : id(event.location_id),
        windowStart: at, windowEnd: at,
        observedValue: text(event.action), observedKind: 'text', thresholdValue: text(event.action), thresholdKind: 'text',
        firstObservedAt: at,
        dedupKey: `af04.sensitive_change:v1:${GENERATION}:audit:${id(event.id)}`,
        sources: [source('audit_event', id(event.id))],
      }));
    }
  }
  for (const [ruleKey, actions, config] of [
    ['af04.login_failure_burst', new Set(['auth.login.failure']), policy.rules['af04.login_failure_burst']],
    ['af04.approval_denied_burst', new Set(['approval.consume_denied', 'approval.decide_denied', 'approval.cancel_denied', 'approval.revoke_denied']), policy.rules['af04.approval_denied_burst']],
  ] as const) {
    if (!config.enabled) continue;
    const groups = new Map<string, Row[]>();
    for (const event of facts.audit.filter((row) => actions.has(text(row.action)))) {
      const key = `${text(event.actor_user_id ?? 'unknown')}|${text(event.actor_device_id ?? 'unknown')}`;
      groups.set(key, [...(groups.get(key) ?? []), event]);
    }
    for (const [key, events] of groups) {
      events.sort((a, b) => timeMs(a.occurred_at) - timeMs(b.occurred_at));
      for (let index = 0; index < events.length; index += 1) {
        const anchor = events[index] as Row;
        const end = timeMs(anchor.occurred_at);
        const window = events.filter((row) => end - timeMs(row.occurred_at) <= config.windowMinutes * 60000 && timeMs(row.occurred_at) <= end);
        if (window.length < config.count) continue;
        const before = window.filter((row) => row !== anchor);
        if (before.length >= config.count) continue;
        const [actor, device] = key.split('|');
        out.push(draft({
          ruleId: ruleKey, ruleVersion: 1, severity: 'warning', scopeActorUserId: actor === 'unknown' ? null : actor, scopeDeviceId: device === 'unknown' ? null : device,
          windowStart: text((window[0] as Row).occurred_at), windowEnd: text(anchor.occurred_at),
          observedValue: String(window.length), observedKind: 'count', thresholdValue: String(config.count), thresholdKind: 'count',
          firstObservedAt: text((window[0] as Row).occurred_at),
          dedupKey: `${ruleKey}:v1:${GENERATION}:${key}:${id(anchor.id)}`,
          sources: window.slice(0, 80).map((row) => source('audit_event', id(row.id), row === anchor ? 'anchor' : 'contributing')),
        }));
        break;
      }
    }
  }
  if (policy.rules['af04.clock_rollback'].enabled) {
    for (const event of facts.audit.filter((row) => text(row.action) === 'security.clock_rollback_detected')) {
      out.push(draft({
        ruleId: 'af04.clock_rollback', ruleVersion: 1, severity: 'critical',
        scopeActorUserId: event.actor_user_id === null ? null : text(event.actor_user_id), scopeDeviceId: event.actor_device_id === null ? null : text(event.actor_device_id),
        windowStart: text(event.occurred_at), windowEnd: text(event.occurred_at), observedValue: '1', observedKind: 'count', thresholdValue: '1', thresholdKind: 'count',
        firstObservedAt: text(event.occurred_at), dedupKey: `af04.clock_rollback:v1:${GENERATION}:audit:${id(event.id)}`,
        sources: [source('audit_event', id(event.id))],
      }));
    }
  }
  return out;
}

function hashPayload(beforeText: unknown, afterText: unknown): string {
  return createHash('sha256').update(`${beforeText ?? ''}\n${afterText ?? ''}`, 'utf8').digest('hex');
}

function evaluateAf06(facts: Facts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  if (!policy.rules['af06.document_integrity'].enabled) return [];
  const out: FraudFindingDraft[] = [];
  const byId = new Map(facts.movements.map((row) => [id(row.id), row]));
  const reversalCount = new Map<number, number>();
  for (const row of facts.movements.filter((movement) => movement.reversal_of !== null)) {
    const originalId = id(row.reversal_of);
    reversalCount.set(originalId, (reversalCount.get(originalId) ?? 0) + 1);
    const original = byId.get(originalId);
    if (original === undefined) {
      out.push(draft({
        ruleId: 'af06.missing_reversal_original', ruleVersion: 1, severity: 'critical',
        windowStart: text(row.created_at), windowEnd: text(row.created_at), observedValue: String(originalId), observedKind: 'text', firstObservedAt: text(row.created_at),
        dedupKey: `af06.missing_reversal_original:v1:${GENERATION}:movement:${id(row.id)}`,
        sources: [source('movement', id(row.id))],
      }));
    } else {
      const originalQtyUnits = movementQuantityUnitsOrNull(original);
      const reversalQtyUnits = movementQuantityUnitsOrNull(row);
      if (id(original.item_id) !== id(row.item_id)
        || originalQtyUnits === null
        || reversalQtyUnits === null
        || originalQtyUnits !== -reversalQtyUnits) {
      out.push(draft({
        ruleId: 'af06.reversal_inverse_mismatch', ruleVersion: 1, severity: 'critical',
        windowStart: text(row.created_at), windowEnd: text(row.created_at), observedValue: String(id(row.id)), observedKind: 'text', firstObservedAt: text(row.created_at),
        dedupKey: `af06.reversal_inverse_mismatch:v1:${GENERATION}:movement:${id(row.id)}`,
        sources: [source('movement', id(row.id)), source('movement', originalId, 'original')],
      }));
      }
    }
  }
  for (const [originalId, count] of reversalCount) {
    if (count <= 1) continue;
    const original = byId.get(originalId);
    if (original === undefined) continue;
    out.push(draft({
      ruleId: 'af06.multiple_reversals', ruleVersion: 1, severity: 'critical',
      windowStart: text(original.created_at), windowEnd: text(original.created_at), observedValue: String(count), observedKind: 'count', thresholdValue: '1', thresholdKind: 'count', firstObservedAt: text(original.created_at),
      dedupKey: `af06.multiple_reversals:v1:${GENERATION}:movement:${originalId}`,
      sources: [source('movement', originalId)],
    }));
  }
  for (const event of facts.audit) {
    if (event.payload_hash === null) continue;
    if (hashPayload(event.before_json, event.after_json) !== text(event.payload_hash)) {
      out.push(draft({
        ruleId: 'af06.audit_payload_hash_mismatch', ruleVersion: 1, severity: 'critical',
        scopeActorUserId: event.actor_user_id === null ? null : text(event.actor_user_id),
        windowStart: text(event.occurred_at), windowEnd: text(event.occurred_at), observedValue: String(id(event.id)), observedKind: 'text', firstObservedAt: text(event.occurred_at),
        dedupKey: `af06.audit_payload_hash_mismatch:v1:${GENERATION}:audit:${id(event.id)}`,
        sources: [source('audit_event', id(event.id))],
      }));
    }
  }
  for (const session of facts.cashSessions.filter((row) => row.closed_at !== null)) {
    const expected = cashSessionMoneyMinorUnits(session, 'expected_cash_minor', 'expected_cash', 'cash session expected cash');
    const counted = cashSessionMoneyMinorUnits(session, 'counted_cash_minor', 'counted_cash', 'cash session counted cash');
    const difference = cashSessionDifferenceMinorUnits(session);
    if (counted - expected !== difference) {
      const at = text(session.closed_at);
      out.push(draft({
        ruleId: 'af06.cash_session_closure_inconsistent', ruleVersion: 1, severity: 'critical', scopeLocationId: id(session.location_id), scopeActorUserId: text(session.cashier_id),
        windowStart: at, windowEnd: at, observedValue: String(id(session.id)), observedKind: 'text', firstObservedAt: at,
        dedupKey: `af06.cash_session_closure_inconsistent:v1:${GENERATION}:cash_session:${id(session.id)}`,
        sources: [source('cash_session', id(session.id))],
      }));
    }
  }
  return out;
}

function validateDraft(finding: FraudFindingDraft): void {
  if (!finding.ruleId || !Number.isSafeInteger(finding.ruleVersion) || finding.ruleVersion <= 0) throw new Error('malformed finding rule identity');
  if (!['warning', 'critical'].includes(finding.severity)) throw new Error('malformed finding severity');
  if (!finding.observedValue || !finding.observedKind || !finding.firstObservedAt || !finding.windowStart || !finding.windowEnd) throw new Error('malformed finding value/window');
  if (!finding.dedupKey || finding.dedupKey.length > 500) throw new Error('malformed finding dedup key');
  if (!Array.isArray(finding.sources) || finding.sources.length === 0 || finding.sources.length > 100) throw new Error('finding source list invalid');
  if (finding.context !== undefined) {
    const entries = Object.entries(finding.context);
    if (entries.length > 30) throw new Error('finding context invalid');
    for (const [key, value] of entries) {
      if (!key || key.length > 100 || !['string', 'number', 'boolean'].includes(typeof value) && value !== null) throw new Error('finding context invalid');
      if (typeof value === 'string' && value.length > 500) throw new Error('finding context invalid');
    }
  }
  for (const ref of finding.sources) if (!ref.sourceType || !ref.sourceId || !ref.sourceRole) throw new Error('unknown or malformed finding source');
}

function policyVersionIdForScan(db: DatabaseSync, policy: ValidatedFraudPolicy, effectiveAt: string): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const active = db.prepare(`SELECT v.id
      FROM fraud_policy_versions v
      JOIN fraud_policy_active a ON a.policy_version_id = v.id
      WHERE a.id = 1 AND v.rules_hash = ?`).get(policy.rulesHash) as { id: number } | undefined;
    if (active !== undefined) {
      db.exec('COMMIT');
      return Number(active.id);
    }
    const existing = db.prepare('SELECT id FROM fraud_policy_versions WHERE rules_hash = ? ORDER BY id LIMIT 1').get(policy.rulesHash) as { id: number } | undefined;
    if (existing !== undefined) {
      db.exec('COMMIT');
      return Number(existing.id);
    }
    const version = Number((db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS next FROM fraud_policy_versions').get() as { next: number }).next);
    const result = db.prepare(`INSERT INTO fraud_policy_versions(
      version, status, effective_at, author_user_id, reason, rules_json, rules_hash
    ) VALUES (?, 'preview', ?, ?, ?, ?, ?)`).run(
      version,
      effectiveAt,
      'fraud-scanner',
      'scanner observed unversioned policy definition',
      canonicalJson(policy.canonicalRulesJson),
      policy.rulesHash,
    );
    db.exec('COMMIT');
    return Number(result.lastInsertRowid);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function insertFindingsAndCheckpoint(db: DatabaseSync, scanRunId: number, policyVersionId: number, findings: readonly FraudFindingDraft[], highwater: Facts['highwater'], coverage: CoverageState, detectedAtInput?: string): { inserted: number; duplicates: number } {
  db.exec('BEGIN IMMEDIATE');
  try {
    let inserted = 0;
    let duplicates = 0;
    const insertFinding = db.prepare(`INSERT INTO fraud_findings(
      rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
      window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind,
      observed_money_minor, threshold_money_minor, observed_quantity_units, threshold_quantity_units, observed_percent_units, threshold_percent_units,
      first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertSource = db.prepare('INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role) VALUES (?, ?, ?, ?, ?)');
    const exists = db.prepare('SELECT id FROM fraud_findings WHERE dedup_key = ?');
    const detectedAt = detectedAtInput ?? new Date().toISOString();
    for (const finding of findings) {
      validateDraft(finding);
      if (exists.get(finding.dedupKey) !== undefined) { duplicates += 1; continue; }
      const result = insertFinding.run(
        finding.ruleId, finding.ruleVersion, policyVersionId, finding.severity, finding.coverage,
        finding.scopeLocationId ?? null, finding.scopeActorUserId ?? null, finding.scopeDeviceId ?? null,
        finding.windowStart, finding.windowEnd, finding.observedValue, finding.observedKind,
        finding.thresholdValue ?? null, finding.thresholdKind ?? null,
        finding.observedMoneyMinor ?? null, finding.thresholdMoneyMinor ?? null,
        finding.observedQuantityUnits ?? null, finding.thresholdQuantityUnits ?? null,
        finding.observedPercentUnits ?? null, finding.thresholdPercentUnits ?? null,
        finding.firstObservedAt, detectedAt, finding.dedupKey, GENERATION, scanRunId,
      );
      const findingId = Number(result.lastInsertRowid);
      for (const ref of finding.sources) insertSource.run(findingId, ref.sourceType, ref.sourceId, ref.sourceGeneration ?? GENERATION, ref.sourceRole);
      writeAuditEvent(db, {
        actor: null,
        action: 'fraud.finding.created',
        objectType: 'fraud_finding',
        objectId: String(findingId),
        outcome: 'success',
        after: {
          findingId,
          scanRunId,
          ruleId: finding.ruleId,
          ruleVersion: finding.ruleVersion,
          severity: finding.severity,
          coverage: finding.coverage,
          scopeLocationId: finding.scopeLocationId ?? null,
          scopeActorUserId: finding.scopeActorUserId ?? null,
          scopeDeviceId: finding.scopeDeviceId ?? null,
          firstObservedAt: finding.firstObservedAt,
          ...(finding.context === undefined ? {} : { context: finding.context }),
          detectedAt,
        },
      });
      inserted += 1;
    }
    db.prepare(`INSERT INTO fraud_checkpoints(
      checkpoint_key, rule_id, rule_version, generation_id, audit_highwater_id, movement_highwater_id,
      payment_allocation_highwater_id, cash_session_highwater_id, last_successful_scan_run_id, updated_at
    ) VALUES ('core', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(checkpoint_key) DO UPDATE SET
      audit_highwater_id = excluded.audit_highwater_id,
      movement_highwater_id = excluded.movement_highwater_id,
      payment_allocation_highwater_id = excluded.payment_allocation_highwater_id,
      cash_session_highwater_id = excluded.cash_session_highwater_id,
      last_successful_scan_run_id = excluded.last_successful_scan_run_id,
      updated_at = excluded.updated_at`).run(
      SCAN_RULE_ID, SCAN_RULE_VERSION, GENERATION, highwater.audit, highwater.movement, highwater.payment, highwater.cashSession, scanRunId, detectedAt,
    );
    db.prepare("UPDATE fraud_scan_runs SET status = 'complete', completed_at = ?, coverage = ?, audit_highwater_id = ?, movement_highwater_id = ?, payment_allocation_highwater_id = ?, cash_session_highwater_id = ? WHERE id = ?")
      .run(detectedAt, coverage, highwater.audit, highwater.movement, highwater.payment, highwater.cashSession, scanRunId);
    db.exec('COMMIT');
    return { inserted, duplicates };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function markRunFailed(db: DatabaseSync, scanRunId: number, error: unknown): void {
  try {
    const failedAt = new Date().toISOString();
    const summary = error instanceof Error ? error.message.slice(0, 500) : 'scan failed';
    db.prepare("UPDATE fraud_scan_runs SET status = 'failed', completed_at = ?, coverage = 'unavailable', error_summary = ? WHERE id = ? AND status = 'running'")
      .run(failedAt, summary, scanRunId);
    writeAuditEvent(db, {
      actor: null,
      action: 'fraud.scan.failed',
      objectType: 'fraud_scan_run',
      objectId: String(scanRunId),
      outcome: 'error',
      after: { scanRunId, failedAt, errorSummary: summary },
    });
  } catch {
    // Health persistence must not mask the original scanner failure.
  }
}

export function runFraudScan(db: DatabaseSync, input: { triggerType: 'startup' | 'scheduled' | 'manual' | 'catchup' | 'historical'; policy: ValidatedFraudPolicy; now?: string }): FraudScanResult {
  const now = input.now ?? new Date().toISOString();
  const policyVersionId = policyVersionIdForScan(db, input.policy, now);
  const run = db.prepare(`INSERT INTO fraud_scan_runs(
    policy_version_id, rule_id, rule_version, trigger_type, status, started_at, coverage, generation_id
  ) VALUES (?, ?, ?, ?, 'running', ?, 'unavailable', ?)`).run(policyVersionId, SCAN_RULE_ID, SCAN_RULE_VERSION, input.triggerType, now, GENERATION);
  const scanRunId = Number(run.lastInsertRowid);
  try {
    const facts = readFacts(db);
    let coverage: CoverageState = facts.saleMovementsMissingEvidence.length > 0 ? 'partial' : 'complete';
    const coverageReason = facts.saleMovementsMissingEvidence.length > 0 ? `missing required evidence for ${facts.saleMovementsMissingEvidence.length} sale movement(s)` : undefined;
    const findings = findingsAllowedByLocationRuleEnablement(input.policy, [
      ...evaluateAf01(facts, input.policy, now),
      ...evaluateAf02(facts, input.policy),
      ...evaluateAf03(facts, input.policy),
      ...evaluateAf04(facts, input.policy),
      ...evaluateAf06(facts, input.policy),
      ...evaluateRefundRules(facts, input.policy, now),
      ...evaluateAggregationRules(facts, input.policy, now),
    ]);
    const persisted = insertFindingsAndCheckpoint(db, scanRunId, policyVersionId, findings, facts.highwater, coverage, now);
    return {
      scanRunId, coverage, ...(coverageReason === undefined ? {} : { coverageReason }),
      insertedFindings: persisted.inserted, duplicateFindings: persisted.duplicates,
      checkpoint: {
        auditHighwaterId: facts.highwater.audit,
        movementHighwaterId: facts.highwater.movement,
        paymentAllocationHighwaterId: facts.highwater.payment,
        cashSessionHighwaterId: facts.highwater.cashSession,
      },
    };
  } catch (error) {
    markRunFailed(db, scanRunId, error);
    throw new Error('fraud scan failed', { cause: error });
  }
}
