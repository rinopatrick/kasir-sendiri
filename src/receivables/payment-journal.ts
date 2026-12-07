import type { ChannelCustody, JournalDimensions, JournalLineInput } from '../accounting/types.ts';

export interface ReceivablePaymentJournalTender {
  readonly channelCode: string;
  readonly custody: ChannelCustody;
  readonly grossMinor: bigint;
  readonly changeMinor: bigint;
  readonly bankId?: number;
}

export interface ReceivablePaymentJournalAllocation {
  readonly receivableId: string;
  readonly amountMinor: bigint;
  readonly counterpartyType: string;
  readonly counterpartyId: string;
  readonly originLocationId: number;
}

export interface BuildReceivablePaymentJournalLinesInput {
  readonly locationId: number;
  readonly cashSessionId?: number | null;
  readonly tenders: readonly ReceivablePaymentJournalTender[];
  readonly allocations: readonly ReceivablePaymentJournalAllocation[];
}

export interface ReceivablePaymentJournalLines {
  readonly lines: readonly JournalLineInput[];
  readonly allocationJournalLineNumbers: readonly number[];
}

function assertText(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be non-empty string`);
}

function assertPositiveId(value: unknown, field: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${field} must be positive integer`);
}

function assertMinor(value: unknown, field: string, allowZero = false): asserts value is bigint {
  if (typeof value !== 'bigint') throw new TypeError(`${field} must be bigint minor units`);
  if ((value as bigint) < 0n || (!allowZero && value === 0n)) throw new Error(`${field} must be ${allowZero ? 'non-negative' : 'positive'}`);
}

function journalLine(accountSlot: string, amountMinor: bigint, side: 'debit' | 'credit', dimensions: JournalDimensions, memo?: string): JournalLineInput {
  assertMinor(amountMinor, `${accountSlot} amount`);
  return {
    accountSlot,
    ...(side === 'debit' ? { debitMinor: amountMinor } : { creditMinor: amountMinor }),
    dimensions,
    ...(memo === undefined ? {} : { memo }),
  };
}

/**
 * Builds the shared, context-neutral accounting shape for a receivable payment:
 * settlement asset debits use the payment location/channel custody, while every
 * AR credit uses the invoice counterparty and the invoice's own origin location.
 * Cash change is always a cash-drawer outflow, even when the overpaying tender
 * was non-cash; therefore cash is aggregated as cash gross minus all change.
 */
export function buildReceivablePaymentJournalLines(input: BuildReceivablePaymentJournalLinesInput): ReceivablePaymentJournalLines {
  if (typeof input !== 'object' || input === null) throw new TypeError('payment journal input must be object');
  assertPositiveId(input.locationId, 'locationId');
  if (input.cashSessionId !== undefined && input.cashSessionId !== null) assertPositiveId(input.cashSessionId, 'cashSessionId');
  if (!Array.isArray(input.tenders) || input.tenders.length === 0) throw new TypeError('payment tenders are required');
  if (!Array.isArray(input.allocations) || input.allocations.length === 0) throw new TypeError('payment allocations are required');

  const lines: JournalLineInput[] = [];
  let cashGrossMinor = 0n;
  let totalChangeMinor = 0n;
  let totalAllocationMinor = 0n;
  let nonCashGrossMinor = 0n;

  for (const [index, tender] of input.tenders.entries()) {
    const label = `tenders[${index}]`;
    assertText(tender.channelCode, `${label}.channelCode`);
    assertMinor(tender.grossMinor, `${label}.grossMinor`);
    assertMinor(tender.changeMinor, `${label}.changeMinor`, true);
    if (tender.changeMinor > tender.grossMinor) throw new Error('tender change must not exceed gross tender');
    if (!['cash_drawer', 'bank_direct', 'provider_custody'].includes(tender.custody)) throw new TypeError(`${label}.custody invalid`);
    if (tender.bankId !== undefined) assertPositiveId(tender.bankId, `${label}.bankId`);

    totalChangeMinor += tender.changeMinor;
    if (tender.custody === 'cash_drawer') {
      cashGrossMinor += tender.grossMinor;
      continue;
    }

    nonCashGrossMinor += tender.grossMinor;
    const dimensions: JournalDimensions = {
      locationId: input.locationId,
      ...(tender.custody === 'provider_custody' ? { paymentChannelCode: tender.channelCode } : {}),
      ...(tender.bankId === undefined ? {} : { bankId: tender.bankId }),
    };
    lines.push(journalLine(
      tender.custody === 'bank_direct' ? 'receivable_payment.asset.bank' : 'receivable_payment.asset.clearing',
      tender.grossMinor,
      'debit',
      dimensions,
      `receivable payment tender ${index + 1}`,
    ));
  }

  const cashNetMinor = cashGrossMinor - totalChangeMinor;
  if (cashNetMinor !== 0n) {
    if (input.cashSessionId === undefined || input.cashSessionId === null) throw new Error('cash settlement journal requires open cash session dimension');
    lines.push(journalLine(
      'receivable_payment.asset.cash',
      cashNetMinor > 0n ? cashNetMinor : -cashNetMinor,
      cashNetMinor > 0n ? 'debit' : 'credit',
      { locationId: input.locationId, cashSessionId: input.cashSessionId },
      'receivable payment cash settlement',
    ));
  }

  const allocationJournalLineNumbers: number[] = [];
  for (const [index, allocation] of input.allocations.entries()) {
    const label = `allocations[${index}]`;
    assertText(allocation.receivableId, `${label}.receivableId`);
    assertMinor(allocation.amountMinor, `${label}.amountMinor`);
    assertText(allocation.counterpartyType, `${label}.counterpartyType`);
    assertText(allocation.counterpartyId, `${label}.counterpartyId`);
    assertPositiveId(allocation.originLocationId, `${label}.originLocationId`);
    totalAllocationMinor += allocation.amountMinor;
    lines.push(journalLine(
      'receivable_payment.asset.receivable',
      allocation.amountMinor,
      'credit',
      {
        counterpartyType: allocation.counterpartyType,
        counterpartyId: allocation.counterpartyId,
        originLocationId: allocation.originLocationId,
      },
      `receivable allocation ${allocation.receivableId}`,
    ));
    allocationJournalLineNumbers.push(lines.length);
  }

  const netTenderMinor = cashNetMinor + nonCashGrossMinor;
  if (netTenderMinor !== totalAllocationMinor) throw new Error('payment journal invariant failed: net tender equals allocation total');
  if (totalAllocationMinor <= 0n) throw new Error('allocation total must be positive');
  return Object.freeze({
    lines: Object.freeze(lines),
    allocationJournalLineNumbers: Object.freeze(allocationJournalLineNumbers),
  });
}

/**
 * Builds explicit inverse lines for a whole-payment reversal. The input carries
 * the original tender/allocation facts, but location/cashSessionId are the new
 * reversal context; therefore settlement dimensions never point back at the
 * historical drawer while AR dimensions remain attached to each invoice origin.
 */
export function buildReceivablePaymentReversalJournalLines(input: BuildReceivablePaymentJournalLinesInput): ReceivablePaymentJournalLines {
  const forward = buildReceivablePaymentJournalLines(input);
  const lines = forward.lines.map((line) => {
    const amountMinor = line.debitMinor ?? line.creditMinor;
    if (amountMinor === undefined) throw new Error('reversal journal source line is missing amount');
    return {
      accountSlot: line.accountSlot,
      ...(line.debitMinor === undefined ? { debitMinor: amountMinor } : { creditMinor: amountMinor }),
      dimensions: line.dimensions,
      ...(line.memo === undefined ? {} : { memo: `reversal of ${line.memo}` }),
    } satisfies JournalLineInput;
  });
  return Object.freeze({
    lines: Object.freeze(lines),
    allocationJournalLineNumbers: forward.allocationJournalLineNumbers,
  });
}
