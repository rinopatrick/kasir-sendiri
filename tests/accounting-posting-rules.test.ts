import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAdjustmentJournalLines,
  buildDrawerVarianceJournalLines,
  buildPurchaseJournalLines,
  buildSaleJournalLines,
  buildSettlementJournalLines,
  buildTransferJournalLines,
  type SaleAccountingDocument,
} from '../src/accounting/posting-rules.ts';
import type { JournalLineInput } from '../src/accounting/types.ts';

function assertBalanced(lines: JournalLineInput[]): void {
  const debit = lines.reduce((sum, line) => sum + (line.debitMinor ?? 0n), 0n);
  const credit = lines.reduce((sum, line) => sum + (line.creditMinor ?? 0n), 0n);
  assert.equal(debit, credit);
  assert.ok(debit > 0n);
}

function bySlot(lines: JournalLineInput[], slot: string): JournalLineInput[] {
  return lines.filter((line) => line.accountSlot === slot);
}

function amount(line: JournalLineInput): bigint {
  return line.debitMinor ?? line.creditMinor ?? 0n;
}

function saleBase(overrides: Partial<SaleAccountingDocument> = {}): SaleAccountingDocument {
  return {
    locationId: 1,
    cashSessionId: 7,
    taxMode: 'none',
    lines: [{ itemId: 11, sourceLineId: 'line-1', amountMinor: 100000n, discountMinor: 10000n, costMinor: 60000n, taxRateBasisPoints: 0 }],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 100000n, changeMinor: 10000n }],
    ...overrides,
  };
}

test('cash sale posts discount revenue and inventory cogs exactly', () => {
  const lines = buildSaleJournalLines(saleBase());
  assertBalanced(lines);
  assert.equal(amount(bySlot(lines, 'sale.asset.cash')[0]), 90000n);
  assert.equal(amount(bySlot(lines, 'sale.discount')[0]), 10000n);
  assert.equal(amount(bySlot(lines, 'sale.revenue')[0]), 100000n);
  assert.equal(amount(bySlot(lines, 'sale.cogs')[0]), 60000n);
  assert.equal(amount(bySlot(lines, 'inventory.asset')[0]), 60000n);
  assert.equal(bySlot(lines, 'inventory.asset')[0].dimensions?.itemId, 11);
  assert.equal(bySlot(lines, 'inventory.asset')[0].dimensions?.locationId, 1);
});

test('credit sale splits receivable and cash with mandatory counterparty dimensions', () => {
  const lines = buildSaleJournalLines(saleBase({
    lines: [{ itemId: 11, sourceLineId: 'line-1', amountMinor: 100000n, discountMinor: 0n, costMinor: 50000n, taxRateBasisPoints: 0 }],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 40000n, changeMinor: 0n }],
    financing: { amountMinor: 60000n, counterpartyType: 'customer', counterpartyId: 'cust-1' },
  }));
  assertBalanced(lines);
  assert.equal(amount(bySlot(lines, 'sale.asset.receivable')[0]), 60000n);
  assert.equal(bySlot(lines, 'sale.asset.receivable')[0].dimensions?.counterpartyId, 'cust-1');
  assert.equal(amount(bySlot(lines, 'sale.asset.cash')[0]), 40000n);
});

test('missing counterparty for credit sale throws before persistence', () => {
  assert.throws(() => buildSaleJournalLines(saleBase({
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 40000n, changeMinor: 0n }],
    financing: { amountMinor: 60000n, counterpartyType: 'customer', counterpartyId: '' },
  })), /counterparty/i);
});

test('non-cash overpayment with cash change remains balanced without plug', () => {
  const lines = buildSaleJournalLines(saleBase({
    lines: [{ itemId: 11, sourceLineId: 'line-1', amountMinor: 90000n, discountMinor: 0n, costMinor: 50000n, taxRateBasisPoints: 0 }],
    tenders: [
      { channelCode: 'qris', custody: 'provider_custody', grossMinor: 100000n, changeMinor: 0n, bankId: 2 },
      { channelCode: 'cash', custody: 'cash_drawer', grossMinor: 0n, changeMinor: 10000n },
    ],
  }));
  assertBalanced(lines);
  assert.equal(amount(bySlot(lines, 'sale.asset.clearing')[0]), 100000n);
  const cash = bySlot(lines, 'sale.asset.cash')[0];
  assert.equal(cash.creditMinor, 10000n);
  assert.equal(cash.debitMinor, undefined);
});

test('mixed tender net cash negative posts cash credit magnitude', () => {
  const lines = buildSaleJournalLines(saleBase({
    lines: [{ itemId: 11, sourceLineId: 'line-1', amountMinor: 90000n, discountMinor: 0n, costMinor: 50000n, taxRateBasisPoints: 0 }],
    tenders: [
      { channelCode: 'qris', custody: 'provider_custody', grossMinor: 100000n, changeMinor: 0n },
      { channelCode: 'cash', custody: 'cash_drawer', grossMinor: 5000n, changeMinor: 15000n },
    ],
  }));
  assertBalanced(lines);
  assert.equal(bySlot(lines, 'sale.asset.cash')[0].creditMinor, 10000n);
});

test('inclusive and exclusive multi-rate tax are exact and deterministic', () => {
  const inclusive = buildSaleJournalLines(saleBase({
    taxMode: 'inclusive',
    lines: [
      { itemId: 11, sourceLineId: 'a', amountMinor: 111000n, discountMinor: 0n, costMinor: 50000n, taxRateBasisPoints: 1100 },
      { itemId: 12, sourceLineId: 'b', amountMinor: 105000n, discountMinor: 0n, costMinor: 40000n, taxRateBasisPoints: 500 },
    ],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 216000n, changeMinor: 0n }],
  }));
  assertBalanced(inclusive);
  assert.equal(amount(bySlot(inclusive, 'sale.tax')[0]), 16000n);
  assert.equal(amount(bySlot(inclusive, 'sale.revenue')[0]), 200000n);

  const exclusive = buildSaleJournalLines(saleBase({
    taxMode: 'exclusive',
    lines: [{ itemId: 11, sourceLineId: 'a', amountMinor: 100000n, discountMinor: 0n, costMinor: 50000n, taxRateBasisPoints: 1100 }],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 111000n, changeMinor: 0n }],
  }));
  assertBalanced(exclusive);
  assert.equal(amount(bySlot(exclusive, 'sale.tax')[0]), 11000n);
  assert.equal(amount(bySlot(exclusive, 'sale.revenue')[0]), 100000n);
});

test('transfer moves identical inventory amount between two locations', () => {
  const lines = buildTransferJournalLines({
    itemId: 11,
    amountMinor: 75000n,
    originLocationId: 1,
    destinationLocationId: 2,
    transferReference: 'trf-1',
  });
  assertBalanced(lines);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].debitMinor, 75000n);
  assert.equal(lines[0].dimensions?.locationId, 2);
  assert.equal(lines[0].dimensions?.originLocationId, 1);
  assert.equal(lines[1].creditMinor, 75000n);
  assert.equal(lines[1].dimensions?.locationId, 1);
});

test('negative and positive adjustments use inventory gain loss account in correct direction', () => {
  const negative = buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: 5000n, direction: 'negative', sourceLineId: 'adj-1' });
  assertBalanced(negative);
  assert.equal(bySlot(negative, 'inventory.adjustment')[0].debitMinor, 5000n);
  assert.equal(bySlot(negative, 'inventory.asset')[0].creditMinor, 5000n);
  const positive = buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: 5000n, direction: 'positive', sourceLineId: 'adj-2' });
  assertBalanced(positive);
  assert.equal(bySlot(positive, 'inventory.asset')[0].debitMinor, 5000n);
  assert.equal(bySlot(positive, 'inventory.adjustment')[0].creditMinor, 5000n);
});

test('settlement gross fee and net are exact', () => {
  const lines = buildSettlementJournalLines({
    grossMinor: 100000n,
    feeMinor: 2500n,
    netMinor: 97500n,
    channelCode: 'qris',
    bankId: 2,
    locationId: 1,
    settlementReference: 'set-1',
  });
  assertBalanced(lines);
  assert.equal(amount(bySlot(lines, 'settlement.bank')[0]), 97500n);
  assert.equal(amount(bySlot(lines, 'settlement.fee')[0]), 2500n);
  assert.equal(amount(bySlot(lines, 'settlement.clearing')[0]), 100000n);
});

test('drawer variance short and over post corrective decision directions', () => {
  const short = buildDrawerVarianceJournalLines({ amountMinor: 3000n, direction: 'short', cashSessionId: 7, locationId: 1, decisionReference: 'dec-1' });
  assertBalanced(short);
  assert.equal(bySlot(short, 'drawer.variance')[0].debitMinor, 3000n);
  assert.equal(bySlot(short, 'drawer.cash')[0].creditMinor, 3000n);
  const over = buildDrawerVarianceJournalLines({ amountMinor: 3000n, direction: 'over', cashSessionId: 7, locationId: 1, decisionReference: 'dec-2' });
  assertBalanced(over);
  assert.equal(bySlot(over, 'drawer.cash')[0].debitMinor, 3000n);
  assert.equal(bySlot(over, 'drawer.variance')[0].creditMinor, 3000n);
});

test('purchase mixed allocation paid deposit and credit exactly equals inventory cost', () => {
  const lines = buildPurchaseJournalLines({
    locationId: 1,
    items: [{ itemId: 11, amountMinor: 100000n, sourceLineId: 'p-1' }],
    supplier: { counterpartyType: 'supplier', counterpartyId: 'sup-1' },
    allocations: [
      { kind: 'cash', amountMinor: 40000n },
      { kind: 'supplier_deposit', amountMinor: 25000n },
      { kind: 'credit', amountMinor: 35000n, dueDate: '2027-01-15' },
    ],
  });
  assertBalanced(lines);
  assert.equal(amount(bySlot(lines, 'purchase.inventory')[0]), 100000n);
  assert.equal(amount(bySlot(lines, 'purchase.cash')[0]), 40000n);
  assert.equal(amount(bySlot(lines, 'purchase.supplierDeposit')[0]), 25000n);
  assert.equal(amount(bySlot(lines, 'purchase.payable')[0]), 35000n);
  assert.equal(bySlot(lines, 'purchase.payable')[0].dimensions?.counterpartyId, 'sup-1');
});

test('purchase credit or deposit requires supplier and total mismatch rejects', () => {
  assert.throws(() => buildPurchaseJournalLines({
    locationId: 1,
    items: [{ itemId: 11, amountMinor: 100000n, sourceLineId: 'p-1' }],
    allocations: [{ kind: 'credit', amountMinor: 100000n, dueDate: '2027-01-15' }],
  }), /supplier/i);
  assert.throws(() => buildPurchaseJournalLines({
    locationId: 1,
    items: [{ itemId: 11, amountMinor: 100000n, sourceLineId: 'p-1' }],
    supplier: { counterpartyType: 'supplier', counterpartyId: 'sup-1' },
    allocations: [{ kind: 'cash', amountMinor: 90000n }],
  }), /allocation/i);
});
