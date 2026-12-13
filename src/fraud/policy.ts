import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { parseExactDecimal } from '../lib/exact-number.ts';
import {
  convertLegacyScale0MoneyV1ToMinor,
  legacyScale0MoneyV1,
  moneyMinorFromUnits,
  percentFromExactDecimal,
  serializeExactValue,
  type MoneyMinor,
  type PercentRate,
} from '../lib/exact-values.ts';

export interface Af01CashVariancePolicy {
  enabled: boolean;
  criticalMoney: MoneyMinor;
  warningMoney: MoneyMinor;
  warningPercent: PercentRate;
  repeatedSessionCount: number;
  repeatedWindowHours: number;
  repeatedSignedSumMoney: MoneyMinor;
  longOpenHours: number;
}
export interface Af02OverridePolicy { enabled: boolean; saleRefCount: number; reductionMoney: MoneyMinor }
export interface Af02LineReductionPolicy { enabled: boolean; warningPercent: PercentRate }
export interface Af02MarginPolicy { enabled: boolean; minimumMarginPercent: PercentRate }
export interface Af03ReversalPolicy { enabled: boolean; documentCount: number }
export interface Af03RapidReversalPolicy { enabled: boolean; minutes: number }
export interface Af03AdjustmentPolicy { enabled: boolean; rowCount: number; windowHours: number; valueMoney: MoneyMinor }
export interface Af04BurstPolicy { enabled: boolean; count: number; windowMinutes: number }
export interface EnabledOnlyPolicy { enabled: boolean }

export interface ValidatedFraudPolicyRules {
  'af01.cash_variance': Af01CashVariancePolicy;
  'af02.override_count_or_reduction': Af02OverridePolicy;
  'af02.line_reduction_percent': Af02LineReductionPolicy;
  'af02.posting_margin_exception': Af02MarginPolicy;
  'af03.reversal_frequency': Af03ReversalPolicy;
  'af03.rapid_reversal': Af03RapidReversalPolicy;
  'af03.adjustment_frequency_or_value': Af03AdjustmentPolicy;
  'af04.login_failure_burst': Af04BurstPolicy;
  'af04.approval_denied_burst': Af04BurstPolicy;
  'af04.sensitive_audit_access': EnabledOnlyPolicy;
  'af04.clock_rollback': EnabledOnlyPolicy;
  'af05.noncash_claim_report': EnabledOnlyPolicy;
  'af06.document_integrity': EnabledOnlyPolicy;
}

export interface ValidatedFraudPolicy {
  schema: 'fraud-policy-v1';
  timezone: 'UTC';
  rules: ValidatedFraudPolicyRules;
  locationOverrides: ReadonlyMap<number, ValidatedFraudPolicyRules>;
  rulesHash: string;
  canonicalRulesJson: Record<string, unknown>;
}

type RuleKey = keyof ValidatedFraudPolicyRules;
type FieldKind = 'money' | 'percent' | 'positiveInt' | 'boolean';

const RULE_SCHEMAS: Record<RuleKey, Record<string, FieldKind>> = {
  'af01.cash_variance': {
    enabled: 'boolean', criticalMoney: 'money', warningMoney: 'money', warningPercent: 'percent',
    repeatedSessionCount: 'positiveInt', repeatedWindowHours: 'positiveInt', repeatedSignedSumMoney: 'money', longOpenHours: 'positiveInt',
  },
  'af02.override_count_or_reduction': { enabled: 'boolean', saleRefCount: 'positiveInt', reductionMoney: 'money' },
  'af02.line_reduction_percent': { enabled: 'boolean', warningPercent: 'percent' },
  'af02.posting_margin_exception': { enabled: 'boolean', minimumMarginPercent: 'percent' },
  'af03.reversal_frequency': { enabled: 'boolean', documentCount: 'positiveInt' },
  'af03.rapid_reversal': { enabled: 'boolean', minutes: 'positiveInt' },
  'af03.adjustment_frequency_or_value': { enabled: 'boolean', rowCount: 'positiveInt', windowHours: 'positiveInt', valueMoney: 'money' },
  'af04.login_failure_burst': { enabled: 'boolean', count: 'positiveInt', windowMinutes: 'positiveInt' },
  'af04.approval_denied_burst': { enabled: 'boolean', count: 'positiveInt', windowMinutes: 'positiveInt' },
  'af04.sensitive_audit_access': { enabled: 'boolean' },
  'af04.clock_rollback': { enabled: 'boolean' },
  'af05.noncash_claim_report': { enabled: 'boolean' },
  'af06.document_integrity': { enabled: 'boolean' },
};
const RULE_KEYS = Object.keys(RULE_SCHEMAS) as RuleKey[];
const ROOT_KEYS = new Set(['schema', 'timezone', 'rules', 'locationOverrides']);

export function defaultFraudPolicyInput(): {
  schema: string;
  timezone: string;
  rules: Record<string, Record<string, unknown>>;
  locationOverrides?: Record<string, { rules: Record<string, Record<string, unknown>> }>;
} {
  return {
    schema: 'fraud-policy-v1',
    timezone: 'UTC',
    rules: {
      'af01.cash_variance': {
        enabled: true, criticalMoney: '50000', warningMoney: '10000', warningPercent: '1',
        repeatedSessionCount: 3, repeatedWindowHours: 168, repeatedSignedSumMoney: '10000', longOpenHours: 16,
      },
      'af02.override_count_or_reduction': { enabled: true, saleRefCount: 5, reductionMoney: '100000' },
      'af02.line_reduction_percent': { enabled: true, warningPercent: '10' },
      'af02.posting_margin_exception': { enabled: true, minimumMarginPercent: '5' },
      'af03.reversal_frequency': { enabled: true, documentCount: 3 },
      'af03.rapid_reversal': { enabled: true, minutes: 10 },
      'af03.adjustment_frequency_or_value': { enabled: true, rowCount: 3, windowHours: 24, valueMoney: '100000' },
      'af04.login_failure_burst': { enabled: true, count: 5, windowMinutes: 15 },
      'af04.approval_denied_burst': { enabled: true, count: 5, windowMinutes: 15 },
      'af04.sensitive_audit_access': { enabled: true },
      'af04.clock_rollback': { enabled: true },
      'af05.noncash_claim_report': { enabled: true },
      'af06.document_integrity': { enabled: true },
    },
  };
}

function objectOrThrow(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${label} must be object`);
  return value as Record<string, unknown>;
}

function parsePolicyMoney(value: unknown, label: string): MoneyMinor {
  if (typeof value !== 'string') throw new TypeError(`${label} must be integer rupiah decimal string`);
  if (value.startsWith('-')) throw new Error(`${label} must not be negative`);
  if (!/^(0|[1-9]\d*)$/.test(value)) throw new Error(`${label} must be integer rupiah decimal string`);
  return convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value));
}

function parsePolicyPercent(value: unknown, label: string): PercentRate {
  if (typeof value !== 'string') throw new TypeError(`${label} must be decimal string`);
  const percent = percentFromExactDecimal(parseExactDecimal(value));
  if (percent.units < 0n) throw new Error(`${label} must not be negative`);
  return percent;
}

function parsePositiveInt(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new Error(`${label} must be positive integer window/count`);
  return value as number;
}

function parseBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`${label} must be boolean`);
  return value;
}

function parseRule(ruleKey: RuleKey, raw: Record<string, unknown>): Record<string, unknown> {
  const schema = RULE_SCHEMAS[ruleKey];
  for (const key of Object.keys(raw)) if (!(key in schema)) throw new Error(`unknown rule key ${ruleKey}.${key}`);
  const out: Record<string, unknown> = {};
  for (const [field, kind] of Object.entries(schema)) {
    const value = raw[field];
    const label = `${ruleKey}.${field}`;
    if (value === undefined) throw new Error(`${label} missing`);
    out[field] = kind === 'money' ? parsePolicyMoney(value, label)
      : kind === 'percent' ? parsePolicyPercent(value, label)
      : kind === 'positiveInt' ? parsePositiveInt(value, label)
      : parseBoolean(value, label);
  }
  return out;
}

function canonicalExact(value: unknown): unknown {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const row = value as Record<string, unknown>;
    if (typeof row.kind === 'string' && typeof row.units === 'bigint' && typeof row.scale === 'number') {
      return serializeExactValue(row as never);
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(row).sort()) out[key] = canonicalExact(row[key]);
    return out;
  }
  if (Array.isArray(value)) return value.map(canonicalExact);
  return value;
}

function parseRules(rawRules: unknown): { rules: ValidatedFraudPolicyRules; rawComplete: Record<RuleKey, Record<string, unknown>> } {
  const object = objectOrThrow(rawRules, 'policy rules');
  for (const key of Object.keys(object)) if (!RULE_KEYS.includes(key as RuleKey)) throw new Error(`unknown rule key ${key}`);
  const rawComplete = {} as Record<RuleKey, Record<string, unknown>>;
  const rules = {} as Record<RuleKey, Record<string, unknown>>;
  for (const key of RULE_KEYS) {
    rawComplete[key] = objectOrThrow(object[key], `policy rule ${key}`);
    rules[key] = parseRule(key, rawComplete[key]);
  }
  return { rules: rules as unknown as ValidatedFraudPolicyRules, rawComplete };
}


function parseCanonicalMoney(value: unknown, label: string): MoneyMinor {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value)) throw new Error(`${label} canonical money minor string invalid`);
  return moneyMinorFromUnits(BigInt(value));
}

function parseCanonicalRule(ruleKey: RuleKey, raw: Record<string, unknown>): Record<string, unknown> {
  const schema = RULE_SCHEMAS[ruleKey];
  for (const key of Object.keys(raw)) if (!(key in schema)) throw new Error(`unknown canonical rule key ${ruleKey}.${key}`);
  const out: Record<string, unknown> = {};
  for (const [field, kind] of Object.entries(schema)) {
    const value = raw[field];
    const label = `${ruleKey}.${field}`;
    if (value === undefined) throw new Error(`${label} missing`);
    out[field] = kind === 'money' ? parseCanonicalMoney(value, label)
      : kind === 'percent' ? parsePolicyPercent(value, label)
      : kind === 'positiveInt' ? parsePositiveInt(value, label)
      : parseBoolean(value, label);
  }
  return out;
}

function parseCanonicalRules(rawRules: unknown): ValidatedFraudPolicyRules {
  const object = objectOrThrow(rawRules, 'canonical policy rules');
  for (const key of Object.keys(object)) if (!RULE_KEYS.includes(key as RuleKey)) throw new Error(`unknown canonical rule key ${key}`);
  const rules = {} as Record<RuleKey, Record<string, unknown>>;
  for (const key of RULE_KEYS) rules[key] = parseCanonicalRule(key, objectOrThrow(object[key], `canonical policy rule ${key}`));
  return rules as unknown as ValidatedFraudPolicyRules;
}

/** Rehydrates the immutable stored canonical policy without scaling money a second time. */
export function validatedFraudPolicyFromCanonicalJson(input: unknown): ValidatedFraudPolicy {
  const root = objectOrThrow(input, 'canonical fraud policy');
  for (const key of Object.keys(root)) if (!ROOT_KEYS.has(key)) throw new Error(`unknown canonical key ${key}`);
  if (root.schema !== 'fraud-policy-v1') throw new Error('fraud policy schema must be fraud-policy-v1');
  if (root.timezone !== 'UTC') throw new Error('fraud policy timezone must be UTC');
  const rules = parseCanonicalRules(root.rules);
  const locationOverrides = new Map<number, ValidatedFraudPolicyRules>();
  const canonicalOverrides: Record<string, unknown> = {};
  const rawOverrides = root.locationOverrides === undefined ? {} : objectOrThrow(root.locationOverrides, 'locationOverrides');
  for (const [locationText, rawRulesForLocation] of Object.entries(rawOverrides)) {
    if (!/^[1-9]\d*$/.test(locationText)) throw new Error('location override id invalid');
    const locationId = Number(locationText);
    const parsed = parseCanonicalRules(rawRulesForLocation);
    locationOverrides.set(locationId, parsed);
    canonicalOverrides[locationText] = canonicalExact(parsed);
  }
  const canonicalRulesJson: Record<string, unknown> = {
    schema: 'fraud-policy-v1',
    timezone: 'UTC',
    rules: canonicalExact(rules),
    locationOverrides: canonicalOverrides,
  };
  return Object.freeze({
    schema: 'fraud-policy-v1',
    timezone: 'UTC',
    rules,
    locationOverrides,
    canonicalRulesJson,
    rulesHash: canonicalPayloadHash(canonicalRulesJson),
  });
}

export function validateFraudPolicyRules(input: unknown, options: { validLocationIds?: readonly number[] } = {}): ValidatedFraudPolicy {
  const root = objectOrThrow(input, 'fraud policy input');
  for (const key of Object.keys(root)) if (!ROOT_KEYS.has(key)) throw new Error(`unknown key ${key}; role/user override scopes are forbidden`);
  if (root.schema !== 'fraud-policy-v1') throw new Error('fraud policy schema must be fraud-policy-v1');
  if (root.timezone !== 'UTC') throw new Error('fraud policy timezone must be UTC');
  const { rules, rawComplete } = parseRules(root.rules);
  const locationOverrides = new Map<number, ValidatedFraudPolicyRules>();
  const validLocations = options.validLocationIds === undefined ? undefined : new Set(options.validLocationIds);
  const rawOverrides = root.locationOverrides === undefined ? {} : objectOrThrow(root.locationOverrides, 'locationOverrides');
  const canonicalOverrides: Record<string, unknown> = {};
  for (const [locationText, rawEntry] of Object.entries(rawOverrides)) {
    if (!/^[1-9]\d*$/.test(locationText)) throw new Error('location override id invalid');
    const locationId = Number(locationText);
    if (validLocations && !validLocations.has(locationId)) throw new Error(`missing location parent for override ${locationId}`);
    const entry = objectOrThrow(rawEntry, `location override ${locationId}`);
    for (const key of Object.keys(entry)) if (key !== 'rules') throw new Error(`unknown key locationOverrides.${locationId}.${key}`);
    const overrideRules = objectOrThrow(entry.rules, `location override ${locationId} rules`);
    const mergedRaw = {} as Record<RuleKey, Record<string, unknown>>;
    for (const ruleKey of RULE_KEYS) {
      const overrideRule = overrideRules[ruleKey];
      if (overrideRule === undefined) mergedRaw[ruleKey] = rawComplete[ruleKey];
      else {
        const partial = objectOrThrow(overrideRule, `location override ${ruleKey}`);
        for (const key of Object.keys(partial)) if (!(key in RULE_SCHEMAS[ruleKey])) throw new Error(`unknown rule key ${ruleKey}.${key}`);
        mergedRaw[ruleKey] = { ...rawComplete[ruleKey], ...partial };
      }
    }
    const parsed = {} as Record<RuleKey, Record<string, unknown>>;
    for (const ruleKey of RULE_KEYS) parsed[ruleKey] = parseRule(ruleKey, mergedRaw[ruleKey]);
    const typed = parsed as unknown as ValidatedFraudPolicyRules;
    locationOverrides.set(locationId, typed);
    canonicalOverrides[locationText] = canonicalExact(parsed);
  }
  const canonicalRulesJson: Record<string, unknown> = {
    schema: 'fraud-policy-v1',
    timezone: 'UTC',
    rules: canonicalExact(rules),
    locationOverrides: canonicalOverrides,
  };
  return Object.freeze({
    schema: 'fraud-policy-v1',
    timezone: 'UTC',
    rules,
    locationOverrides,
    canonicalRulesJson,
    rulesHash: canonicalPayloadHash(canonicalRulesJson),
  });
}
