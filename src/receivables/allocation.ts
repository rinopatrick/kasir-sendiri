import {
  addExactValues,
  compareExactValues,
  exactValuesEqual,
  moneyMinorFromUnits,
  subtractExactValues,
  type MoneyMinor,
} from '../lib/exact-values.ts';
import { parseReceivableMoneyMinor } from './types.ts';

export interface ReceivablePaymentTenderInput {
  readonly channelCode: string;
  readonly grossMinor: unknown;
  readonly changeMinor?: unknown;
  readonly createsReceivable?: boolean;
}

export interface ReceivablePaymentAllocationInput {
  readonly receivableId: string;
  readonly customerId: string;
  readonly amountMinor: unknown;
  readonly outstandingBeforeMinor: unknown;
}

export interface CalculatePaymentTotalsInput {
  readonly customerId: string;
  readonly tenders: readonly ReceivablePaymentTenderInput[];
  readonly allocations: readonly ReceivablePaymentAllocationInput[];
}

export interface ReceivablePaymentTotals {
  readonly totalTenderedMinor: MoneyMinor;
  readonly cashChangeMinor: MoneyMinor;
  readonly netTenderedMinor: MoneyMinor;
  readonly totalAllocatedMinor: MoneyMinor;
}

export interface OutstandingDerivationInput {
  readonly initialOutstandingMinor: unknown;
  readonly paymentAllocations?: readonly unknown[];
  readonly reversalAllocations?: readonly unknown[];
  readonly cancelledAmountMinor?: unknown;
}

export interface OutstandingDerivation {
  readonly allocatedMinor: MoneyMinor;
  readonly outstandingMinor: MoneyMinor;
  readonly derivedStatus: 'open' | 'partial' | 'paid' | 'cancelled';
}

const ZERO = moneyMinorFromUnits(0n);

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be non-empty string`);
  return value;
}

function sum(values: readonly MoneyMinor[]): MoneyMinor {
  return values.reduce((total, value) => addExactValues(total, value), ZERO);
}

function positive(value: MoneyMinor, field: string): void {
  if (compareExactValues(value, ZERO) <= 0) throw new Error(`${field} must be positive`);
}

function nonNegative(value: MoneyMinor, field: string): void {
  if (compareExactValues(value, ZERO) < 0) throw new Error(`${field} must not be negative`);
}

export function calculatePaymentTotals(input: CalculatePaymentTotalsInput): ReceivablePaymentTotals {
  if (typeof input !== 'object' || input === null) throw new TypeError('payment totals input must be object');
  const customerId = text(input.customerId, 'customerId');
  if (!Array.isArray(input.tenders) || input.tenders.length === 0) throw new TypeError('payment tenders are required');
  if (!Array.isArray(input.allocations) || input.allocations.length === 0) throw new Error('allocation total must be positive');

  const grossValues: MoneyMinor[] = [];
  const changeValues: MoneyMinor[] = [];
  for (const [index, tender] of input.tenders.entries()) {
    const label = `tenders[${index}]`;
    text(tender.channelCode, `${label}.channelCode`);
    if (tender.channelCode === 'customer_credit' || tender.createsReceivable === true) throw new Error('credit receivable channel cannot tender receivable payment');
    const gross = parseReceivableMoneyMinor(tender.grossMinor, `${label}.grossMinor`);
    const change = parseReceivableMoneyMinor(tender.changeMinor ?? '0', `${label}.changeMinor`);
    positive(gross, `${label}.grossMinor`);
    nonNegative(change, `${label}.changeMinor`);
    if (compareExactValues(change, gross) > 0) throw new Error('tender change must not exceed gross tender');
    grossValues.push(gross);
    changeValues.push(change);
  }

  const allocationValues: MoneyMinor[] = [];
  const allocationsByReceivable = new Map<string, { total: MoneyMinor; outstanding: MoneyMinor }>();
  for (const [index, allocation] of input.allocations.entries()) {
    const label = `allocations[${index}]`;
    text(allocation.receivableId, `${label}.receivableId`);
    if (text(allocation.customerId, `${label}.customerId`) !== customerId) throw new Error('cross-customer allocation is forbidden');
    const amount = parseReceivableMoneyMinor(allocation.amountMinor, `${label}.amountMinor`);
    const outstanding = parseReceivableMoneyMinor(allocation.outstandingBeforeMinor, `${label}.outstandingBeforeMinor`);
    positive(amount, `${label}.amountMinor`);
    positive(outstanding, `${label}.outstandingBeforeMinor`);
    if (compareExactValues(amount, outstanding) > 0) throw new Error('allocation over-allocation exceeds outstanding');
    const existing = allocationsByReceivable.get(allocation.receivableId);
    if (existing === undefined) allocationsByReceivable.set(allocation.receivableId, { total: amount, outstanding });
    else {
      if (!exactValuesEqual(existing.outstanding, outstanding)) throw new Error('allocation outstanding snapshot conflict for receivable');
      existing.total = addExactValues(existing.total, amount);
    }
    allocationValues.push(amount);
  }
  for (const aggregate of allocationsByReceivable.values()) {
    if (compareExactValues(aggregate.total, aggregate.outstanding) > 0) throw new Error('allocation over-allocation exceeds outstanding');
  }

  const totalTenderedMinor = sum(grossValues);
  const cashChangeMinor = sum(changeValues);
  const netTenderedMinor = subtractExactValues(totalTenderedMinor, cashChangeMinor);
  const totalAllocatedMinor = sum(allocationValues);
  positive(totalAllocatedMinor, 'allocation total');
  if (!exactValuesEqual(netTenderedMinor, totalAllocatedMinor)) {
    throw new Error('tender/change/allocation invariant failed: net tender equals allocation total');
  }
  return Object.freeze({ totalTenderedMinor, cashChangeMinor, netTenderedMinor, totalAllocatedMinor });
}

function exactAllocationList(values: readonly unknown[] | undefined, field: string): MoneyMinor[] {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new TypeError(`${field} must be array`);
  return values.map((value, index) => {
    const exact = parseReceivableMoneyMinor(value, `${field}[${index}]`);
    positive(exact, `${field}[${index}]`);
    return exact;
  });
}

export function deriveOutstanding(input: OutstandingDerivationInput): OutstandingDerivation {
  if (typeof input !== 'object' || input === null) throw new TypeError('outstanding input must be object');
  const initial = parseReceivableMoneyMinor(input.initialOutstandingMinor, 'initialOutstandingMinor');
  positive(initial, 'initialOutstandingMinor');
  const payments = exactAllocationList(input.paymentAllocations, 'paymentAllocations');
  const reversals = exactAllocationList(input.reversalAllocations, 'reversalAllocations');
  const paymentTotal = sum(payments);
  const reversalTotal = sum(reversals);
  if (compareExactValues(reversalTotal, paymentTotal) > 0) throw new Error('reversal allocations exceed payment allocations');
  const allocated = subtractExactValues(paymentTotal, reversalTotal);
  const beforeCancellation = subtractExactValues(initial, allocated);
  if (compareExactValues(beforeCancellation, ZERO) < 0) throw new Error('negative outstanding is forbidden');

  const cancellation = input.cancelledAmountMinor === undefined
    ? ZERO
    : parseReceivableMoneyMinor(input.cancelledAmountMinor, 'cancelledAmountMinor');
  nonNegative(cancellation, 'cancelledAmountMinor');
  if (compareExactValues(cancellation, ZERO) > 0 && compareExactValues(allocated, ZERO) > 0) {
    throw new Error('cancellation is forbidden after net positive payment before reversal restores the invoice');
  }
  if (compareExactValues(cancellation, ZERO) > 0 && !exactValuesEqual(cancellation, beforeCancellation)) {
    throw new Error('cancellation must be a full cancellation equal to outstanding before cancellation');
  }
  const outstanding = subtractExactValues(beforeCancellation, cancellation);
  if (compareExactValues(outstanding, ZERO) < 0) throw new Error('negative outstanding is forbidden');
  const derivedStatus = compareExactValues(cancellation, ZERO) > 0
    ? 'cancelled'
    : compareExactValues(outstanding, ZERO) === 0
      ? 'paid'
      : compareExactValues(allocated, ZERO) > 0
        ? 'partial'
        : 'open';
  return Object.freeze({ allocatedMinor: allocated, outstandingMinor: outstanding, derivedStatus });
}
