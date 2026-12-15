import { legacyMajorRupiahEvidenceToMoneyMinor } from './exact-evidence.ts';
import type { ValidatedFraudPolicy } from './policy.ts';
import type { FraudFindingDraft, FraudSourceRef } from './types.ts';

const DAY_MS = 86400000;
const GENERATION = 'unanchored-baseline';
const PERCENT_100_UNITS = 100000000n;
const MAX_RATIO_UNITS = 10000000000n;

type Row = Record<string, unknown>;

export interface RefundRuleFacts {
  readonly cashSessions: readonly Row[];
  readonly movements: readonly Row[];
  readonly saleDocuments: readonly Row[];
  readonly returnDocuments: readonly Row[];
  readonly returnLines: readonly Row[];
  readonly refundAllocations: readonly Row[];
  readonly refundClaims: readonly Row[];
}

function id(value: unknown): number { return Number(value); }
function text(value: unknown): string { return String(value); }
function units(value: unknown): bigint { return typeof value === 'bigint' ? value : BigInt(text(value)); }
function integerUnits(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  return null;
}
function saleTotalMinorUnits(row: Row): bigint {
  const exact = integerUnits(row.total_minor);
  if (exact !== null) return exact;
  return legacyMajorRupiahEvidenceToMoneyMinor(Number(row.total), 'sale total').units;
}
function cashSessionDifferenceMinorUnits(row: Row): bigint {
  const exact = integerUnits(row.difference_minor);
  if (exact !== null) return exact;
  return legacyMajorRupiahEvidenceToMoneyMinor(Number(row.difference), 'cash session difference').units;
}
function movementQuantityIsPositive(row: Row): boolean {
  const exact = integerUnits(row.qty_scaled);
  if (exact !== null) return exact > 0n;
  return Number(row.qty) > 0;
}
function timeMs(value: unknown): number { return Date.parse(String(value)); }
function abs(value: bigint): bigint { return value < 0n ? -value : value; }
function source(type: string, sourceId: string | number, role = 'primary'): FraudSourceRef {
  return { sourceType: type, sourceId: String(sourceId), sourceGeneration: GENERATION, sourceRole: role };
}
function windowIndex(at: string, days: number): number { return Math.floor(timeMs(at) / (days * DAY_MS)); }
function windowStartIso(index: number, days: number): string { return new Date(index * days * DAY_MS).toISOString(); }
function windowEndIso(index: number, days: number): string { return new Date((index + 1) * days * DAY_MS - 1).toISOString(); }
function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}
function reasonSummary(documents: readonly Row[]): string {
  return [...new Set(documents.map((row) => text(row.reason_category)))].sort().join(',').slice(0, 450);
}
function receiptSummary(documents: readonly Row[]): string {
  return [...new Set(documents.map((row) => text(row.receipt_mode)))].sort().join(',');
}
function cappedRatioUnits(numerator: bigint, denominator: bigint, zeroDenominatorUnits = MAX_RATIO_UNITS): bigint {
  if (numerator <= 0n) return 0n;
  if (denominator <= 0n) return zeroDenominatorUnits;
  const value = numerator * PERCENT_100_UNITS / denominator;
  return value > MAX_RATIO_UNITS ? MAX_RATIO_UNITS : value;
}
function totalRefund(documents: readonly Row[]): bigint {
  return documents.reduce((sum, row) => sum + units(row.refund_total_minor), 0n);
}
function documentSources(documents: readonly Row[], role = 'contributing'): FraudSourceRef[] {
  return documents.slice(0, 90).map((row) => source('sales_return_document', text(row.id), role));
}
function draft(input: Omit<FraudFindingDraft, 'coverage'>): FraudFindingDraft {
  return Object.freeze({ ...input, coverage: 'complete' });
}

interface WindowGroup {
  readonly key: string;
  readonly actor: string;
  readonly locationId: number;
  readonly bucket: number;
  readonly documents: Row[];
}

function groupsByWindow(documents: readonly Row[], days: number): Map<string, WindowGroup> {
  const groups = new Map<string, WindowGroup>();
  for (const document of documents) {
    const actor = text(document.actor_user_id);
    const locationId = id(document.location_id);
    const bucket = windowIndex(text(document.created_at), days);
    const key = `${actor}|${locationId}|${bucket}`;
    const existing = groups.get(key);
    if (existing) existing.documents.push(document);
    else groups.set(key, { key, actor, locationId, bucket, documents: [document] });
  }
  for (const group of groups.values()) group.documents.sort((a, b) => timeMs(a.created_at) - timeMs(b.created_at));
  return groups;
}

function activeActorsByWindow(facts: RefundRuleFacts, days: number): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const session of facts.cashSessions) {
    const bucket = windowIndex(text(session.opened_at), days);
    const key = `${id(session.location_id)}|${bucket}`;
    out.set(key, new Set([...(out.get(key) ?? []), text(session.cashier_id)]));
  }
  return out;
}

function evaluateFrequency(facts: RefundRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af07.refund_frequency'];
  if (!config.enabled) return [];
  const out: FraudFindingDraft[] = [];
  const groups = groupsByWindow(facts.returnDocuments, config.windowDays);
  const active = activeActorsByWindow(facts, config.windowDays);
  for (const group of groups.values()) {
    const peerActors = [...(active.get(`${group.locationId}|${group.bucket}`) ?? new Set<string>())].filter((actor) => actor !== group.actor);
    const peerCounts = peerActors.map((actor) => groups.get(`${actor}|${group.locationId}|${group.bucket}`)?.documents.length ?? 0);
    const peerMedian = median(peerCounts);
    const peerRelativeCount = Math.floor(peerMedian * config.peerMultiplier) + 1;
    const thresholdCount = Math.max(config.warningCount, peerRelativeCount);
    const count = group.documents.length;
    if (count < thresholdCount) continue;
    const first = group.documents[0] as Row;
    const last = group.documents[group.documents.length - 1] as Row;
    const total = totalRefund(group.documents);
    const critical = count >= config.criticalCount;
    out.push(draft({
      ruleId: 'af07.refund_frequency', ruleVersion: 1,
      severity: critical ? 'critical' : 'warning',
      scopeLocationId: group.locationId, scopeActorUserId: group.actor,
      windowStart: windowStartIso(group.bucket, config.windowDays), windowEnd: windowEndIso(group.bucket, config.windowDays),
      observedValue: String(count), observedKind: 'count', thresholdValue: String(thresholdCount), thresholdKind: 'count',
      firstObservedAt: text(first.created_at),
      context: {
        reasonCategories: reasonSummary(group.documents), receiptModes: receiptSummary(group.documents),
        totalRefundMinor: total.toString(10), peerMedianCount: String(peerMedian), windowDays: config.windowDays,
        firstReturnRefId: text(first.ref_id), lastReturnRefId: text(last.ref_id),
      },
      dedupKey: `af07.refund_frequency:v1:${GENERATION}:${critical ? 'critical' : 'warning'}:${group.key}`,
      sources: documentSources(group.documents),
    }));
  }
  return out;
}

function saleTotalsByWindow(facts: RefundRuleFacts, days: number): Map<string, bigint> {
  const totals = new Map<string, bigint>();
  for (const sale of facts.saleDocuments) {
    const key = `${text(sale.actor_id)}|${id(sale.location_id)}|${windowIndex(text(sale.created_at), days)}`;
    const amount = saleTotalMinorUnits(sale);
    totals.set(key, (totals.get(key) ?? 0n) + amount);
  }
  return totals;
}

function evaluateValueShare(facts: RefundRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af07.refund_value_share'];
  if (!config.enabled) return [];
  const out: FraudFindingDraft[] = [];
  const groups = groupsByWindow(facts.returnDocuments, config.windowDays);
  const sales = saleTotalsByWindow(facts, config.windowDays);
  const active = activeActorsByWindow(facts, config.windowDays);
  const shareFor = (actor: string, locationId: number, bucket: number): { refund: bigint; sales: bigint; shareUnits: bigint } => {
    const documents = groups.get(`${actor}|${locationId}|${bucket}`)?.documents ?? [];
    const refund = totalRefund(documents);
    const salesTotal = sales.get(`${actor}|${locationId}|${bucket}`) ?? 0n;
    const shareUnits = refund === 0n ? 0n : salesTotal === 0n ? PERCENT_100_UNITS : cappedRatioUnits(refund, salesTotal);
    return { refund, sales: salesTotal, shareUnits };
  };
  for (const group of groups.values()) {
    const own = shareFor(group.actor, group.locationId, group.bucket);
    if (own.refund < config.warningMoney.units) continue;
    const peerActors = [...(active.get(`${group.locationId}|${group.bucket}`) ?? new Set<string>())].filter((actor) => actor !== group.actor);
    const peerShares = peerActors.map((actor) => Number(shareFor(actor, group.locationId, group.bucket).shareUnits));
    const peerMedianShare = median(peerShares);
    const dynamicWarningShare = BigInt(Math.max(Number(config.warningSharePercent.units), Math.floor(peerMedianShare * config.peerMultiplier)));
    if (own.shareUnits < dynamicWarningShare) continue;
    const critical = own.refund >= config.criticalMoney.units || own.shareUnits >= config.criticalSharePercent.units;
    const first = group.documents[0] as Row;
    out.push(draft({
      ruleId: 'af07.refund_value_share', ruleVersion: 1,
      severity: critical ? 'critical' : 'warning',
      scopeLocationId: group.locationId, scopeActorUserId: group.actor,
      windowStart: windowStartIso(group.bucket, config.windowDays), windowEnd: windowEndIso(group.bucket, config.windowDays),
      observedValue: own.shareUnits.toString(10), observedKind: 'percent',
      thresholdValue: dynamicWarningShare.toString(10), thresholdKind: 'percent',
      observedPercentUnits: own.shareUnits, thresholdPercentUnits: dynamicWarningShare,
      firstObservedAt: text(first.created_at),
      context: {
        reasonCategories: reasonSummary(group.documents), receiptModes: receiptSummary(group.documents),
        refundTotalMinor: own.refund.toString(10), salesTotalMinor: own.sales.toString(10),
        peerMedianShareUnits: String(Math.floor(peerMedianShare)), zeroSalesShareInterpretation: own.sales === 0n ? 'refunds_without_actor_sales_capped_at_100_percent' : 'computed_ratio',
      },
      dedupKey: `af07.refund_value_share:v1:${GENERATION}:${critical ? 'critical' : 'warning'}:${group.key}`,
      sources: documentSources(group.documents),
    }));
  }
  return out;
}

function hasMatchingRestock(facts: RefundRuleFacts, document: Row, line: Row): boolean {
  return facts.movements.some((movement) => text(movement.type) === 'adjust'
    && id(movement.item_id) === id(line.item_id)
    && text(movement.ref_id) === text(document.ref_id)
    && movementQuantityIsPositive(movement)
    && movement.to_loc !== null
    && id(movement.to_loc) === id(document.location_id));
}

function evaluateDamagedNoRestock(facts: RefundRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af07.damaged_no_restock'];
  if (!config.enabled) return [];
  const documentsById = new Map(facts.returnDocuments.map((row) => [text(row.id), row]));
  const damaged: Array<{ document: Row; line: Row }> = [];
  for (const line of facts.returnLines) {
    if (text(line.condition) !== 'damaged') continue;
    const document = documentsById.get(text(line.return_id));
    if (!document || hasMatchingRestock(facts, document, line)) continue;
    damaged.push({ document, line });
  }
  const groups = new Map<string, { actor: string; locationId: number; bucket: number; rows: Array<{ document: Row; line: Row }> }>();
  for (const row of damaged) {
    const actor = text(row.document.actor_user_id);
    const locationId = id(row.document.location_id);
    const bucket = windowIndex(text(row.document.created_at), config.windowDays);
    const key = `${actor}|${locationId}|${bucket}`;
    const existing = groups.get(key) ?? { actor, locationId, bucket, rows: [] };
    existing.rows.push(row);
    groups.set(key, existing);
  }
  const out: FraudFindingDraft[] = [];
  for (const group of groups.values()) {
    const documents = [...new Map(group.rows.map((row) => [text(row.document.id), row.document])).values()].sort((a, b) => timeMs(a.created_at) - timeMs(b.created_at));
    const total = group.rows.reduce((sum, row) => sum + units(row.line.refund_minor), 0n);
    const unapproved = documents.filter((row) => row.approval_id === null).length;
    const count = group.rows.length;
    const unapprovedTotal = group.rows.filter((row) => row.document.approval_id === null).reduce((sum, row) => sum + units(row.line.refund_minor), 0n);
    const critical = unapprovedTotal >= config.criticalMoney.units;
    if (!critical && count < config.warningCount && total < config.warningMoney.units) continue;
    const first = documents[0] as Row;
    out.push(draft({
      ruleId: 'af07.damaged_no_restock', ruleVersion: 1,
      severity: critical ? 'critical' : 'warning',
      scopeLocationId: group.locationId, scopeActorUserId: group.actor,
      windowStart: windowStartIso(group.bucket, config.windowDays), windowEnd: windowEndIso(group.bucket, config.windowDays),
      observedValue: total.toString(10), observedKind: 'money_minor', thresholdValue: config.warningMoney.units.toString(10), thresholdKind: 'money_minor',
      observedMoneyMinor: total, thresholdMoneyMinor: config.warningMoney.units,
      firstObservedAt: text(first.created_at),
      context: {
        reasonCategories: reasonSummary(documents), damagedLineCount: count, unapprovedDocumentCount: unapproved, unapprovedRefundMinor: unapprovedTotal.toString(10),
        inspectionNotePresentCount: group.rows.filter((row) => row.line.inspection_note !== null).length,
        restockEvidence: 'no linked or matching positive inventory movement',
      },
      dedupKey: `af07.damaged_no_restock:v1:${GENERATION}:${critical ? 'critical' : 'warning'}:${group.actor}|${group.locationId}|${group.bucket}`,
      sources: [
        ...documentSources(documents),
        ...group.rows.slice(0, 20).map((row) => source('sales_return_line', text(row.line.id), 'damaged_line')),
      ].slice(0, 100),
    }));
  }
  return out;
}

function evaluateUnverifiedExternal(facts: RefundRuleFacts, policy: ValidatedFraudPolicy, now: string): FraudFindingDraft[] {
  const config = policy.rules['af07.unverified_external_refund'];
  if (!config.enabled) return [];
  const allocations = new Map(facts.refundAllocations.map((row) => [text(row.id), row]));
  const documents = new Map(facts.returnDocuments.map((row) => [text(row.id), row]));
  const nowMs = timeMs(now);
  const out: FraudFindingDraft[] = [];
  for (const claim of facts.refundClaims) {
    if (text(claim.status) !== 'unverified') continue;
    const allocation = allocations.get(text(claim.refund_allocation_id));
    const document = documents.get(text(claim.return_id));
    if (!allocation || !document || text(allocation.settlement_kind) !== 'external_repayment_claim') continue;
    const ageHours = Math.max(0, Math.floor((nowMs - timeMs(claim.created_at)) / 3600000));
    const amount = units(claim.amount_minor);
    if (ageHours < config.warningAgeHours) continue;
    const critical = ageHours >= config.criticalAgeHours || amount >= config.criticalMoney.units;
    const at = text(claim.created_at);
    out.push(draft({
      ruleId: 'af07.unverified_external_refund', ruleVersion: 1,
      severity: critical ? 'critical' : 'warning',
      scopeLocationId: id(document.location_id), scopeActorUserId: text(document.actor_user_id), scopeDeviceId: text(document.actor_device_id),
      windowStart: at, windowEnd: now,
      observedValue: String(ageHours), observedKind: 'count', thresholdValue: String(config.warningAgeHours), thresholdKind: 'count',
      firstObservedAt: at,
      context: {
        claimStatus: text(claim.status), amountMinor: amount.toString(10), channelCode: text(allocation.channel_code),
        custodySnapshot: text(allocation.custody_snapshot), reasonCategory: text(document.reason_category), verificationEvidence: 'missing',
      },
      dedupKey: `af07.unverified_external_refund:v1:${GENERATION}:claim:${text(claim.id)}`,
      sources: [source('refund_repayment_claim', text(claim.id)), source('refund_allocation', text(allocation.id), 'settlement'), source('sales_return_document', text(document.id), 'return_context')],
    }));
  }
  return out;
}

function evaluateCustody(facts: RefundRuleFacts, policy: ValidatedFraudPolicy): FraudFindingDraft[] {
  const config = policy.rules['af07.refund_custody_correlation'];
  const af01 = policy.rules['af01.cash_variance'];
  if (!config.enabled) return [];
  const allocationsBySession = new Map<number, Row[]>();
  for (const allocation of facts.refundAllocations) {
    if (text(allocation.settlement_kind) !== 'drawer_cash_out' || allocation.cash_session_id === null) continue;
    const sessionId = id(allocation.cash_session_id);
    allocationsBySession.set(sessionId, [...(allocationsBySession.get(sessionId) ?? []), allocation]);
  }
  const documents = new Map(facts.returnDocuments.map((row) => [text(row.id), row]));
  const out: FraudFindingDraft[] = [];
  for (const session of facts.cashSessions) {
    if (session.closed_at === null) continue;
    const allocations = allocationsBySession.get(id(session.id)) ?? [];
    if (allocations.length === 0) continue;
    const difference = cashSessionDifferenceMinorUnits(session);
    if (difference >= 0n) continue;
    const shortage = abs(difference);
    if (shortage < af01.warningMoney.units) continue;
    const refundTotal = allocations.reduce((sum, row) => sum + units(row.amount_minor), 0n);
    const shareUnits = cappedRatioUnits(refundTotal, shortage);
    if (refundTotal < config.warningCashRefundMoney.units && shareUnits < config.warningShareOfShortagePercent.units) continue;
    const relatedDocuments = allocations.map((row) => documents.get(text(row.return_id))).filter((row): row is Row => row !== undefined);
    const critical = shortage >= af01.criticalMoney.units || shareUnits >= config.criticalShareOfShortagePercent.units;
    const closedAt = text(session.closed_at);
    out.push(draft({
      ruleId: 'af07.refund_custody_correlation', ruleVersion: 1,
      severity: critical ? 'critical' : 'warning',
      scopeLocationId: id(session.location_id), scopeActorUserId: text(session.cashier_id), scopeDeviceId: text(session.device_id),
      windowStart: text(session.opened_at), windowEnd: closedAt,
      observedValue: shareUnits.toString(10), observedKind: 'percent', thresholdValue: config.warningShareOfShortagePercent.units.toString(10), thresholdKind: 'percent',
      observedPercentUnits: shareUnits, thresholdPercentUnits: config.warningShareOfShortagePercent.units,
      firstObservedAt: closedAt,
      context: {
        cashVarianceMinor: difference.toString(10), cashRefundTotalMinor: refundTotal.toString(10),
        reasonCategories: reasonSummary(relatedDocuments), settlementKind: 'drawer_cash_out', refundAllocationCount: allocations.length,
        interpretation: 'cash refunds overlap same-session drawer shortage; reviewer must distinguish legitimate returns from cash-out cover',
      },
      dedupKey: `af07.refund_custody_correlation:v1:${GENERATION}:cash_session:${id(session.id)}`,
      sources: [
        source('cash_session', id(session.id), 'drawer_variance'),
        ...allocations.slice(0, 40).map((row) => source('refund_allocation', text(row.id), 'cash_refund')),
        ...relatedDocuments.slice(0, 40).map((row) => source('sales_return_document', text(row.id), 'return_context')),
      ],
    }));
  }
  return out;
}

export function evaluateRefundRules(facts: RefundRuleFacts, policy: ValidatedFraudPolicy, now: string): FraudFindingDraft[] {
  return [
    ...evaluateFrequency(facts, policy),
    ...evaluateValueShare(facts, policy),
    ...evaluateDamagedNoRestock(facts, policy),
    ...evaluateUnverifiedExternal(facts, policy, now),
    ...evaluateCustody(facts, policy),
  ];
}
