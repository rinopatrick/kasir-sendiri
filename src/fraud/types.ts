import type { MoneyMinor, PercentRate, Quantity } from '../lib/exact-values.ts';

export type CoverageState = 'complete' | 'partial' | 'unavailable';
export type FraudSeverity = 'warning' | 'critical';
export type FraudExactKind = 'money_minor' | 'quantity' | 'percent' | 'count' | 'timestamp' | 'duration_ms' | 'text';
export type FraudExactValue = MoneyMinor | Quantity | PercentRate;

export interface FraudSourceRef {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly sourceGeneration?: string;
  readonly sourceRole: string;
}

export interface FraudFindingDraft {
  readonly ruleId: string;
  readonly ruleVersion: number;
  readonly severity: FraudSeverity;
  readonly coverage: CoverageState;
  readonly coverageReason?: string;
  readonly scopeLocationId?: number | null;
  readonly scopeActorUserId?: string | null;
  readonly scopeDeviceId?: string | null;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly observedValue: string;
  readonly observedKind: FraudExactKind;
  readonly thresholdValue?: string;
  readonly thresholdKind?: FraudExactKind;
  readonly observedMoneyMinor?: bigint;
  readonly thresholdMoneyMinor?: bigint;
  readonly observedQuantityUnits?: bigint;
  readonly thresholdQuantityUnits?: bigint;
  readonly observedPercentUnits?: bigint;
  readonly thresholdPercentUnits?: bigint;
  readonly firstObservedAt: string;
  readonly context?: Readonly<Record<string, string | number | boolean | null>>;
  readonly dedupKey: string;
  readonly sources: readonly FraudSourceRef[];
}

export interface FraudRuleInput<TFacts = unknown, TPolicy = unknown> {
  readonly facts: TFacts;
  readonly policy: TPolicy;
  readonly now: string;
  readonly generationId: string;
}

export interface FraudRuleResult {
  readonly findings: readonly FraudFindingDraft[];
  readonly coverage: CoverageState;
  readonly coverageReason?: string;
}
