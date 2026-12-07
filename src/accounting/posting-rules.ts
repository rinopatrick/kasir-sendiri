import { roundHalfUpToMinorUnits } from '../lib/exact-number.ts';
import type { ChannelCustody, JournalDimensions, JournalLineInput, TaxMode } from './types.ts';

export interface SaleLineAccountingInput {
  itemId: number;
  sourceLineId: string;
  amountMinor: bigint;
  discountMinor: bigint;
  costMinor: bigint;
  taxRateBasisPoints: number;
}

export interface TenderAccountingInput {
  channelCode: string;
  custody: ChannelCustody;
  grossMinor: bigint;
  changeMinor: bigint;
  bankId?: number;
}

export interface SaleAccountingDocument {
  locationId: number;
  cashSessionId?: number;
  taxMode: TaxMode;
  lines: SaleLineAccountingInput[];
  tenders: TenderAccountingInput[];
  financing?: {
    amountMinor: bigint;
    counterpartyType: string;
    counterpartyId: string;
  };
}

export interface TransferAccountingDocument {
  itemId: number;
  amountMinor: bigint;
  originLocationId: number;
  destinationLocationId: number;
  transferReference: string;
}

export interface AdjustmentAccountingDocument {
  itemId: number;
  locationId: number;
  amountMinor: bigint;
  direction: 'positive' | 'negative';
  sourceLineId: string;
}

export interface SettlementAccountingDocument {
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  channelCode: string;
  bankId: number;
  locationId: number;
  settlementReference: string;
}

export interface DrawerVarianceDocument {
  amountMinor: bigint;
  direction: 'short' | 'over';
  cashSessionId: number;
  locationId: number;
  decisionReference: string;
}

export type PurchaseSettlementAllocation =
  | { kind: 'cash'; amountMinor: bigint }
  | { kind: 'bank_direct'; amountMinor: bigint; bankId: number; channelCode?: string }
  | { kind: 'provider_custody'; amountMinor: bigint; channelCode: string; bankId?: number }
  | { kind: 'supplier_deposit'; amountMinor: bigint }
  | { kind: 'credit'; amountMinor: bigint; dueDate: string };

export interface PurchaseAccountingDocument {
  locationId: number;
  items: Array<{ itemId: number; amountMinor: bigint; sourceLineId: string }>;
  supplier?: { counterpartyType: string; counterpartyId: string };
  allocations: PurchaseSettlementAllocation[];
}

function assertText(value: string, name: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
}

function assertPositiveId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be positive integer`);
}

function assertMinor(value: bigint, name: string, allowZero = false): void {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be bigint minor units`);
  if (value < 0n || (!allowZero && value === 0n)) throw new TypeError(`${name} must be ${allowZero ? 'non-negative' : 'positive'}`);
}

function line(accountSlot: string, amountMinor: bigint, side: 'debit' | 'credit', dimensions?: JournalDimensions, memo?: string): JournalLineInput {
  assertMinor(amountMinor, `${accountSlot} amount`);
  return {
    accountSlot,
    ...(side === 'debit' ? { debitMinor: amountMinor } : { creditMinor: amountMinor }),
    ...(dimensions === undefined ? {} : { dimensions }),
    ...(memo === undefined ? {} : { memo }),
  };
}

function roundedRatio(amount: bigint, numerator: bigint, denominator: bigint): bigint {
  return roundHalfUpToMinorUnits({ numerator: amount * numerator, denominator }, 0);
}

function taxFor(mode: TaxMode, amount: bigint, rateBasisPoints: number): bigint {
  if (mode === 'none' || rateBasisPoints === 0) return 0n;
  const rate = BigInt(rateBasisPoints);
  if (rate <= 0n) throw new TypeError('tax rate invalid');
  if (mode === 'exclusive') return roundedRatio(amount, rate, 10000n);
  return roundedRatio(amount, rate, 10000n + rate);
}

function discountTaxEquivalent(mode: TaxMode, discount: bigint, rateBasisPoints: number): bigint {
  if (discount === 0n || mode !== 'inclusive' || rateBasisPoints === 0) return discount;
  return roundedRatio(discount, 10000n, 10000n + BigInt(rateBasisPoints));
}

function assertDimensions(dimensions: JournalDimensions, required: Array<keyof JournalDimensions>): void {
  for (const key of required) {
    const value = dimensions[key];
    if (value === undefined || value === null || value === '') throw new Error(`missing dimension ${key}`);
  }
}

export function buildSaleJournalLines(input: SaleAccountingDocument): JournalLineInput[] {
  assertPositiveId(input.locationId, 'locationId');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new TypeError('sale lines required');
  if (!Array.isArray(input.tenders)) throw new TypeError('sale tenders must be an array');
  if (input.tenders.length === 0 && input.financing === undefined) throw new TypeError('sale tenders required');
  if (!['none', 'inclusive', 'exclusive'].includes(input.taxMode)) throw new TypeError('tax mode invalid');

  let revenueTotal = 0n;
  let discountTotal = 0n;
  let taxTotal = 0n;
  let dueTotal = 0n;
  const output: JournalLineInput[] = [];

  for (const saleLine of input.lines) {
    assertPositiveId(saleLine.itemId, 'sale line itemId');
    assertText(saleLine.sourceLineId, 'sale line sourceLineId');
    assertMinor(saleLine.amountMinor, 'sale line amount');
    assertMinor(saleLine.discountMinor, 'sale line discount', true);
    assertMinor(saleLine.costMinor, 'sale line cost', true);
    if (!Number.isSafeInteger(saleLine.taxRateBasisPoints) || saleLine.taxRateBasisPoints < 0) throw new TypeError('tax rate invalid');
    if (saleLine.discountMinor > saleLine.amountMinor) throw new Error('discount exceeds sale amount');
    const tax = taxFor(input.taxMode, saleLine.amountMinor, saleLine.taxRateBasisPoints);
    const revenue = input.taxMode === 'inclusive' ? saleLine.amountMinor - tax : saleLine.amountMinor;
    if (revenue <= 0n) throw new Error('sale revenue must be positive');
    const discount = discountTaxEquivalent(input.taxMode, saleLine.discountMinor, saleLine.taxRateBasisPoints);
    revenueTotal += revenue;
    discountTotal += discount;
    taxTotal += tax;
    dueTotal += input.taxMode === 'exclusive'
      ? saleLine.amountMinor + tax - saleLine.discountMinor
      : saleLine.amountMinor - saleLine.discountMinor;
    if (saleLine.costMinor > 0n) {
      const dimensions = { itemId: saleLine.itemId, locationId: input.locationId, sourceLineId: saleLine.sourceLineId };
      output.push(line('sale.cogs', saleLine.costMinor, 'debit', dimensions));
      output.push(line('inventory.asset', saleLine.costMinor, 'credit', dimensions));
    }
  }
  if (dueTotal <= 0n) throw new Error('sale due amount must be positive');

  const cashDimensionsBase: JournalDimensions = { locationId: input.locationId, ...(input.cashSessionId === undefined ? {} : { cashSessionId: input.cashSessionId }) };
  const cashNets: bigint[] = [];
  let tenderNetTotal = 0n;
  for (const tender of input.tenders) {
    assertText(tender.channelCode, 'tender channel code');
    assertMinor(tender.grossMinor, 'tender gross', true);
    assertMinor(tender.changeMinor, 'tender change', true);
    if (!['cash_drawer', 'bank_direct', 'provider_custody'].includes(tender.custody)) throw new TypeError('tender custody invalid');
    if (tender.custody !== 'cash_drawer' && tender.changeMinor > 0n) throw new Error('non-cash tender cannot allocate cash change');
    const net = tender.grossMinor - tender.changeMinor;
    tenderNetTotal += net;
    if (tender.custody === 'cash_drawer') {
      cashNets.push(net);
    } else {
      if (net <= 0n) throw new Error('non-cash tender net must be positive');
      const dimensions: JournalDimensions = {
        locationId: input.locationId,
        paymentChannelCode: tender.channelCode,
        ...(tender.bankId === undefined ? {} : { bankId: tender.bankId }),
      };
      output.push(line(tender.custody === 'bank_direct' ? 'sale.asset.bank' : 'sale.asset.clearing', net, 'debit', dimensions));
    }
  }

  const cashNet = cashNets.reduce((sum, value) => sum + value, 0n);
  if (cashNet > 0n) output.push(line('sale.asset.cash', cashNet, 'debit', cashDimensionsBase));
  if (cashNet < 0n) output.push(line('sale.asset.cash', -cashNet, 'credit', cashDimensionsBase));

  const financingAmount = input.financing?.amountMinor ?? 0n;
  if (input.financing !== undefined) {
    assertMinor(input.financing.amountMinor, 'financing amount');
    assertText(input.financing.counterpartyType, 'counterparty type');
    assertText(input.financing.counterpartyId, 'counterparty id');
    output.push(line('sale.asset.receivable', financingAmount, 'debit', {
      locationId: input.locationId,
      counterpartyType: input.financing.counterpartyType,
      counterpartyId: input.financing.counterpartyId,
      originLocationId: input.locationId,
    }));
  }
  if (tenderNetTotal + financingAmount !== dueTotal) throw new Error('sale tender allocation does not equal total due');

  if (discountTotal > 0n) output.push(line('sale.discount', discountTotal, 'debit', { locationId: input.locationId }));
  output.push(line('sale.revenue', revenueTotal, 'credit', { locationId: input.locationId }));
  if (taxTotal > 0n) output.push(line('sale.tax', taxTotal, 'credit', { locationId: input.locationId, taxRule: input.taxMode }));

  for (const journalLine of output) {
    if (journalLine.accountSlot === 'sale.asset.receivable') assertDimensions(journalLine.dimensions ?? {}, ['counterpartyId', 'locationId']);
    if (journalLine.accountSlot === 'inventory.asset' || journalLine.accountSlot === 'sale.cogs') assertDimensions(journalLine.dimensions ?? {}, ['itemId', 'locationId']);
  }
  return output;
}

export function buildTransferJournalLines(input: TransferAccountingDocument): JournalLineInput[] {
  assertPositiveId(input.itemId, 'itemId');
  assertPositiveId(input.originLocationId, 'originLocationId');
  assertPositiveId(input.destinationLocationId, 'destinationLocationId');
  if (input.originLocationId === input.destinationLocationId) throw new Error('transfer locations must differ');
  assertMinor(input.amountMinor, 'transfer amount');
  assertText(input.transferReference, 'transfer reference');
  const base = { itemId: input.itemId, originLocationId: input.originLocationId, transferReference: input.transferReference };
  return [
    line('inventory.asset', input.amountMinor, 'debit', { ...base, locationId: input.destinationLocationId }),
    line('inventory.asset', input.amountMinor, 'credit', { ...base, locationId: input.originLocationId }),
  ];
}

export function buildAdjustmentJournalLines(input: AdjustmentAccountingDocument): JournalLineInput[] {
  assertPositiveId(input.itemId, 'itemId');
  assertPositiveId(input.locationId, 'locationId');
  assertMinor(input.amountMinor, 'adjustment amount');
  assertText(input.sourceLineId, 'sourceLineId');
  const dimensions = { itemId: input.itemId, locationId: input.locationId, sourceLineId: input.sourceLineId };
  if (input.direction === 'negative') {
    return [
      line('inventory.adjustment', input.amountMinor, 'debit', dimensions),
      line('inventory.asset', input.amountMinor, 'credit', dimensions),
    ];
  }
  if (input.direction === 'positive') {
    return [
      line('inventory.asset', input.amountMinor, 'debit', dimensions),
      line('inventory.adjustment', input.amountMinor, 'credit', dimensions),
    ];
  }
  throw new TypeError('adjustment direction invalid');
}

export function buildSettlementJournalLines(input: SettlementAccountingDocument): JournalLineInput[] {
  assertPositiveId(input.bankId, 'bankId');
  assertPositiveId(input.locationId, 'locationId');
  assertMinor(input.grossMinor, 'settlement gross');
  assertMinor(input.feeMinor, 'settlement fee', true);
  assertMinor(input.netMinor, 'settlement net');
  assertText(input.channelCode, 'channel code');
  assertText(input.settlementReference, 'settlement reference');
  if (input.grossMinor !== input.netMinor + input.feeMinor) throw new Error('settlement gross must equal net plus fee');
  const dimensions = {
    paymentChannelCode: input.channelCode,
    bankId: input.bankId,
    locationId: input.locationId,
    transferReference: input.settlementReference,
  };
  const output = [line('settlement.bank', input.netMinor, 'debit', dimensions)];
  if (input.feeMinor > 0n) output.push(line('settlement.fee', input.feeMinor, 'debit', dimensions));
  output.push(line('settlement.clearing', input.grossMinor, 'credit', dimensions));
  return output;
}

export function buildDrawerVarianceJournalLines(input: DrawerVarianceDocument): JournalLineInput[] {
  assertPositiveId(input.cashSessionId, 'cashSessionId');
  assertPositiveId(input.locationId, 'locationId');
  assertMinor(input.amountMinor, 'drawer variance amount');
  assertText(input.decisionReference, 'decision reference');
  const dimensions = {
    cashSessionId: input.cashSessionId,
    locationId: input.locationId,
    transferReference: input.decisionReference,
  };
  if (input.direction === 'short') {
    return [
      line('drawer.variance', input.amountMinor, 'debit', dimensions),
      line('drawer.cash', input.amountMinor, 'credit', dimensions),
    ];
  }
  if (input.direction === 'over') {
    return [
      line('drawer.cash', input.amountMinor, 'debit', dimensions),
      line('drawer.variance', input.amountMinor, 'credit', dimensions),
    ];
  }
  throw new TypeError('drawer variance direction invalid');
}

export function buildPurchaseJournalLines(input: PurchaseAccountingDocument): JournalLineInput[] {
  assertPositiveId(input.locationId, 'locationId');
  if (!Array.isArray(input.items) || input.items.length === 0) throw new TypeError('purchase items required');
  if (!Array.isArray(input.allocations) || input.allocations.length === 0) throw new TypeError('purchase allocations required');
  let total = 0n;
  const output: JournalLineInput[] = [];
  for (const item of input.items) {
    assertPositiveId(item.itemId, 'purchase itemId');
    assertText(item.sourceLineId, 'purchase sourceLineId');
    assertMinor(item.amountMinor, 'purchase amount');
    total += item.amountMinor;
    output.push(line('purchase.inventory', item.amountMinor, 'debit', {
      itemId: item.itemId,
      locationId: input.locationId,
      sourceLineId: item.sourceLineId,
    }));
  }

  const usesSupplier = input.allocations.some((allocation) => allocation.kind === 'supplier_deposit' || allocation.kind === 'credit');
  if (usesSupplier) {
    if (input.supplier === undefined) throw new Error('supplier required for deposit or credit purchase allocation');
    assertText(input.supplier.counterpartyType, 'supplier counterparty type');
    assertText(input.supplier.counterpartyId, 'supplier counterparty id');
  }

  const totals = new Map<string, bigint>();
  let allocationTotal = 0n;
  for (const allocation of input.allocations) {
    assertMinor(allocation.amountMinor, 'purchase allocation amount');
    allocationTotal += allocation.amountMinor;
    totals.set(allocation.kind, (totals.get(allocation.kind) ?? 0n) + allocation.amountMinor);
    if (allocation.kind === 'credit') assertText(allocation.dueDate, 'credit due date');
    if (allocation.kind === 'bank_direct') assertPositiveId(allocation.bankId, 'bankId');
    if (allocation.kind === 'provider_custody') assertText(allocation.channelCode, 'channel code');
  }
  if (allocationTotal !== total) throw new Error('purchase allocation total must equal inventory cost');

  const dimensions: JournalDimensions = {
    locationId: input.locationId,
    ...(input.supplier === undefined ? {} : {
      counterpartyType: input.supplier.counterpartyType,
      counterpartyId: input.supplier.counterpartyId,
    }),
  };
  const creditSlot = new Map([
    ['cash', 'purchase.cash'],
    ['bank_direct', 'purchase.bank'],
    ['provider_custody', 'purchase.clearing'],
    ['supplier_deposit', 'purchase.supplierDeposit'],
    ['credit', 'purchase.payable'],
  ]);
  for (const [kind, amount] of totals) {
    output.push(line(creditSlot.get(kind)!, amount, 'credit', dimensions));
  }
  return output;
}
