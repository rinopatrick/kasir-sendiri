import { legacyMajorRupiahEvidenceToMoneyMinor, legacyQuantityEvidenceToQuantity } from './exact-evidence.ts';
import type { ValidatedFraudPolicy } from './policy.ts';
import type { FraudFindingDraft, FraudSourceRef } from './types.ts';

const DAY_MS = 86400000;
const GENERATION = 'unanchored-baseline';

type Row = Record<string, unknown>;

export interface AggregationRuleFacts {
  readonly cashSessions: readonly Row[];
  readonly saleLines: readonly Row[];
  readonly movements: readonly Row[];
  readonly returnDocuments: readonly Row[];
  readonly refundAllocations: readonly Row[];
  readonly audit: readonly Row[];
}

function id(value: unknown): number { return Number(value); }
function text(value: unknown): string { return String(value); }
function timeMs(value: unknown): number { return Date.parse(String(value)); }
function abs(value: bigint): bigint { return value < 0n ? -value : value; }
function integerUnits(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  return null;
}
function cashSessionDifferenceMinorUnits(row: Row): bigint {
  const exact = integerUnits(row.difference_minor);
  if (exact !== null) return exact;
  return legacyMajorRupiahEvidenceToMoneyMinor(Number(row.difference), 'cash session difference').units;
}
function source(type: string, sourceId: string | number, role = 'primary'): FraudSourceRef {
  return { sourceType: type, sourceId: String(sourceId), sourceGeneration: GENERATION, sourceRole: role };
}
function draft(input: Omit<FraudFindingDraft, 'coverage'>): FraudFindingDraft {
  return Object.freeze({ ...input, coverage: 'complete' });
}
function dayCount(rows: readonly Row[], field: string): number {
  return new Set(rows.map((row) => text(row[field]).slice(0, 10))).size;
}

function largestTightCluster<T>(items: readonly T[], value: (item: T) => number, tolerance: number): T[] {
  const sorted = [...items].sort((a, b) => value(a) - value(b));
  let best: T[] = [];
  for (let start = 0; start < sorted.length; start += 1) {
    let end = start;
    while (end + 1 < sorted.length && value(sorted[end + 1] as T) - value(sorted[start] as T) <= tolerance) end += 1;
    const candidate = sorted.slice(start, end + 1);
    if (candidate.length > best.length) best = candidate;
  }
  return best;
}

function evaluateCumulativeCashVariance(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af01.cash_variance'];
  if (!config.enabled) return [];
  const groups = new Map<string, Row[]>();
  for (const session of facts.cashSessions) {
    if (session.closed_at === null) continue;
    const difference = cashSessionDifferenceMinorUnits(session);
    if (difference === 0n || abs(difference) >= config.warningMoney.units) continue;
    const key = `${text(session.cashier_id)}|${id(session.location_id)}|${difference > 0n ? 'positive' : 'negative'}`;
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }
  const out: FraudFindingDraft[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.closed_at) - timeMs(b.closed_at));
    let best: Row[] | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const latest = group[endIndex] as Row;
      const endMs = timeMs(latest.closed_at);
      const window = group.filter((row) => timeMs(row.closed_at) <= endMs && endMs - timeMs(row.closed_at) <= 30 * DAY_MS);
      if (window.length < 3 || dayCount(window, 'closed_at') < 3) continue;
      const signedTotal = window.reduce((sum, row) => sum + cashSessionDifferenceMinorUnits(row), 0n);
      if (abs(signedTotal) < config.repeatedSignedSumMoney.units) continue;
      if (best === null || window.length > best.length) best = window;
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as Row;
    const latest = window[window.length - 1] as Row;
    const signedTotal = window.reduce((sum, row) => sum + cashSessionDifferenceMinorUnits(row), 0n);
    const [actor, locationId, sign] = key.split('|');
    out.push(draft({
      ruleId: 'af08.cumulative_divergence', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: text(first.closed_at), windowEnd: text(latest.closed_at),
      observedValue: signedTotal.toString(10), observedKind: 'money_minor', observedMoneyMinor: abs(signedTotal),
      thresholdValue: config.repeatedSignedSumMoney.units.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: config.repeatedSignedSumMoney.units,
      firstObservedAt: text(first.closed_at),
      context: {
        targetFamily: 'cash_session_variance', eventCount: window.length, distinctDayCount: dayCount(window, 'closed_at'),
        direction: sign, singleEventCeilingMinor: (config.warningMoney.units - 1n).toString(10),
        interpretation: 'below-warning same-sign cash variances aggregate over rolling 30 days',
      },
      dedupKey: `af08.cumulative_divergence:v1:${GENERATION}:cash:${key}:${id(first.id)}:${id(latest.id)}`,
      sources: window.slice(0, 90).map((row) => source('cash_session', id(row.id), row === latest ? 'anchor' : 'contributing')),
    }));
  }
  const locationGroups = new Map<string, Row[]>();
  for (const session of facts.cashSessions) {
    if (session.closed_at === null) continue;
    const difference = cashSessionDifferenceMinorUnits(session);
    if (difference === 0n || abs(difference) >= config.warningMoney.units) continue;
    const key = `${id(session.location_id)}|${difference > 0n ? 'positive' : 'negative'}`;
    locationGroups.set(key, [...(locationGroups.get(key) ?? []), session]);
  }
  for (const [key, group] of locationGroups) {
    group.sort((a, b) => timeMs(a.closed_at) - timeMs(b.closed_at));
    let best: Row[] | null = null;
    let bestActorTotals = new Map<string, bigint>();
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const latest = group[endIndex] as Row;
      const endMs = timeMs(latest.closed_at);
      const window = group.filter((row) => timeMs(row.closed_at) <= endMs && endMs - timeMs(row.closed_at) <= 30 * DAY_MS);
      if (window.length < 3 || dayCount(window, 'closed_at') < 3) continue;
      const actorTotals = new Map<string, bigint>();
      for (const row of window) {
        const actor = text(row.cashier_id);
        actorTotals.set(actor, (actorTotals.get(actor) ?? 0n) + cashSessionDifferenceMinorUnits(row));
      }
      if (actorTotals.size < 2) continue;
      if ([...actorTotals.values()].some((total) => abs(total) >= config.repeatedSignedSumMoney.units)) continue;
      const signedTotal = window.reduce((sum, row) => sum + cashSessionDifferenceMinorUnits(row), 0n);
      if (abs(signedTotal) < config.repeatedSignedSumMoney.units) continue;
      if (best === null || window.length > best.length) {
        best = window;
        bestActorTotals = actorTotals;
      }
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as Row;
    const latest = window[window.length - 1] as Row;
    const signedTotal = window.reduce((sum, row) => sum + cashSessionDifferenceMinorUnits(row), 0n);
    const [locationId, sign] = key.split('|');
    const actorEntries = [...bestActorTotals.entries()].sort(([left], [right]) => left.localeCompare(right));
    out.push(draft({
      ruleId: 'af08.cumulative_divergence', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: null,
      windowStart: text(first.closed_at), windowEnd: text(latest.closed_at),
      observedValue: signedTotal.toString(10), observedKind: 'money_minor', observedMoneyMinor: abs(signedTotal),
      thresholdValue: config.repeatedSignedSumMoney.units.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: config.repeatedSignedSumMoney.units,
      firstObservedAt: text(first.closed_at),
      context: {
        targetFamily: 'cash_session_variance_location', eventCount: window.length, distinctDayCount: dayCount(window, 'closed_at'),
        distinctActorCount: actorEntries.length, actorUserIds: actorEntries.map(([actor]) => actor).join(','),
        actorContributionsMinor: actorEntries.map(([actor, total]) => `${actor}=${total.toString(10)}`).join(','),
        direction: sign, singleEventCeilingMinor: (config.warningMoney.units - 1n).toString(10),
        interpretation: 'below-warning same-sign cash variances from multiple actors aggregate at one location over rolling 30 days while each actor stays below the cumulative actor floor',
      },
      dedupKey: `af08.cumulative_divergence:v1:${GENERATION}:cash-location:${key}:${id(first.id)}:${id(latest.id)}`,
      sources: window.slice(0, 90).map((row) => source('cash_session', id(row.id), row === latest ? 'anchor' : 'contributing')),
    }));
  }
  return out;
}

const PERCENT_100_UNITS = 100000000n;
const REDUCTION_MINOR_DIVISOR = 100000000000000n;

function saleEffectiveScaled(line: Row): bigint {
  return BigInt(line.unit_price_minor as bigint) * (PERCENT_100_UNITS - BigInt(line.discount_percent_units as bigint));
}
function saleReductionScaled(line: Row): bigint {
  const list = BigInt(line.list_unit_price_minor as bigint);
  return BigInt(line.qty_units as bigint) * (list * PERCENT_100_UNITS - saleEffectiveScaled(line));
}

function evaluateDiscountThresholdGaming(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af02.line_reduction_percent'];
  if (!config.enabled) return [];
  const groups = new Map<string, Row[]>();
  const lowerBoundUnits = config.warningPercent.units * 4n / 5n;
  for (const line of facts.saleLines) {
    if (BigInt(line.discount_percent_units as bigint) === 0n) continue;
    const list = BigInt(line.list_unit_price_minor as bigint);
    if (list <= 0n) continue;
    const unitDiff = list * PERCENT_100_UNITS - saleEffectiveScaled(line);
    if (unitDiff <= 0n) continue;
    const percentUnits = unitDiff / list;
    if (percentUnits < lowerBoundUnits || percentUnits >= config.warningPercent.units) continue;
    const key = `${text(line.sale_actor_id)}|${id(line.sale_location_id)}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const out: FraudFindingDraft[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.sale_created_at ?? a.movement_created_at) - timeMs(b.sale_created_at ?? b.movement_created_at));
    let best: Row[] | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const latest = group[endIndex] as Row;
      const endMs = timeMs(latest.sale_created_at ?? latest.movement_created_at);
      const window = group.filter((row) => {
        const atMs = timeMs(row.sale_created_at ?? row.movement_created_at);
        return atMs <= endMs && endMs - atMs <= 14 * DAY_MS;
      });
      if (window.length < 3 || dayCount(window, 'sale_created_at') < 3) continue;
      if (best === null || window.length > best.length) best = window;
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as Row;
    const latest = window[window.length - 1] as Row;
    const firstAt = text(first.sale_created_at ?? first.movement_created_at);
    const latestAt = text(latest.sale_created_at ?? latest.movement_created_at);
    const [actor, locationId] = key.split('|');
    const totalReductionMinor = window.reduce((sum, row) => sum + saleReductionScaled(row), 0n) / REDUCTION_MINOR_DIVISOR;
    const saleRefs = [...new Set(window.map((row) => text(row.sale_ref)))];
    out.push(draft({
      ruleId: 'af08.threshold_gaming_cluster', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: firstAt, windowEnd: latestAt,
      observedValue: String(window.length), observedKind: 'count', thresholdValue: '3', thresholdKind: 'count',
      firstObservedAt: firstAt,
      context: {
        targetFamily: 'discount_percent', eventCount: window.length, distinctDayCount: dayCount(window, 'sale_created_at'),
        reductionTotalMinor: totalReductionMinor.toString(10), lineWarningPercentUnits: config.warningPercent.units.toString(10),
        gamingBandFloorPercentUnits: lowerBoundUnits.toString(10), interpretation: 'repeated discounts land in the 80-100 percent band just below the line-reduction threshold across multiple days',
      },
      dedupKey: `af08.threshold_gaming_cluster:v1:${GENERATION}:discount:${key}:${id(first.movement_id)}:${id(latest.movement_id)}`,
      sources: [
        ...window.slice(0, 40).map((row) => source('sale_line', id(row.movement_id), row === latest ? 'anchor' : 'contributing')),
        ...saleRefs.slice(0, 40).map((ref) => source('sale_document', ref, 'document')),
      ].slice(0, 100),
    }));
  }
  return out;
}

function minuteOfDay(at: string): number {
  const date = new Date(at);
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function evaluateManualOverrideGaming(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af02.line_reduction_percent'];
  if (!config.enabled) return [];
  const groups = new Map<string, Row[]>();
  for (const line of facts.saleLines) {
    if (BigInt(line.discount_percent_units as bigint) !== 0n) continue;
    const list = BigInt(line.list_unit_price_minor as bigint);
    if (list <= 0n) continue;
    const unitDiff = list * PERCENT_100_UNITS - saleEffectiveScaled(line);
    if (unitDiff <= 0n) continue;
    const percentUnits = unitDiff / list;
    if (percentUnits >= config.warningPercent.units) continue;
    const key = `${text(line.sale_actor_id)}|${id(line.sale_location_id)}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const out: FraudFindingDraft[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.sale_created_at ?? a.movement_created_at) - timeMs(b.sale_created_at ?? b.movement_created_at));
    let best: Row[] | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const latest = group[endIndex] as Row;
      const endMs = timeMs(latest.sale_created_at ?? latest.movement_created_at);
      const window = group.filter((row) => {
        const atMs = timeMs(row.sale_created_at ?? row.movement_created_at);
        return atMs <= endMs && endMs - atMs <= 14 * DAY_MS;
      });
      if (window.length < 2 || dayCount(window, 'sale_created_at') < 2) continue;
      const percents = window.map((row) => (BigInt(row.list_unit_price_minor as bigint) * PERCENT_100_UNITS - saleEffectiveScaled(row)) / BigInt(row.list_unit_price_minor as bigint));
      const percentSpread = percents.reduce((max, value) => value > max ? value : max, 0n) - percents.reduce((min, value) => value < min ? value : min, percents[0] as bigint);
      const minutes = window.map((row) => minuteOfDay(text(row.sale_created_at ?? row.movement_created_at)));
      const minuteSpread = Math.max(...minutes) - Math.min(...minutes);
      if (percentSpread > 2000000n && minuteSpread > 30) continue;
      if (best === null || window.length > best.length) best = window;
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as Row;
    const latest = window[window.length - 1] as Row;
    const firstAt = text(first.sale_created_at ?? first.movement_created_at);
    const latestAt = text(latest.sale_created_at ?? latest.movement_created_at);
    const [actor, locationId] = key.split('|');
    const totalReductionMinor = window.reduce((sum, row) => sum + saleReductionScaled(row), 0n) / REDUCTION_MINOR_DIVISOR;
    const saleRefs = [...new Set(window.map((row) => text(row.sale_ref)))];
    out.push(draft({
      ruleId: 'af08.threshold_gaming_cluster', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: firstAt, windowEnd: latestAt,
      observedValue: String(window.length), observedKind: 'count', thresholdValue: '2', thresholdKind: 'count',
      firstObservedAt: firstAt,
      context: {
        targetFamily: 'manual_price_override', eventCount: window.length, distinctDayCount: dayCount(window, 'sale_created_at'),
        reductionTotalMinor: totalReductionMinor.toString(10), lineWarningPercentUnits: config.warningPercent.units.toString(10),
        interpretation: 'repeated positive manual price overrides stay below line and daily aggregation thresholds with a consistent percent or time-of-day pattern',
      },
      dedupKey: `af08.threshold_gaming_cluster:v1:${GENERATION}:manual-override:${key}:${id(first.movement_id)}:${id(latest.movement_id)}`,
      sources: [
        ...window.slice(0, 40).map((row) => source('sale_line', id(row.movement_id), row === latest ? 'anchor' : 'contributing')),
        ...saleRefs.slice(0, 40).map((ref) => source('sale_document', ref, 'document')),
      ].slice(0, 100),
    }));
  }
  return out;
}

interface ReversalCandidate {
  readonly row: Row;
  readonly original: Row;
  readonly at: string;
  readonly delayMinutes: number;
}

function evaluateDistributedReversals(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const frequencyConfig = policy.rules['af03.reversal_frequency'];
  const rapidConfig = policy.rules['af03.rapid_reversal'];
  if (!frequencyConfig.enabled) return [];
  const originals = new Map(facts.movements.map((row) => [id(row.id), row]));
  const groups = new Map<string, ReversalCandidate[]>();
  for (const row of facts.movements) {
    if (text(row.type) !== 'reversal') continue;
    const original = originals.get(id(row.reversal_of));
    if (!original) continue;
    const at = text(row.created_at);
    const delayMinutes = (timeMs(at) - timeMs(original.created_at)) / 60000;
    if (delayMinutes <= rapidConfig.minutes || delayMinutes > 120) continue;
    const key = `${text(row.actor_id)}|${id(row.to_loc ?? row.from_loc)}`;
    groups.set(key, [...(groups.get(key) ?? []), { row, original, at, delayMinutes }]);
  }
  const out: FraudFindingDraft[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.at) - timeMs(b.at));
    let best: ReversalCandidate[] | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const endMs = timeMs((group[endIndex] as ReversalCandidate).at);
      const window = group.filter((row) => timeMs(row.at) <= endMs && endMs - timeMs(row.at) <= 14 * DAY_MS);
      if (window.length < 3 || new Set(window.map((row) => row.at.slice(0, 10))).size < 2) continue;
      const coherent = largestTightCluster(window, (row) => row.delayMinutes, 2);
      if (coherent.length < 3 || new Set(coherent.map((row) => row.at.slice(0, 10))).size < 2) continue;
      const perDayRefs = new Map<string, Set<string>>();
      for (const candidate of coherent) {
        const day = candidate.at.slice(0, 10);
        const refs = perDayRefs.get(day) ?? new Set<string>();
        refs.add(text(candidate.original.ref_id));
        perDayRefs.set(day, refs);
      }
      if (Math.max(...[...perDayRefs.values()].map((refs) => refs.size)) >= frequencyConfig.documentCount) continue;
      if (best === null || coherent.length > best.length) best = [...coherent].sort((a, b) => timeMs(a.at) - timeMs(b.at));
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as ReversalCandidate;
    const latest = window[window.length - 1] as ReversalCandidate;
    const [actor, locationId] = key.split('|');
    const originalRefs = [...new Set(window.map((row) => text(row.original.ref_id)))];
    const delays = window.map((row) => row.delayMinutes);
    out.push(draft({
      ruleId: 'af08.distributed_pattern', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: first.at, windowEnd: latest.at,
      observedValue: String(window.length), observedKind: 'count', thresholdValue: '3', thresholdKind: 'count',
      firstObservedAt: first.at,
      context: {
        targetFamily: 'sale_reversal', eventCount: window.length, distinctDayCount: new Set(window.map((row) => row.at.slice(0, 10))).size,
        distinctOriginalDocumentCount: originalRefs.length, minimumDelayMinutes: Math.min(...delays), maximumDelayMinutes: Math.max(...delays),
        interpretation: 'delayed reversals repeat with tightly consistent timing across days while each UTC day stays below the existing frequency threshold',
      },
      dedupKey: `af08.distributed_pattern:v1:${GENERATION}:reversal:${key}:${id(first.row.id)}:${id(latest.row.id)}`,
      sources: [
        ...window.slice(0, 40).map((row) => source('movement', id(row.row.id), row === latest ? 'anchor' : 'contributing')),
        ...window.slice(0, 40).map((row) => source('movement', id(row.original.id), 'original')),
        ...originalRefs.slice(0, 20).map((ref) => source('sale_document', ref, 'document')),
      ].slice(0, 100),
    }));
  }
  return out;
}

function movementQuantityUnits(row: Row): bigint | null {
  const exact = integerUnits(row.qty_scaled);
  if (exact !== null) return exact;
  try {
    return legacyQuantityEvidenceToQuantity(Number(row.qty), 'movement qty').units;
  } catch {
    return null;
  }
}
function movementCostMinorUnits(row: Row): bigint | null {
  const exact = integerUnits(row.unit_cost_minor);
  if (exact !== null) return exact;
  if (row.unit_cost === null || row.unit_cost === undefined) return null;
  try {
    return legacyMajorRupiahEvidenceToMoneyMinor(Number(row.unit_cost), 'movement unit cost').units;
  } catch {
    return null;
  }
}

function evaluateCumulativeInventoryDivergence(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af03.adjustment_frequency_or_value'];
  if (!config.enabled) return [];
  const groups = new Map<string, Array<{ row: Row; at: string; valueMinor: bigint }>>();
  for (const row of facts.movements) {
    if (text(row.type) !== 'adjust' || text(row.note ?? '').startsWith('sales_return:')) continue;
    const qty = movementQuantityUnits(row);
    if (qty === null || qty >= 0n) continue;
    const cost = movementCostMinorUnits(row);
    if (cost === null) continue;
    const valueMinor = abs(qty) * cost / 1000000n;
    if (valueMinor >= config.valueMoney.units) continue;
    const key = `${text(row.actor_id)}|${id(row.from_loc ?? row.to_loc)}`;
    groups.set(key, [...(groups.get(key) ?? []), { row, at: text(row.created_at), valueMinor }]);
  }
  const out: FraudFindingDraft[] = [];
  const multiDayValueThreshold = config.valueMoney.units / 2n;
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.at) - timeMs(b.at));
    let best: Array<{ row: Row; at: string; valueMinor: bigint }> | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const endMs = timeMs((group[endIndex] as { at: string }).at);
      const window = group.filter((row) => timeMs(row.at) <= endMs && endMs - timeMs(row.at) <= 7 * DAY_MS);
      const coherent = largestTightCluster(window, (row) => minuteOfDay(row.at), 5);
      if (coherent.length < 2 || new Set(coherent.map((row) => row.at.slice(0, 10))).size < 2) continue;
      const total = coherent.reduce((sum, row) => sum + row.valueMinor, 0n);
      if (total < multiDayValueThreshold) continue;
      if (best === null || coherent.length > best.length) best = [...coherent].sort((a, b) => timeMs(a.at) - timeMs(b.at));
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as { row: Row; at: string; valueMinor: bigint };
    const latest = window[window.length - 1] as { row: Row; at: string; valueMinor: bigint };
    const total = window.reduce((sum, row) => sum + row.valueMinor, 0n);
    const [actor, locationId] = key.split('|');
    out.push(draft({
      ruleId: 'af08.cumulative_divergence', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: first.at, windowEnd: latest.at,
      observedValue: total.toString(10), observedKind: 'money_minor', observedMoneyMinor: total,
      thresholdValue: multiDayValueThreshold.toString(10), thresholdKind: 'money_minor', thresholdMoneyMinor: multiDayValueThreshold,
      firstObservedAt: first.at,
      context: {
        targetFamily: 'inventory_adjustment', eventCount: window.length, distinctDayCount: new Set(window.map((row) => row.at.slice(0, 10))).size,
        singleEventCeilingMinor: (config.valueMoney.units - 1n).toString(10), timeOfDaySpreadMinutes: Math.max(...window.map((row) => minuteOfDay(row.at))) - Math.min(...window.map((row) => minuteOfDay(row.at))),
        interpretation: 'small negative inventory adjustments aggregate over rolling seven days with a tight repeated time-of-day pattern',
      },
      dedupKey: `af08.cumulative_divergence:v1:${GENERATION}:inventory:${key}:${id(first.row.id)}:${id(latest.row.id)}`,
      sources: window.slice(0, 90).map((row) => source('movement', id(row.row.id), row === latest ? 'anchor' : 'contributing')),
    }));
  }
  return out;
}

function evaluateDistributedUnanchoredRefunds(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  if (!policy.rules['af07.refund_frequency'].enabled) return [];
  const cashReturnIds = new Set(facts.refundAllocations
    .filter((row) => text(row.settlement_kind) === 'drawer_cash_out')
    .map((row) => text(row.return_id)));
  const groups = new Map<string, Row[]>();
  for (const document of facts.returnDocuments) {
    if (text(document.receipt_mode) !== 'unanchored' || !cashReturnIds.has(text(document.id))) continue;
    const key = `${text(document.actor_user_id)}|${id(document.location_id)}`;
    groups.set(key, [...(groups.get(key) ?? []), document]);
  }
  const out: FraudFindingDraft[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => timeMs(a.created_at) - timeMs(b.created_at));
    let best: Row[] | null = null;
    for (let endIndex = 0; endIndex < group.length; endIndex += 1) {
      const endMs = timeMs((group[endIndex] as Row).created_at);
      const window = group.filter((row) => timeMs(row.created_at) <= endMs && endMs - timeMs(row.created_at) <= 14 * DAY_MS);
      if (window.length < 3 || dayCount(window, 'created_at') < 3) continue;
      if (best === null || window.length > best.length) best = window;
    }
    if (best === null) continue;
    const window = best;
    const first = window[0] as Row;
    const latest = window[window.length - 1] as Row;
    const [actor, locationId] = key.split('|');
    const allocations = facts.refundAllocations.filter((row) => window.some((document) => text(document.id) === text(row.return_id)));
    const auditEvents = facts.audit.filter((row) => text(row.action) === 'sales_return.posted'
      && text(row.object_type) === 'sales_return_document'
      && window.some((document) => text(document.id) === text(row.object_id)));
    const total = window.reduce((sum, row) => sum + (integerUnits(row.refund_total_minor) ?? 0n), 0n);
    out.push(draft({
      ruleId: 'af08.distributed_pattern', ruleVersion: 1, severity: 'warning',
      scopeLocationId: Number(locationId), scopeActorUserId: actor,
      windowStart: text(first.created_at), windowEnd: text(latest.created_at),
      observedValue: String(window.length), observedKind: 'count', thresholdValue: '3', thresholdKind: 'count',
      firstObservedAt: text(first.created_at),
      context: {
        targetFamily: 'unanchored_cash_refund', eventCount: window.length, distinctDayCount: dayCount(window, 'created_at'),
        refundTotalMinor: total.toString(10), interpretation: 'no-reference cash refunds repeat across at least three days inside rolling fourteen days',
      },
      dedupKey: `af08.distributed_pattern:v1:${GENERATION}:unanchored-refund:${key}:${text(first.id)}:${text(latest.id)}`,
      sources: [
        ...window.slice(0, 40).map((row) => source('sales_return_document', text(row.id), row === latest ? 'anchor' : 'contributing')),
        ...allocations.slice(0, 40).map((row) => source('refund_allocation', text(row.id), 'cash_refund')),
        ...auditEvents.slice(0, 20).map((row) => source('audit_event', id(row.id), 'posting_audit')),
      ].slice(0, 100),
    }));
  }
  return out;
}

export function evaluateAggregationRules(facts: AggregationRuleFacts, policy: ValidatedFraudPolicy, _now: string): FraudFindingDraft[] {
  return [
    ...evaluateCumulativeCashVariance(facts, policy),
    ...evaluateDiscountThresholdGaming(facts, policy),
    ...evaluateManualOverrideGaming(facts, policy),
    ...evaluateDistributedReversals(facts, policy),
    ...evaluateCumulativeInventoryDivergence(facts, policy),
    ...evaluateDistributedUnanchoredRefunds(facts, policy),
  ];
}
