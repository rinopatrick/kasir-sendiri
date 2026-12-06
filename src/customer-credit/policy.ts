import { canonicalPayloadHash } from '../lib/canonical-json.ts';

export type LimitDimension = 'max_outstanding_amount' | 'max_open_document_count' | 'max_overdue_days';
export type EnforcementAction = 'allow' | 'warn' | 'block';
export type OverrideMode = 'inherit' | 'unlimited' | 'value';
export type CustomerStatus = 'active' | 'inactive' | 'archived' | 'merged';
export type CreditDecision = 'allowed' | 'warned' | 'blocked' | 'override_required';
export type PolicySource = 'global' | 'tier' | 'customer';

export interface DimensionValueMap {
  max_outstanding_amount: string;
  max_open_document_count: number;
  max_overdue_days: number;
}

export interface DimensionOverride<T> {
  mode: OverrideMode;
  value: T | null;
}

export interface DimensionLevel<T> {
  limit: DimensionOverride<T>;
  action: EnforcementAction | 'inherit';
}

export type DimensionLevels = { [K in LimitDimension]: DimensionLevel<DimensionValueMap[K]> };

export interface GlobalDimension<T> {
  value: T | null;
  action: EnforcementAction;
}

export type GlobalDimensions = { [K in LimitDimension]: GlobalDimension<DimensionValueMap[K]> };

export interface GlobalCreditPolicy {
  defaultDueDays: number;
  defaultCreditEnabled: boolean;
  dimensions: GlobalDimensions;
  version: number;
}

export interface TierPolicyLevel {
  tierId: string;
  defaultDueDays: number | null;
  defaultCreditEnabled: 'inherit' | 'enabled' | 'disabled';
  dimensions: DimensionLevels;
  version: number;
}

export interface ManualHoldState {
  active: boolean;
  mode: 'block';
  reason: string | null;
  validUntil: string | null;
}

export interface CustomerPolicyLevel {
  customerId: string;
  status: CustomerStatus;
  creditEnabled: boolean;
  defaultDueDays: number | null;
  dimensions: DimensionLevels;
  manualHold: ManualHoldState;
  version: number;
}

export interface ResolvedLineage<T> {
  kind: 'unlimited' | 'value';
  value: T | null;
  source: PolicySource;
  sourceId: string;
}

export interface ResolvedAction {
  value: EnforcementAction;
  source: PolicySource;
  sourceId: string;
}

export interface ResolvedDimension<T> {
  limit: ResolvedLineage<T>;
  action: ResolvedAction;
}

export type ResolvedDimensions = { [K in LimitDimension]: ResolvedDimension<DimensionValueMap[K]> };

export interface ResolvedCreditPolicyLineage {
  defaultDueDays: { value: number; source: PolicySource; sourceId: string };
  creditEnabled: { source: PolicySource; sourceId: string };
  dimensions: { [K in LimitDimension]: { limit: ResolvedLineage<DimensionValueMap[K]>; action: ResolvedAction } };
}

export interface ResolvedCreditPolicy {
  customerId: string;
  customerStatus: CustomerStatus;
  creditEnabled: boolean;
  defaultDueDays: { value: number; source: PolicySource; sourceId: string };
  dimensions: ResolvedDimensions;
  manualHold: ManualHoldState & { effective: boolean };
  policyHash: string;
  lineage: ResolvedCreditPolicyLineage;
}

export interface OpenReceivableDocumentInput {
  documentId: string;
  dueDate: string;
  outstandingAmountMinor: string;
}

export interface ProjectedCreditEvaluationInput {
  proposedFinancedAmountMinor: string;
  transactionDate: string;
  dueDate: string;
  sourceDocumentHash: string;
  openDocuments: readonly OpenReceivableDocumentInput[];
}

export interface CreditEvaluationReason {
  code: string;
  dimension?: LimitDimension;
  message: string;
}

export interface DimensionEvaluation<T> extends ResolvedDimension<T> {
  projectedValue: T;
  triggered: boolean;
}

export type DimensionEvaluations = { [K in LimitDimension]: DimensionEvaluation<DimensionValueMap[K]> };

export interface CreditEvaluationResult {
  decision: CreditDecision;
  dimensions: DimensionEvaluations;
  projectedOutstandingAmountMinor: string;
  projectedOpenDocumentCount: number;
  currentMaxOverdueDays: number;
  blockingReasons: CreditEvaluationReason[];
  warningReasons: CreditEvaluationReason[];
  approvalCanOverride: boolean;
  manualHold: ManualHoldState & { effective: boolean };
  policyHash: string;
  inputHash: string;
}

const DIMENSIONS: readonly LimitDimension[] = ['max_outstanding_amount', 'max_open_document_count', 'max_overdue_days'];
const ACTIONS = new Set<EnforcementAction>(['allow', 'warn', 'block']);
const OVERRIDE_MODES = new Set<OverrideMode>(['inherit', 'unlimited', 'value']);
const CUSTOMER_STATUSES = new Set<CustomerStatus>(['active', 'inactive', 'archived', 'merged']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function assertBusinessDate(value: string, label: string): void {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) throw new TypeError(`${label} must be ISO business date`);
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new TypeError(`${label} must be valid calendar date`);
  }
}

function utcDayNumber(value: string): number {
  assertBusinessDate(value, 'business date');
  return Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) / DAY_MS;
}

export function daysOverdue(dueDate: string, businessDate: string): number {
  return Math.max(0, utcDayNumber(businessDate) - utcDayNumber(dueDate));
}

function parseMinorText(value: string, label: string, positive = false): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw new TypeError(`${label} must be canonical minor-unit integer text`);
  const parsed = BigInt(value);
  if (positive && parsed <= 0n) throw new TypeError(`${label} must be positive minor units`);
  return parsed;
}

function assertPositiveDayCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 3650) throw new TypeError(`${label} must be positive integer days`);
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`${label} must be zero or positive integer`);
}

function assertDimensionValue<K extends LimitDimension>(dimension: K, value: DimensionValueMap[K] | null): void {
  if (value === null) return;
  if (dimension === 'max_outstanding_amount') parseMinorText(value as string, 'max outstanding amount');
  else assertNonNegativeInteger(value as number, `${dimension} value`);
}

function validateLevelDimensions(dimensions: DimensionLevels): void {
  for (const dimension of DIMENSIONS) {
    const level = dimensions[dimension];
    if (!OVERRIDE_MODES.has(level.limit.mode)) throw new Error(`invalid override mode for ${dimension}`);
    if (level.action !== 'inherit' && !ACTIONS.has(level.action)) throw new Error(`invalid enforcement action for ${dimension}`);
    if (level.limit.mode === 'value') {
      if (level.limit.value === null) throw new Error(`${dimension} value override requires a value`);
      assertDimensionValue(dimension, level.limit.value as never);
    } else if (level.limit.value !== null) {
      throw new Error(`${dimension} ${level.limit.mode} override cannot carry a value`);
    }
  }
}

function validateGlobalDimensions(dimensions: GlobalDimensions): void {
  for (const dimension of DIMENSIONS) {
    const level = dimensions[dimension];
    if (!ACTIONS.has(level.action)) throw new Error(`invalid global enforcement action for ${dimension}`);
    assertDimensionValue(dimension, level.value as never);
  }
}

function validateCustomer(customer: CustomerPolicyLevel): void {
  if (!CUSTOMER_STATUSES.has(customer.status)) throw new Error('invalid customer status');
  if (typeof customer.creditEnabled !== 'boolean') throw new Error('creditEnabled must be explicit boolean');
  if (customer.manualHold.mode !== 'block') throw new Error('manual hold mode invalid');
  if (customer.manualHold.active && (typeof customer.manualHold.reason !== 'string' || customer.manualHold.reason.trim() === '')) {
    throw new Error('active manual hold requires reason');
  }
  if (customer.manualHold.validUntil !== null) assertBusinessDate(customer.manualHold.validUntil, 'manual hold validUntil');
  if (customer.defaultDueDays !== null) assertPositiveDayCount(customer.defaultDueDays, 'customer default due days');
  validateLevelDimensions(customer.dimensions);
}

function resolveDimension<K extends LimitDimension>(
  dimension: K,
  global: GlobalDimension<DimensionValueMap[K]>,
  tier: DimensionLevel<DimensionValueMap[K]> | null,
  customer: DimensionLevel<DimensionValueMap[K]>,
  tierId: string | null,
  customerId: string,
): ResolvedDimension<DimensionValueMap[K]> {
  let limit: ResolvedLineage<DimensionValueMap[K]>;
  if (customer.limit.mode !== 'inherit') {
    limit = customer.limit.mode === 'unlimited'
      ? { kind: 'unlimited', value: null, source: 'customer', sourceId: customerId }
      : { kind: 'value', value: customer.limit.value, source: 'customer', sourceId: customerId };
  } else if (tier !== null && tier.limit.mode !== 'inherit') {
    limit = tier.limit.mode === 'unlimited'
      ? { kind: 'unlimited', value: null, source: 'tier', sourceId: tierId! }
      : { kind: 'value', value: tier.limit.value, source: 'tier', sourceId: tierId! };
  } else {
    limit = global.value === null
      ? { kind: 'unlimited', value: null, source: 'global', sourceId: 'global' }
      : { kind: 'value', value: global.value, source: 'global', sourceId: 'global' };
  }

  let action: ResolvedAction;
  if (customer.action !== 'inherit') action = { value: customer.action, source: 'customer', sourceId: customerId };
  else if (tier !== null && tier.action !== 'inherit') action = { value: tier.action, source: 'tier', sourceId: tierId! };
  else action = { value: global.action, source: 'global', sourceId: 'global' };
  return { limit, action };
}

export function resolveCreditPolicy(input: {
  global: GlobalCreditPolicy;
  tier: TierPolicyLevel | null;
  customer: CustomerPolicyLevel;
}): ResolvedCreditPolicy {
  const { global, tier, customer } = input;
  assertPositiveDayCount(global.defaultDueDays, 'global default due days');
  if (typeof global.defaultCreditEnabled !== 'boolean') throw new Error('global default credit enabled invalid');
  validateGlobalDimensions(global.dimensions);
  if (tier !== null) {
    if (tier.defaultDueDays !== null) assertPositiveDayCount(tier.defaultDueDays, 'tier default due days');
    if (!['inherit', 'enabled', 'disabled'].includes(tier.defaultCreditEnabled)) throw new Error('tier default credit enabled invalid');
    validateLevelDimensions(tier.dimensions);
  }
  validateCustomer(customer);
  if (customer.defaultDueDays !== null) assertPositiveDayCount(customer.defaultDueDays, 'customer default due days');

  const defaultDueDays = customer.defaultDueDays !== null
    ? { value: customer.defaultDueDays, source: 'customer' as const, sourceId: customer.customerId }
    : tier?.defaultDueDays != null
      ? { value: tier.defaultDueDays, source: 'tier' as const, sourceId: tier.tierId }
      : { value: global.defaultDueDays, source: 'global' as const, sourceId: 'global' };

  const dimensions = {
    max_outstanding_amount: resolveDimension('max_outstanding_amount', global.dimensions.max_outstanding_amount, tier?.dimensions.max_outstanding_amount ?? null, customer.dimensions.max_outstanding_amount, tier?.tierId ?? null, customer.customerId),
    max_open_document_count: resolveDimension('max_open_document_count', global.dimensions.max_open_document_count, tier?.dimensions.max_open_document_count ?? null, customer.dimensions.max_open_document_count, tier?.tierId ?? null, customer.customerId),
    max_overdue_days: resolveDimension('max_overdue_days', global.dimensions.max_overdue_days, tier?.dimensions.max_overdue_days ?? null, customer.dimensions.max_overdue_days, tier?.tierId ?? null, customer.customerId),
  };

  const lineage = {
    defaultDueDays,
    creditEnabled: { source: 'customer' as const, sourceId: customer.customerId },
    dimensions: {
      max_outstanding_amount: { limit: dimensions.max_outstanding_amount.limit, action: dimensions.max_outstanding_amount.action },
      max_open_document_count: { limit: dimensions.max_open_document_count.limit, action: dimensions.max_open_document_count.action },
      max_overdue_days: { limit: dimensions.max_overdue_days.limit, action: dimensions.max_overdue_days.action },
    },
  };
  const policyHash = canonicalPayloadHash({
    customerId: customer.customerId,
    customerStatus: customer.status,
    creditEnabled: customer.creditEnabled,
    defaultDueDays,
    dimensions,
    manualHold: customer.manualHold,
    versions: { global: global.version, tier: tier?.version ?? null, customer: customer.version },
  });

  return {
    customerId: customer.customerId,
    customerStatus: customer.status,
    creditEnabled: customer.creditEnabled,
    defaultDueDays,
    dimensions,
    manualHold: { ...customer.manualHold, effective: false },
    policyHash,
    lineage,
  };
}

function dimensionLimitExceeded<K extends LimitDimension>(dimension: K, limit: ResolvedLineage<DimensionValueMap[K]>, projected: DimensionValueMap[K]): boolean {
  if (limit.kind === 'unlimited') return false;
  if (dimension === 'max_outstanding_amount') return parseMinorText(projected as string, 'projected outstanding amount') > parseMinorText(limit.value as string, 'max outstanding limit');
  return Number(projected) > Number(limit.value);
}

function reasonMessage(dimension: LimitDimension): string {
  if (dimension === 'max_outstanding_amount') return 'Proyeksi total piutang melebihi limit outstanding pelanggan.';
  if (dimension === 'max_open_document_count') return 'Proyeksi jumlah dokumen piutang terbuka melebihi limit.';
  return 'Ada dokumen piutang yang melewati toleransi keterlambatan.';
}

export function evaluateProjectedCredit(policy: ResolvedCreditPolicy, input: ProjectedCreditEvaluationInput): CreditEvaluationResult {
  parseMinorText(input.proposedFinancedAmountMinor, 'proposed financed amount', true);
  assertBusinessDate(input.transactionDate, 'transaction date');
  assertBusinessDate(input.dueDate, 'due date');
  if (utcDayNumber(input.dueDate) < utcDayNumber(input.transactionDate)) throw new TypeError('due date must not precede transaction date');
  if (!HASH_PATTERN.test(input.sourceDocumentHash)) throw new TypeError('source document hash invalid');
  if (!Array.isArray(input.openDocuments)) throw new TypeError('openDocuments must be array');

  const normalizedDocuments = input.openDocuments.map((document) => {
    if (typeof document.documentId !== 'string' || document.documentId.trim() === '') throw new TypeError('open document id invalid');
    assertBusinessDate(document.dueDate, 'open document due date');
    parseMinorText(document.outstandingAmountMinor, 'open document outstanding amount');
    return { documentId: document.documentId, dueDate: document.dueDate, outstandingAmountMinor: document.outstandingAmountMinor };
  });
  const ids = new Set(normalizedDocuments.map((document) => document.documentId));
  if (ids.size !== normalizedDocuments.length) throw new TypeError('open document ids must be unique');
  normalizedDocuments.sort((left, right) => left.documentId < right.documentId ? -1 : left.documentId > right.documentId ? 1 : 0);

  const currentOutstanding = normalizedDocuments.reduce((sum, document) => sum + BigInt(document.outstandingAmountMinor), 0n);
  const projectedOutstanding = currentOutstanding + BigInt(input.proposedFinancedAmountMinor);
  const projectedOutstandingAmountMinor = projectedOutstanding.toString(10);
  const projectedOpenDocumentCount = normalizedDocuments.length + 1;
  const currentMaxOverdueDays = normalizedDocuments.reduce((max, document) => Math.max(max, daysOverdue(document.dueDate, input.transactionDate)), 0);

  const manualHoldEffective = policy.manualHold.active
    && (policy.manualHold.validUntil === null || utcDayNumber(policy.manualHold.validUntil) >= utcDayNumber(input.transactionDate));
  const manualHold = { ...policy.manualHold, effective: manualHoldEffective };
  const blockingReasons: CreditEvaluationReason[] = [];
  const warningReasons: CreditEvaluationReason[] = [];

  if (policy.customerStatus !== 'active') {
    blockingReasons.push({ code: 'customer_not_active', message: 'Pelanggan tidak aktif untuk transaksi kredit baru.' });
  }
  if (manualHoldEffective) {
    blockingReasons.push({ code: 'manual_hold_block', message: 'Pelanggan sedang ditahan untuk transaksi kredit baru.' });
  }
  if (!policy.creditEnabled) {
    blockingReasons.push({ code: 'credit_disabled', message: 'Kredit pelanggan belum diaktifkan.' });
  }

  const dimensions = {} as DimensionEvaluations;
  for (const dimension of DIMENSIONS) {
    const effective = policy.dimensions[dimension];
    const projectedValue = dimension === 'max_outstanding_amount'
      ? projectedOutstandingAmountMinor
      : dimension === 'max_open_document_count'
        ? projectedOpenDocumentCount
        : currentMaxOverdueDays;
    const triggered = dimensionLimitExceeded(dimension, effective.limit as never, projectedValue as never);
    dimensions[dimension] = { ...effective, projectedValue, triggered } as never;
    if (!triggered) continue;
    const reason = { code: effective.action.value === 'warn' ? 'limit_warning' : 'limit_exceeded', dimension, message: reasonMessage(dimension) };
    if (effective.action.value === 'warn') warningReasons.push(reason);
    else if (effective.action.value === 'block') blockingReasons.push(reason);
  }

  const nonOverridableBlock = policy.customerStatus !== 'active' || manualHoldEffective;
  const overridableBlock = !policy.creditEnabled || DIMENSIONS.some((dimension) => dimensions[dimension].triggered && dimensions[dimension].action.value === 'block');
  const decision: CreditDecision = nonOverridableBlock
    ? 'blocked'
    : overridableBlock
      ? 'override_required'
      : warningReasons.length > 0
        ? 'warned'
        : 'allowed';
  const approvalCanOverride = decision === 'override_required';

  const normalizedInput = {
    proposedFinancedAmountMinor: input.proposedFinancedAmountMinor,
    transactionDate: input.transactionDate,
    dueDate: input.dueDate,
    sourceDocumentHash: input.sourceDocumentHash,
    openDocuments: normalizedDocuments,
  };
  return {
    decision,
    dimensions,
    projectedOutstandingAmountMinor,
    projectedOpenDocumentCount,
    currentMaxOverdueDays,
    blockingReasons,
    warningReasons,
    approvalCanOverride,
    manualHold,
    policyHash: policy.policyHash,
    inputHash: canonicalPayloadHash(normalizedInput),
  };
}

export function resolveDefaultCreditEnabled(global: GlobalCreditPolicy, tier: TierPolicyLevel | null): boolean {
  if (typeof global.defaultCreditEnabled !== 'boolean') throw new Error('global default credit enabled invalid');
  if (tier?.defaultCreditEnabled === 'enabled') return true;
  if (tier?.defaultCreditEnabled === 'disabled') return false;
  return global.defaultCreditEnabled;
}
